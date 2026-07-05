/**
 * FOREMAN — x402 BUYER client.
 *
 * Hires + pays a single provider over x402 on X Layer and returns a HiredResult
 * carrying the on-chain settlement tx hash. Buyer pays NO gas: the EIP-3009
 * authorization is signed off-chain; the OKX facilitator broadcasts + covers gas
 * ("zero gas fees on X Layer"). Foreman needs USDT0 only.
 *
 * ── CONTEXT7-CONFIRMED @okxweb3 BUYER API SURFACE (verified 2026-07-05) ──
 * The OKX SDK ships MANUAL primitives (no wrapFetch/wrapAxios — those are Coinbase).
 * Buyer loop:
 *   const account = privateKeyToAccount(FOREMAN_WALLET_KEY);         // viem signer
 *   const client  = new x402Client().register('eip155:196', new ExactEvmScheme(account));
 *   const http    = new x402HTTPClient(client);
 *   1. request endpoint → HTTP 402 with payment headers
 *   2. required = http.getPaymentRequiredResponse(getHeader)
 *   3. assertUsdt0(required asset address)                           ← mismatch-trap guard
 *   4. payload = await client.createPaymentPayload(required)         // signs EIP-3009, no gas
 *   5. header  = http.encodePaymentSignatureHeader(payload)
 *   6. retry request WITH header → facilitator broadcasts + pays gas
 *   7. settle  = http.getPaymentSettleResponse(getHeader) → settle.transaction = tx hash
 *
 * The real @okxweb3 wiring lives behind an injectable `X402Transport` so tests
 * exercise the full 402→sign→retry→settle flow with a fake transport (no funds).
 * The live transport is constructed lazily and only when a funded wallet is set.
 */

import type { HiredResult, ProviderSpec } from './types.ts';
import { NETWORK, assertUsdt0 } from './constants.ts';

/** A settled paid call's outcome from the transport layer. */
export interface PaidCall {
  /** Raw response body from the provider (post-payment). */
  body: unknown;
  /** On-chain settlement tx hash on X Layer. */
  txHash: string;
  /** The token address the 402 challenge demanded (already checked against USDT0). */
  assetAddress: string;
}

/**
 * The transport abstraction. `createLiveTransport` implements the real @okxweb3
 * buyer loop; tests inject a fake. `payAndCall` MUST: hit the endpoint, read the
 * 402 challenge, hand the demanded asset address to `verifyAsset` (so we can
 * assertUsdt0 BEFORE signing), sign + retry, and return the settled body + hash.
 */
export interface X402Transport {
  payAndCall(args: {
    url: string;
    method: 'GET' | 'POST';
    body?: unknown;
    /** Called with the 402 challenge's asset address; throws to abort before signing. */
    verifyAsset: (assetAddress: string) => void;
  }): Promise<PaidCall>;
}

/**
 * Guard the real-signing path behind a funded wallet. Throws loudly when
 * FOREMAN_WALLET_KEY is absent so no code path silently pretends to pay.
 */
export function requireWalletEnv(): `0x${string}` {
  const key = process.env.FOREMAN_WALLET_KEY;
  if (!key || key.trim() === '') {
    throw new Error(
      'FOREMAN_WALLET_KEY absent — real x402 signing is gated. Set FOREMAN_WALLET_KEY ' +
        'to a private key holding USDT0 on chain 196 (eip155:196) to enable live ' +
        'hire+pay. Everything else runs against injected/mocked transports.',
    );
  }
  return key.startsWith('0x') ? (key as `0x${string}`) : (`0x${key}` as `0x${string}`);
}

/**
 * Construct the LIVE @okxweb3 transport. The SDK is imported dynamically so this
 * module (and the whole test suite) loads without a wallet or the heavy client.
 */
export async function createLiveTransport(): Promise<X402Transport> {
  const privateKey = requireWalletEnv();
  const { privateKeyToAccount } = await import('viem/accounts');
  const { ExactEvmScheme } = await import('@okxweb3/x402-evm');
  const { x402Client, x402HTTPClient } = await import('@okxweb3/x402-core/client');

  const account = privateKeyToAccount(privateKey);
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const client = new (x402Client as any)().register(NETWORK, new (ExactEvmScheme as any)(account));
  const http = new (x402HTTPClient as any)(client);
  /* eslint-enable @typescript-eslint/no-explicit-any */

  return {
    async payAndCall({ url, method, body, verifyAsset }) {
      // 1. First request → expect 402 with payment-required headers.
      const first = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
      });
      // 2. Parse the challenge.
      const required = http.getPaymentRequiredResponse((h: string) => first.headers.get(h));
      // 3. Surface the demanded asset so the caller can assertUsdt0 BEFORE signing.
      const asset =
        required?.accepts?.[0]?.asset ??
        required?.asset ??
        required?.accepts?.[0]?.extra?.asset ??
        '';
      verifyAsset(String(asset));
      // 4. Sign EIP-3009 off-chain (no gas). 5. Encode the payment header.
      const payload = await client.createPaymentPayload(required);
      const payHeaders = http.encodePaymentSignatureHeader(payload);
      // 6. Retry WITH the payment header → facilitator settles on X Layer.
      const paid = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json', ...payHeaders },
        body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
      });
      const paidBody = await paid.json().catch(() => ({}));
      // 7. Read the settlement receipt → the load-bearing tx hash.
      const settle = http.getPaymentSettleResponse((h: string) => paid.headers.get(h));
      const txHash: string = settle?.transaction ?? settle?.txHash ?? '';
      if (!txHash) throw new Error('x402 settle response carried no transaction hash');
      return { body: paidBody, txHash, assetAddress: String(asset) };
    },
  };
}

/**
 * Hire + pay ONE provider over x402. Returns a HiredResult carrying the on-chain
 * settlement hash on success. `transport` defaults to the live @okxweb3 transport
 * (needs a funded wallet); tests inject a fake. Never throws — network/parse/asset
 * failures degrade to { status:'failed' } so a composition can proceed partial.
 */
export async function payEndpoint(
  spec: ProviderSpec,
  target: string,
  transport?: X402Transport,
): Promise<HiredResult> {
  try {
    const tx = transport ?? (await createLiveTransport());
    const { url, body } = spec.buildRequest(target);
    const paid = await tx.payAndCall({
      url,
      method: spec.method,
      body,
      // The USDT0 mismatch-trap guard — refuse to sign for the wrong token.
      verifyAsset: (assetAddress) => assertUsdt0(assetAddress),
    });
    const output = spec.parse(paid.body);
    return {
      provider: spec.id,
      output,
      payment_tx_hash: paid.txHash,
      status: 'paid',
    };
  } catch (err) {
    return {
      provider: spec.id,
      output: null,
      payment_tx_hash: null,
      status: 'failed',
      note: `hire failed: ${(err as Error).message}`,
    };
  }
}
