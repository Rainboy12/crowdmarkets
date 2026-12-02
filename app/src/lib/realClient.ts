// ---------------------------------------------------------------------------
// REAL CLIENT — Anchor program client (to be implemented when the program
// agent delivers the program ID + IDL).
//
// Contract it must implement (from the program spec):
//   Program name: crowdmarkets
//   Market PDA seeds: ["market", creator, id as LE bytes]
//     fields: creator, question, end_time (i64), q_yes, q_no, resolved,
//             winner (0/1/2)
//   Position PDA seeds: ["position", market, user]
//     fields: yes_shares, no_shares
//   Instructions:
//     create_market(question, end_time, id)
//     buy(market, outcome 1=YES/2=NO, shares)
//     sell(market, outcome, shares)
//     resolve(market, winner)
//     claim(market)
//   All SOL-native, no SPL tokens. Creator seeds ~69,314,718 lamports
//   (b * ln 2) subsidy at creation. LMSR b = 100,000,000 lamports.
//
// Implementation plan (fill in on IDL arrival):
//   1. Drop the generated IDL JSON into src/lib/idl/crowdmarkets.json and set
//      VITE_PROGRAM_ID in .env.
//   2. Build an Anchor Program with @coral-xyz/anchor, derive the Market and
//      Position PDAs, and implement each MarketClient method with
//      program.methods.<ix>(...).accounts({...}).rpc().
//   3. listMarkets() via program.account.market.all().
//   4. Set VITE_USE_MOCK=false and verify against devnet.
// Until then every method throws a clear error so a misconfigured deploy
// fails loudly instead of silently showing mock data as real.
// ---------------------------------------------------------------------------

import type { ClientDeps, MarketClient } from './marketClient';

export function createRealClient(_deps: ClientDeps): MarketClient {
  const notReady = (): never => {
    throw new Error(
      'On-chain client not wired yet: program ID / IDL not delivered. ' +
        'Set VITE_USE_MOCK=true to use the demo client, or add the IDL to src/lib/idl/ and implement realClient.ts.',
    );
  };
  return {
    source: 'on-chain',
    listMarkets: async () => notReady(),
    getMarket: async () => notReady(),
    getPosition: async () => notReady(),
    createMarket: async () => notReady(),
    buy: async () => notReady(),
    sell: async () => notReady(),
    resolve: async () => notReady(),
    claim: async () => notReady(),
  };
}
