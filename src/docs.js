// Service documentation, served at the registered endpoint itself.
//
// A GET on the endpoint used to 404, so anyone inspecting the listing — a reviewer, or an
// agent author deciding whether to call it — found nothing describing the parameters or the
// response. The listing's own description field caps at 500 characters and cannot carry a
// worked example, so the endpoint has to document itself.

import { config, priceDisplay } from './config.js';
import { VERIFY_BUSINESS, CAPABILITIES } from './tools.js';

export const EXAMPLE_REQUEST = {
  phone: '+14155550123',
  business_name: 'XYZ Trading BV',
  context: 'Confirming supplier payment details before releasing a transfer',
  claims: [
    'You are XYZ Trading BV',
    'You issued invoice 4471 for fifty thousand USDT',
    'Your receiving address starts with the characters 7a3f9 and ends with c41d8',
  ],
};

export const EXAMPLE_RESPONSE = {
  version: 'dial-proof/1',
  tool: 'dial.verify_business',
  issued_at: '2026-07-27T11:05:52.000Z',
  mode: 'live',
  inputs: {
    phone: '*********0123',
    phone_hash: '0x0d497b6a…60d7',
    claims: ['You are XYZ Trading BV', 'You issued invoice 4471 for fifty thousand USDT'],
    business_name: 'XYZ Trading BV',
    context: 'Confirming supplier payment details before releasing a transfer',
  },
  engine: { name: 'dial', version: '0.1.0', model: 'openai/gpt-4o', prompt_hash: '0x6726…', code_hash: '0x05e7…' },
  result: {
    verdict: 'PARTIAL',
    answered_by: 'human',
    claim_results: [
      { claim: 'You are XYZ Trading BV', result: 'confirmed', quote: 'Yes, speaking.' },
      { claim: 'You issued invoice 4471 for fifty thousand USDT', result: 'denied', quote: "No, that isn't ours." },
    ],
    spoken_reason: '',
    summary: 'Identity confirmed; the invoice was denied.',
    duration_s: 79,
    ended_reason: 'customer-ended-call',
  },
  evidence: {
    call_id: '019fa522-a476-7001-9b95-545ef6854c7d',
    transcript_hash: '0x0aed1118…d8ef',
    recording_hash: '0x29482ce0…1ace',
    recording_url: 'https://…/019fa522-mono.wav',
  },
  self_checks: [{ check: 'all_claims_have_a_result', passed: true }],
  self_checks_passed: 6,
  self_checks_total: 6,
  proof: {
    content_hash: '0x8aa1e78e…7a52',
    algorithm: 'secp256k1/sha256',
    signature: '0x3963bf78…',
    signer_public_key: '0x03a291…',
    how_to_verify: 'Remove `proof`, canonicalize the rest (sort keys recursively, JSON-encode), sha256 it, compare to content_hash, then verify the signature over it.',
  },
};

export const PARAMETERS = [
  {
    name: 'phone',
    type: 'string',
    required: true,
    format: 'E.164',
    constraints: 'Must match ^\\+[1-9]\\d{6,14}$. Include the country code.',
    example: '+14155550123',
    description: 'The number Dial will call. Destinations may be restricted by an allowlist; see the free capabilities endpoint for the active policy.',
  },
  {
    name: 'claims',
    type: 'string[]',
    required: true,
    constraints: '1 to 8 items, each 3 to 300 characters.',
    example: ['You are XYZ Trading BV', 'You issued invoice 4471'],
    description: 'Statements to confirm or deny out loud, one per item. Keep each atomic — one fact per claim — because each is answered and scored separately.',
  },
  {
    name: 'business_name',
    type: 'string',
    required: false,
    constraints: 'Up to 200 characters.',
    example: 'XYZ Trading BV',
    description: 'Who you expect to reach. Used to detect a wrong number or an impersonator.',
  },
  {
    name: 'context',
    type: 'string',
    required: false,
    constraints: 'Up to 500 characters.',
    example: 'Confirming supplier payment details before releasing a transfer',
    description: 'Why the call is being made. Spoken to the person as the reason for calling.',
  },
  {
    name: 'language',
    type: 'string',
    required: false,
    constraints: 'BCP-47 tag.',
    example: 'en-US',
    description: 'Language for the call. Defaults to en-US.',
  },
];

