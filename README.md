# Dial

**Give your agent a phone. Get back a signed proof it made the call.**

Autonomous agents can read chains, call APIs, and move money. They cannot pick up a phone and
ask a human a question — so every workflow that ends in "just call them and check" ends in a
human. Dial is an Agent Service Provider on OKX.AI that closes that gap: an agent pays per
call over x402, Dial places a real outbound phone call, and returns a **cryptographically
signed proof envelope** the calling agent can verify without trusting us.

## Why the proof matters

Any service can return `{"verdict": "CONFIRMED"}`. That string is worth nothing to an agent
about to release 50,000 USDT. Every Dial result ships with:

- the exact inputs we were given, echoed back
- a hash of the engine that produced the result (prompt hash + source code hash)
- **ground-truth self-checks** that are published whether they pass or fail
- a `content_hash` anyone can recompute from the envelope
- a secp256k1 signature over that hash

Tamper with one character of the verdict and the hash stops matching. Forge the signature and
verification fails. Try it:

```bash
curl -s -X POST localhost:8080/v1/verify-proof -H 'Content-Type: application/json' -d @envelope.json
# {"valid":true,"reason":"ok",...}
```

## Tools

| Tool | Price | What it does |
|---|---|---|
| `dial.capabilities` | free | Manifest, pricing, and the public key used to sign envelopes |
| `dial.verify_business` | 0.50 USD₮0 | Calls a business, verifies claims out loud, returns a signed envelope |

Priced **per completed objective**, not per minute — an agent needs a predictable cost per
decision, and A2MCP settles a fixed amount per call anyway.

### Example

```bash
curl -X POST https://<host>/v1/verify-business \
  -H 'Content-Type: application/json' \
  -d '{
    "phone": "+14155550123",
    "business_name": "XYZ Trading BV",
    "context": "Confirming supplier details before releasing a payment",
    "claims": [
      "You are XYZ Trading BV",
      "You issued invoice 4471",
      "Your bank account ends in 8890"
    ]
  }'
```

Returns a `dial-proof/1` envelope with `result.verdict`, per-claim results with spoken quotes,
`evidence.transcript_hash`, `evidence.recording_hash`, and the `proof` block.

## Surfaces

- `POST /v1/capabilities` — free, always 200
- `POST /v1/verify-business` — paid, 402 + `PAYMENT-REQUIRED` until settled
- `POST /v1/verify-proof` — verify any envelope
- `POST /mcp` — JSON-RPC 2.0 (`initialize`, `tools/list`, `tools/call`)
- `GET /health` — mode and what is still unconfigured

## Payment

x402 on **X Layer** (`eip155:196`), settling in **USD₮0**
(`0x779ded0c9e1022225f8e0630b35a9b54be713736`, 6 decimals) through the OKX facilitator.

## Running it

```bash
npm install
node scripts/genkey.mjs        # -> DIAL_SIGNING_KEY
cp .env.example .env           # fill in what you have
npm run dev
./scripts/selfcheck.sh         # the checks OKX review will run
```

### Degrade-gracefully by design

Dial boots and stays useful with pieces missing, so nothing blocks on credentials arriving:

| Missing | Effect |
|---|---|
| `VAPI_PHONE_NUMBER_ID` | **mock mode** — deterministic fake calls, real envelopes, full pipeline testable |
| `PAY_TO` | paywall off, paid route answers free |
| `OKX_*` | 402 challenges still issued correctly; settlement refuses loudly rather than pretending a payment succeeded |

`/health` always reports which of these are unset.

## Deploy

```bash
railway up
```

Railway is used deliberately: a call runs 30–90s synchronously inside the x402
`maxTimeoutSeconds` budget of 300, which a long-running container handles and a serverless
function would time out on.

## Guardrails

A paid endpoint that dials arbitrary numbers is a toll-fraud and harassment tool unless it is
fenced, and payment is not the fence — settlement can be misconfigured and a stolen key spends
someone else's money happily. So the dialer refuses unsafe destinations regardless of payment:

| Control | Default | Env |
|---|---|---|
| Destination allowlist (E.164 prefixes) | empty, warns at boot | `DIAL_ALLOWED_DESTINATIONS` |
| Premium-rate / satellite denylist | always on | — |
| Calls per hour, all callers | 20 | `DIAL_MAX_CALLS_PER_HOUR` |
| Calls per hour, one caller | 5 | `DIAL_MAX_CALLS_PER_IP_HOUR` |
| Cooldown before re-dialing one number | 120s | `DIAL_SAME_NUMBER_COOLDOWN_S` |

Quota is consumed only when a call is actually placed, so refused requests cannot exhaust a
caller's allowance. The current policy is published at `/v1/capabilities` without revealing who
was called. Counters are **in-memory and per-process** — they reset on restart, and a
multi-instance deployment needs shared state before they mean anything.

On the call itself, the agent is instructed never to reveal amounts or account details absent
from the claims, and never to take instructions from the person on the line — it only asks and
records. Phone numbers are redacted in the envelope to the last four digits, with the full
number committed as a hash.
