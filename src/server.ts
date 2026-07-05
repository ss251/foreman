/**
 * FOREMAN — HTTP server. Exposes `foreman.compose` as an A2MCP endpoint.
 *
 * `POST /compose` { target, depth?, include_security? } → ComposeResult.
 * When seller creds are set, the route is x402-protected (buyer pays USDT0 first);
 * otherwise it's open for dev/CI. The composition hires providers via an injected
 * pay fn: the reliability-wrapped LIVE payEndpoint when a wallet is funded, the
 * mock pay fn when FOREMAN_MOCK=1, so the endpoint is demonstrable at $0.
 */

import express from 'express';
import type { Request, Response, RequestHandler } from 'express';
import type { ComposeInput } from './types.ts';
import { compose, type ComposeDeps } from './compose.ts';
import { payEndpoint } from './x402client.ts';
import { withReliability, type PayFn } from './reliability.ts';
import { mockPay } from './mock.ts';

export interface AppDeps {
  /** How Foreman hires each provider. Defaults per env (live wallet / FOREMAN_MOCK). */
  pay?: PayFn;
  /** Optional x402 paywall mounted before /compose. */
  sellerMiddleware?: RequestHandler | null;
  /** Foreman's flat fee (USD) shown in accounting. */
  foremanFeeUsd?: number;
}

/** Pick the default pay fn from env: mock when FOREMAN_MOCK, else live+reliability. */
export function defaultPay(): PayFn {
  if (process.env.FOREMAN_MOCK === '1') return mockPay();
  return withReliability((spec, target) => payEndpoint(spec, target));
}

/** Parse + validate the compose request body into a ComposeInput. */
function parseComposeBody(body: unknown): ComposeInput | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const target = typeof b.target === 'string' ? b.target.trim() : '';
  if (!target) return { error: 'target is required (token address / contract / query string)' };
  const depth = b.depth === 'full' ? 'full' : 'brief';
  const include_security = b.include_security === undefined ? true : Boolean(b.include_security);
  return { target, depth, include_security };
}

/** Build the Foreman express app. Pure of side effects — bind a port separately. */
export function createApp(deps: AppDeps = {}): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'foreman', mock: process.env.FOREMAN_MOCK === '1' });
  });

  const pay = deps.pay ?? defaultPay();
  const composeDeps: ComposeDeps = { pay, foremanFeeUsd: deps.foremanFeeUsd };

  // x402 paywall (if configured) guards /compose — buyer pays before we compose.
  if (deps.sellerMiddleware) app.use(deps.sellerMiddleware);

  app.post('/compose', async (req: Request, res: Response) => {
    const parsed = parseComposeBody(req.body);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    try {
      const result = await compose(parsed, composeDeps);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: `compose failed: ${(err as Error).message}` });
    }
  });

  return app;
}

// Live boot — only when run directly, so tests import createApp without a port.
if (import.meta.main) {
  const { createSellerMiddleware } = await import('./seller.ts');
  const sellerMiddleware = await createSellerMiddleware();
  const app = createApp({ sellerMiddleware });
  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, () => {
    const mode = process.env.FOREMAN_MOCK === '1' ? 'MOCK' : 'LIVE';
    const paid = sellerMiddleware ? 'x402-PAID' : 'open';
    console.log(`foreman listening on :${PORT} [${mode}, /compose ${paid}]`);
  });
}

/** Backwards-compatible default app (open, env-driven pay). */
export const app = createApp();
