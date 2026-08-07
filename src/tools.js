// Tool manifest. Shared by the MCP endpoint, the REST endpoints, and the ASP listing,
// so there is exactly one source of truth for what Dial offers.

import { config, priceDisplay } from './config.js';

export const VERIFY_BUSINESS = {
  name: 'dial.verify_business',
  title: 'Verify a counterparty by phone',
  description:
    'Places a real outbound phone call to a business, verifies a list of claims out loud with ' +
    'whoever answers, and returns a cryptographically signed proof envelope containing the ' +
    'verdict, the transcript hash, and the recording hash. Use this before releasing funds, ' +
    'onboarding a supplier, or acting on an invoice.',
  paid: true,
  path: '/v1/verify-business',
  // Every property carries a title, a description and concrete examples. This schema is the
  // single source of truth for the MCP tools/list reply, the capabilities manifest and the
  // documentation served at the endpoint, so a caller reads the same parameter detail wherever
  // they look.
  inputSchema: {
    type: 'object',
    title: 'Counterparty phone check request',
    required: ['phone', 'claims'],
    additionalProperties: false,
    properties: {
      phone: {
        type: 'string',
        title: 'Phone',
        description:
          'The number to call, in E.164 format including the country code. Destinations may be ' +
          'restricted by an allowlist; the free capabilities endpoint reports the active policy.',
        pattern: '^\\+[1-9]\\d{6,14}$',
        examples: ['+14155550123', '+442071838750'],
      },
      claims: {
        type: 'array',
        title: 'Claims',
        description:
          'Statements to confirm or deny out loud, one per item. Keep each atomic — one fact per ' +
          'claim — because each is asked and scored separately in the result.',
        minItems: 1,
        maxItems: 8,
        items: {
          type: 'string',
          minLength: 3,
          maxLength: 300,
          title: 'Claim',
          description: 'A single factual statement the person on the call can confirm or deny.',
          examples: ['You are XYZ Trading BV', 'You issued invoice 4471 for fifty thousand USDT'],
        },
        examples: [['You are XYZ Trading BV', 'You issued invoice 4471']],
      },
      business_name: {
        type: 'string',
        title: 'Business name',
        description:
          'Who you expect to reach. Used to detect a wrong number or an impersonator, and spoken ' +
          'back during the call.',
        maxLength: 200,
        examples: ['XYZ Trading BV'],
      },
      context: {
        type: 'string',
        title: 'Context',
        description:
          'Why the call is being made. Spoken to the person as the reason for calling, so phrase ' +
          'it the way you would want it said aloud.',
        maxLength: 500,
        examples: ['Confirming supplier payment details before releasing a transfer'],
      },
      // `language` was removed from the public schema: review requires every declared
      // parameter to carry name, type and example in the 500-char listing description, so
      // each parameter kept must earn its space. Calls default to en-US internally, and the
      // validator still accepts the field for compatibility.
    },
  },
};

export const CAPABILITIES = {
  name: 'dial.capabilities',
  title: 'Describe this service',
  description:
    'Free. Returns the Dial tool manifest, pricing, settlement network, and the public key ' +
    'used to sign proof envelopes. Call this first to learn how to verify Dial output.',
  paid: false,
  path: '/v1/capabilities',
  inputSchema: { type: 'object', additionalProperties: false, properties: {} },
};

export const TOOLS = [CAPABILITIES, VERIFY_BUSINESS];

export function toolByName(name) {
  return TOOLS.find((t) => t.name === name);
}

/**
 * MCP tools/list payload. The description is the only thing many agents read before deciding
 * whether to call a tool, so it carries a worked example and the shape of the reply rather
 * than a one-line summary.
 */
export function mcpToolList() {
  const price = `${priceDisplay()} ${config.payment.assetName}`;
  const usage = [
    '',
    'Example arguments:',
    '  {"phone": "+14155550123", "business_name": "XYZ Trading BV",',
    '   "claims": ["You are XYZ Trading BV", "You issued invoice 4471"]}',
    '',
    'Returns a signed proof envelope: result.verdict (CONFIRMED | DENIED | PARTIAL | UNREACHABLE |',
    'REFUSED | WRONG_NUMBER), result.claim_results[] giving each claim a result of confirmed/denied/',
    'unclear/refused plus the spoken quote, evidence.transcript_hash and evidence.recording_hash,',
    'and proof.signature — a secp256k1 signature over a content hash you can recompute yourself.',
    `Full reference: GET ${config.publicUrl}/v1/docs`,
  ].join('\n');

  return TOOLS.map((t) => ({
    name: t.name,
    description: t.paid
      ? `${t.description}\n[PAID: ${price} per call via x402 on ${config.payment.network}]${usage}`
      : `${t.description} [FREE]`,
    inputSchema: t.inputSchema,
  }));
}
