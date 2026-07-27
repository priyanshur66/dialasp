// Node entry point. Long-lived process, so calls run synchronously unless DIAL_ASYNC is set.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { serve } from '@hono/node-server';

import { config, startupReport } from './config.js';
import { initEngineCodeHash } from './proof.js';
import app from './app.js';

const here = dirname(fileURLToPath(import.meta.url));

// Best-effort: re-derive the engine code hash from the source actually running, so a stale
// committed hash gets caught in development. Bundlers rewrite or drop the original files
// (Vercel emits .mjs), and that must not take the service down — the committed hash from
// scripts/gen-codehash.mjs is the fallback and is what ships in the envelope there.
try {
  await initEngineCodeHash((f, enc) => readFile(join(here, f), enc), [
    'proof.js',
    'vapi.js',
    'handlers.js',
    'tools.js',
  ]);
} catch {
  console.log('[dial] source not readable at runtime; using the code hash baked in at build time');
}

const report = startupReport();
serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => {
  console.log(
    `[dial] listening on :${info.port}  mode=${report.mode}  payments=${report.paymentsEnabled}  async=${report.asyncCalls}`,
  );
  if (report.missing.length) console.log(`[dial] not configured yet: ${report.missing.join(', ')}`);
  for (const w of report.warnings) console.warn(`[dial] WARNING: ${w}`);
});

export default app;
