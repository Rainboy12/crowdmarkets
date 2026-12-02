use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Market, Position};

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub user: Pubkey,
    pub payout: u64,
}

#[derive(Accounts)]
pub struct Claim<'info> {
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

pub fn handle_claim(ctx: Context<Claim>) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(market.resolved, ErrorCode::MarketNotResolved);
    require!(
        market.winner == OUTCOME_YES || market.winner == OUTCOME_NO,
        ErrorCode::InvalidWinner
    );

    let position = &mut ctx.accounts.position;
    let total_held = position
        .yes_shares
        .checked_add(position.no_shares)
        .ok_or(ErrorCode::ArithmeticError)?;
    // A zeroed position means this user already claimed.
    require!(total_held > 0, ErrorCode::AlreadyClaimed);

    let winning_shares = if market.winner == OUTCOME_YES {
        position.yes_shares
    } else {
        position.no_shares
    };

    // q_yes / q_no are frozen at resolution, so the totals are still exact.
    let total_winning = if market.winner == OUTCOME_YES {
        market.q_yes
    } else {
        market.q_no
    };
    require!(total_winning > 0, ErrorCode::NoWinningShares);

    // payout = winning_shares * (vault_balance / total_winning_shares).
    // u128 math: shares and vault can both be large.
    //
    // vault_balance is the tradeable balance: the market PDA must keep its
    // rent-exempt minimum, otherwise the account would close on the first
    // full payout and later claimants could no longer read the market.
    let rent_minimum =
        Rent::get()?.minimum_balance(ctx.accounts.market.to_account_info().data_len());
    let vault_balance = ctx
        .accounts
        .market
        .to_account_info()
        .lamports()
        .saturating_sub(rent_minimum);
    let payout = if winning_shares == 0 {
        // Loser: nothing to pay, but zero the position so the claim is final.
        0
    } else {
        ((winning_shares as u128 * vault_balance as u128) / total_winning as u128) as u64
    };

    position.yes_shares = 0;
    position.no_shares = 0;

    if payout > 0 {
        let market_info = ctx.accounts.market.to_account_info();
        let user_info = ctx.accounts.user.to_account_info();
        **market_info.try_borrow_mut_lamports()? -= payout;
        **user_info.try_borrow_mut_lamports()? += payout;
    }

    emit!(Claimed {
        market: market.key(),
        user: ctx.accounts.user.key(),
        payout,
    });

    Ok(())
}
