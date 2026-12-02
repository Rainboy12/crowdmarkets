use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod instructions;
pub mod lmsr;
pub mod state;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt");

#[program]
pub mod crowdmarkets {
    use super::*;

    /// Create a new prediction market. The creator seeds the LMSR subsidy
    /// (b * ln(2) lamports) into the market PDA, which acts as the SOL vault.
    pub fn create_market(
        ctx: Context<CreateMarket>,
        question: String,
        end_time: i64,
        id: u64,
    ) -> Result<()> {
        instructions::create_market::handle_create_market(ctx, question, end_time, id)
    }

    /// Buy `shares` of `outcome` (1 = YES, 2 = NO) at the LMSR cost.
    pub fn buy(ctx: Context<Buy>, outcome: u8, shares: u64) -> Result<()> {
        instructions::buy::handle_buy(ctx, outcome, shares)
    }

    /// Sell `shares` of `outcome` back to the market at the LMSR refund.
    pub fn sell(ctx: Context<Sell>, outcome: u8, shares: u64) -> Result<()> {
        instructions::sell::handle_sell(ctx, outcome, shares)
    }

    /// Resolve the market after `end_time`. Only the creator may call this.
    pub fn resolve(ctx: Context<Resolve>, winner: u8) -> Result<()> {
        instructions::resolve::handle_resolve(ctx, winner)
    }

    /// Claim the pro-rata share of the vault for winning shares held.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::handle_claim(ctx)
    }
}
