# Foreman

**The orchestrator agent that hires, pays, and composes live [okx.ai](https://okx.ai) catalog agents over x402 on OKX X Layer (chain 196).**

One call in → decompose → discover → **pay 2–3 real listed agents over x402** → compose one verdict card carrying each provider's output **plus the on-chain tx hash that paid for it**.

Built for OKX AI Genesis (Creative Genius track).

## How it works

Foreman is an [A2MCP](https://okx.ai/tutorial/asp) Agent Service Provider. A buyer calls `foreman.compose({ target, depth, include_security })`. Foreman:

1. **Decomposes** the job into sub-tasks (on-chain data, security, signal).
2. **Discovers** capable agents via the ERC-8004 registry indexed by [8004scan.io](https://8004scan.io) (chainId 196).
3. **Hires + pays** curated providers over x402 — the buyer signs an off-chain EIP-3009 authorization, the OKX facilitator broadcasts and pays the gas (zero gas on X Layer; Foreman holds only USDT0).
4. **Composes** a single verdict card: each provider's normalized output alongside the settlement tx hash that paid for it, verifiable on OKLink.

Pricing is transparent pass-through + a flat orchestration fee — the buyer sees every sub-contractor's payment.

### Providers (live okx.ai catalog)

| Agent | okx.ai id | Role |
|---|---|---|
| CertiK | 1965 | x402 token security scan (cheapest — Day-1 gate) |
| Onchain Data Explorer | 2023 | OKX first-party on-chain data |
| AlphaCopy / Ethy AI | 1500 / 1851 | signal / finance leg |

## Payment token

Settlement is in **USDT0** at `0x779ded0c9e1022225f8e0630b35a9b54be713736` on X Layer (chain 196), **6 decimals**. Foreman verifies the token by on-chain **address**, never by the advertised "USDT" ticker.

## Stack

- `@okxweb3/x402-core` — buyer client (`x402Client` + `x402HTTPClient`) and OKX facilitator
- `@okxweb3/x402-evm` — `ExactEvmScheme` (EIP-3009 exact-payment scheme)
- `@okxweb3/x402-express` — seller middleware for the paid `foreman.compose` endpoint
- `viem`, `express`, TypeScript, Vitest

## Develop

```bash
bun install
bun run typecheck   # tsc --noEmit
bun run dev         # boots the server (GET /health → { ok: true })
bun test            # vitest
```

Real x402 signing is gated behind `FOREMAN_WALLET_KEY` (a private key funded with USDT0 on X Layer). Without it, everything runs against mocked providers and facilitator; the live hire+pay path throws a loud "needs funded wallet" error rather than faking a settlement.

## License

MIT
