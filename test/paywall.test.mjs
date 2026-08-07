// End-to-end paywall test: the real x402 middleware, the real MCP handler, a stub
// facilitator instead of OKX. This is the path that once shipped broken — a buyer's
// payment was verified and settled by the middleware while the handler, re-checking the
// wrong header name, returned "Payment required". Money moved, nothing was delivered.
// Every assertion here exists so that class of bug cannot ship twice.

import test from 'node:test';
import assert from 'node:assert/strict';

// Config is read at import time, so the environment must be shaped first: payments on,
// Vapi off (mock calls), OKX creds off (facilitator injected below), async contract on
// to match production.
process.env.PAY_TO = '0x1111111111111111111111111111111111111111';
process.env.DIAL_ASYNC = 'true';
process.env.PUBLIC_URL = 'http://dial.test';
delete process.env.VAPI_API_KEY;
delete process.env.VAPI_PHONE_NUMBER_ID;
delete process.env.OKX_API_KEY;
delete process.env.OKX_SECRET_KEY;
delete process.env.OKX_PASSPHRASE;
delete process.env.DIAL_ALLOWED_DESTINATIONS;

const { createApp } = await import('../src/app.js');

/** Verifies and settles everything, and counts what it did — the assertions on these
 * counters are what prove settlement never happens for an undelivered result. */
class AcceptAllFacilitator {
  constructor() {
    this.verified = 0;
    this.settled = 0;
  }
  async getSupported() {
    return {
      kinds: [{ x402Version: 2, scheme: 'exact', network: 'eip155:196' }],
      extensions: [],
      signers: {},
    };
  }
  async verify(paymentPayload) {
    this.verified += 1;
    return { isValid: true, payer: paymentPayload?.payload?.authorization?.from || '0xpayer' };
  }
  async settle() {
    this.settled += 1;
    return {
      success: true,
      status: 'success',
      transaction: `0x${'ab'.repeat(32)}`,
      network: 'eip155:196',
      payer: '0xpayer',
    };
  }
}

const facilitator = new AcceptAllFacilitator();
const app = createApp({ facilitator });

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64');
const fromB64 = (s) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));

function mcpBody(method, params, id = 1) {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params });
}

