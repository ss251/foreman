/**
 * FOREMAN — mock x402 transport + pay fn.
 *
 * A deterministic, funds-free stand-in for the live @okxweb3 buyer loop. It
 * exercises the SAME code path (payEndpoint → verifyAsset → parse) so a keyless
 * deploy, a local demo (FOREMAN_MOCK=1), and the test suite all run the real
 * composition logic — only the settlement is simulated.
 *
 * Every simulated settlement carries a CLEARLY FAKE tx hash (0xF0…MOCK prefix)
 * so a mock receipt can never be mistaken for a real on-chain payment. This is
 * proof-of-plumbing, never proof-of-liveness.
 */

import type { HiredResult, ProviderSpec } from './types.ts';
import { USDT0_ADDRESS } from './constants.ts';
import type { X402Transport } from './x402client.ts';
import { payEndpoint } from './x402client.ts';

/** Deterministic pseudo-tx hash derived from a seed — visibly fake. */
export function mockTxHash(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const hex = h.toString(16).padStart(8, '0');
  return `0xf00d${hex}${'00'.repeat(24)}6d6f636b`.slice(0, 66); // ends in "mock"
}

/**
 * A mock transport that "settles" instantly with a fake hash and returns a
 * canned body per provider. `respond(spec, target)` lets a test shape the body;
 * default echoes a plausible payload the real parsers can normalize.
 */
export function mockTransport(opts?: {
  respond?: (url: string) => unknown;
  /** Simulate the demanded asset. Defaults to the real USDT0 address (passes the guard). */
  assetAddress?: string;
}): X402Transport {
  const asset = opts?.assetAddress ?? USDT0_ADDRESS;
  return {
    async payAndCall({ url, verifyAsset }) {
      verifyAsset(asset); // exercise the USDT0 guard exactly like the live path
      const body = opts?.respond ? opts.respond(url) : { ok: true, echo: url };
      return { body, txHash: mockTxHash(url), assetAddress: asset };
    },
  };
}

/**
 * A pay fn backed by the mock transport — drop-in for ComposeDeps.pay so the
 * whole engine runs at $0. Results carry fake hashes and a note marking them mock.
 */
export function mockPay(
  respond?: (spec: ProviderSpec, target: string) => unknown,
): (spec: ProviderSpec, target: string) => Promise<HiredResult> {
  return async (spec, target) => {
    const transport = mockTransport({
      respond: () => (respond ? respond(spec, target) : defaultBody(spec)),
    });
    const r = await payEndpoint(spec, target, transport);
    return r.status === 'paid' ? { ...r, note: 'MOCK settlement (no real funds moved)' } : r;
  };
}

/** A plausible canned payload each real parser can normalize, keyed by provider id. */
function defaultBody(spec: ProviderSpec): unknown {
  switch (spec.id) {
    case '1965': // CertiK
      return { risk_score: 12, risk: 'low', findings: [] };
    case '2023': // Onchain Data Explorer
      return { balance: '1240.55', tx_count: 88, holders: 3120 };
    case '1500': // AlphaCopy
      return { signal: 'accumulate', confidence: 0.71 };
    case '1851': // Ethy AI
      return { sentiment: 'neutral', confidence: 0.5 };
    default:
      return { ok: true };
  }
}
