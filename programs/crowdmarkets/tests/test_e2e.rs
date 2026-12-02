//! End-to-end test of the full market lifecycle on LiteSVM (no validator):
//! create_market -> buy YES -> buy NO -> sell some YES -> warp past
//! end_time -> resolve (YES wins) -> claim -> double-claim rejected.
//!
//! Run with: `anchor test` (or `cargo test -p crowdmarkets --test test_e2e`).
//! Requires the program .so to be built first (`anchor build`).

use anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas};
use crowdmarkets::state::{Market, Position};
use crowdmarkets::ID as PROGRAM_ID;
use litesvm::LiteSVM;
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::Instruction;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_system_interface::program::ID as SYSTEM_PROGRAM_ID;
use solana_transaction::versioned::VersionedTransaction;

const SUBSIDY: u64 = 69_314_718;
const MARKET_ID: u64 = 1;

fn market_pda(creator: &Address) -> Address {
    Address::find_program_address(
        &[b"market", creator.as_ref(), &MARKET_ID.to_le_bytes()],
        &PROGRAM_ID,
    )
    .0
}

fn position_pda(market: &Address, user: &Address) -> Address {
    Address::find_program_address(&[b"position", market.as_ref(), user.as_ref()], &PROGRAM_ID).0
}

fn send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    signers: &[&Keypair],
    ixs: Vec<Instruction>,
) -> litesvm::types::TransactionResult {
    // LiteSVM records every processed signature, so an identical retry (same
    // blockhash + same message, e.g. resolve before/after end_time) would be
    // rejected as AlreadyProcessed instead of running the program again.
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&ixs, Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    svm.send_transaction(tx)
}

fn read_market(svm: &LiteSVM, addr: &Address) -> Market {
    let data = svm.get_account(addr).unwrap().data;
    Market::try_deserialize(&mut data.as_slice()).unwrap()
}

fn read_position(svm: &LiteSVM, addr: &Address) -> Position {
    let data = svm.get_account(addr).unwrap().data;
    Position::try_deserialize(&mut data.as_slice()).unwrap()
}

