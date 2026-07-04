/**
 * FOREMAN — network + payment constants.
 *
 * Addresses here are load-bearing: a wrong token address = paying the wrong
 * contract = lost funds. Verified against ethskills (on-chain address is the
 * source of truth, NOT the ticker) on 2026-07-05.
 */

import type { Chain } from './types.ts';

/** CAIP-2 network id for OKX X Layer. */
export const NETWORK: Chain = 'eip155:196';

/** Numeric EVM chain id for X Layer. */
export const CHAIN_ID = 196 as const;

/**
 * USDT0 — the payment token Foreman receives and pays with on X Layer.
 *
 * ⚠️ ETHSKILLS CAVEAT (mismatch trap): the token RESOLVES ON-CHAIN as
 * "USD-T-0" (USDT0), NOT the plain "USDT" ticker it advertises. ALWAYS verify a
 * received/paid asset by comparing its contract ADDRESS to `USDT0_ADDRESS`
 * below — never trust the "USDT" symbol string (ethskills: "verify token by
 * on-chain address, not ticker"). Like USDC, this token has 6 decimals (NOT
 * 18) — the #1 "where did my money go?" bug. And note ethskills' USDT warning:
 * classic USDT does not return a bool on transfer(); any direct ERC-20 path
 * must use a SafeERC20-style call. x402/EIP-3009 avoids transfer() entirely
 * (gasless signed authorization), so this applies only to non-x402 fallbacks.
 */
export const USDT0_ADDRESS = '0x779ded0c9e1022225f8e0630b35a9b54be713736' as const;

/** Decimals for USDT0 on X Layer. 6, not 18. */
export const USDT0_DECIMALS = 6 as const;

/** Human-readable ticker the token advertises. DO NOT use for identity checks. */
export const USDT0_TICKER = 'USDT' as const;

/**
 * Assert a token address is the canonical USDT0 payment token.
 * Case-insensitive; throws on mismatch so a wrong-token payment can never settle silently.
 */
export function assertUsdt0(tokenAddress: string): void {
  if (tokenAddress.toLowerCase() !== USDT0_ADDRESS.toLowerCase()) {
    throw new Error(
      `Token address mismatch: got ${tokenAddress}, expected USDT0 ${USDT0_ADDRESS} on chain ${CHAIN_ID}. ` +
        `Refusing to pay — do NOT trust the "USDT" ticker, verify the on-chain address.`,
    );
  }
}

/** OKLink X Layer explorer base. */
export const OKLINK_XLAYER_BASE = 'https://www.oklink.com/x-layer' as const;

/** Build the OKLink URL for a settlement tx hash (for evidence cards). */
export function oklinkTxUrl(txHash: string): string {
  return `${OKLINK_XLAYER_BASE}/tx/${txHash}`;
}

/**
 * ERC-8004 identity/discovery registry on X Layer, indexed by 8004scan.io.
 * Discovery ONLY — all reputation scores are 0, so never route on score.
 */
export const ERC8004_REGISTRY = '0x8004a169' as const;

/** 8004scan discovery UI/index (chainId=196). */
export const SCAN_8004_BASE = 'https://8004scan.io' as const;

/**
 * Curated provider agent ids from the okx.ai catalog (see AGENT_STATE.md §2).
 * CertiK is the cheapest (0.001 USDT) — use it for the Day-1 payment gate.
 */
export const PROVIDER_IDS = {
  CERTIK: '1965',
  ONCHAIN_DATA_EXPLORER: '2023',
  ALPHACOPY: '1500',
  ETHY_AI: '1851',
} as const;