async function postMcp(body, headers = {}) {
  return app.request('/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

function callBody(phone) {
  return mcpBody('tools/call', {
    name: 'dial.verify_business',
    arguments: { phone, claims: ['You are XYZ Trading BV'] },
  });
}

/** What a real x402 client does with a 402: echo back the requirement it accepted. */
async function challengeFor(body) {
  const res = await postMcp(body);
  assert.equal(res.status, 402);
  const header = res.headers.get('PAYMENT-REQUIRED');
  assert.ok(header, 'unpaid request must carry the PAYMENT-REQUIRED challenge header');
  return fromB64(header);
}

function paymentHeaderFor(challenge) {
  const accepted = challenge.accepts[0];
  return b64({
    x402Version: challenge.x402Version ?? 2,
    scheme: accepted.scheme,
    network: accepted.network,
    accepted,
    payload: {
      signature: `0x${'11'.repeat(65)}`,
      authorization: {
        from: '0x2222222222222222222222222222222222222222',
        to: accepted.payTo,
        value: accepted.amount,
      },
    },
  });
}

test('MCP handshake is free and never touches the facilitator', async () => {
  for (const [method, params] of [['initialize', {}], ['tools/list', {}], ['ping', {}]]) {
    const res = await postMcp(mcpBody(method, params));
    assert.equal(res.status, 200, `${method} must be free`);
    const out = await res.json();
    assert.ok(out.result, `${method} must return a JSON-RPC result`);
  }
  assert.equal(facilitator.verified, 0);
  assert.equal(facilitator.settled, 0);
});

test('unknown tool is a free JSON-RPC error, not a 402', async () => {
  const res = await postMcp(mcpBody('tools/call', { name: 'nope.not_real', arguments: {} }));
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.equal(out.error.code, -32602);
});

test('unpaid tools/call on the paid tool returns the 402 challenge', async () => {
  const challenge = await challengeFor(callBody('+14155550100'));
  assert.ok(Array.isArray(challenge.accepts) && challenge.accepts.length > 0);
  assert.equal(challenge.accepts[0].scheme, 'exact');
});

test('paid tools/call delivers a call_id and settles exactly once', async () => {
  const body = callBody('+14155550101');
  const challenge = await challengeFor(body);
  const res = await postMcp(body, { 'PAYMENT-SIGNATURE': paymentHeaderFor(challenge) });

  assert.equal(res.status, 200, 'paid call must succeed, not re-demand payment');
  const out = await res.json();
  assert.ok(!out.error, `paid call must not return a JSON-RPC error: ${JSON.stringify(out.error)}`);
  const result = out.result.structuredContent;
  assert.equal(result.status, 'dialing');
  assert.ok(result.call_id, 'buyer must receive the call_id they paid for');
  assert.ok(result.poll_url.includes('/v1/calls/'), 'buyer must be told where to poll');

  assert.ok(res.headers.get('PAYMENT-RESPONSE'), 'settlement receipt header must be present');
  assert.equal(facilitator.verified, 1);
  assert.equal(facilitator.settled, 1);
});

test('paid tools/call that fails does NOT settle the payment', async () => {
  // Same number as the previous test: the 120s same-number cooldown refuses the call.
  const body = callBody('+14155550101');
  const challenge = await challengeFor(body);
  const before = facilitator.settled;
  const res = await postMcp(body, { 'PAYMENT-SIGNATURE': paymentHeaderFor(challenge) });

  assert.ok(res.status >= 400, `failed paid call must be an HTTP error, got ${res.status}`);
  const out = await res.json();
  assert.equal(out.error.code, -32000);
  assert.equal(res.headers.get('PAYMENT-RESPONSE'), null, 'no receipt for an undelivered result');
  assert.equal(facilitator.settled, before, 'settlement must not run when nothing was delivered');
});

test('paid REST route behaves identically to the MCP surface', async () => {
  const restBody = JSON.stringify({ phone: '+14155550102', claims: ['You are XYZ Trading BV'] });
  const unpaid = await app.request('/v1/verify-business', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: restBody,
  });
  assert.equal(unpaid.status, 402);
  const challenge = fromB64(unpaid.headers.get('PAYMENT-REQUIRED'));

  const paid = await app.request('/v1/verify-business', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'PAYMENT-SIGNATURE': paymentHeaderFor(challenge),
    },
    body: restBody,
  });
  assert.equal(paid.status, 202);
  const out = await paid.json();
  assert.ok(out.call_id, 'REST buyer must receive the call_id they paid for');
  assert.ok(paid.headers.get('PAYMENT-RESPONSE'));
});

test('paid tools/call with invalid arguments does not settle either', async () => {
  // Buyer paid but sent a malformed phone: they get a clear error and keep their money.
  const body = mcpBody('tools/call', {
    name: 'dial.verify_business',
    arguments: { phone: 'not-a-phone', claims: ['You are XYZ Trading BV'] },
  });
  const challenge = await challengeFor(body);
  const before = facilitator.settled;
  const res = await postMcp(body, { 'PAYMENT-SIGNATURE': paymentHeaderFor(challenge) });

  assert.equal(res.status, 400);
  const out = await res.json();
  assert.equal(out.error.data.code, 'INVALID_PHONE');
  assert.equal(facilitator.settled, before, 'invalid input must not charge the buyer');
});

test('paid REST call that fails does not settle', async () => {
  const restBody = JSON.stringify({ phone: '+14155550102', claims: ['You are XYZ Trading BV'] });
  const unpaid = await app.request('/v1/verify-business', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: restBody,
  });
  const challenge = fromB64(unpaid.headers.get('PAYMENT-REQUIRED'));

  // Same number as the earlier REST test: refused by the same-number cooldown.
  const before = facilitator.settled;
  const res = await app.request('/v1/verify-business', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'PAYMENT-SIGNATURE': paymentHeaderFor(challenge),
    },
    body: restBody,
  });
  assert.ok(res.status >= 400, `failed REST call must be an HTTP error, got ${res.status}`);
  assert.equal(res.headers.get('PAYMENT-RESPONSE'), null);
  assert.equal(facilitator.settled, before, 'REST failure must not charge the buyer');
});
