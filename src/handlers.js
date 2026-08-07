// Tool implementations, transport-agnostic. Both the REST routes and the MCP endpoint
// call into these, so the two surfaces can never drift apart.

import { config, isLive, paymentsEnabled, settlementEnabled, priceDisplay } from './config.js';
import { TOOLS, mcpToolList, VERIFY_BUSINESS } from './tools.js';
import { placeVerificationCall, beginVerificationCall, fetchVerificationCall } from './vapi.js';
import { buildEnvelope, verifyEnvelope, PROOF_VERSION } from './proof.js';
import { publicKeyFor } from './crypto.js';
import { createLimiter } from './limits.js';
import { PARAMETERS, EXAMPLE_REQUEST, EXAMPLE_RESPONSE, VERDICTS, ERRORS } from './docs.js';

const limiter = createLimiter(config.limits);
export { limiter };

export class ToolError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function capabilities() {
  return {
    service: 'dial',
    tagline: 'Give your agent a phone. Get back a signed proof it made the call.',
    version: config.proof.engineVersion,
    mode: isLive ? 'live' : 'mock',
    tools: TOOLS.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      paid: t.paid,
      endpoint: `${config.publicUrl}${t.path}`,
      input_schema: t.inputSchema,
      // Reviewers and agent authors both read this endpoint first; a bare JSON Schema does not
      // tell them what a good value looks like or what comes back.
      ...(t.name === VERIFY_BUSINESS.name
        ? {
            documentation: `${config.publicUrl}/v1/docs (GET, free)`,
            parameters: PARAMETERS,
            example_request: EXAMPLE_REQUEST,
            example_response: EXAMPLE_RESPONSE,
            verdicts: VERDICTS,
            errors: ERRORS,
          }
        : {}),
    })),
    limits: limiter.snapshot(),
    pricing: {
      model: 'per completed call, not per minute',
      amount: priceDisplay(),
      amount_atomic: config.payment.priceAtomic,
      asset: config.payment.assetName,
      asset_address: config.payment.asset,
      decimals: config.payment.decimals,
      network: config.payment.network,
      protocol: 'x402',
      enforced: paymentsEnabled,
      settlement: settlementEnabled ? 'okx-facilitator' : 'not-configured',
    },
    proof: {
      version: PROOF_VERSION,
      algorithm: 'secp256k1/sha256',
      signer_public_key: config.proof.signingKey ? publicKeyFor(config.proof.signingKey) : null,
      verify_endpoint: `${config.publicUrl}/v1/verify-proof`,
    },
  };
}

function validate(input) {
  if (!input || typeof input !== 'object') {
    throw new ToolError(400, 'INVALID_INPUT', 'Request body must be a JSON object');
  }
  const { phone, claims } = input;
  if (typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/.test(phone)) {
    throw new ToolError(400, 'INVALID_PHONE', 'phone must be E.164, e.g. +14155550123');
  }
  if (!Array.isArray(claims) || claims.length === 0 || claims.length > 8) {
    throw new ToolError(400, 'INVALID_CLAIMS', 'claims must be an array of 1 to 8 strings');
  }
  for (const c of claims) {
    if (typeof c !== 'string' || c.trim().length < 3 || c.length > 300) {
      throw new ToolError(400, 'INVALID_CLAIMS', 'each claim must be a string of 3 to 300 chars');
    }
  }
  return {
    phone,
    claims: claims.map((c) => c.trim()),
    business_name: typeof input.business_name === 'string' ? input.business_name : undefined,
    context: typeof input.context === 'string' ? input.context : undefined,
    language: typeof input.language === 'string' ? input.language : 'en-US',
  };
}

