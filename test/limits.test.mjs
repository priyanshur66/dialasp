// Abuse-control tests. This is the code standing between a paid endpoint and a toll-fraud
// bill, so every rule gets a test that proves it actually refuses, not just that it exists.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createLimiter, LimitError } from '../src/limits.js';

const CFG = {
  allowedDestinations: [],
  maxCallsPerHour: 3,
  maxCallsPerIpHour: 2,
  sameNumberCooldownMs: 120_000,
};

const make = (over = {}) => createLimiter({ ...CFG, ...over });
const IN = (phone, ip = '1.1.1.1') => ({ phone, ip });

function refusal(fn) {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof LimitError, `expected LimitError, got ${e}`);
    return e;
  }
  throw new Error('expected a refusal, call was allowed');
}

test('an allowed destination passes', () => {
  const l = make({ allowedDestinations: ['+9184489', '+1447'] });
  l.check(IN('+15551234567'));
  l.check(IN('+14472749286'));
});

test('a destination outside the allowlist is refused', () => {
  const l = make({ allowedDestinations: ['+9184489'] });
  assert.equal(refusal(() => l.check(IN('+14155550123'))).code, 'DESTINATION_NOT_ALLOWED');
});

test('high-risk ranges are refused even with no allowlist set', () => {
  const l = make();
  for (const p of ['+8811234567', '+252612345678', '+6751234567']) {
    assert.equal(refusal(() => l.check(IN(p))).code, 'DESTINATION_HIGH_RISK');
  }
});

test('a high-risk range can be deliberately overridden by allowlisting it', () => {
  make({ allowedDestinations: ['+252'] }).check(IN('+252612345678'));
});

test('the same number cannot be called twice inside the cooldown', () => {
  const l = make();
  const t = 1_000_000;
  l.check(IN('+14155550123'), t);
  l.record(IN('+14155550123'), t);
  const err = refusal(() => l.check(IN('+14155550123'), t + 30_000));
  assert.equal(err.code, 'NUMBER_COOLDOWN');
  assert.ok(err.retryAfterSeconds > 0 && err.retryAfterSeconds <= 90);
});

test('the same number is callable again after the cooldown', () => {
  const l = make();
  const t = 1_000_000;
  l.check(IN('+14155550123'), t);
  l.record(IN('+14155550123'), t);
  l.check(IN('+14155550123'), t + 121_000);
});

test('one caller is capped per hour', () => {
  const l = make();
  const t = 1_000_000;
  l.record(IN('+14155550001'), t);
  l.record(IN('+14155550002'), t + 1);
  assert.equal(refusal(() => l.check(IN('+14155550003'), t + 2)).code, 'IP_RATE_LIMIT');
});

test('a different caller is unaffected by another caller cap', () => {
  const l = make();
  const t = 1_000_000;
  l.record(IN('+14155550001', '1.1.1.1'), t);
  l.record(IN('+14155550002', '1.1.1.1'), t + 1);
  l.check(IN('+14155550003', '2.2.2.2'), t + 2);
});

test('the global ceiling stops a distributed flood', () => {
  const l = make();
  const t = 1_000_000;
  l.record(IN('+14155550001', '1.1.1.1'), t);
  l.record(IN('+14155550002', '2.2.2.2'), t + 1);
  l.record(IN('+14155550003', '3.3.3.3'), t + 2);
  assert.equal(refusal(() => l.check(IN('+14155550004', '4.4.4.4'), t + 3)).code, 'GLOBAL_RATE_LIMIT');
});

test('limits are hourly, not permanent', () => {
  const l = make();
  const t = 1_000_000;
  l.record(IN('+14155550001'), t);
  l.record(IN('+14155550002'), t + 1);
  l.check(IN('+14155550003'), t + 3_600_001);
});

test('quota is only consumed by calls that were actually placed', () => {
  const l = make();
  const t = 1_000_000;
  // Ten refused checks must not burn the caller's allowance.
  for (let i = 0; i < 10; i++) {
    try {
      l.check(IN('+8811234567'), t);
    } catch {}
  }
  assert.equal(l.snapshot(t).callsLastHour, 0);
  l.check(IN('+14155550123'), t);
});

test('refusals carry the right HTTP status', () => {
  const l = make({ allowedDestinations: ['+91'] });
  assert.equal(refusal(() => l.check(IN('+14155550123'))).status, 403);

  const l2 = make();
  const t = 1_000_000;
  l2.record(IN('+14155550123'), t);
  assert.equal(refusal(() => l2.check(IN('+14155550123'), t + 1)).status, 429);
});

test('the snapshot does not leak who was called', () => {
  const l = make();
  l.record(IN('+14155550123'), 1_000_000);
  const snap = JSON.stringify(l.snapshot(1_000_001));
  assert.equal(snap.includes('+14155550123'), false);
  assert.equal(snap.includes('1.1.1.1'), false);
});
