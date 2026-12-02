use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::lmsr;
use crate::state::{Market, Position};
use crate::instructions::buy::Trade;

#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,
    /// Position PDA: ["position", market, user]. Must already exist.
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub position: Account<'info, Position>,
    #[account(mut)]
    pub user: Signer<'info>,
}

pub fn handle_sell(ctx: Context<Sell>, outcome: u8, shares: u64) -> Result<()> {
    require!(
        outcome == OUTCOME_YES || outcome == OUTCOME_NO,
        ErrorCode::InvalidOutcome
    );
    require!(shares > 0, ErrorCode::ZeroShares);

    let market = &mut ctx.accounts.market;
    require!(!market.resolved, ErrorCode::MarketResolved);

    // LMSR refund, rounded DOWN.
    let refund = lmsr::sell_refund(market.q_yes, market.q_no, outcome, shares);

    // Volume accumulates the received LMSR proceeds.
    market.volume = market
        .volume
        .checked_add(refund)
        .ok_or(ErrorCode::ArithmeticError)?;

    match outcome {
        OUTCOME_YES => {
            require!(
                ctx.accounts.position.yes_shares >= shares,
                ErrorCode::InsufficientShares
            );
            market.q_yes = market
                .q_yes
                .checked_sub(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
            ctx.accounts.position.yes_shares -= shares;
        }
        _ => {
            require!(
                ctx.accounts.position.no_shares >= shares,
                ErrorCode::InsufficientShares
            );
            market.q_no = market
                .q_no
                .checked_sub(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
            ctx.accounts.position.no_shares -= shares;
        }
    }

    // Pay the refund out of the market PDA vault (program-owned account:
    // direct lamport move, no CPI signature needed).
    let market_info = market.to_account_info();
    let user_info = ctx.accounts.user.to_account_info();
    **market_info.try_borrow_mut_lamports()? -= refund;
    **user_info.try_borrow_mut_lamports()? += refund;

    emit!(Trade {
        market: market.key(),
        user: ctx.accounts.user.key(),
        outcome,
        shares,
        amount: refund,
        is_buy: false,
    });

    Ok(())
}
