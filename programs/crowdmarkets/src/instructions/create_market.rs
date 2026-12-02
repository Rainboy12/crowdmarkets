use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::Market;

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub question: String,
    pub end_time: i64,
    pub id: u64,
}

#[derive(Accounts)]
#[instruction(question: String, end_time: i64, id: u64)]
pub struct CreateMarket<'info> {
    /// Market PDA: ["market", creator, id.to_le_bytes()].
    /// The PDA itself holds the SOL vault (rent + subsidy + trade proceeds).
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), &id.to_le_bytes()],
        bump,
    )]
    pub market: Account<'info, Market>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_market(
    ctx: Context<CreateMarket>,
    question: String,
    end_time: i64,
    id: u64,
) -> Result<()> {
    let char_count = question.chars().count();
    require!(
        !question.is_empty() && char_count <= MAX_QUESTION_CHARS,
        ErrorCode::InvalidQuestion
    );

    let now = Clock::get()?.unix_timestamp;
    require!(end_time > now, ErrorCode::EndTimeInPast);

    let market = &mut ctx.accounts.market;
    market.creator = ctx.accounts.creator.key();
    market.question = question.clone();
    market.end_time = end_time;
    market.q_yes = 0;
    market.q_no = 0;
    market.resolved = false;
    market.winner = WINNER_UNRESOLVED;
    market.id = id;
    market.volume = 0;

    // Creator seeds the LMSR subsidy into the market PDA vault.
    let cpi_ctx = CpiContext::new(
        ctx.accounts.system_program.key(),
        system_program::Transfer {
            from: ctx.accounts.creator.to_account_info(),
            to: market.to_account_info(),
        },
    );
    system_program::transfer(cpi_ctx, SUBSIDY_LAMPORTS)?;

    emit!(MarketCreated {
        market: market.key(),
        creator: ctx.accounts.creator.key(),
        question,
        end_time,
        id,
    });

    Ok(())
}
