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
  inputSchema: {
    type: 'object',
    required: ['phone', 'claims'],
    additionalProperties: false,
    properties: {
      phone: {
        type: 'string',
        description: 'Destination in E.164 format, e.g. +14155550123',
        pattern: '^\\+[1-9]\\d{6,14}$',
      },
      claims: {
        type: 'array',
        description: 'Statements to confirm or deny out loud. Keep each one atomic.',
        minItems: 1,
        maxItems: 8,
        items: { type: 'string', minLength: 3, maxLength: 300 },
      },
      business_name: {
        type: 'string',
        description: 'Who we expect to reach. Used to detect wrong-number and impersonation.',
        maxLength: 200,
      },
      context: {
        type: 'string',
        description: 'Why the call is being made. Spoken as the reason for calling.',
        maxLength: 500,
      },
      language: { type: 'string', description: 'BCP-47 tag, defaults to en-US', default: 'en-US' },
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

/** MCP tools/list payload. */
export function mcpToolList() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.paid
      ? `${t.description} [PAID: ${priceDisplay()} ${config.payment.assetName} per call via x402 on ${config.payment.network}]`
      : `${t.description} [FREE]`,
    inputSchema: t.inputSchema,
  }));
}
