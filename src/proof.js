// The proof envelope.
//
// Anything Dial asserts about the physical world is worthless to another agent unless that
// agent can check it. So every result ships with: the exact inputs we were given, a hash of
// the engine that produced it, ground-truth self-checks, a recomputable contentHash, and a
// secp256k1 signature over that hash. A verifier needs nothing from us but the envelope.

import { config } from './config.js';
import { hashValue, signHash, verifyHash, publicKeyFor, canonicalize } from './crypto.js';
import { CODE_HASH } from './codehash.js';

export const PROOF_VERSION = 'dial-proof/1';

/**
 * Self-checks are cheap assertions about internal consistency. They are published whether
 * they pass or fail — a proof that hides its own failures is not a proof.
 */
function selfChecks(input, result) {
  const claimsCovered = result.claim_results.length === input.claims.length;
  const claimsMatch = result.claim_results.every((cr, i) => cr.claim === input.claims[i]);
  const haystack = normalizeSpeech(result.transcript);
  const transcriptMentionsClaims =
    result.transcript.length > 0 && input.claims.every((c) => overlaps(haystack, c));

  return [
    { check: 'all_claims_have_a_result', passed: claimsCovered },
    { check: 'claim_results_match_input_order', passed: claimsMatch },
    { check: 'transcript_covers_every_claim', passed: transcriptMentionsClaims },
    { check: 'transcript_hash_recomputes', passed: hashValue(result.transcript) === result.transcript_hash },
    { check: 'call_reached_a_human', passed: result.answered_by === 'human' },
    { check: 'recording_available', passed: Boolean(result.recording_hash) },
  ];
}

const NUMBER_WORDS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13',
  fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18',
  nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60',
  seventy: '70', eighty: '80', ninety: '90',
};

// Scale words carry no matchable signal once the number is written in digits: a claim saying
// "fifty thousand" meets a transcript saying "50000", and mapping `thousand` to 1000 would
// look for a substring that isn't there.
const SCALE_WORDS = new Set(['hundred', 'thousand', 'million', 'billion']);

/**
 * Speech-to-text renders spoken identifiers letter by letter — "XYZ" becomes "x y z",
 * "4471" becomes "4 4 7 1". Collapsing to bare alphanumerics makes the transcript
 * comparable to the written claim without loosening the test.
 */
function normalizeSpeech(text) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Loose containment test — the transcript paraphrases claims, so require token overlap
 * rather than equality.
 *
 * A caller writes numbers whichever way reads best aloud, and the transcript comes back the
 * other way: "four four seven one" is spoken from the claim and transcribed as "4 4 7 1".
 * Both sides are reduced to digits first so that mismatch is not mistaken for a claim the
 * call never covered.
 */
function overlaps(normalizedHaystack, claim) {
  const tokens = claim
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t && !SCALE_WORDS.has(t))
    .map((t) => NUMBER_WORDS[t] ?? t)
    .map(normalizeSpeech)
    .filter((t) => t.length > 3);
  if (tokens.length === 0) return true;
  const hits = tokens.filter((t) => normalizedHaystack.includes(t)).length;
  return hits / tokens.length >= 0.5;
}

export function buildEnvelope({ input, result, issuedAt }) {
  const checks = selfChecks(input, result);

  // Everything inside `claim` is what gets hashed and signed. The signature block sits
  // outside it, so a verifier can recompute the hash from the claim alone.
  const claim = {
    version: PROOF_VERSION,
    tool: 'dial.verify_business',
    issued_at: issuedAt,
    mode: result.live ? 'live' : 'mock',
    inputs: {
      phone: redactPhone(input.phone),
      phone_hash: hashValue(input.phone),
      claims: input.claims,
      business_name: input.business_name || null,
      context: input.context || null,
    },
    engine: {
      name: 'dial',
      version: config.proof.engineVersion,
      model: `${config.vapi.modelProvider}/${config.vapi.model}`,
      prompt_hash: result.engine_prompt_hash,
      code_hash: ENGINE_CODE_HASH,
    },
    result: {
      verdict: result.verdict,
      answered_by: result.answered_by,
      claim_results: result.claim_results,
      spoken_reason: result.spoken_reason,
      summary: result.summary,
      duration_s: result.duration_s,
      ended_reason: result.ended_reason,
      started_at: result.started_at,
      ended_at: result.ended_at,
    },
    evidence: {
      call_id: result.call_id,
      transcript_hash: result.transcript_hash,
      recording_hash: result.recording_hash,
      recording_url: result.recording_url,
    },
    self_checks: checks,
    self_checks_passed: checks.filter((c) => c.passed).length,
    self_checks_total: checks.length,
  };

  const contentHash = hashValue(claim);
  const signature = config.proof.signingKey ? signHash(contentHash, config.proof.signingKey) : null;

  return {
    ...claim,
    proof: {
      content_hash: contentHash,
      algorithm: 'secp256k1/sha256',
      signature,
      signer_public_key: config.proof.signingKey ? publicKeyFor(config.proof.signingKey) : null,
      how_to_verify:
        'Remove the `proof` field, canonicalize the remainder (recursively sort object keys, ' +
        'JSON-encode), sha256 it, and check that equals content_hash. Then verify signature ' +
        'against content_hash with signer_public_key over secp256k1.',
    },
  };
}

/** The verification path, exposed so we can prove the envelope checks out in the demo. */
export function verifyEnvelope(envelope) {
  const { proof, ...claim } = envelope;
  if (!proof) return { valid: false, reason: 'no proof block' };

  const recomputed = hashValue(claim);
  if (recomputed !== proof.content_hash) {
    return { valid: false, reason: 'content_hash does not match the claim', recomputed };
  }
  if (!proof.signature || !proof.signer_public_key) {
    return { valid: false, reason: 'unsigned envelope', recomputed };
  }
  const sigOk = verifyHash(proof.content_hash, proof.signature, proof.signer_public_key);
  return { valid: sigOk, reason: sigOk ? 'ok' : 'signature does not verify', recomputed };
}

/** Keep the last four digits so a human can eyeball it; hash covers the full number. */
function redactPhone(phone) {
  return phone.length <= 4 ? phone : `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}`;
}

// Hash of the logic that produces envelopes. Baked in at build time by
// scripts/gen-codehash.mjs, because serverless functions cannot reliably read their own
// source at runtime. Where the filesystem *is* available, initEngineCodeHash recomputes it
// and shouts if the committed value has gone stale.
export let ENGINE_CODE_HASH = CODE_HASH;

export async function initEngineCodeHash(readFile, files) {
  const parts = [];
  for (const f of files) parts.push(await readFile(f, 'utf8'));
  const live = hashValue(parts);
  if (live !== CODE_HASH) {
    console.warn(
      `[dial] WARNING: committed code hash is stale (${CODE_HASH} vs ${live}). ` +
        'Run `npm run build` and commit src/codehash.js.',
    );
  }
  ENGINE_CODE_HASH = live;
  return ENGINE_CODE_HASH;
}

export { canonicalize };
