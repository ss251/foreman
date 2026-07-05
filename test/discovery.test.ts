import { describe, it, expect } from 'vitest';
import { discoverAgents } from '../src/discovery.ts';

function fakeFetch(body: unknown, ok = true, status = 200) {
  return async () => ({ ok, status, json: async () => body });
}

describe('discovery — 8004scan ERC-8004 index', () => {
  it('parses a bare array of agents', async () => {
    const agents = await discoverAgents({
      fetchImpl: fakeFetch([{ agentId: '1965', name: 'CertiK', x402: true }]),
    });
    expect(agents).toHaveLength(1);
    expect(agents[0].agentId).toBe('1965');
    expect(agents[0].name).toBe('CertiK');
  });

  it('parses { agents: [...] } and { data: [...] } envelopes', async () => {
    const a = await discoverAgents({ fetchImpl: fakeFetch({ agents: [{ id: '1', endpoint: 'https://x' }] }) });
    const b = await discoverAgents({ fetchImpl: fakeFetch({ data: [{ id: '2', endpoint: 'https://y' }] }) });
    expect(a[0].agentId).toBe('1');
    expect(b[0].agentId).toBe('2');
  });

  it('infers x402 support from an advertised endpoint', async () => {
    const agents = await discoverAgents({ fetchImpl: fakeFetch([{ id: '3', url: 'https://z/x402' }]) });
    expect(agents[0].x402).toBe(true);
    expect(agents[0].endpoint).toBe('https://z/x402');
  });

  it('filters to x402-only by default', async () => {
    const agents = await discoverAgents({
      fetchImpl: fakeFetch([{ id: '1', x402: true }, { id: '2' /* no x402 */ }]),
    });
    expect(agents.map((a) => a.agentId)).toEqual(['1']);
  });

  it('enforces score=0 (discovery only, never reputation-routing)', async () => {
    const agents = await discoverAgents({
      fetchImpl: fakeFetch([{ id: '1', x402: true, score: 999 }]),
    });
    expect(agents[0].score).toBe(0);
  });

  it('respects the limit', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: String(i), x402: true }));
    const agents = await discoverAgents({ fetchImpl: fakeFetch(rows), limit: 3 });
    expect(agents).toHaveLength(3);
  });

  it('returns [] on a non-ok response (best-effort, roster stays the spine)', async () => {
    const agents = await discoverAgents({ fetchImpl: fakeFetch([], false, 503) });
    expect(agents).toEqual([]);
  });

  it('returns [] when fetch throws', async () => {
    const agents = await discoverAgents({ fetchImpl: async () => { throw new Error('offline'); } });
    expect(agents).toEqual([]);
  });

  it('drops rows with no agent id', async () => {
    const agents = await discoverAgents({ fetchImpl: fakeFetch([{ name: 'nameless', x402: true }]) });
    expect(agents).toEqual([]);
  });
});
