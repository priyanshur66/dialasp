import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { paymentMiddlewareFromConfig } from '@okxweb3/x402-hono';
// Server-side `exact` scheme. The root export of x402-evm is the *client* half and has no
// parsePrice, so it cannot build challenges.
import { ExactEvmScheme } from '@okxweb3/x402-evm/exact/server';

import { createFacilitator } from './facilitator.js';
import { config, isLive, paymentsEnabled, startupReport } from './config.js';
import { VERIFY_BUSINESS, CAPABILITIES } from './tools.js';
import { capabilities, verifyBusiness, verifyProof, handleMcp, ToolError } from './handlers.js';
import { LimitError } from './limits.js';
import { initEngineCodeHash } from './proof.js';

const here = dirname(fileURLToPath(import.meta.url));

// Pin the engine code hash to the source actually running, so the proof envelope's
// engine.code_hash cannot drift away from the deployed logic.
await initEngineCodeHash((f, enc) => readFile(join(here, f), enc), [
  'proof.js',
  'vapi.js',
  'handlers.js',
  'tools.js',
]);

const app = new Hono();

app.use('*', async (c, next) => {
  await next();
  c.header('X-Dial-Mode', isLive ? 'live' : 'mock');
});

// ---- x402 paywall on the paid route only ----
// Without PAY_TO we cannot name a payee, so the paywall stays off and the route runs free.
// That keeps local development and the mock pipeline usable before a wallet exists.
if (paymentsEnabled) {
  const routes = {
    [`POST ${VERIFY_BUSINESS.path}`]: {
      accepts: {
        scheme: 'exact',
        network: config.payment.network,
        payTo: config.payment.payTo,
        maxTimeoutSeconds: config.payment.maxTimeoutSeconds,
        price: {
          asset: config.payment.asset,
          amount: config.payment.priceAtomic,
          extra: { name: config.payment.assetName, version: config.payment.assetVersion },
        },
      },
      resource: `${config.publicUrl}${VERIFY_BUSINESS.path}`,
      description: VERIFY_BUSINESS.description,
      mimeType: 'application/json',
      unpaidResponseBody: () => ({
        contentType: 'application/json',
        body: {
          error: 'payment_required',
          message: `${VERIFY_BUSINESS.name} costs ${config.payment.priceAtomic} atomic units of ${config.payment.assetName} on ${config.payment.network}.`,
          free_alternative: `${config.publicUrl}${CAPABILITIES.path}`,
        },
      }),
    },
  };

  app.use(
    paymentMiddlewareFromConfig(
      routes,
      createFacilitator(),
      [{ network: config.payment.network, server: new ExactEvmScheme() }],
      undefined,
      undefined,
      // Sync at boot so the resource server knows `exact` is supported on our network,
      // which is what lets it build a well-formed 402 challenge.
      true,
    ),
  );
}

// ---- routes ----

app.get('/', (c) => c.json({ service: 'dial', docs: `${config.publicUrl}/v1/capabilities` }));

app.get('/health', (c) => c.json({ ok: true, ...startupReport() }));

app.on(['GET', 'POST'], CAPABILITIES.path, (c) => c.json(capabilities()));

app.post(VERIFY_BUSINESS.path, async (c) => {
  const body = await safeJson(c);
  const envelope = await verifyBusiness(body, { issuedAt: new Date().toISOString(), ip: clientIp(c) });
  return c.json(envelope);
});

app.post('/v1/verify-proof', async (c) => c.json(verifyProof(await safeJson(c))));

app.post('/mcp', async (c) => {
  const body = await safeJson(c);
  // If the paywall let this request through with a payment header, the paid tool is unlocked.
  const isPaid = !paymentsEnabled || Boolean(c.req.header('X-PAYMENT') || c.req.header('PAYMENT'));
  const res = await handleMcp(body, { issuedAt: new Date().toISOString(), isPaid, ip: clientIp(c) });
  return res === null ? c.body(null, 202) : c.json(res);
});

/** Railway and most proxies front the app, so the socket address is the proxy, not the caller. */
function clientIp(c) {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return c.req.header('cf-connecting-ip') || c.req.header('x-real-ip') || 'unknown';
}

app.onError((err, c) => {
  if (err instanceof LimitError) {
    if (err.retryAfterSeconds) c.header('Retry-After', String(err.retryAfterSeconds));
    return c.json(
      { error: err.code, message: err.message, retry_after_seconds: err.retryAfterSeconds },
      err.status,
    );
  }
  if (err instanceof ToolError) {
    return c.json({ error: err.code, message: err.message }, err.status);
  }
  console.error('[dial] unhandled', err);
  return c.json({ error: 'INTERNAL', message: 'Unexpected server error' }, 500);
});

async function safeJson(c) {
  try {
    return await c.req.json();
  } catch {
    throw new ToolError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

const report = startupReport();
serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => {
  console.log(`[dial] listening on :${info.port}  mode=${report.mode}  payments=${report.paymentsEnabled}`);
  if (report.missing.length) console.log(`[dial] not configured yet: ${report.missing.join(', ')}`);
  for (const w of report.warnings) console.warn(`[dial] WARNING: ${w}`);
});

export default app;