export async function verifyBusiness(rawInput, { issuedAt, ip = 'unknown' }) {
  const input = validate(rawInput);

  // Refuse before dialing, and only consume quota once a call is actually placed.
  limiter.check({ phone: input.phone, ip });

  let result;
  try {
    limiter.record({ phone: input.phone, ip });
    result = await placeVerificationCall(input);
  } catch (err) {
    if (err.code === 'CALL_TIMEOUT') {
      throw new ToolError(504, 'CALL_TIMEOUT', 'The call did not complete within the time budget');
    }
    throw new ToolError(502, err.code || 'CALL_FAILED', err.message);
  }
  return buildEnvelope({ input, result, issuedAt });
}

/**
 * Async variant: start the call, hand back a job id. Payment has already been taken by this
 * point, so the caller must always be able to get back what they bought — see getVerification.
 */
export async function beginVerifyBusiness(rawInput, { ip = 'unknown' }) {
  const input = validate(rawInput);
  limiter.check({ phone: input.phone, ip });
  try {
    limiter.record({ phone: input.phone, ip });
    const { call_id, status } = await beginVerificationCall(input);
    return {
      status: 'dialing',
      call_status: status,
      call_id,
      poll_url: `${config.publicUrl}/v1/calls/${call_id}`,
      poll_after_seconds: 15,
      note: 'The call is in progress. Poll poll_url until it returns a signed proof envelope.',
    };
  } catch (err) {
    throw new ToolError(502, err.code || 'CALL_FAILED', err.message);
  }
}

/** Retrieve (or re-retrieve) the envelope for a call. Idempotent and free to call again. */
export async function getVerification(callId, { issuedAt }) {
  let found;
  try {
    found = await fetchVerificationCall(callId);
  } catch (err) {
    throw new ToolError(502, err.code || 'CALL_LOOKUP_FAILED', err.message);
  }
  if (found.status === 'not_found') {
    throw new ToolError(404, 'CALL_NOT_FOUND', 'No Dial call with that id');
  }
  if (found.status === 'pending') {
    return {
      status: 'dialing',
      call_status: found.callStatus,
      call_id: callId,
      poll_after_seconds: 10,
    };
  }
  return buildEnvelope({ input: found.input, result: found.result, issuedAt });
}

export function verifyProof(envelope) {
  if (!envelope || typeof envelope !== 'object') {
    throw new ToolError(400, 'INVALID_INPUT', 'Body must be a proof envelope object');
  }
  return verifyEnvelope(envelope);
}

// ---- MCP (JSON-RPC 2.0) ----

const PROTOCOL_VERSION = '2024-11-05';

export async function handleMcp(body, { issuedAt, isPaid, ip = 'unknown' }) {
  const { id = null, method, params } = body || {};

  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, data } });

  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'dial', version: config.proof.engineVersion },
      });

    case 'notifications/initialized':
      return null; // notification, no response

    case 'ping':
      return reply({});

    case 'tools/list':
      return reply({ tools: mcpToolList() });

    case 'tools/call': {
      const name = params?.name;
      const args = params?.arguments || {};

      if (name === 'dial.capabilities') {
        return reply(asContent(capabilities()));
      }
      if (name === VERIFY_BUSINESS.name) {
        // Payment is enforced at the HTTP layer for the REST route. Over MCP we require the
        // caller to have paid for this request, otherwise we point them at the paid endpoint.
        if (paymentsEnabled && !isPaid) {
          return fail(-32001, 'Payment required', {
            paid_endpoint: `${config.publicUrl}${VERIFY_BUSINESS.path}`,
            price: priceDisplay(),
            asset: config.payment.assetName,
            network: config.payment.network,
            protocol: 'x402',
          });
        }
        try {
          // Same contract as the REST route: where the platform cannot hold a connection for
          // the length of a phone call, return the call_id at once and let the buyer poll the
          // free calls endpoint for the signed result.
          const out = config.asyncCalls
            ? await beginVerifyBusiness(args, { ip })
            : await verifyBusiness(args, { issuedAt, ip });
          return reply(asContent(out));
        } catch (err) {
          return fail(-32000, err.message, { code: err.code, retryAfterSeconds: err.retryAfterSeconds });
        }
      }
      return fail(-32602, `Unknown tool: ${name}`);
    }

    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}

function asContent(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}