export const VERDICTS = {
  CONFIRMED: 'Every claim was confirmed by the person who answered.',
  DENIED: 'The person contradicted one or more claims.',
  PARTIAL: 'A mix — some claims confirmed, at least one denied or unclear.',
  UNREACHABLE: 'Nobody answered, the line was busy, or it went to voicemail.',
  REFUSED: 'A person answered but declined to answer the questions.',
  WRONG_NUMBER: 'The number does not belong to the expected party.',
};

export const ERRORS = [
  { status: 400, code: 'INVALID_PHONE', meaning: 'phone is not valid E.164.' },
  { status: 400, code: 'INVALID_CLAIMS', meaning: 'claims is missing, empty, over 8 items, or an item is the wrong length.' },
  { status: 402, code: 'payment_required', meaning: 'No payment supplied. The x402 challenge is in the PAYMENT-REQUIRED header.' },
  { status: 403, code: 'DESTINATION_NOT_ALLOWED', meaning: 'The destination is outside this deployment’s allowlist.' },
  { status: 403, code: 'DESTINATION_HIGH_RISK', meaning: 'Premium-rate or satellite range, blocked to prevent toll fraud.' },
  { status: 429, code: 'NUMBER_COOLDOWN', meaning: 'That number was called too recently. See retry_after_seconds.' },
  { status: 429, code: 'IP_RATE_LIMIT', meaning: 'Hourly call limit reached for this caller.' },
  { status: 502, code: 'CALL_FAILED', meaning: 'The telephony provider could not place the call.' },
  { status: 504, code: 'CALL_TIMEOUT', meaning: 'The call did not finish inside the time budget.' },
];

/**
 * The manifest shape that OKX's listing review recognises: `status` plus a `tools` array whose
 * entries carry name, description and an inputSchema with a described, exampled property per
 * parameter. Approved A2MCP services on the marketplace serve exactly this on a GET, and a
 * checker looking for tools[].inputSchema.properties[].description finds nothing in a
 * bespoke shape however thorough that shape is.
 */
export function toolManifest() {
  return {
    status: 'ok',
    tools: [
      {
        name: VERIFY_BUSINESS.name,
        description:
          `${serviceDocs().summary} Costs ${priceDisplay()} ${config.payment.assetName} per ` +
          `completed call, settled with x402 on ${config.payment.network}.`,
        inputSchema: VERIFY_BUSINESS.inputSchema,
        outputSchema: OUTPUT_SCHEMA,
        examples: [{ request: EXAMPLE_REQUEST, response: EXAMPLE_RESPONSE }],
      },
    ],
  };
}

export const OUTPUT_SCHEMA = {
  type: 'object',
  title: 'Signed proof envelope',
  description:
    'Everything asserted about the call, plus the material needed to verify it without trusting ' +
    'this service.',
  properties: {
    'result.verdict': {
      type: 'string',
      title: 'Verdict',
      description: 'Overall outcome of the call.',
      enum: Object.keys(VERDICTS),
    },
    'result.answered_by': {
      type: 'string',
      title: 'Answered by',
      description: 'Who or what picked up.',
      enum: ['human', 'voicemail', 'ivr', 'no_answer'],
    },
    'result.claim_results': {
      type: 'array',
      title: 'Per-claim results',
      description:
        'One entry per claim you sent, in the same order: { claim, result, quote }, where result ' +
        'is confirmed, denied, unclear or refused and quote is what the person actually said.',
    },
    'result.duration_s': { type: 'integer', title: 'Duration', description: 'Answered call length in seconds.' },
    'evidence.transcript_hash': { type: 'string', title: 'Transcript hash', description: 'SHA-256 of the full transcript.' },
    'evidence.recording_hash': { type: 'string', title: 'Recording hash', description: 'SHA-256 of the recording URL, or null.' },
    'self_checks': {
      type: 'array',
      title: 'Self-checks',
      description: 'Ground-truth assertions about the call, published whether they pass or fail.',
    },
    'proof.content_hash': { type: 'string', title: 'Content hash', description: 'SHA-256 of the canonicalized envelope minus the proof block.' },
    'proof.signature': { type: 'string', title: 'Signature', description: 'secp256k1 signature over content_hash.' },
  },
};

