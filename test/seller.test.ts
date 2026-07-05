import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { usdToUsdt0Atomic, sellerConfigured, createSellerMiddleware } from '../src/seller.ts';

const CREDS = ['OKX_X402_KEY', 'OKX_X402_SECRET', 'OKX_X402_PASSPHRASE', 'X402_PAY_TO'];

describe('seller — USDT0 atomic pricing (6 decimals)', () => {
  it('1.5 USD → 1_500_000 atomic units', () => {
    expect(usdToUsdt0Atomic(1.5)).toBe('1500000');
  });
  it('0.001 USD → 1_000 atomic units (CertiK day-1 price)', () => {
    expect(usdToUsdt0Atomic(0.001)).toBe('1000');
  });
  it('rounds cleanly to avoid float dust', () => {
    expect(usdToUsdt0Atomic(0.1)).toBe('100000');
  });
});

describe('seller — credential gating', () => {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => { for (const k of CREDS) { saved[k] = process.env[k]; delete process.env[k]; } });
  afterEach(() => { for (const k of CREDS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

  it('sellerConfigured is false when creds are missing', () => {
    expect(sellerConfigured()).toBe(false);
  });

  it('createSellerMiddleware returns null when unconfigured (route stays open)', async () => {
    expect(await createSellerMiddleware()).toBeNull();
  });

  it('sellerConfigured is true only when ALL four creds are present', () => {
    process.env.OKX_X402_KEY = 'k';
    process.env.OKX_X402_SECRET = 's';
    process.env.OKX_X402_PASSPHRASE = 'p';
    expect(sellerConfigured()).toBe(false); // still missing X402_PAY_TO
    process.env.X402_PAY_TO = '0xpay';
    expect(sellerConfigured()).toBe(true);
  });
});
