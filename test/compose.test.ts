import { describe, it, expect } from 'vitest';
import { compose, decompose, DEFAULT_FOREMAN_FEE_USD } from '../src/compose.ts';
import type { ComposeInput, HiredResult, ProviderSpec } from '../src/types.ts';
import { mockPay } from '../src/mock.ts';
import { testSpec } from './helpers.ts';
import { PROVIDER_IDS } from '../src/constants.ts';

const base: ComposeInput = { target: '0xtoken', depth: 'brief', include_security: false };

describe('compose — decompose roster selection', () => {
  it('brief without security = data + signal only (2 legs)', () => {
    const roster = decompose({ ...base, depth: 'brief', include_security: false });
    expect(roster).toHaveLength(2);
    expect(roster.map((s) => s.id)).not.toContain(PROVIDER_IDS.CERTIK);
  });

  it('brief WITH include_security adds the CertiK security leg', () => {
    const roster = decompose({ ...base, include_security: true });
    expect(roster.map((s) => s.id)).toContain(PROVIDER_IDS.CERTIK);
  });

  it('full always includes security even when include_security is false', () => {
    const roster = decompose({ ...base, depth: 'full', include_security: false });
    expect(roster.map((s) => s.id)).toContain(PROVIDER_IDS.CERTIK);
  });
});

describe('compose — folds outputs into a verdict card', () => {
  it('produces a verdict, per-provider results, synthesis, evidence, accounting', async () => {
    const res = await compose({ ...base, depth: 'full', include_security: true }, { pay: mockPay() });
    expect(res.verdict).toMatch(/Composed verdict for 0xtoken/);
    expect(res.per_provider.length).toBe(3);
    expect(res.per_provider.every((h) => h.status === 'paid')).toBe(true);
    expect(res.synthesis.split('\n')).toHaveLength(3);
    expect(res.evidence.every((e) => e.tx_url?.includes('/x-layer/'))).toBe(true);
  });

  it('accounting sums only paid legs + adds the flat Foreman fee', async () => {
    // Custom roster with known prices; ODE-like 0.5 + signal 0.5 + CertiK 0.001.
    const roster: ProviderSpec[] = [
      testSpec({ id: 'a', priceUsd: 0.5 }),
      testSpec({ id: 'b', priceUsd: 0.5 }),
      testSpec({ id: 'c', priceUsd: 0.001 }),
    ];
    const res = await compose(base, { pay: mockPay(), roster, foremanFeeUsd: 0.5 });
    expect(res.accounting.downstream_usd).toBeCloseTo(1.001, 6);
    expect(res.accounting.foreman_fee_usd).toBe(0.5);
    expect(res.accounting.total_usd).toBeCloseTo(1.501, 6);
    expect(res.accounting.paid_count).toBe(3);
    expect(res.accounting.failed_count).toBe(0);
  });

  it('defaults the Foreman fee to 0.5 USD', async () => {
    const res = await compose(base, { pay: mockPay(), roster: [testSpec({ id: 'a', priceUsd: 0.5 })] });
    expect(res.accounting.foreman_fee_usd).toBe(DEFAULT_FOREMAN_FEE_USD);
  });
});

describe('compose — graceful degradation', () => {
  const okThenFail = (): ((s: ProviderSpec, t: string) => Promise<HiredResult>) => {
    return async (spec) =>
      spec.id === 'bad'
        ? { provider: spec.id, output: null, payment_tx_hash: null, status: 'failed', note: 'down' }
        : { provider: spec.id, output: { agentId: spec.id, summary: 'good', fields: {}, raw: {} }, payment_tx_hash: '0xok', status: 'paid' };
  };

  it('one failed leg annotates instead of crashing the card', async () => {
    const roster = [testSpec({ id: 'good', priceUsd: 0.5 }), testSpec({ id: 'bad', priceUsd: 0.5 })];
    const res = await compose(base, { pay: okThenFail(), roster });
    expect(res.per_provider.find((h) => h.provider === 'bad')?.status).toBe('failed');
    expect(res.accounting.paid_count).toBe(1);
    expect(res.accounting.failed_count).toBe(1);
    expect(res.accounting.downstream_usd).toBe(0.5); // failed leg not billed
    expect(res.synthesis).toMatch(/unavailable/);
  });

  it('a rejected pay promise becomes a failed leg, not an exception', async () => {
    const roster = [testSpec({ id: 'x', priceUsd: 0.5 })];
    const res = await compose(base, { pay: async () => { throw new Error('kaboom'); }, roster });
    expect(res.per_provider[0].status).toBe('failed');
    expect(res.per_provider[0].note).toMatch(/kaboom|pay threw/);
  });

  it('zero paid legs still returns a card (verdict says so)', async () => {
    const roster = [testSpec({ id: 'x', priceUsd: 0.5 })];
    const res = await compose(base, {
      pay: async (s) => ({ provider: s.id, output: null, payment_tx_hash: null, status: 'failed', note: 'down' }),
      roster,
    });
    expect(res.verdict).toMatch(/No verdict/);
    expect(res.evidence[0].payment_tx_hash).toBeNull();
    expect(res.evidence[0].tx_url).toBeNull();
  });
});
