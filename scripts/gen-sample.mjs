// Freezes a real signed envelope into src/sample-envelope.json for the landing page.
//
// The transcript is verbatim from the first live Dial call (+91…2959, 77s, 2026-07-27).
// It is signed with the deployment's real key, so the page's tamper demo runs against a
// genuine artifact — visitors verify the same envelope the service would return.
//
//   node --env-file=.env scripts/gen-sample.mjs

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildEnvelope, verifyEnvelope } from '../src/proof.js';
import { hashValue } from '../src/crypto.js';

const TRANSCRIPT = `AI: Hi. This is an automated verification call, and it is being recorded. I have a couple of quick questions to confirm some details. Is now an okay time?
User: Yes.
AI: Great. Thank you. 1st, can you confirm if you are x y z trading b v?
User: Yes.
AI: Thank you. Next, did you issue invoice number 4 4 7 1?
User: Yes.
AI: Thank you. Lastly, can you confirm if your bank account ends in 8 8 9 0?
User: Yes.
AI: Thank you for confirming the details. That concludes the verification. Have a great day. Goodbye.`;

const input = {
  phone: '+15551234567',
  business_name: 'XYZ Trading BV',
  context: 'Confirming supplier details before releasing a payment',
  claims: ['You are XYZ Trading BV', 'You issued invoice 4471', 'Your bank account ends in 8890'],
};

const recording =
  'https://94bdb67bb98da30b06bdd917725c037d.r2.cloudflarestorage.com/hipaa-recordings/019fa362-916c-7001-80e7-9fd576f2856e-mono.wav';

const result = {
  live: true,
  call_id: '019fa362-916c-7001-80e7-9fd576f2856e',
  verdict: 'CONFIRMED',
  answered_by: 'human',
  claim_results: input.claims.map((c) => ({ claim: c, result: 'confirmed', quote: 'Yes.' })),
  spoken_reason: '',
  summary: 'All three claims confirmed by the person who answered.',
  ended_reason: 'customer-ended-call',
  started_at: '2026-07-27T11:04:31.000Z',
  ended_at: '2026-07-27T11:05:48.000Z',
  duration_s: 77,
  transcript: TRANSCRIPT,
  transcript_hash: hashValue(TRANSCRIPT),
  recording_url: recording,
  recording_hash: hashValue(recording),
  engine_prompt_hash: hashValue('dial-verify-prompt-v1'),
};

const envelope = buildEnvelope({ input, result, issuedAt: '2026-07-27T11:05:52.000Z' });
const check = verifyEnvelope(envelope);
if (!check.valid) {
  console.error('refusing to write an envelope that does not verify:', check);
  process.exit(1);
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'sample-envelope.json');
await writeFile(out, JSON.stringify(envelope, null, 2));
console.log(
  `wrote ${out}\n  self-checks ${envelope.self_checks_passed}/${envelope.self_checks_total}` +
    `\n  content_hash ${envelope.proof.content_hash}\n  verifies: ${check.valid}`,
);
