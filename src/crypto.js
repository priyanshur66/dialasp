// Crypto primitives for Dial's proof envelope.
// @noble/secp256k1 v3 needs its hash functions wired up explicitly.

import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import * as secp from '@noble/secp256k1';

secp.hashes.sha256 = sha256;
secp.hashes.hmacSha256 = (key, ...msgs) => hmac(sha256, key, secp.etc.concatBytes(...msgs));

/** Deterministic JSON: object keys sorted recursively, so hashes are recomputable by anyone. */
export function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
}

export function sha256Hex(input) {
  const bytes = typeof input === 'string' ? utf8ToBytes(input) : input;
  return `0x${bytesToHex(sha256(bytes))}`;
}

/** Hash of a JS value via its canonical form. Same value in, same hash out, on any machine. */
export function hashValue(value) {
  return sha256Hex(canonicalize(value));
}

export function generateSigningKey() {
  return bytesToHex(secp.utils.randomSecretKey());
}

export function publicKeyFor(privHex) {
  return `0x${bytesToHex(secp.getPublicKey(hexToBytes(stripHex(privHex)), true))}`;
}

/** Sign a 0x-prefixed hash. Returns a 0x-prefixed 64-byte compact signature. */
export function signHash(hashHex, privHex) {
  const digest = hexToBytes(stripHex(hashHex));
  return `0x${bytesToHex(secp.sign(digest, hexToBytes(stripHex(privHex))))}`;
}

/** Verify an envelope signature. This is what a counterparty runs to check our work. */
export function verifyHash(hashHex, sigHex, pubHex) {
  try {
    return secp.verify(
      hexToBytes(stripHex(sigHex)),
      hexToBytes(stripHex(hashHex)),
      hexToBytes(stripHex(pubHex)),
    );
  } catch {
    return false;
  }
}

function stripHex(s) {
  return s.startsWith('0x') ? s.slice(2) : s;
}
