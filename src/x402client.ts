/**
 * FOREMAN — x402 BUYER client (STUB).
 *
 * This module hires + pays a single provider over x402 on X Layer and returns a
 * HiredResult carrying the on-chain settlement tx hash. The real signing body is
 * filled by the x402client module agent; this stub locks the interface + the
 * verified SDK call sequence so parallel agents build against a stable contract.
 *
 * ── CONTEXT7-CONFIRMED @okxweb3 BUYER API SURFACE (verified 2026-07-05) ──
 * The OKX SDK ships the MANUAL primitives, NOT a wrapFetch/wrapAxios helper
 * (those are Coinbase-only packages). The buyer loop is:
 *
 *   import { privateKeyToAccount } from 'viem/accounts';
 *   import { ExactEvmScheme } from '@okxweb3/x402-evm';          // new ExactEvmScheme(signer, options?)
 *   import { x402Client, x402HTTPClient } from '@okxweb3/x402-core/client';
 *
 *   const account = privateKeyToAccount(FOREMAN_WALLET_KEY);      // ClientEvmSigner: address + signTypedData
 *   const client  = new x402Client().register('eip155:196', new ExactEvmScheme(account));
 *   const http    = new x402HTTPClient(client);
 *
 *   // 1. hit endpoint → get HTTP 402 with payment headers
 *   // 2. const required = http.getPaymentRequiredResponse((h) => res.headers.get(h));
 *   // 3. VERIFY required asset === USDT0_ADDRESS via assertUsdt0(...)   ← mismatch trap guard
 *   // 4. const payload = await client.createPaymentPayload(required);   // signs EIP-3009 off-chain (no gas)
 *   // 5. const header  = http.encodePaymentSignatureHeader(payload);    // → { 'X-PAYMENT': '...' } style headers
 *   // 6. retry the request WITH `header`; the OKX facilitator broadcasts + pays gas on X Layer
 *   // 7. const settle  = http.getPaymentSettleResponse((h) => res.headers.get(h));
 *   //    settle: { success, status?: 'pending'|'success'|'timeout', payer?, transaction, network }
 *   //    settle.transaction  ← THE on-chain tx hash → HiredResult.payment_tx_hash
 *
 * Buyer pays NO gas: EIP-3009 authorization is signed off-chain; the OKX
 * facilitator broadcasts and covers gas ("zero gas fees on X Layer"). Foreman
 * needs USDT0 only.
 */

import type { HiredResult, ProviderSpec } from './types.ts';
import { NETWORK } from './constants.ts';

/**
 * Guard the real-signing path behind a funded wallet.
 * Throws loudly when FOREMAN_WALLET_KEY is absent so no code path silently
 * pretends to pay. The x402client module agent calls this at the top of the
 * real payEndpoint body.
 *
 * @returns the 0x-prefixed private key when present.
 */
export function requireWalletEnv(): `0x${string}` {
  const key = process.env.FOREMAN_WALLET_KEY;
  if (!key || key.trim() === '') {
    throw new Error(
      'FOREMAN_WALLET_KEY absent — needs funded X Layer wallet. ' +
        'Real x402 signing is gated: set FOREMAN_WALLET_KEY to a private key holding ' +
        'USDT0 on chain 196 (eip155:196) to enable live hire+pay. ' +
        'Everything else runs with mocked providers/facilitator.',
    );
  }
  return key.startsWith('0x') ? (key as `0x${string}`) : (`0x${key}` as `0x${string}`);
}

/**
 * Hire + pay a single provider over x402, returning a HiredResult with the
 * on-chain settlement hash in `payment_tx_hash`.
 *
 * STUB: the x402client module agent implements the real body following the
 * CONTEXT7-CONFIRMED sequence documented at the top of this file. Until then this
 * throws via requireWalletEnv() so no path can fake a payment.
 *
 * @param spec   the provider to hire (endpoint, method, price, parser)
 * @param params request parameters (e.g. the target token/address to analyze)
 */
export async function payEndpoint(
  spec: ProviderSpec,
  params: Record<string, unknown>,
): Promise<HiredResult> {
  // TODO(x402client agent): implement the real buyer loop.
  //   1. requireWalletEnv() → build viem account
  //   2. new x402Client().register(NETWORK, new ExactEvmScheme(account))
  //   3. fetch spec.endpoint (spec.method + params) → expect 402
  //   4. http.getPaymentRequiredResponse(...) → assertUsdt0(required asset address)
  //   5. client.createPaymentPayload(required) → http.encodePaymentSignatureHeader(payload)
  //   6. retry with payment header → parse body via spec.parse(...)
  //   7. http.getPaymentSettleResponse(...) → HiredResult{ status:'paid', payment_tx_hash: settle.transaction, output }
  // On network/parse failure return { status:'failed', ... }; when deliberately
  // not hiring return { status:'skipped', ... }.
  void params;
  void NETWORK;
  requireWalletEnv(); // loud throw until a funded wallet + real body exist

  // Unreachable while gated; shape shown so callers can see the contract.
  return {
    provider: spec.id,
    output: null,
    payment_tx_hash: null,
    status: 'failed',
    note: 'x402client stub — real body not yet implemented',
  };
}
