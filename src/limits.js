// Abuse control.
//
// A paid endpoint that dials arbitrary phone numbers is a toll-fraud and harassment tool
// unless it is fenced. Payment alone is not the fence: settlement can be misconfigured, the
// paywall can be disabled for local work, and a stolen key spends someone else's money
// happily. So the dialer refuses unsafe destinations regardless of whether anyone paid.
//
// State is in-memory and per-process. That is honest for a single-instance deployment and
// resets on restart; a multi-instance deployment needs shared state (Redis) before these
// counters mean anything. Documented rather than pretended away.

const HOUR_MS = 60 * 60 * 1000;

/**
 * Ranges that exist mostly to bill the caller. International Revenue Share Fraud routes
 * traffic to these and splits the termination fee, so an open dialer is free money.
 * Satellite ranges cost several dollars a minute. Not exhaustive — a denylist never is —
 * which is why the allowlist below is the primary control and this is the backstop.
 */
const HIGH_RISK_PREFIXES = [
  '+881', '+882', '+883', // satellite / global mobile
  '+247', '+290', '+639', '+670', '+672', '+674', '+675', '+676', '+677', '+678',
  '+679', '+681', '+682', '+683', '+685', '+686', '+687', '+688', '+690', '+691',
  '+692', '+252', '+239', '+238', '+225', '+232', '+245', '+263',
];

export class LimitError extends Error {
  constructor(code, message, retryAfterSeconds) {
    super(message);
    this.status = 429;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    if (code === 'DESTINATION_NOT_ALLOWED' || code === 'DESTINATION_HIGH_RISK') this.status = 403;
  }
}

export function createLimiter(cfg) {
  const allowlist = cfg.allowedDestinations;
  const callTimes = []; // global, newest last
  const byIp = new Map(); // ip -> number[]
  const byNumber = new Map(); // e164 -> last call ms

  function prune(now) {
    while (callTimes.length && now - callTimes[0] > HOUR_MS) callTimes.shift();
    for (const [ip, times] of byIp) {
      const kept = times.filter((t) => now - t <= HOUR_MS);
      if (kept.length) byIp.set(ip, kept);
      else byIp.delete(ip);
    }
    for (const [num, t] of byNumber) {
      if (now - t > HOUR_MS) byNumber.delete(num);
    }
  }

  /** Throws LimitError if this call must not be placed. Call before dialing. */
  function check({ phone, ip }, now = Date.now()) {
    prune(now);

    if (allowlist.length > 0 && !allowlist.some((p) => phone.startsWith(p))) {
      throw new LimitError(
        'DESTINATION_NOT_ALLOWED',
        'This deployment only dials pre-approved destinations. ' +
          'Set DIAL_ALLOWED_DESTINATIONS to change the allowlist.',
      );
    }

    const risky = HIGH_RISK_PREFIXES.find((p) => phone.startsWith(p));
    if (risky && !allowlist.some((p) => phone.startsWith(p))) {
      throw new LimitError(
        'DESTINATION_HIGH_RISK',
        `Destinations beginning ${risky} are blocked as premium-rate or satellite ranges. ` +
          'Add the prefix to DIAL_ALLOWED_DESTINATIONS to override deliberately.',
      );
    }

    const last = byNumber.get(phone);
    if (last !== undefined && now - last < cfg.sameNumberCooldownMs) {
      throw new LimitError(
        'NUMBER_COOLDOWN',
        'This number was called too recently. Repeated automated calls to one person are abuse.',
        Math.ceil((cfg.sameNumberCooldownMs - (now - last)) / 1000),
      );
    }

    const ipTimes = byIp.get(ip) || [];
    if (ipTimes.length >= cfg.maxCallsPerIpHour) {
      throw new LimitError('IP_RATE_LIMIT', 'Hourly call limit reached for this caller.', retryIn(ipTimes[0], now));
    }

    if (callTimes.length >= cfg.maxCallsPerHour) {
      throw new LimitError('GLOBAL_RATE_LIMIT', 'This deployment has reached its hourly call ceiling.', retryIn(callTimes[0], now));
    }
  }

  /**
   * Record a placed call. Separate from check() on purpose: a call that never dialed
   * should not consume quota, and quota consumed before dialing cannot be refunded.
   */
  function record({ phone, ip }, now = Date.now()) {
    callTimes.push(now);
    byIp.set(ip, [...(byIp.get(ip) || []), now]);
    byNumber.set(phone, now);
  }

  function snapshot(now = Date.now()) {
    prune(now);
    return {
      allowlist: allowlist.length ? allowlist : null,
      callsLastHour: callTimes.length,
      maxCallsPerHour: cfg.maxCallsPerHour,
      maxCallsPerIpHour: cfg.maxCallsPerIpHour,
      sameNumberCooldownSeconds: Math.round(cfg.sameNumberCooldownMs / 1000),
      distinctCallers: byIp.size,
      stateScope: 'in-memory, per-process; resets on restart',
    };
  }

  return { check, record, snapshot };
}

function retryIn(oldest, now) {
  return Math.max(1, Math.ceil((HOUR_MS - (now - oldest)) / 1000));
}

export const _internal = { HIGH_RISK_PREFIXES, HOUR_MS };
