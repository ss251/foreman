/**
 * FOREMAN — curated provider roster.
 *
 * The hard-integrated okx.ai catalog agents Foreman hires over x402. Each spec is
 * self-contained: how to build the request from a compose `target`, and how to
 * normalize the raw response into a ProviderOutput for the verdict card.
 *
 * ENDPOINT HONESTY: the agent ids (1965/2023/1500/1851) and the two signal
 * endpoints (AlphaCopy stream, Ethy AI base) are verified from the live catalog
 * census. CertiK's and ODE's exact x402 request PATHS are finalized against the
 * okx.ai listing at integration time, so every endpoint is env-overridable
 * (FOREMAN_EP_<ID>) — correct a URL without a redeploy. Parsers are defensive:
 * they extract known fields when present and always fall back to a raw summary,
 * so a shape drift degrades to a weaker card, never a crash.
 */

import type { ProviderSpec, ProviderOutput } from './types.ts';
import { PROVIDER_IDS } from './constants.ts';

/** Read an env endpoint override, else the compiled default. */
function ep(id: string, fallback: string): string {
  const override = process.env[`FOREMAN_EP_${id}`];
  return override && override.trim() !== '' ? override.trim() : fallback;
}

/** Coerce an unknown payload to a plain object for defensive field reads. */
function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

/** First present value among candidate keys (dotted paths supported one level deep). */
function pick(o: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (k.includes('.')) {
      const [a, b] = k.split('.');
      const inner = asObj(o[a]);
      if (inner[b] !== undefined && inner[b] !== null) return inner[b];
    } else if (o[k] !== undefined && o[k] !== null) {
      return o[k];
    }
  }
  return undefined;
}

