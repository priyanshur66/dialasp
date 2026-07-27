// Generates the secp256k1 keypair Dial uses to sign proof envelopes.
// This key is NOT a wallet — it signs attestations only and never holds funds.
//   node scripts/genkey.mjs

import { generateSigningKey, publicKeyFor } from '../src/crypto.js';

const priv = generateSigningKey();
console.log('DIAL_SIGNING_KEY=%s', priv);
console.log('# public key (safe to publish): %s', publicKeyFor(priv));
