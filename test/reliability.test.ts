import { describe, it, expect } from 'vitest';
import { withReliability, type PayFn } from '../src/reliability.ts';
import type { HiredResult } from '../src/types.ts';
import { testSpec } from './helpers.ts';

const spec = testSpec({ id: 'r1', priceUsd: 0.5 });
const paid = (note?: string): HiredResult => ({
  provider: 'r1', output: { agentId: 'r1', summary: 's', fields: {}, raw: {} },
  payment_tx_hash: '0xabc', status: 'paid', note,
});
const failed = (): HiredResult => ({
  provider: 'r1', output: null, payment_tx_hash: null, status: 'failed', note: 'nope',
});

describe('reliability — dedup cache (no double-pay)', () => {
  it('a repeat hire inside TTL returns the cached result WITHOUT paying again', async () => {
    let calls = 0;
    const pay: PayFn = async () => { calls++; return paid(); };
    let t = 1000;
    const rp = withReliability(pay, { now: () => t, cacheTtlMs: 100, timeoutMs: 0 });

    await rp(spec, 'x');
    const second = await rp(spec, 'x');
    expect(calls).toBe(1); // second was a cache hit — no second payment
    expect(second.note).toMatch(/cache hit/);
  });

  it('re-pays after the TTL expires', async () => {
    let calls = 0;
    const pay: PayFn = async () => { calls++; return paid(); };
    let t = 1000;
    const rp = withReliability(pay, { now: () => t, cacheTtlMs: 100, timeoutMs: 0 });
    await rp(spec, 'x');
    t = 2000; // past expiry
    await rp(spec, 'x');
    expect(calls).toBe(2);
  });

  it('never caches a failed hire', async () => {
    let calls = 0;
    const pay: PayFn = async () => { calls++; return failed(); };
    const rp = withReliability(pay, { cacheTtlMs: 10_000, timeoutMs: 0 });
    await rp(spec, 'x');
    await rp(spec, 'x');
    expect(calls).toBe(2);
  });

  it('keys the cache by (provider, target) — different targets do not collide', async () => {
    let calls = 0;
    const pay: PayFn = async () => { calls++; return paid(); };
    let t = 1000;
    const rp = withReliability(pay, { now: () => t, cacheTtlMs: 10_000, timeoutMs: 0 });
    await rp(spec, 'a');
    await rp(spec, 'b');
    expect(calls).toBe(2);
  });
});

describe('reliability — timeout', () => {
  it('a hung hire degrades to failed after the timeout', async () => {
    const pay: PayFn = () => new Promise(() => {}); // never resolves
    const scheduler = { set: (cb: () => void) => { Promise.resolve().then(cb); return 1; }, clear: () => {} };
    const rp = withReliability(pay, { timeoutMs: 5, scheduler, cacheTtlMs: 0 });
    const r = await rp(spec, 'x');
    expect(r.status).toBe('failed');
    expect(r.note).toMatch(/timed out/);
  });
});

describe('reliability — retry is opt-in (protects against double-pay)', () => {
  it('default retries=0 → a failed hire is attempted exactly once', async () => {
    let calls = 0;
    const pay: PayFn = async () => { calls++; return failed(); };
    const rp = withReliability(pay, { timeoutMs: 0, cacheTtlMs: 0 });
    await rp(spec, 'x');
    expect(calls).toBe(1);
  });

  it('retries=1 retries a failure and can succeed on the second attempt', async () => {
    let n = 0;
    const pay: PayFn = async () => { n++; return n < 2 ? failed() : paid(); };
    const rp = withReliability(pay, { retries: 1, timeoutMs: 0, cacheTtlMs: 0 });
    const r = await rp(spec, 'x');
    expect(n).toBe(2);
    expect(r.status).toBe('paid');
  });

  it('stops retrying once paid', async () => {
    let n = 0;
    const pay: PayFn = async () => { n++; return paid(); };
    const rp = withReliability(pay, { retries: 3, timeoutMs: 0, cacheTtlMs: 0 });
    await rp(spec, 'x');
    expect(n).toBe(1);
  });
});
