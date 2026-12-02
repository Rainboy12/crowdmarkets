use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::lmsr;
use crate::state::{Market, Position};

#[event]
pub struct Trade {
    pub market: Pubkey,
    pub user: Pubkey,
    pub outcome: u8,
    pub shares: u64,
    /// Lamports paid (buy) or received (sell).
    pub amount: u64,
    pub is_buy: bool,
}

#[derive(Accounts)]
pub struct Buy<'info> {
    #[account(mut)]
    pub market: Account<'info, Market>,
    /// Position PDA: ["position", market, user]. Created on first buy.
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub position: Account<'info, Position>,
    #[account(mut)]
    pub user: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_buy(ctx: Context<Buy>, outcome: u8, shares: u64) -> Result<()> {
    require!(
        outcome == OUTCOME_YES || outcome == OUTCOME_NO,
        ErrorCode::InvalidOutcome
    );
    require!(shares > 0, ErrorCode::ZeroShares);

    let market = &mut ctx.accounts.market;
    require!(!market.resolved, ErrorCode::MarketResolved);
    let now = Clock::get()?.unix_timestamp;
    require!(now < market.end_time, ErrorCode::MarketEnded);

    // LMSR cost, rounded UP.
    let cost = lmsr::buy_cost(market.q_yes, market.q_no, outcome, shares);

    // Volume accumulates the paid LMSR cost.
    market.volume = market
        .volume
        .checked_add(cost)
        .ok_or(ErrorCode::ArithmeticError)?;

    // User pays the cost into the market PDA vault.
    let cpi_ctx = CpiContext::new(
        ctx.accounts.system_program.key(),
        system_program::Transfer {
            from: ctx.accounts.user.to_account_info(),
            to: market.to_account_info(),
        },
    );
    system_program::transfer(cpi_ctx, cost)?;

    match outcome {
        OUTCOME_YES => {
            market.q_yes = market
                .q_yes
                .checked_add(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
            ctx.accounts.position.yes_shares = ctx
                .accounts
                .position
                .yes_shares
                .checked_add(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
        }
        _ => {
            market.q_no = market
                .q_no
                .checked_add(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
            ctx.accounts.position.no_shares = ctx
                .accounts
                .position
                .no_shares
                .checked_add(shares)
                .ok_or(ErrorCode::ArithmeticError)?;
        }
    }

    emit!(Trade {
        market: market.key(),
        user: ctx.accounts.user.key(),
        outcome,
        shares,
        amount: cost,
        is_buy: true,
    });

    Ok(())
}