export function serviceDocs() {
  const url = `${config.publicUrl}${VERIFY_BUSINESS.path}`;
  return {
    service: 'Dial',
    tool: VERIFY_BUSINESS.name,
    title: 'Counterparty Phone Check',
    summary:
      'Places a real outbound phone call to a business, confirms or denies a list of claims out loud with whoever answers, and returns a cryptographically signed proof of what was said.',
    description:
      'Agents can read a chain, call an API and move funds, but cannot ask a human a question. Dial closes that gap. ' +
      'Give it a phone number and up to eight plain-language claims; it calls, identifies itself, discloses that the call ' +
      'is recorded, asks each claim explicitly, and returns a per-claim verdict together with the spoken quote that ' +
      'justifies it. Every response is a proof envelope: it echoes your inputs, hashes the transcript and the recording, ' +
      'publishes ground-truth self-checks whether they pass or fail, and signs a content hash anyone can recompute — so ' +
      'the calling agent can act on the answer without trusting this service.',
    usage: {
      method: 'POST',
      url,
      headers: { 'Content-Type': 'application/json' },
      note:
        'Unpaid requests receive HTTP 402 with an x402 challenge in the PAYMENT-REQUIRED header. Pay it and replay the ' +
        'request with the payment header to receive the result. Calls run 30–90 seconds; on serverless deployments the ' +
        'request returns a job id immediately and the envelope is fetched from the poll_url.',
      curl:
        `curl -X POST ${url} \\\n` +
        `  -H 'Content-Type: application/json' \\\n` +
        `  -d '${JSON.stringify(EXAMPLE_REQUEST)}'`,
    },
    parameters: PARAMETERS,
    example_request: EXAMPLE_REQUEST,
    example_response: EXAMPLE_RESPONSE,
    verdicts: VERDICTS,
    response_fields: {
      'result.verdict': 'Overall outcome. One of the verdicts above.',
      'result.answered_by': 'human | voicemail | ivr | no_answer.',
      'result.claim_results[]': 'One entry per claim you sent, in order: { claim, result, quote }. result is confirmed | denied | unclear | refused.',
      'result.duration_s': 'Length of the answered call in seconds.',
      'evidence.transcript_hash': 'SHA-256 of the full transcript.',
      'evidence.recording_hash': 'SHA-256 of the recording URL. Null when no recording exists.',
      'self_checks[]': 'Ground-truth assertions about the call, published whether they pass or fail.',
      'proof.content_hash': 'SHA-256 of the canonicalized envelope minus the proof block.',
      'proof.signature': 'secp256k1 signature over content_hash, verifiable with signer_public_key.',
    },
    verification: {
      steps: [
        'Remove the `proof` field from the envelope.',
        'Canonicalize the remainder: sort every object key recursively, then JSON-encode with no whitespace.',
        'SHA-256 that string. It must equal proof.content_hash.',
        'Verify proof.signature over proof.content_hash using proof.signer_public_key (secp256k1).',
      ],
      hosted_endpoint: `${config.publicUrl}/v1/verify-proof`,
      note: 'POST any envelope to the hosted endpoint to have it checked, or run the four steps yourself and trust nothing.',
    },
    pricing: {
      amount: priceDisplay(),
      amount_atomic: config.payment.priceAtomic,
      asset: config.payment.assetName,
      asset_address: config.payment.asset,
      decimals: config.payment.decimals,
      network: config.payment.network,
      protocol: 'x402',
      model: 'Charged per completed call, not per minute.',
    },
    errors: ERRORS,
    related_endpoints: {
      documentation: `${config.publicUrl}/v1/docs (free — this reference as HTML or JSON)`,
      capabilities: `${config.publicUrl}${CAPABILITIES.path} (free, no payment required)`,
      verify_proof: `${config.publicUrl}/v1/verify-proof (free)`,
      retrieve_call: `${config.publicUrl}/v1/calls/{call_id} (free, re-fetch an envelope)`,
      mcp: `${config.publicUrl}/mcp (JSON-RPC 2.0: initialize, tools/list, tools/call)`,
    },
  };
}

