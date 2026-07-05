/**
 * FOREMAN — ERC-8004 discovery via 8004scan.io.
 *
 * 8004scan indexes the ERC-8004 registry on X Layer (chain 196) — the live
 * substrate of x402-capable agents Foreman can hire beyond its curated roster.
 *
 * HONESTY CONTRACT (pitch discipline): 8004scan reputation scores are ALL ZERO
 * today, so this is DISCOVERY ONLY — never route or rank on score, never claim
 * "reputation-routing." Foreman *generates* the first ratings by hiring+paying,
 * it does not consume them. Discovery augments the curated roster; the curated
 * REGISTRY stays the reliable spine and this is best-effort enrichment that
 * returns [] on any failure rather than sinking a composition.
 */

import { CHAIN_ID, SCAN_8004_BASE } from './constants.ts';

/** A discovered agent from the ERC-8004 index. `score` is present but ALWAYS 0. */
export interface DiscoveredAgent {
  agentId: string;
  name: string;
  /** Advertised x402 endpoint if the index exposes one. */
  endpoint?: string;
  /** True if the agent advertises x402 support. */
  x402: boolean;
  /** ERC-8004 reputation — currently always 0. Kept for shape; do NOT rank on it. */
  score: number;
}

type FetchLike = (url: string, init?: unknown) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

/** Coerce unknown to object for defensive reads. */
function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

/** Normalize one raw index row into a DiscoveredAgent (defensive across shapes). */
function toAgent(row: unknown): DiscoveredAgent | null {
  const o = asObj(row);
  const agentId = o.agentId ?? o.id ?? o.agent_id;
  if (agentId === undefined || agentId === null) return null;
  const endpoint = o.endpoint ?? o.url ?? o.x402_endpoint;
  const x402 =
    o.x402 === true ||
    o.supportsX402 === true ||
    typeof endpoint === 'string';
  return {
    agentId: String(agentId),
    name: String(o.name ?? o.title ?? `agent-${agentId}`),
    endpoint: typeof endpoint === 'string' ? endpoint : undefined,
    x402: Boolean(x402),
    score: 0, // enforced: index scores are all zero; never trust a nonzero here for routing
  };
}

/**
 * Discover x402-capable agents on chain 196 from 8004scan. Best-effort: any
 * network/parse failure returns [] so a composition can fall back to the curated
 * roster. `fetchImpl` is injectable for tests. Endpoint is env-overridable
 * (FOREMAN_8004SCAN_API) because the public index path is finalized at integration.
 */
export async function discoverAgents(opts?: {
  fetchImpl?: FetchLike;
  x402Only?: boolean;
  limit?: number;
}): Promise<DiscoveredAgent[]> {
  const fetchImpl = (opts?.fetchImpl ?? (globalThis.fetch as unknown as FetchLike)) as FetchLike;
  const x402Only = opts?.x402Only ?? true;
  const limit = opts?.limit ?? 50;
  const base = process.env.FOREMAN_8004SCAN_API?.trim() || `${SCAN_8004_BASE}/api/agents`;

  try {
    const url = `${base}?chainId=${CHAIN_ID}`;
    const res = await fetchImpl(url);
    if (!res.ok) return [];
    const body = await res.json();
    // Accept either a bare array or { agents: [...] } / { data: [...] }.
    const rows: unknown[] = Array.isArray(body)
      ? body
      : (asObj(body).agents as unknown[]) ?? (asObj(body).data as unknown[]) ?? [];
    const agents = rows
      .map(toAgent)
      .filter((a): a is DiscoveredAgent => a !== null)
      .filter((a) => (x402Only ? a.x402 : true));
    return agents.slice(0, limit);
  } catch {
    return [];
  }
}
