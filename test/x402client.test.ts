import { describe, it, expect } from 'vitest';
import { payEndpoint, requireWalletEnv } from '../src/x402client.ts';
import { mockTransport } from '../src/mock.ts';
import { USDT0_ADDRESS } from '../src/constants.ts';
import { testSpec } from './helpers.ts';

describe('x402client — payEndpoint over an injected transport', () => {
  it('returns status=paid with the settlement tx hash on success', async () => {
    const spec = testSpec();
    const r = await payEndpoint(spec, '0xtoken', mockTransport({ respond: () => ({ v: 1 }) }));
    expect(r.status).toBe('paid');
    expect(r.provider).toBe(spec.id);
    expect(r.payment_tx_hash).toMatch(/^0x/);
    expect(r.output?.summary).toContain('parsed');
  });

  it('runs the provider parse over the settled body', async () => {
    const spec = testSpec({
      parse: (raw) => ({ agentId: 'x', summary: 'ok', fields: { got: raw }, raw }),
    });
    const r = await payEndpoint(spec, 't', mockTransport({ respond: () => ({ a: 9 }) }));
    expect(r.output?.fields.got).toEqual({ a: 9 });
  });

  it('degrades to status=failed (never throws) when the USDT0 asset guard rejects', async () => {
    const spec = testSpec();
    const wrongAsset = mockTransport({ assetAddress: '0xbadc0ffee0000000000000000000000000000000' });
    const r = await payEndpoint(spec, 't', wrongAsset);
    expect(r.status).toBe('failed');
    expect(r.payment_tx_hash).toBeNull();
    expect(r.note).toMatch(/mismatch|hire failed/i);
  });

  it('passes the real USDT0 address through the guard cleanly', async () => {
    const r = await payEndpoint(testSpec(), 't', mockTransport({ assetAddress: USDT0_ADDRESS }));
    expect(r.status).toBe('paid');
  });

  it('degrades to failed when the transport itself throws', async () => {
    const boom = { payAndCall: async () => { throw new Error('network down'); } };
    const r = await payEndpoint(testSpec(), 't', boom);
    expect(r.status).toBe('failed');
    expect(r.note).toContain('network down');
  });
});

describe('x402client — wallet gating', () => {
  it('requireWalletEnv throws loudly when FOREMAN_WALLET_KEY is absent', () => {
    const prev = process.env.FOREMAN_WALLET_KEY;
    delete process.env.FOREMAN_WALLET_KEY;
    try {
      expect(() => requireWalletEnv()).toThrow(/FOREMAN_WALLET_KEY/);
    } finally {
      if (prev !== undefined) process.env.FOREMAN_WALLET_KEY = prev;
    }
  });

  it('requireWalletEnv normalizes a 0x-less key', () => {
    const prev = process.env.FOREMAN_WALLET_KEY;
    process.env.FOREMAN_WALLET_KEY = 'abc123';
    try {
      expect(requireWalletEnv()).toBe('0xabc123');
    } finally {
      if (prev === undefined) delete process.env.FOREMAN_WALLET_KEY;
      else process.env.FOREMAN_WALLET_KEY = prev;
    }
  });
});
