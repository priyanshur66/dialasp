// The Hono app, runtime-agnostic. src/server.js runs it under Node; api/index.js runs it
// under Vercel. Nothing here may assume a long-lived process.

import { Hono } from 'hono';
import {
  paymentMiddlewareFromHTTPServer,
  x402ResourceServer,
  x402HTTPResourceServer,
} from '@okxweb3/x402-hono';
// Server-side `exact` scheme. The root export of x402-evm is the *client* half and has no
// parsePrice, so it cannot build challenges.
import { ExactEvmScheme } from '@okxweb3/x402-evm/exact/server';

import { createFacilitator, facilitatorStatus } from './facilitator.js';
import { config, isLive, paymentsEnabled, startupReport } from './config.js';
import { VERIFY_BUSINESS, CAPABILITIES } from './tools.js';
import {
  capabilities,
  verifyBusiness,
  beginVerifyBusiness,
  getVerification,
  verifyProof,
  handleMcp,
  ToolError,
} from './handlers.js';
import { LimitError } from './limits.js';
import { landingPage } from './landing.js';
import { serviceDocs, serviceDocsHtml, toolManifest, EXAMPLE_REQUEST, PARAMETERS } from './docs.js';

/**
 * Build the app. `facilitator` is injectable so tests can run the real paywall middleware
 * against a stub facilitator — the paid path must be exercisable without moving money,
 * because the one bug this codebase actually shipped lived exactly there.
 */
