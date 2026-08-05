// Central config. Everything that differs between local, mock, and production lives here.

const env = process.env;

function required(name, fallback) {
  const v = env[name];
  if (v) return v;
  if (fallback !== undefined) return fallback;
  return null;
}

export const config = {
  port: Number(env.PORT || 8080),
  publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 8080}`).replace(/\/$/, ''),

  // Vapi. Without a phone number id we cannot place calls, so we fall back to mock mode
  // rather than failing at boot — the whole pipeline stays testable.
  vapi: {
    apiKey: required('VAPI_API_KEY'),
    phoneNumberId: required('VAPI_PHONE_NUMBER_ID'),
    baseUrl: env.VAPI_BASE_URL || 'https://api.vapi.ai',
    maxDurationSeconds: Number(env.VAPI_MAX_DURATION_SECONDS || 180),
    pollIntervalMs: Number(env.VAPI_POLL_INTERVAL_MS || 3000),
    // Stay comfortably inside the x402 maxTimeoutSeconds budget.
    pollDeadlineMs: Number(env.VAPI_POLL_DEADLINE_MS || 240000),
    // Vapi's own voice set (Elliot, Paige, Kylie...) is legacy and rejected at create time.
    // `cedar` and `marin` pass validation but fail at runtime with
    // pipeline-error-openai-voice-failed: they are realtime-API voices, and this assistant
    // runs a separate TTS stage. Standard TTS voices only.
    voiceProvider: env.VAPI_VOICE_PROVIDER || 'openai',
    voiceId: env.VAPI_VOICE_ID || 'alloy',
    modelProvider: env.VAPI_MODEL_PROVIDER || 'openai',
    model: env.VAPI_MODEL || 'gpt-4o',
  },

  // x402 / X Layer settlement.
  payment: {
    network: env.X402_NETWORK || 'eip155:196',
    asset: env.X402_ASSET || '0x779ded0c9e1022225f8e0630b35a9b54be713736',
    assetName: env.X402_ASSET_NAME || 'USD₮0',
    assetVersion: env.X402_ASSET_VERSION || '1',
    decimals: Number(env.X402_ASSET_DECIMALS || 6),
    payTo: required('PAY_TO'),
    priceAtomic: env.DIAL_PRICE_ATOMIC || '100000', // 0.10 USD₮0 at 6 decimals
    maxTimeoutSeconds: Number(env.X402_MAX_TIMEOUT_SECONDS || 300),
  },

  // OKX hosted facilitator. Only needed to *settle* payments; the 402 challenge
  // is generated locally, so review can pass before these exist.
  facilitator: {
    apiKey: required('OKX_API_KEY'),
    secretKey: required('OKX_SECRET_KEY'),
    passphrase: required('OKX_PASSPHRASE'),
    syncSettle: env.OKX_SYNC_SETTLE !== 'false',
  },

  proof: {
    signingKey: required('DIAL_SIGNING_KEY'),
    engineVersion: env.DIAL_ENGINE_VERSION || '0.1.0',
  },

  // A phone call outlives a serverless request. Where the platform kills the request before
  // the call ends, start the call and hand back a job id to poll instead of timing out and
  // losing a result the caller already paid for. An explicit DIAL_ASYNC always wins —
  // previously `|| VERCEL` made false unsettable exactly where it mattered.
  asyncCalls: env.DIAL_ASYNC ? env.DIAL_ASYNC === 'true' : Boolean(env.VERCEL),

  // Abuse control. Defaults are deliberately tight — an open dialer is a liability, and a
  // hackathon demo needs to reach exactly two numbers, not the global phone network.
  limits: {
    allowedDestinations: (env.DIAL_ALLOWED_DESTINATIONS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    maxCallsPerHour: Number(env.DIAL_MAX_CALLS_PER_HOUR || 20),
    maxCallsPerIpHour: Number(env.DIAL_MAX_CALLS_PER_IP_HOUR || 5),
    sameNumberCooldownMs: Number(env.DIAL_SAME_NUMBER_COOLDOWN_S || 120) * 1000,
  },
};

/** Live mode needs a Vapi key AND a number to dial from. Otherwise we run deterministic mocks. */
export const isLive = Boolean(config.vapi.apiKey && config.vapi.phoneNumberId);

/** Payments can only be enforced once we know where the money goes. */
export const paymentsEnabled = Boolean(config.payment.payTo);

/** Settlement requires the facilitator triple. */
export const settlementEnabled = Boolean(
  config.facilitator.apiKey && config.facilitator.secretKey && config.facilitator.passphrase,
);

export function priceDisplay() {
  const atomic = BigInt(config.payment.priceAtomic);
  const scale = BigInt(10) ** BigInt(config.payment.decimals);
  const whole = atomic / scale;
  const frac = (atomic % scale).toString().padStart(config.payment.decimals, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export function startupReport() {
  return {
    mode: isLive ? 'live' : 'mock',
    paymentsEnabled,
    settlementEnabled,
    publicUrl: config.publicUrl,
    network: config.payment.network,
    price: `${priceDisplay()} ${config.payment.assetName}`,
    missing: [
      !config.vapi.apiKey && 'VAPI_API_KEY',
      !config.vapi.phoneNumberId && 'VAPI_PHONE_NUMBER_ID',
      !config.payment.payTo && 'PAY_TO',
      !config.proof.signingKey && 'DIAL_SIGNING_KEY',
      !settlementEnabled && 'OKX_API_KEY/OKX_SECRET_KEY/OKX_PASSPHRASE',
    ].filter(Boolean),
    asyncCalls: config.asyncCalls,
    warnings: [
      config.asyncCalls &&
        'Rate limits and the same-number cooldown are in-memory. On serverless they do not ' +
          'survive between invocations — the destination allowlist is the only fence that ' +
          'holds. Keep DIAL_ALLOWED_DESTINATIONS tight here.',
      isLive &&
        config.limits.allowedDestinations.length === 0 &&
        'DIAL_ALLOWED_DESTINATIONS is empty: this instance will dial any number that is not ' +
          'on the high-risk denylist. Set an allowlist before exposing it publicly.',
    ].filter(Boolean),
  };
}
