use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Outcome must be 1 (YES) or 2 (NO)")]
    InvalidOutcome,
    #[msg("Shares must be greater than zero")]
    ZeroShares,
    #[msg("Question must be non-empty and at most 200 characters")]
    InvalidQuestion,
    #[msg("end_time must be in the future")]
    EndTimeInPast,
    #[msg("Market trading has ended")]
    MarketEnded,
    #[msg("Market is already resolved")]
    MarketResolved,
    #[msg("Market has not been resolved yet")]
    MarketNotResolved,
    #[msg("Market cannot be resolved before end_time")]
    ResolveTooEarly,
    #[msg("Winner must be 1 (YES) or 2 (NO)")]
    InvalidWinner,
    #[msg("Not enough shares held to sell")]
    InsufficientShares,
    #[msg("Position already claimed (no shares left)")]
    AlreadyClaimed,
    #[msg("Arithmetic overflow")]
    ArithmeticError,
    #[msg("No winning shares exist for this market")]
    NoWinningShares,
}
