// Proof-envelope tests. Run with: npm test
//
// The transcript fixture below is a verbatim capture of the first real Dial call
// (+15551234567, 77s, 2026-07-27). Speech-to-text spells identifiers out letter by
// letter, which is exactly what broke the original self-checks — so the fixture stays
// real rather than idealized.

import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DIAL_SIGNING_KEY ||= 'a'.repeat(64);

const { buildEnvelope, verifyEnvelope } = await import('../src/proof.js');
const { hashValue, canonicalize } = await import('../src/crypto.js');

const TRANSCRIPT = `AI: Hi. This is an automated verification call, and it is being recorded. I have a couple of quick questions to confirm some details. Is now an okay time?
User: Yes.
AI: Great. Thank you. 1st, can you confirm if you are x y z trading b v?
User: Yes.
AI: Thank you. Next, did you issue invoice number 4 4 7 1?
User: Yes.
AI: Thank you. Lastly, can you confirm if your bank account ends in 8 8 9 0?
User: Yes.
AI: Thank you for confirming the details. That concludes the verification. Have a great day. Goodbye.`;

const INPUT = {
  phone: '+15551234567',
  business_name: 'XYZ Trading BV',
  context: 'Confirming supplier details before releasing a payment',
  claims: ['You are XYZ Trading BV', 'You issued invoice 4471', 'Your bank account ends in 8890'],
};

function makeResult(overrides = {}) {
  return {
    live: true,
    call_id: '019fa362-916c-7001-80e7-9fd576f2856e',
    verdict: 'CONFIRMED',
    answered_by: 'human',
    claim_results: INPUT.claims.map((c) => ({ claim: c, result: 'confirmed', quote: 'Yes.' })),
    spoken_reason: '',
    summary: 'All three claims confirmed.',
    ended_reason: 'customer-ended-call',
    started_at: null,
    ended_at: null,
    duration_s: 77,
    transcript: TRANSCRIPT,
    transcript_hash: hashValue(TRANSCRIPT),
    recording_url: 'https://example.invalid/recording.wav',
    recording_hash: hashValue('recording'),
    engine_prompt_hash: '0xabc',
    ...overrides,
  };
}

const build = (o) => buildEnvelope({ input: INPUT, result: makeResult(o), issuedAt: '2026-07-27T11:30:00.000Z' });
const check = (env, name) => env.self_checks.find((c) => c.check === name);

test('a clean call passes every self-check', () => {
  const env = build();
  assert.equal(env.self_checks_passed, env.self_checks_total, JSON.stringify(env.self_checks, null, 2));
});

test('spelled-out identifiers still count as transcript coverage', () => {
  // "x y z trading b v" and "4 4 7 1" must match "XYZ Trading BV" and "invoice 4471".
  assert.equal(check(build(), 'transcript_covers_every_claim').passed, true);
});

test('a transcript missing a claim fails coverage', () => {
  const truncated = TRANSCRIPT.split('AI: Thank you. Lastly')[0];
  const env = build({ transcript: truncated, transcript_hash: hashValue(truncated) });
  assert.equal(check(env, 'transcript_covers_every_claim').passed, false);
});

test('number words in a claim match digits in the transcript', () => {
  // Verbatim from the address-poisoning call (019fa522…854c7d). The claims spell numbers out
  // so text-to-speech reads them naturally; the transcript comes back in digits. That mismatch
  // once failed coverage on a call where every claim was in fact asked and answered.
  const transcript = `AI: Hi. This is an automated verification call. It is being recorded.
User: Yes. It works.
AI: Thank you. 1st, can you confirm if you are x y z trading b v?
User: Yes.
AI: Thank you. 2nd, can you confirm if you issued invoice 4 4 7 1 for 50000 USDT?
User: Yes.
AI: Thank you. 3rd, can you confirm if your receiving address starts with the character 7 a 3 f 9 and ends with c 4 1 d 8?
User: Yes. It does.
AI: Thank you. Lastly, can you confirm if characters 20 to 26 of that address are 8 b 2 e 9 1 f?
User: That doesn't seem correct.`;

  const spokenInput = {
    ...INPUT,
    claims: [
      'You are XYZ Trading BV',
      'You issued invoice four four seven one for fifty thousand USDT',
      'Your receiving address starts with the characters 7a3f9 and ends with c41d8',
      'Characters twenty to twenty-six of that address are 8b2e91f',
    ],
  };
  const result = makeResult({
    transcript,
    transcript_hash: hashValue(transcript),
    verdict: 'PARTIAL',
    claim_results: spokenInput.claims.map((c, i) => ({
      claim: c,
      result: i === 3 ? 'denied' : 'confirmed',
      quote: i === 3 ? "That doesn't seem correct." : 'Yes.',
    })),
  });
  const env = buildEnvelope({ input: spokenInput, result, issuedAt: '2026-07-27T20:00:00.000Z' });
  assert.equal(
    check(env, 'transcript_covers_every_claim').passed,
    true,
    JSON.stringify(env.self_checks, null, 2),
  );
});

test('voicemail does not pass the reached-a-human check', () => {
  assert.equal(check(build({ answered_by: 'voicemail' }), 'call_reached_a_human').passed, false);
});

test('a mismatched transcript hash is caught', () => {
  assert.equal(check(build({ transcript_hash: '0x' + '0'.repeat(64) }), 'transcript_hash_recomputes').passed, false);
});

test('failed self-checks are published, not suppressed', () => {
  const env = build({ answered_by: 'voicemail', recording_hash: null, recording_url: null });
  assert.ok(env.self_checks_passed < env.self_checks_total);
  assert.equal(env.self_checks.length, env.self_checks_total);
});

test('a signed envelope verifies', () => {
  assert.deepEqual(verifyEnvelope(build()), {
    valid: true,
    reason: 'ok',
    recomputed: build().proof.content_hash,
  });
});

test('flipping the verdict breaks the content hash', () => {
  const env = build();
  env.result.verdict = 'DENIED';
  const v = verifyEnvelope(env);
  assert.equal(v.valid, false);
  assert.match(v.reason, /content_hash/);
});

test('forging the signature fails verification', () => {
  const env = build();
  env.proof.signature = '0x' + '11'.repeat(64);
  const v = verifyEnvelope(env);
  assert.equal(v.valid, false);
  assert.match(v.reason, /signature/);
});

test('an unsigned envelope is not valid', () => {
  const env = build();
  env.proof.signature = null;
  assert.equal(verifyEnvelope(env).valid, false);
});

test('the full phone number never appears in the envelope', () => {
  const env = build();
  assert.equal(JSON.stringify(env).includes(INPUT.phone), false);
  assert.equal(env.inputs.phone_hash, hashValue(INPUT.phone));
});

test('canonicalization is key-order independent', () => {
  assert.equal(canonicalize({ b: 1, a: [2, { d: 4, c: 3 }] }), canonicalize({ a: [2, { c: 3, d: 4 }], b: 1 }));
});

test('content hash is stable across runs', () => {
  assert.equal(build().proof.content_hash, build().proof.content_hash);
});