/** Compact an unknown value to a one-line string for a summary fallback. */
function oneLine(v: unknown, max = 160): string {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/* ── CertiK (1965) — security leg. Cheap, credible, homepage-featured. ──────── */
const CERTIK: ProviderSpec = {
  id: PROVIDER_IDS.CERTIK, // "1965"
  name: 'CertiK Token Scan',
  endpoint: ep(PROVIDER_IDS.CERTIK, 'https://x402.certik.com/xlayer/scan'),
  method: 'POST',
  priceUsd: 0.001,
  buildRequest(target) {
    return { url: this.endpoint, body: { address: target, chainId: 196 } };
  },
  parse(raw): ProviderOutput {
    const o = asObj(raw);
    const score = pick(o, ['risk_score', 'riskScore', 'score', 'security_score']);
    const findings = pick(o, ['findings', 'issues', 'alerts']);
    const label = pick(o, ['risk', 'risk_level', 'verdict', 'label']);
    const nFindings = Array.isArray(findings) ? findings.length : undefined;
    const summary =
      score !== undefined || label !== undefined
        ? `Security: ${label ?? 'scored'} (risk ${score ?? 'n/a'}${
            nFindings !== undefined ? `, ${nFindings} finding(s)` : ''
          })`
        : `Security scan: ${oneLine(raw)}`;
    return {
      agentId: PROVIDER_IDS.CERTIK,
      summary,
      fields: { risk_score: score ?? null, risk_label: label ?? null, findings: findings ?? null },
      raw,
    };
  },
};

/* ── Onchain Data Explorer (2023) — OKX first-party, 180+ chains. Data leg. ── */
const ONCHAIN_DATA_EXPLORER: ProviderSpec = {
  id: PROVIDER_IDS.ONCHAIN_DATA_EXPLORER, // "2023"
  name: 'Onchain Data Explorer',
  endpoint: ep(PROVIDER_IDS.ONCHAIN_DATA_EXPLORER, 'https://x402.okx.ai/onchain-data-explorer/query'),
  method: 'POST',
  priceUsd: 0.5,
  buildRequest(target) {
    return { url: this.endpoint, body: { address: target, chainId: 196 } };
  },
  parse(raw): ProviderOutput {
    const o = asObj(raw);
    const bal = pick(o, ['balance', 'native_balance', 'balanceUsd', 'value_usd']);
    const txs = pick(o, ['tx_count', 'txCount', 'transactions', 'activity']);
    const holders = pick(o, ['holders', 'holder_count']);
    const nTx = Array.isArray(txs) ? txs.length : txs;
    const summary =
      bal !== undefined || nTx !== undefined || holders !== undefined
        ? `Onchain: balance ${bal ?? 'n/a'}, activity ${nTx ?? 'n/a'}${
            holders !== undefined ? `, ${holders} holders` : ''
          }`
        : `Onchain data: ${oneLine(raw)}`;
    return {
      agentId: PROVIDER_IDS.ONCHAIN_DATA_EXPLORER,
      summary,
      fields: { balance: bal ?? null, activity: nTx ?? null, holders: holders ?? null },
      raw,
    };
  },
};

/* ── AlphaCopy (1500) — signal leg. Verified x402 stream (169 sold). ───────── */
const ALPHACOPY: ProviderSpec = {
  id: PROVIDER_IDS.ALPHACOPY, // "1500"
  name: 'AlphaCopy Signals',
  endpoint: ep(PROVIDER_IDS.ALPHACOPY, 'https://alphacopy.defimaxi.win/x402/signals/stream'),
  method: 'GET',
  priceUsd: 0.5,
  buildRequest(target) {
    const u = new URL(this.endpoint);
    u.searchParams.set('token', target);
    u.searchParams.set('chainId', '196');
    return { url: u.toString() };
  },
  parse(raw): ProviderOutput {
    const o = asObj(raw);
    const signal = pick(o, ['signal', 'action', 'recommendation', 'side']);
    const conf = pick(o, ['confidence', 'score', 'strength']);
    const summary =
      signal !== undefined
        ? `Signal: ${signal}${conf !== undefined ? ` (confidence ${conf})` : ''}`
        : `Signal: ${oneLine(raw)}`;
    return {
      agentId: PROVIDER_IDS.ALPHACOPY,
      summary,
      fields: { signal: signal ?? null, confidence: conf ?? null },
      raw,
    };
  },
};

/* ── Ethy AI (1851) — alternate signal leg. Verified x402 endpoints. ──────── */
const ETHY_AI: ProviderSpec = {
  id: PROVIDER_IDS.ETHY_AI, // "1851"
  name: 'Ethy AI',
  endpoint: ep(PROVIDER_IDS.ETHY_AI, 'https://api.ethyai.app/paid/v1/xlayer/analyze'),
  method: 'POST',
  priceUsd: 0.5,
  buildRequest(target) {
    return { url: this.endpoint, body: { token: target, chainId: 196 } };
  },
  parse(raw): ProviderOutput {
    const o = asObj(raw);
    const signal = pick(o, ['signal', 'sentiment', 'recommendation', 'verdict']);
    const conf = pick(o, ['confidence', 'score']);
    const summary =
      signal !== undefined
        ? `Signal (Ethy): ${signal}${conf !== undefined ? ` (confidence ${conf})` : ''}`
        : `Signal (Ethy): ${oneLine(raw)}`;
    return {
      agentId: PROVIDER_IDS.ETHY_AI,
      summary,
      fields: { signal: signal ?? null, confidence: conf ?? null },
      raw,
    };
  },
};

/** Every hireable provider, keyed by agent id. */
export const REGISTRY: Record<string, ProviderSpec> = {
  [CERTIK.id]: CERTIK,
  [ONCHAIN_DATA_EXPLORER.id]: ONCHAIN_DATA_EXPLORER,
  [ALPHACOPY.id]: ALPHACOPY,
  [ETHY_AI.id]: ETHY_AI,
};

export { CERTIK, ONCHAIN_DATA_EXPLORER, ALPHACOPY, ETHY_AI };

/** The default signal provider (AlphaCopy); Ethy AI is the hot spare. */
export const SIGNAL_PRIMARY = ALPHACOPY;
export const SIGNAL_SPARE = ETHY_AI;
