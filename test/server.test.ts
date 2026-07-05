import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../src/server.ts';
import { mockPay } from '../src/mock.ts';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = createApp({ pay: mockPay() });
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('server — /health', () => {
  it('reports service liveness', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe('foreman');
  });
});

describe('server — POST /compose', () => {
  it('400s when target is missing', async () => {
    const res = await fetch(`${baseUrl}/compose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depth: 'brief' }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/target is required/);
  });

  it('returns a composed verdict card for a valid target', async () => {
    const res = await fetch(`${baseUrl}/compose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: '0xtoken', depth: 'full', include_security: true }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verdict).toMatch(/Composed verdict for 0xtoken/);
    expect(body.per_provider.length).toBe(3);
    expect(body.accounting.paid_count).toBe(3);
    expect(body.evidence.every((e: { tx_url: string }) => e.tx_url.includes('/x-layer/'))).toBe(true);
  });

  it('defaults depth=brief and include_security=true when omitted', async () => {
    const res = await fetch(`${baseUrl}/compose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: '0xtoken' }),
    });
    const body = await res.json();
    // brief + security default = data + signal + certik = 3 legs
    expect(body.per_provider.length).toBe(3);
  });
});
