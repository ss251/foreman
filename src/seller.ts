/**
 * FOREMAN — sell-side x402 middleware (Foreman's OWN paid endpoint).
 *
 * Wraps `POST /compose` as an x402-protected A2MCP resource so a buyer agent pays
 * Foreman in USDT0 before Foreman runs the composition (and, pass-through, hires
 * its own sub-providers). Uses @okxweb3/x402-express + the OKX facilitator.
 *
 * GATED: returns null unless the seller creds are present
 * (OKX_X402_KEY / OKX_X402_SECRET / OKX_X402_PASSPHRASE / X402_PAY_TO). Without
 * them the /compose route stays OPEN — correct for local dev, CI, and a keyless
 * deploy — and becomes paid the moment the creds are set. The price is declared
 * as an exact USDT0 AssetAmount (address + 6-decimals atomic units), never a bare
 * "USDT" ticker, per the USDT0 mismatch-trap guard.
 */

import type { RequestHandler } from 'express';
import { NETWORK, USDT0_ADDRESS, USDT0_DECIMALS } from './constants.ts';

/** Convert a USD price to USDT0 atomic units (6 decimals) as a decimal string. */
export function usdToUsdt0Atomic(usd: number): string {
  return BigInt(Math.round(usd * 10 ** USDT0_DECIMALS)).toString();
}

/** True when every seller credential is present. */
export function sellerConfigured(): boolean {
  return Boolean(
    process.env.OKX_X402_KEY &&
      process.env.OKX_X402_SECRET &&
      process.env.OKX_X402_PASSPHRASE &&
      process.env.X402_PAY_TO,
  );
}

/**
 * Build the x402 paywall middleware for `POST /compose`, or null if unconfigured.
 * `priceUsd` is the buyer-facing total (downstream pass-through + Foreman fee).
 */
export async function createSellerMiddleware(priceUsd = 1.5): Promise<RequestHandler | null> {
  if (!sellerConfigured()) return null;

  const { paymentMiddleware } = await import('@okxweb3/x402-express');
  const { x402ResourceServer } = await import('@okxweb3/x402-core/server');
  const { OKXFacilitatorClient } = await import('@okxweb3/x402-core');
  const { registerExactEvmScheme } = await import('@okxweb3/x402-evm/exact/server');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const facilitator = new (OKXFacilitatorClient as any)({
    apiKey: process.env.OKX_X402_KEY!,
    secretKey: process.env.OKX_X402_SECRET!,
    passphrase: process.env.OKX_X402_PASSPHRASE!,
    baseUrl: process.env.OKX_X402_BASE?.trim() || undefined,
    syncSettle: true, // wait for on-chain confirmation → tx hash returned directly
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const server = new (x402ResourceServer as any)(facilitator);
  (registerExactEvmScheme as (s: unknown, c?: unknown) => unknown)(server, {});

  const routes = {
    'POST /compose': {
      accepts: {
        scheme: 'exact',
        payTo: process.env.X402_PAY_TO!,
        // Exact USDT0 amount by ADDRESS — never the ambiguous "USDT" ticker.
        price: { asset: USDT0_ADDRESS, amount: usdToUsdt0Atomic(priceUsd) },
        network: NETWORK,
        maxTimeoutSeconds: 120,
      },
    },
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (paymentMiddleware as any)(routes, server);
}