#[test]
fn full_market_lifecycle() {
    let mut svm = LiteSVM::new();
    svm.add_program_from_file(
        PROGRAM_ID,
        concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/crowdmarkets.so"),
    )
    .unwrap();

    // Two users: the market creator and a trader.
    let creator = Keypair::new();
    let trader = Keypair::new();
    svm.airdrop(&creator.pubkey(), 10_000_000_000).unwrap();
    svm.airdrop(&trader.pubkey(), 10_000_000_000).unwrap();

    // Fix the clock so end_time math is deterministic.
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = 1_800_000_000; // 2027-01-15
    svm.set_sysvar::<Clock>(&clock);
    let end_time = 1_800_000_000 + 3_600; // ends in 1h

    let market = market_pda(&creator.pubkey());
    let creator_pos = position_pda(&market, &creator.pubkey());
    let trader_pos = position_pda(&market, &trader.pubkey());

    // --- create_market ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::CreateMarket {
            market,
            creator: creator.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::CreateMarket {
            question: "Will SOL close above $300 by Jan 2027?".to_string(),
            end_time,
            id: MARKET_ID,
        }
        .data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix])
        .unwrap();
    let m = read_market(&svm, &market);
    assert_eq!(m.creator, creator.pubkey());
    assert_eq!(m.question, "Will SOL close above $300 by Jan 2027?");
    assert_eq!(m.end_time, end_time);
    assert!(!m.resolved && m.winner == 0 && m.q_yes == 0 && m.q_no == 0);
    // New fields: id is stored from the create_market arg, volume starts at 0.
    assert_eq!(m.id, MARKET_ID);
    assert_eq!(m.volume, 0);
    // Vault holds rent + subsidy.
    let vault = svm.get_balance(&market).unwrap();
    assert!(vault >= SUBSIDY, "vault {vault} < subsidy {SUBSIDY}");

    // --- resolve before end_time must fail ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Resolve {
            market,
            creator: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Resolve { winner: 1 }.data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap_err();

    // --- buy YES 100_000_000 shares (creator) ---
    // Exact LMSR cost = vault growth (fees go to validators, not the vault).
    let vault_before = svm.get_balance(&market).unwrap();
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Buy {
            market,
            position: creator_pos,
            user: creator.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Buy {
            outcome: 1,
            shares: 100_000_000,
        }
        .data(),
    };
    let res = send(&mut svm, &creator, &[&creator], vec![ix]).unwrap();
    assert!(!res.logs.is_empty(), "expected program logs");
    assert_eq!(read_market(&svm, &market).q_yes, 100_000_000);
    assert_eq!(read_position(&svm, &creator_pos).yes_shares, 100_000_000);
    // Volume accumulates the paid LMSR cost.
    let cost_yes = svm.get_balance(&market).unwrap() - vault_before;
    assert_eq!(read_market(&svm, &market).volume, cost_yes);

    // --- buy NO 50_000_000 shares (trader) ---
    let vault_before = svm.get_balance(&market).unwrap();
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Buy {
            market,
            position: trader_pos,
            user: trader.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Buy {
            outcome: 2,
            shares: 50_000_000,
        }
        .data(),
    };
    send(&mut svm, &trader, &[&trader], vec![ix]).unwrap();
    let m = read_market(&svm, &market);
    assert_eq!((m.q_yes, m.q_no), (100_000_000, 50_000_000));
    assert_eq!(read_position(&svm, &trader_pos).no_shares, 50_000_000);
    // Volume accumulates across buys: cost_yes + cost_no.
    let cost_no = svm.get_balance(&market).unwrap() - vault_before;
    assert_eq!(m.volume, cost_yes + cost_no);

    // --- invalid buy: bad outcome, zero shares ---
    for (outcome, shares) in [(3u8, 1u64), (1u8, 0u64)] {
        let ix = Instruction {
            program_id: PROGRAM_ID,
            accounts: crowdmarkets::accounts::Buy {
                market,
                position: trader_pos,
                user: trader.pubkey(),
                system_program: SYSTEM_PROGRAM_ID,
            }
            .to_account_metas(None),
            data: crowdmarkets::instruction::Buy { outcome, shares }.data(),
        };
        send(&mut svm, &trader, &[&trader], vec![ix]).unwrap_err();
    }

    // --- sell 40_000_000 YES (creator keeps 60M) ---
    // Exact LMSR refund = vault shrinkage.
    let vault_before = svm.get_balance(&market).unwrap();
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Sell {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Sell {
            outcome: 1,
            shares: 40_000_000,
        }
        .data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap();
    let m = read_market(&svm, &market);
    assert_eq!((m.q_yes, m.q_no), (60_000_000, 50_000_000));
    assert_eq!(read_position(&svm, &creator_pos).yes_shares, 60_000_000);
    // Volume accumulates across buy + sell: both costs plus the refund.
    let refund_yes = vault_before - svm.get_balance(&market).unwrap();
    assert_eq!(m.volume, cost_yes + cost_no + refund_yes);

    // --- oversell must fail ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Sell {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Sell {
            outcome: 1,
            shares: 60_000_001,
        }
        .data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap_err();

    // --- claim before resolution must fail ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Claim {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Claim {}.data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap_err();

    // --- warp past end_time; buy must now fail, resolve by non-creator must fail ---
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = end_time + 1;
    svm.set_sysvar::<Clock>(&clock);

    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Buy {
            market,
            position: trader_pos,
            user: trader.pubkey(),
            system_program: SYSTEM_PROGRAM_ID,
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Buy {
            outcome: 2,
            shares: 1_000_000,
        }
        .data(),
    };
    send(&mut svm, &trader, &[&trader], vec![ix]).unwrap_err();

    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Resolve {
            market,
            creator: trader.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Resolve { winner: 1 }.data(),
    };
    send(&mut svm, &trader, &[&trader], vec![ix]).unwrap_err();

    // --- resolve: YES wins ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Resolve {
            market,
            creator: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Resolve { winner: 1 }.data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap();
    let m = read_market(&svm, &market);
    assert!(m.resolved && m.winner == 1);

    // --- sell after resolution must fail ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Sell {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Sell {
            outcome: 1,
            shares: 1,
        }
        .data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap_err();

    // --- claim: winner (creator, 60M YES of 60M total) takes the whole
    // tradeable vault (market balance minus its rent-exempt minimum) ---
    let vault_before = svm.get_balance(&market).unwrap();
    let market_data_len = svm.get_account(&market).unwrap().data.len();
    let rent_minimum = svm.minimum_balance_for_rent_exemption(market_data_len);
    let creator_before = svm.get_balance(&creator.pubkey()).unwrap();
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Claim {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Claim {}.data(),
    };
    let claim_res = send(&mut svm, &creator, &[&creator], vec![ix]).unwrap();
    let pos = read_position(&svm, &creator_pos);
    assert_eq!((pos.yes_shares, pos.no_shares), (0, 0));
    let creator_after = svm.get_balance(&creator.pubkey()).unwrap();
    // Creator receives the entire tradeable vault minus the tx fee.
    let received = creator_after + claim_res.fee - creator_before;
    assert_eq!(
        received,
        vault_before - rent_minimum,
        "received {received} vs tradeable vault {}",
        vault_before - rent_minimum
    );
    // The market account stays alive (rent retained) for later claimants.
    assert!(svm.get_account(&market).is_some());
    assert_eq!(svm.get_balance(&market).unwrap(), rent_minimum);

    // --- double claim must fail ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Claim {
            market,
            position: creator_pos,
            user: creator.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Claim {}.data(),
    };
    send(&mut svm, &creator, &[&creator], vec![ix]).unwrap_err();

    // --- loser claim (trader holds only NO): succeeds, pays 0, zeroes position ---
    let ix = Instruction {
        program_id: PROGRAM_ID,
        accounts: crowdmarkets::accounts::Claim {
            market,
            position: trader_pos,
            user: trader.pubkey(),
        }
        .to_account_metas(None),
        data: crowdmarkets::instruction::Claim {}.data(),
    };
    send(&mut svm, &trader, &[&trader], vec![ix]).unwrap();
    let pos = read_position(&svm, &trader_pos);
    assert_eq!((pos.yes_shares, pos.no_shares), (0, 0));
}
