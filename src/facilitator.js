// Facilitator selection.
//
// The x402 resource server refuses to build a 402 challenge unless something has declared
// that `exact` is supported on our network. Normally the facilitator declares that during
// initialize(). We do not always have OKX facilitator credentials — and crucially we do not
// need them to *challenge*, only to *settle*.
//
// So when credentials are absent we install a declaration-only facilitator: it announces
// support so challenges are well-formed, and refuses verify/settle loudly rather than
// pretending a payment succeeded. Never silently accept money that was never moved.

import { OKXFacilitatorClient } from '@okxweb3/x402-core/facilitator';
import { config, settlementEnabled } from './config.js';

const X402_VERSION = 2;

class ChallengeOnlyFacilitator {
  async getSupported() {
    return {
      kinds: [
        {
          x402Version: X402_VERSION,
          scheme: 'exact',
          network: config.payment.network,
          extra: { name: config.payment.assetName, version: config.payment.assetVersion },
        },
      ],
      extensions: [],
      signers: {},
    };
  }

  async verify() {
    return {
      isValid: false,
      invalidReason: 'settlement_not_configured',
      errorMessage:
        'This deployment can issue x402 challenges but cannot verify payments yet. ' +
        'Set OKX_API_KEY, OKX_SECRET_KEY and OKX_PASSPHRASE to enable settlement.',
    };
  }

  async settle() {
    return {
      success: false,
      errorReason: 'settlement_not_configured',
      errorMessage: 'Settlement is not configured on this deployment.',
    };
  }
}

/**
 * The OKX client is the real one and the only one that can verify a payment — a
 * challenge-only deployment fails OKX's listing review, because there is nothing for the
 * reviewer's payment to settle against.
 *
 * Its getSupported() is a signed network call made at boot. Bad credentials, a rotated
 * secret or an OKX outage would otherwise reject during startup and take the service down,
 * so a failed sync degrades to issuing challenges instead of dying. The failure is logged
 * loudly rather than hidden: challenges keep working, payments do not, and /health says so.
 */
class ResilientOKXFacilitator {
  constructor(client) {
    this.client = client;
    this.fallback = new ChallengeOnlyFacilitator();
    this.degraded = false;
  }

  /**
   * Retries before giving up: this runs during cold start, and a first attempt has been seen
   * to fail with a bare "fetch failed" while the very same call succeeds moments later from
   * the same host. One unlucky boot would otherwise leave the process unable to settle for
   * its whole life, which is precisely what fails a listing review.
   */
  async getSupported() {
    const attempts = 3;
    let lastErr;
    for (let i = 1; i <= attempts; i++) {
      try {
        const supported = await this.client.getSupported();
        this.degraded = false;
        facilitatorState = { kind: 'okx', reachable: true, error: null, attempts: i };
        return supported;
      } catch (err) {
        lastErr = err;
        if (i < attempts) await new Promise((r) => setTimeout(r, 400 * i));
      }
    }

    this.degraded = true;
    const msg = String(lastErr?.message ?? lastErr);
    facilitatorState = { kind: 'okx', reachable: false, error: msg, attempts };
    console.error(
      `[dial] OKX facilitator getSupported failed after ${attempts} attempts (${msg}). ` +
        'Issuing challenges; verify/settle will still be attempted per request.',
    );
    return this.fallback.getSupported();
  }

  verify(...args) {
    return this.client.verify(...args);
  }

  settle(...args) {
    return this.client.settle(...args);
  }

  getSettleStatus(...args) {
    return this.client.getSettleStatus?.(...args);
  }
}

// Whether the live facilitator answered at boot. Resubmitting a listing without knowing this
// is how you get rejected twice for the same reason.
let facilitatorState = { kind: 'challenge-only', reachable: false, error: null };

export function facilitatorStatus() {
  return { ...facilitatorState };
}

export function createFacilitator() {
  if (settlementEnabled) {
    return new ResilientOKXFacilitator(
      new OKXFacilitatorClient({
        apiKey: config.facilitator.apiKey,
        secretKey: config.facilitator.secretKey,
        passphrase: config.facilitator.passphrase,
        syncSettle: config.facilitator.syncSettle,
      }),
    );
  }
  return new ChallengeOnlyFacilitator();
}
