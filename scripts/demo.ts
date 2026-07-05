/**
 * FOREMAN — end-to-end demo (funds-free).
 *
 *   bun run demo            # mock settlement, prints a full verdict card
 *   bun run demo -- 0xTOKEN # compose a specific target
 *
 * Runs the REAL decompose→hire→compose pipeline with the mock transport, so the
 * whole card (verdict, per-provider outputs, evidence trail, pass-through
 * accounting) renders without a wallet. Hashes are visibly fake (0xf00d…) —
 * proof-of-plumbing. Swap in a funded FOREMAN_WALLET_KEY to bank real hashes.
 */

import { compose } from '../src/compose.ts';
import { mockPay } from '../src/mock.ts';
import type { ComposeInput } from '../src/types.ts';

const target = process.argv[2] ?? '0x779ded0c9e1022225f8e0630b35a9b54be713736'; // USDT0 as a sample target
const input: ComposeInput = { target, depth: 'full', include_security: true };

const res = await compose(input, { pay: mockPay() });

const line = '─'.repeat(72);
console.log(`\n${line}\nFOREMAN · composed verdict card  (MOCK — no real funds moved)\n${line}`);
console.log(`target      : ${target}`);
console.log(`verdict     : ${res.verdict}\n`);
console.log('synthesis:');
console.log(res.synthesis);
console.log('\nevidence (on-chain settlement trail):');
for (const e of res.evidence) {
  console.log(`  • agent ${e.agentId}  tx ${e.payment_tx_hash ?? '—'}  ${e.tx_url ?? ''}`);
}
console.log('\naccounting (transparent pass-through):');
console.log(`  downstream paid : ${res.accounting.downstream_usd} USDT0  (${res.accounting.paid_count} agents)`);
console.log(`  foreman fee     : ${res.accounting.foreman_fee_usd} USDT0`);
console.log(`  buyer total     : ${res.accounting.total_usd} USDT0`);
console.log(`${line}\n`);
