// Shared types for CrowdMarkets (mirror the on-chain Market / Position accounts).

export interface Market {
  /** Market PDA address (base58). */
  pubkey: string;
  /** On-chain market id (u64, LE bytes in PDA seeds). */
  id: number;
  /** Creator wallet address (base58). */
  creator: string;
  question: string;
  /** End time, unix seconds. */
  endTime: number;
  /** LMSR outstanding shares, lamports. */
  qYes: number;
  qNo: number;
  resolved: boolean;
  /** 0 = not resolved, 1 = YES won, 2 = NO won. */
  winner: 0 | 1 | 2;
  /** Total traded volume, lamports (buy + sell notional). */
  volumeLamports: number;
}

export interface Position {
  /** YES shares held, lamports of payout if YES wins. */
  yesShares: number;
  /** NO shares held, lamports of payout if NO wins. */
  noShares: number;
}

export type Outcome = 1 | 2; // 1 = YES, 2 = NO

export interface TxResult {
  signature: string;
}

export interface BuyResult extends TxResult {
  costLamports: number;
}

export interface SellResult extends TxResult {
  proceedsLamports: number;
}

export interface ClaimResult extends TxResult {
  payoutLamports: number;
}

export interface CreateMarketParams {
  question: string;
  endTime: number; // unix seconds
  id: number; // u64
}