export function createApp({ facilitator } = {}) {
  const app = new Hono();

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Dial-Mode', isLive ? 'live' : 'mock');
  });

  // ---- x402 paywall on the paid route only ----
  // Without PAY_TO we cannot name a payee, so the paywall stays off and the route runs free.
  // That keeps local development and the mock pipeline usable before a wallet exists.
  if (paymentsEnabled) {
    const accepts = {
      scheme: 'exact',
      network: config.payment.network,
      payTo: config.payment.payTo,
      maxTimeoutSeconds: config.payment.maxTimeoutSeconds,
      price: {
        asset: config.payment.asset,
        amount: config.payment.priceAtomic,
        extra: { name: config.payment.assetName, version: config.payment.assetVersion },
      },
    };

    // Even the refusal documents itself: a caller who has not paid still learns what the
    // endpoint takes, what it returns, and where the full reference lives.
    const unpaidResponseBody = () => ({
      contentType: 'application/json',
      body: {
        error: 'payment_required',
        message: `${VERIFY_BUSINESS.name} costs ${config.payment.priceAtomic} atomic units of ${config.payment.assetName} on ${config.payment.network}.`,
        documentation: `${config.publicUrl}/v1/docs (GET, free)`,
        example_request: EXAMPLE_REQUEST,
        parameters: PARAMETERS.map((p) => ({ name: p.name, type: p.type, required: p.required })),
        free_alternative: `${config.publicUrl}${CAPABILITIES.path}`,
      },
    });

    const routes = {
      // REST resource: every unpaid request, GET included, answers with the 402 challenge —
      // OKX's payment probe checks exactly that.
      [VERIFY_BUSINESS.path]: {
        accepts,
        resource: `${config.publicUrl}${VERIFY_BUSINESS.path}`,
        description: VERIFY_BUSINESS.description,
        mimeType: 'application/json',
        unpaidResponseBody,
      },
      // MCP endpoint: paid by default, with the handshake exempted below. An MCP client must
      // be able to initialize and discover tools for free, or the listing is not an MCP
      // server at all — only invoking the paid tool costs money.
      'POST /mcp': {
        accepts,
        resource: `${config.publicUrl}/mcp`,
        description: VERIFY_BUSINESS.description,
        mimeType: 'application/json',
        unpaidResponseBody,
      },
    };

    const FREE_MCP_METHODS = new Set(['initialize', 'notifications/initialized', 'ping', 'tools/list']);

    const resourceServer = new x402ResourceServer(facilitator ?? createFacilitator()).register(
      config.payment.network,
      new ExactEvmScheme(),
    );

    const httpServer = new x402HTTPResourceServer(resourceServer, routes).onProtectedRequest(
      async (ctx) => {
        if (ctx.path !== '/mcp') return; // REST route: always continue to payment
        let body;
        try {
          body = await ctx.adapter.getBody();
        } catch {
          return; // unparseable body → payment flow → 402, matching approved services
        }
        const method = body?.method;
        if (FREE_MCP_METHODS.has(method)) return { grantAccess: true };
        if (method === 'tools/call' && body?.params?.name !== VERIFY_BUSINESS.name) {
          // Unknown tools and the free capabilities tool answer as JSON-RPC, not 402.
          return { grantAccess: true };
        }
        return; // tools/call on the paid tool → payment flow
      },
    );

    // Sync at boot so the resource server knows `exact` is supported on our network,
    // which is what lets it build a well-formed 402 challenge.
    app.use(paymentMiddlewareFromHTTPServer(httpServer, undefined, undefined, true));
  }

  // ---- routes ----

  app.get('/', (c) => c.html(landingPage()));

  app.get('/health', (c) => c.json({ ok: true, ...startupReport(), facilitator: facilitatorStatus() }));

  app.on(['GET', 'POST'], CAPABILITIES.path, (c) => c.json(capabilities()));

  // Documentation lives on a free path of its own — an unpaid GET on the paid route must return
  // the 402 challenge, so it can no longer double as the docs page.
  app.get('/v1/docs', (c) => {
    const wantsHtml = (c.req.header('accept') || '').includes('text/html');
    if (wantsHtml) return c.html(serviceDocsHtml());
    // The recognised manifest keys come first, so a checker reading status/tools finds them at
    // the top level; the prose reference rides along underneath for anyone reading by hand.
    return c.json({ ...toolManifest(), ...serviceDocs() });
  });

  app.post(VERIFY_BUSINESS.path, async (c) => {
    const body = await safeJson(c);
    const ctx = { issuedAt: new Date().toISOString(), ip: clientIp(c) };
    // Serverless request timeouts are shorter than a phone call, so hand back a job id
    // instead of holding the connection open and losing a paid-for result.
    if (config.asyncCalls) return c.json(await beginVerifyBusiness(body, ctx), 202);
    return c.json(await verifyBusiness(body, ctx));
  });

  app.get('/v1/calls/:id', async (c) => {
    const out = await getVerification(c.req.param('id'), { issuedAt: new Date().toISOString() });
    return c.json(out, out.status === 'dialing' ? 202 : 200);
  });

  app.post('/v1/verify-proof', async (c) => c.json(verifyProof(await safeJson(c))));

  // MCP is JSON-RPC over POST, but a GET here should still describe the tools rather than 405 —
  // it is the first thing anyone tries when handed an /mcp URL.
  app.get('/mcp', (c) => c.json(toolManifest()));

  app.post('/mcp', async (c) => {
    const body = await safeJson(c);
    // No payment inspection here: the paywall middleware has already verified (or refused)
    // payment before this handler runs. The status handleMcp hands back decides settlement —
    // the middleware only settles on < 400, so a failed paid call never costs the buyer.
    const { rpc, status } = await handleMcp(body, { issuedAt: new Date().toISOString(), ip: clientIp(c) });
    return rpc === null ? c.body(null, status) : c.json(rpc, status);
  });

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

  return app;
}

/** Proxies front the app, so the socket address is the proxy, not the caller. */
function clientIp(c) {
  const fwd = c.req.header('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return c.req.header('cf-connecting-ip') || c.req.header('x-real-ip') || 'unknown';
}

async function safeJson(c) {
  try {
    return await c.req.json();
  } catch {
    throw new ToolError(400, 'INVALID_JSON', 'Request body must be valid JSON');
  }
}

export const app = createApp();
export default app;
