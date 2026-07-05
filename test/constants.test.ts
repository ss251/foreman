import { describe, it, expect } from 'vitest';
import {
  assertUsdt0,
  oklinkTxUrl,
  USDT0_ADDRESS,
  USDT0_DECIMALS,
  NETWORK,
  CHAIN_ID,
} from '../src/constants.ts';

describe('constants — USDT0 identity guard (the mismatch trap)', () => {
  it('USDT0 has 6 decimals, not 18', () => {
    expect(USDT0_DECIMALS).toBe(6);
  });

  it('network + chain id are X Layer', () => {
    expect(NETWORK).toBe('eip155:196');
    expect(CHAIN_ID).toBe(196);
  });

  it('accepts the canonical USDT0 address', () => {
    expect(() => assertUsdt0(USDT0_ADDRESS)).not.toThrow();
  });

  it('accepts the address case-insensitively (checksummed or lower)', () => {
    expect(() => assertUsdt0(USDT0_ADDRESS.toUpperCase())).not.toThrow();
  });

  it('THROWS on any other address — refuses to pay the wrong token', () => {
    expect(() => assertUsdt0('0x0000000000000000000000000000000000000001')).toThrow(/mismatch/i);
  });

  it('rejects an empty asset', () => {
    expect(() => assertUsdt0('')).toThrow();
  });
});

describe('constants — oklink evidence url', () => {
  it('builds an X Layer explorer tx url', () => {
    const url = oklinkTxUrl('0xdeadbeef');
    expect(url).toContain('/x-layer/');
    expect(url).toContain('0xdeadbeef');
  });
});
