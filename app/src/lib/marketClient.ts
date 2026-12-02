// The single chain-interaction boundary for CrowdMarkets.
//
// ALL on-chain access goes through this interface. Two implementations exist:
//   - mockClient.ts  — in-memory mock (dev scaffold, clearly labeled in the UI).
//   - realClient.ts  — Anchor program client, wired up once the program ID
//                       and IDL arrive from the program agent.
//
// Flip between them with the VITE_USE_MOCK env flag (default: mock) or by
// passing useMock explicitly to createMarketClient().

import type { Connection, PublicKey, Transaction } from '@solana/web3.js';
import type {
  BuyResult,
  ClaimResult,
  CreateMarketParams,
  Market,
  Outcome,
  Position,
  SellResult,
  TxResult,
} from './types';
import { createMockClient } from './mockClient';
import { createRealClient } from './realClient';

export type { Market, Position, Outcome, TxResult, BuyResult, SellResult, ClaimResult, CreateMarketParams };

/** Minimal wallet surface the client needs (from @solana/wallet-adapter-react). */
export interface WalletLike {
  publicKey: PublicKey | null;
  sendTransaction: (
    transaction: Transaction,
    connection: Connection,
  ) => Promise<string>;
}

export interface MarketClient {
  /** All markets, newest first. */
  listMarkets(): Promise<Market[]>;
  getMarket(pubkey: string): Promise<Market | null>;
  /** Position of `user` (base58) in `marketPubkey`. Zero shares if none. */
  getPosition(marketPubkey: string, user: string): Promise<Position>;
  /** Create a market. Requires a connected wallet. */
  createMarket(params: CreateMarketParams): Promise<{ market: Market } & TxResult>;
  /** Buy `sharesLamports` of `outcome`. Returns cost paid. */
  buy(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<BuyResult>;
  /** Sell `sharesLamports` of `outcome` back to the pool. Returns proceeds. */
  sell(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<SellResult>;
  /** Resolve a market after its end time. Creator only. */
  resolve(marketPubkey: string, winner: Outcome): Promise<TxResult>;
  /** Claim winnings for a resolved market. */
  claim(marketPubkey: string): Promise<ClaimResult>;
  /** Human-readable label for which backend is active. */
  readonly source: 'mock' | 'on-chain';
}

export interface ClientDeps {
  connection: Connection;
  /** Null when no wallet is connected; tx methods throw in that case. */
  wallet: WalletLike | null;
}

export function createMarketClient(deps: ClientDeps, useMock: boolean): MarketClient {
  return useMock ? createMockClient(deps) : createRealClient(deps);
}

/** Decide mock vs real from env. Mock is the default until the program ships. */
export function shouldUseMock(): boolean {
  const flag = import.meta.env.VITE_USE_MOCK as string | undefined;
  const programId = (import.meta.env.VITE_PROGRAM_ID as string | undefined) ?? '';
  if (flag === 'false') return false;
  if (flag === 'true') return true;
  // Default: mock unless a program id is configured.
  return programId.trim() === '';
}
