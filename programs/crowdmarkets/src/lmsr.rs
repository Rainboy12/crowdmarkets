//! LMSR (logarithmic market scoring rule) cost function.
//!
//! C(q_yes, q_no) = b * ln(exp(q_yes / b) + exp(q_no / b))
//! YES price = exp(q_yes / b) / (exp(q_yes / b) + exp(q_no / b))
//!
//! The log-sum-exp trick (subtract the max before exponentiating) keeps the
//! math finite for any u64 share counts. All prices are in lamports per
//! share; a buy pays `ceil` of the cost difference, a sell receives `floor`.

use crate::constants::B_LAMPORTS;

/// LMSR cost function C(q_yes, q_no), in lamports (as f64).
pub fn cost(q_yes: u64, q_no: u64) -> f64 {
    let b = B_LAMPORTS as f64;
    let y = q_yes as f64 / b;
    let n = q_no as f64 / b;
    let m = y.max(n);
    b * (m + ((y - m).exp() + (n - m).exp()).ln())
}

/// Instantaneous YES price in [0, 1] (fraction of 1 lamport per share).
/// Stable sigmoid form: 1 / (1 + exp((q_no - q_yes) / b)).
pub fn yes_price(q_yes: u64, q_no: u64) -> f64 {
    let b = B_LAMPORTS as f64;
    let d = (q_no as f64 - q_yes as f64) / b;
    1.0 / (1.0 + d.exp())
}

/// Lamports a buyer pays for `shares` of `outcome` (1 = YES, 2 = NO),
/// rounded UP so the market never loses value to rounding.
pub fn buy_cost(q_yes: u64, q_no: u64, outcome: u8, shares: u64) -> u64 {
    let (new_yes, new_no) = match outcome {
        crate::constants::OUTCOME_YES => (q_yes.saturating_add(shares), q_no),
        _ => (q_yes, q_no.saturating_add(shares)),
    };
    (cost(new_yes, new_no) - cost(q_yes, q_no)).ceil().max(0.0) as u64
}

/// Lamports a seller receives for `shares` of `outcome`, rounded DOWN.
pub fn sell_refund(q_yes: u64, q_no: u64, outcome: u8, shares: u64) -> u64 {
    let (new_yes, new_no) = match outcome {
        crate::constants::OUTCOME_YES => (q_yes.saturating_sub(shares), q_no),
        _ => (q_yes, q_no.saturating_sub(shares)),
    };
    (cost(q_yes, q_no) - cost(new_yes, new_no)).floor().max(0.0) as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cost_at_zero_equals_subsidy() {
        // C(0, 0) = b * ln(2) = 69_314_718.0559... lamports.
        let c = cost(0, 0);
        assert!((c - 69_314_718.0559).abs() < 0.01, "C(0,0) = {c}");
    }

    #[test]
    fn price_at_zero_is_half() {
        assert!((yes_price(0, 0) - 0.5).abs() < 1e-12);
    }

    #[test]
    fn buy_then_sell_roundtrip_loses_only_rounding() {
        // Buy 100M YES shares from empty, then sell them all back.
        let buy = buy_cost(0, 0, 1, 100_000_000);
        let refund = sell_refund(100_000_000, 0, 1, 100_000_000);
        assert!(buy > 0);
        // Refund is at most the buy cost, and within a few lamports of it.
        assert!(refund <= buy);
        assert!(buy - refund <= 2, "buy {buy} refund {refund}");
    }

    #[test]
    fn buy_cost_increases_with_quantity() {
        let small = buy_cost(0, 0, 1, 1_000_000);
        let big = buy_cost(0, 0, 1, 100_000_000);
        assert!(big > small * 50, "small {small} big {big}");
    }

    #[test]
    fn price_moves_with_trades() {
        assert!(yes_price(100_000_000, 0) > 0.7);
        assert!(yes_price(0, 100_000_000) < 0.3);
    }

    #[test]
    fn cost_never_overflows_for_huge_quantities() {
        // log-sum-exp trick: no inf even at u64::MAX shares.
        let c = cost(u64::MAX, u64::MAX);
        assert!(c.is_finite(), "cost = {c}");
        let p = yes_price(u64::MAX, 0);
        assert!((p - 1.0).abs() < 1e-9, "price = {p}");
    }
}
