/**
 * FOREMAN — reliability shim around the hire+pay path.
 *
 * Wraps a `pay(spec, target)` function with:
 *   • timeout        — cap a hung provider; a slow leg degrades to `failed`,
 *                      never blocks the whole composition.
 *   • dedup cache    — an in-memory TTL cache keyed by (provider, target). A
 *                      repeated hire inside the window returns the SAME settled
 *                      HiredResult instead of paying again (cost control + a
 *                      deterministic demo). Only `paid` results are cached.
 *   • retry (opt-in) — DEFAULT 0. Retrying a *payment* risks a double-pay if the
 *                      first attempt settled after we lost the receipt, so retry
 *                      is off unless the caller explicitly opts in (safe for
 *                      read-only/mock transports; unsafe for live money).
 */

import type { HiredResult, ProviderSpec } from './types.ts';

export type PayFn = (spec: ProviderSpec, target: string) => Promise<HiredResult>;

export interface ReliabilityOpts {
  /** Per-hire timeout in ms. Default 15_000. */
  timeoutMs?: number;
  /** Cache TTL in ms for settled ('paid') results. Default 60_000. 0 disables. */
  cacheTtlMs?: number;
  /**
   * Extra attempts after the first on a `failed` result. DEFAULT 0 — retrying a
   * live payment can double-pay. Only raise this for idempotent/mock transports.
   */
  retries?: number;
  /** Injectable clock (ms) so tests control TTL without real time. Default performance-free counter. */
  now?: () => number;
  /** Injectable timer so timeout is testable. Default setTimeout/clearTimeout. */
  scheduler?: {
    set: (cb: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  };
}

interface CacheEntry {
  result: HiredResult;
  expiresAt: number;
}

/** Race a promise against a timeout that resolves to a `failed` HiredResult. */
function withTimeout(
  p: Promise<HiredResult>,
  spec: ProviderSpec,
  timeoutMs: number,
  scheduler: NonNullable<ReliabilityOpts['scheduler']>,
): Promise<HiredResult> {
  if (timeoutMs <= 0) return p;
  return new Promise<HiredResult>((resolve) => {
    let done = false;
    const handle = scheduler.set(() => {
      if (done) return;
      done = true;
      resolve({
        provider: spec.id,
        output: null,
        payment_tx_hash: null,
        status: 'failed',
        note: `hire timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);
    p.then(
      (r) => {
        if (done) return;
        done = true;
        scheduler.clear(handle);
        resolve(r);
      },
      (err) => {
        if (done) return;
        done = true;
        scheduler.clear(handle);
        resolve({
          provider: spec.id,
          output: null,
          payment_tx_hash: null,
          status: 'failed',
          note: `hire rejected: ${(err as Error)?.message ?? String(err)}`,
        });
      },
    );
  });
}

/**
 * Decorate a PayFn with timeout, dedup-cache, and opt-in retry. Returns a new
 * PayFn with the same signature; the cache lives in the closure (one per wrap).
 */
export function withReliability(pay: PayFn, opts: ReliabilityOpts = {}): PayFn {
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const cacheTtlMs = opts.cacheTtlMs ?? 60_000;
  const retries = Math.max(0, opts.retries ?? 0);
  const scheduler = opts.scheduler ?? {
    set: (cb, ms) => setTimeout(cb, ms),
    clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  // Monotonic fallback clock (Date.now is unavailable in some sandboxes; tests inject `now`).
  let tick = 0;
  const now = opts.now ?? (() => ++tick);
  const cache = new Map<string, CacheEntry>();

  return async function reliablePay(spec, target) {
    const key = `${spec.id}::${target}`;
    if (cacheTtlMs > 0) {
      const hit = cache.get(key);
      if (hit && hit.expiresAt > now()) {
        return { ...hit.result, note: `${hit.result.note ? hit.result.note + ' · ' : ''}cache hit` };
      }
    }

    let result: HiredResult = {
      provider: spec.id,
      output: null,
      payment_tx_hash: null,
      status: 'failed',
      note: 'not attempted',
    };
    for (let attempt = 0; attempt <= retries; attempt++) {
      result = await withTimeout(pay(spec, target), spec, timeoutMs, scheduler);
      if (result.status === 'paid') break;
    }

    if (cacheTtlMs > 0 && result.status === 'paid') {
      cache.set(key, { result, expiresAt: now() + cacheTtlMs });
    }
    return result;
  };
}