/** Readable HTML for a person who opens the endpoint in a browser. */
export function serviceDocsHtml() {
  const d = serviceDocs();
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = d.parameters
    .map(
      (p) => `<tr><td><code>${esc(p.name)}</code></td><td><code>${esc(p.type)}</code></td>
      <td>${p.required ? '<b>required</b>' : 'optional'}</td>
      <td>${esc(p.constraints)}<br><span class="d">${esc(p.description)}</span></td></tr>`,
    )
    .join('');
  const errs = d.errors
    .map((e) => `<tr><td>${e.status}</td><td><code>${esc(e.code)}</code></td><td>${esc(e.meaning)}</td></tr>`)
    .join('');
  const verdicts = Object.entries(d.verdicts)
    .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(v)}</td></tr>`)
    .join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.title)} — API reference</title>
<style>
 body{margin:0;background:#070B12;color:#EAF0F8;font:15px/1.65 ui-sans-serif,system-ui,-apple-system,sans-serif}
 .w{max-width:900px;margin:0 auto;padding:40px 22px 70px}
 h1{font-size:30px;letter-spacing:-.02em;margin:0 0 6px}
 h2{font-size:13px;letter-spacing:.13em;text-transform:uppercase;color:#5E6E88;margin:38px 0 12px}
 p{color:#94A5BE} .d{color:#5E6E88;font-size:13px}
 code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;color:#3DDC97}
 pre{background:#0D1523;border:1px solid #1C2942;border-radius:10px;padding:15px;overflow-x:auto;font-size:12.5px;color:#EAF0F8}
 table{width:100%;border-collapse:collapse;margin:0;display:block;overflow-x:auto}
 th,td{text-align:left;padding:9px 12px;border-bottom:1px solid #1C2942;vertical-align:top;font-size:14px}
 th{color:#5E6E88;font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;font-weight:600}
 a{color:#21B0F0}
 .tag{display:inline-block;padding:3px 9px;border:1px solid #243350;border-radius:999px;font-size:12px;color:#94A5BE;margin-right:6px}
</style></head><body><div class="w">
<h1>${esc(d.title)}</h1>
<p><span class="tag">POST ${esc(VERIFY_BUSINESS.path)}</span><span class="tag">A2MCP</span>
<span class="tag">${esc(d.pricing.amount)} ${esc(d.pricing.asset)} per call</span>
<span class="tag">x402 · ${esc(d.pricing.network)}</span></p>
<p>${esc(d.description)}</p>

<h2>Request</h2>
<pre>${esc(d.usage.curl)}</pre>
<p class="d">${esc(d.usage.note)}</p>

<h2>Parameters</h2>
<table><thead><tr><th>Name</th><th>Type</th><th></th><th>Constraints</th></tr></thead><tbody>${rows}</tbody></table>

<h2>Example response</h2>
<pre>${esc(JSON.stringify(d.example_response, null, 2))}</pre>

<h2>Verdicts</h2>
<table><tbody>${verdicts}</tbody></table>

<h2>Verifying the proof</h2>
<ol>${d.verification.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<p class="d">Or POST the envelope to <a href="/v1/verify-proof">/v1/verify-proof</a>.</p>

<h2>Errors</h2>
<table><thead><tr><th>Status</th><th>Code</th><th>Meaning</th></tr></thead><tbody>${errs}</tbody></table>

<h2>Related endpoints</h2>
<table><tbody>${Object.entries(d.related_endpoints)
    .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(v)}</td></tr>`)
    .join('')}</tbody></table>

<p style="margin-top:34px" class="d">Machine-readable: <a href="/v1/docs">this page as JSON</a>
(send <code>Accept: application/json</code>) · <a href="/v1/capabilities">capabilities</a> · <a href="/">overview</a></p>
</div></body></html>`;
}
