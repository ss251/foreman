import { describe, it, expect } from 'vitest';
import {
  CERTIK,
  ONCHAIN_DATA_EXPLORER,
  ALPHACOPY,
  ETHY_AI,
  REGISTRY,
  SIGNAL_PRIMARY,
} from '../src/providers.ts';
import { PROVIDER_IDS } from '../src/constants.ts';

describe('providers — registry wiring', () => {
  it('registers all four curated agents by their catalog ids', () => {
    expect(Object.keys(REGISTRY).sort()).toEqual(
      [PROVIDER_IDS.CERTIK, PROVIDER_IDS.ONCHAIN_DATA_EXPLORER, PROVIDER_IDS.ALPHACOPY, PROVIDER_IDS.ETHY_AI].sort(),
    );
  });

  it('CertiK is the cheap security leg (0.001 USDT) for the Day-1 gate', () => {
    expect(CERTIK.priceUsd).toBe(0.001);
    expect(CERTIK.id).toBe('1965');
  });

  it('AlphaCopy is the primary signal provider', () => {
    expect(SIGNAL_PRIMARY.id).toBe(ALPHACOPY.id);
  });
});

describe('providers — buildRequest shaping', () => {
  it('CertiK POSTs the target address + chainId 196', () => {
    const { url, body } = CERTIK.buildRequest('0xabc');
    expect(url).toBe(CERTIK.endpoint);
    expect(body).toEqual({ address: '0xabc', chainId: 196 });
  });

  it('Onchain Data Explorer POSTs the target address', () => {
    const { body } = ONCHAIN_DATA_EXPLORER.buildRequest('0xdef');
    expect(body).toMatchObject({ address: '0xdef', chainId: 196 });
  });

  it('AlphaCopy GETs with token + chainId query params', () => {
    const { url, body } = ALPHACOPY.buildRequest('0xfeed');
    expect(body).toBeUndefined();
    expect(url).toContain('token=0xfeed');
    expect(url).toContain('chainId=196');
  });

  it('Ethy AI POSTs the token', () => {
    const { body } = ETHY_AI.buildRequest('0x01');
    expect(body).toMatchObject({ token: '0x01', chainId: 196 });
  });
});

describe('providers — defensive parsers', () => {
  it('CertiK parse extracts risk score + label when present', () => {
    const out = CERTIK.parse({ risk_score: 12, risk: 'low', findings: [] });
    expect(out.agentId).toBe('1965');
    expect(out.summary).toMatch(/low/);
    expect(out.fields.risk_score).toBe(12);
  });

  it('CertiK parse falls back to a raw summary on an unknown shape', () => {
    const out = CERTIK.parse('totally-unexpected');
    expect(out.summary).toMatch(/Security scan:/);
    expect(out.raw).toBe('totally-unexpected');
  });

  it('ODE parse extracts balance + activity', () => {
    const out = ONCHAIN_DATA_EXPLORER.parse({ balance: '10', tx_count: 5, holders: 2 });
    expect(out.fields.balance).toBe('10');
    expect(out.fields.activity).toBe(5);
    expect(out.summary).toMatch(/2 holders/);
  });

  it('AlphaCopy parse extracts signal + confidence', () => {
    const out = ALPHACOPY.parse({ signal: 'accumulate', confidence: 0.7 });
    expect(out.fields.signal).toBe('accumulate');
    expect(out.summary).toMatch(/accumulate/);
  });

  it('Ethy AI parse reads the sentiment field', () => {
    const out = ETHY_AI.parse({ sentiment: 'neutral', confidence: 0.5 });
    expect(out.fields.signal).toBe('neutral');
  });

  it('parsers never throw on null/garbage input', () => {
    for (const spec of Object.values(REGISTRY)) {
      expect(() => spec.parse(null)).not.toThrow();
      expect(() => spec.parse(42)).not.toThrow();
    }
  });
});
