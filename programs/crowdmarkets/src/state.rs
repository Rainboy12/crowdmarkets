use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Market {
    /// Creator of the market; the only account that may resolve it.
    pub creator: Pubkey,
    /// The prediction question (max 200 chars; space reserved for 800 bytes
    /// so 200 multi-byte UTF-8 chars always fit).
    #[max_len(800)]
    pub question: String,
    /// Unix timestamp after which trading ends and resolution is allowed.
    pub end_time: i64,
    /// Total outstanding YES shares.
    pub q_yes: u64,
    /// Total outstanding NO shares.
    pub q_no: u64,
    /// Whether the market has been resolved.
    pub resolved: bool,
    /// 0 = unresolved, 1 = YES won, 2 = NO won.
    pub winner: u8,
    /// Market id, as passed to create_market (also in the PDA seeds).
    pub id: u64,
    /// Cumulative traded volume in lamports: sum of all LMSR buy costs
    /// plus all LMSR sell proceeds.
    pub volume: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    /// YES shares held by the user in this market.
    pub yes_shares: u64,
    /// NO shares held by the user in this market.
    pub no_shares: u64,
}
