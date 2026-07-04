/**
 * FOREMAN — HTTP server (minimal boot).
 *
 * Day-6 goal is to wrap `foreman.compose` as an x402-protected A2MCP endpoint
 * using @okxweb3/x402-express seller middleware. For now this boots a health
 * check so the scaffold is verifiably runnable; the server module agent adds the
 * paid /compose route.
 */

import express from 'express';
import type { Request, Response } from 'express';

export const app = express();

app.use(express.json());

app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

const PORT = Number(process.env.PORT ?? 3000);

// Only listen when run directly, so tests can import `app` without binding a port.
if (import.meta.main) {
  app.listen(PORT, () => {
    console.log(`foreman listening on :${PORT}`);
  });
}
