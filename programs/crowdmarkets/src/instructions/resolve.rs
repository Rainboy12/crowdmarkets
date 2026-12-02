use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::Market;

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub winner: u8,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    #[account(mut, has_one = creator)]
    pub market: Account<'info, Market>,
    pub creator: Signer<'info>,
}

pub fn handle_resolve(ctx: Context<Resolve>, winner: u8) -> Result<()> {
    require!(
        winner == OUTCOME_YES || winner == OUTCOME_NO,
        ErrorCode::InvalidWinner
    );

    let market = &mut ctx.accounts.market;
    require!(!market.resolved, ErrorCode::MarketResolved);
    let now = Clock::get()?.unix_timestamp;
    require!(now >= market.end_time, ErrorCode::ResolveTooEarly);

    market.resolved = true;
    market.winner = winner;

    emit!(MarketResolved {
        market: market.key(),
        winner,
    });

    Ok(())
}
