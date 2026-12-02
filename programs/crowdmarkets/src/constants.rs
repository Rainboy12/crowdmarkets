use anchor_lang::prelude::*;

/// LMSR liquidity parameter b, in lamports (0.1 SOL).
#[constant]
pub const B_LAMPORTS: u64 = 100_000_000;

/// Subsidy the market creator seeds at creation: b * ln(2) lamports.
/// 100_000_000 * 0.6931471805599453 = 69_314_718.0559... -> 69_314_718.
#[constant]
pub const SUBSIDY_LAMPORTS: u64 = 69_314_718;

/// Maximum question length in characters (internal only, not in the IDL).
pub const MAX_QUESTION_CHARS: usize = 200;

/// PDA seed for a market account.
#[constant]
pub const MARKET_SEED: &[u8] = b"market";

/// PDA seed for a position account.
#[constant]
pub const POSITION_SEED: &[u8] = b"position";

/// Outcome: YES.
#[constant]
pub const OUTCOME_YES: u8 = 1;

/// Outcome: NO.
#[constant]
pub const OUTCOME_NO: u8 = 2;

/// Winner value while the market is unresolved.
#[constant]
pub const WINNER_UNRESOLVED: u8 = 0;
