/**
 * FOREMAN — shared type contract.
 *
 * This file is the interface CONTRACT that every parallel module agent builds
 * against (discovery, providers, x402client, compose engine, server). Do not
 * change a shape here without updating every module that imports it.
 */

/** CAIP-2 chain id for OKX X Layer. The ONLY network Foreman settles on. */
export type Chain = 'eip155:196';

/** Stable identifier for a provider agent in the okx.ai catalog. */
export type ProviderId = string;

/** Normalized output produced by a provider after Foreman parses its raw response. */
export interface ProviderOutput {
  /** The okx.ai / ERC-8004 agent id that produced this (e.g. "1965" for CertiK). */
  agentId: string;
  /** One-line human-readable summary of what this provider returned. */
  summary: string;
  /** Structured, provider-specific fields extracted from `raw`. */
  fields: Record<string, unknown>;
  /** The untouched provider payload, kept verbatim for the evidence card. */
  raw: unknown;
}

/**
 * Static description of a hireable provider agent.
 * `parse` turns the provider's raw HTTP response into a normalized ProviderOutput.
 */
export interface ProviderSpec {
  id: ProviderId;
  name: string;
  /** Fully-qualified x402-protected endpoint URL. */
  endpoint: string;
  /** HTTP method used to invoke the endpoint. */
  method: 'GET' | 'POST';
  /** Advertised price in USD (USDT0 units are derived at pay time using 6 decimals). */
  priceUsd: number;
  /**
   * Turn a compose `target` (token address / contract / query) into the concrete
   * HTTP request for this provider's endpoint. Pure, no I/O — returns the URL to
   * hit and, for POST providers, the JSON body. Defaults to `endpoint` when omitted.
   */
  buildRequest(target: string): { url: string; body?: unknown };
  /** Normalize a raw provider response into a ProviderOutput. Pure, no I/O. */
  parse(raw: unknown): ProviderOutput;
}

/** Terminal state of a single hire attempt. */
export type HiredStatus = 'paid' | 'skipped' | 'failed';

/**
 * Result of attempting to hire + pay one provider.
 * `payment_tx_hash` is the on-chain X Layer settlement hash (the load-bearing artifact)
 * and is set ONLY when status === 'paid'; it maps to SettleResponse.transaction from
 * @okxweb3/x402-core.
 */
export interface HiredResult {
  provider: ProviderId;
  output: ProviderOutput | null;
  payment_tx_hash: string | null;
  status: HiredStatus;
  /** Optional human-readable note (e.g. why it was skipped/failed). */
  note?: string;
}

/** Input to the composition engine — the shape behind `foreman.compose(...)`. */
export interface ComposeInput {
  /** The subject of the job (e.g. a token address, contract, or query string). */
  target: string;
  /** 'brief' = cheapest viable set; 'full' = the whole curated roster. */
  depth: 'brief' | 'full';
  /** Whether to include the security leg (CertiK) in the roster. */
  include_security: boolean;
}

/** Final composed verdict card returned to the buyer. */
export interface ComposeResult {
  /** Top-line verdict string (the headline of the card). */
  verdict: string;
  /** One HiredResult per provider Foreman attempted to hire. */
  per_provider: HiredResult[];
  /** Synthesized narrative combining every provider's normalized output. */
  synthesis: string;
  /**
   * Evidence trail: the on-chain settlement hashes + provider agent ids that back
   * the verdict. Derived from per_provider; kept explicit so the card can render it.
   */
  evidence: {
    agentId: string;
    provider: ProviderId;
    payment_tx_hash: string | null;
    tx_url: string | null;
  }[];
  /**
   * Transparent pass-through accounting — the buyer sees exactly what each
   * subcontractor was paid plus Foreman's flat orchestration fee. Only providers
   * that actually settled (status === 'paid') contribute to `downstream_usd`.
   */
  accounting: {
    downstream_usd: number;
    foreman_fee_usd: number;
    total_usd: number;
    paid_count: number;
    failed_count: number;
  };
}
