/**
 * FOREMAN — Day-1 GO/NO-GO gate.
 *
 *   FOREMAN_WALLET_KEY=0x… bun run day1
 *
 * Makes ONE real programmatic x402 payment: hires CertiK's 0.001 USDT token scan
 * (agent 1965) on X Layer over the live @okxweb3 buyer loop and prints the
 * on-chain settlement hash + its OKLink URL. This is the honest pivot trigger —
 * if this cannot settle, the load-bearing primitive is broken (see
 * AGENT_STATE.md §6). Requires a funded wallet (USDT0 on chain 196); the buyer
 * pays no gas (facilitator covers it).
 *
 * Override the endpoint if the live listing path differs:
 *   FOREMAN_EP_1965=https://…  FOREMAN_WALLET_KEY=0x… bun run day1
 */

import { payEndpoint } from '../src/x402client.ts';
import { CERTIK } from '../src/providers.ts';
import { oklinkTxUrl } from '../src/constants.ts';

const target = process.argv[2] ?? '0x779ded0c9e1022225f8e0630b35a9b54be713736'; // USDT0

if (!process.env.FOREMAN_WALLET_KEY) {
  console.error(
    'NO-GO precondition: FOREMAN_WALLET_KEY is unset.\n' +
      'Fund an X Layer wallet with a little USDT0, then:\n' +
      '  FOREMAN_WALLET_KEY=0x… bun run day1',
  );
  process.exit(2);
}

console.log(`Hiring CertiK (agent ${CERTIK.id}) — ${CERTIK.priceUsd} USDT0 scan of ${target} …`);
const r = await payEndpoint(CERTIK, target); // live transport (wallet-gated)

if (r.status === 'paid' && r.payment_tx_hash) {
  console.log('\n✅ GO — real x402 settlement on X Layer.');
  console.log(`   tx     : ${r.payment_tx_hash}`);
  console.log(`   oklink : ${oklinkTxUrl(r.payment_tx_hash)}`);
  console.log(`   output : ${r.output?.summary ?? '(no summary)'}`);
  process.exit(0);
} else {
  console.error('\n❌ NO-GO — payment did not settle.');
  console.error(`   note: ${r.note ?? 'unknown failure'}`);
  console.error('   If this persists by end of Day 2 → pivot per AGENT_STATE.md §6.');
  process.exit(1);
}
