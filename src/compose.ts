/**
 * FOREMAN — decompose + compose engine.
 *
 * decompose(): a compose job → the roster of providers to hire.
 * compose():   hire the roster in parallel over x402, then fold every provider's
 *              normalized output into ONE verdict card carrying the on-chain
 *              settlement hash that paid for each leg. This card — provider
 *              outputs + per-leg tx hashes — is Foreman's load-bearing artifact.
 *
 * Graceful degradation is a hard requirement: a down/failed provider becomes a
 * partial, annotated card — never a thrown error. A card with zero paid legs
 * still returns (verdict says so) so the caller can react instead of crashing.
 */

import type { ComposeInput, ComposeResult, HiredResult, ProviderSpec } from './types.ts';
import { oklinkTxUrl } from './constants.ts';
import {
  ONCHAIN_DATA_EXPLORER,
  SIGNAL_PRIMARY,
  CERTIK,
} from './providers.ts';

/** Default flat orchestration fee (USD) layered on top of pass-through cost. */
export const DEFAULT_FOREMAN_FEE_USD = 0.5;

/** Injectable dependencies so compose() is fully unit-testable at $0. */
export interface ComposeDeps {
  /** Hire + pay one provider. Defaults to the live x402 payEndpoint at call sites. */
  pay: (spec: ProviderSpec, target: string) => Promise<HiredResult>;
  /** Flat Foreman fee added on top of downstream cost. */
  foremanFeeUsd?: number;
  /** Override the roster (tests / advanced callers). Defaults to decompose(input). */
  roster?: ProviderSpec[];
}

/**
 * Choose the roster for a job. Data + signal are always hired; the security leg
 * (CertiK) is added when depth==='full' or include_security is explicitly set.
 */
export function decompose(input: ComposeInput): ProviderSpec[] {
  const roster: ProviderSpec[] = [ONCHAIN_DATA_EXPLORER, SIGNAL_PRIMARY];
  const wantSecurity = input.include_security || input.depth === 'full';
  if (wantSecurity) roster.push(CERTIK);
  return roster;
}

/** Build the transparent pass-through accounting from settled legs. */
function accountingOf(per: HiredResult[], roster: ProviderSpec[], feeUsd: number) {
  const priceById = new Map(roster.map((s) => [s.id, s.priceUsd]));
  const paid = per.filter((h) => h.status === 'paid');
  const downstream = paid.reduce((sum, h) => sum + (priceById.get(h.provider) ?? 0), 0);
  return {
    downstream_usd: Number(downstream.toFixed(6)),
    foreman_fee_usd: feeUsd,
    total_usd: Number((downstream + feeUsd).toFixed(6)),
    paid_count: paid.length,
    failed_count: per.length - paid.length,
  };
}

/** One-line headline folding the paid legs into a single verdict. */
function verdictOf(target: string, per: HiredResult[]): string {
  const paid = per.filter((h) => h.status === 'paid' && h.output);
  if (paid.length === 0) return `No verdict for ${target}: every hired provider failed to settle.`;
  const parts = paid.map((h) => h.output!.summary).filter(Boolean);
  return `Composed verdict for ${target} from ${paid.length} paid agent(s): ${parts.join(' · ')}`;
}

/** Multi-line synthesis narrative, one attributed line per provider (paid or not). */
function synthesisOf(per: HiredResult[]): string {
  return per
    .map((h) => {
      if (h.status === 'paid' && h.output) {
        return `• [${h.provider}] ${h.output.summary} (paid, tx ${h.payment_tx_hash})`;
      }
      return `• [${h.provider}] unavailable — ${h.note ?? h.status}`;
    })
    .join('\n');
}

/**
 * Run a full composition. Hires the roster concurrently; a single provider
 * failure never sinks the card. Returns the verdict, per-provider results,
 * synthesis, on-chain evidence trail, and transparent accounting.
 */
export async function compose(input: ComposeInput, deps: ComposeDeps): Promise<ComposeResult> {
  const roster = deps.roster ?? decompose(input);
  const feeUsd = deps.foremanFeeUsd ?? DEFAULT_FOREMAN_FEE_USD;

  // Hire every leg concurrently; settle() so one rejection can't sink the batch.
  const settled = await Promise.allSettled(roster.map((spec) => deps.pay(spec, input.target)));
  const per: HiredResult[] = settled.map((r, i) =>
    r.status === 'fulfilled'
      ? r.value
      : {
          provider: roster[i].id,
          output: null,
          payment_tx_hash: null,
          status: 'failed' as const,
          note: `pay threw: ${String((r as PromiseRejectedResult).reason)}`,
        },
  );

  const evidence = per.map((h) => ({
    agentId: h.output?.agentId ?? h.provider,
    provider: h.provider,
    payment_tx_hash: h.payment_tx_hash,
    tx_url: h.payment_tx_hash ? oklinkTxUrl(h.payment_tx_hash) : null,
  }));

  return {
    verdict: verdictOf(input.target, per),
    per_provider: per,
    synthesis: synthesisOf(per),
    evidence,
    accounting: accountingOf(per, roster, feeUsd),
  };
}
