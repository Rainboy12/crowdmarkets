// End-to-end test of CrowdMarkets on DEVNET with real transactions.
//   node scripts/e2e-devnet.mjs [market-id]
//
// Prerequisites:
//   - `anchor build` has produced target/idl/crowdmarkets.json
//   - Program deployed to devnet: `anchor deploy` (or `anchor program deploy`)
//   - Wallet at ~/.config/solana/id.json funded with devnet SOL
//     (faucet: https://faucet.solana.com — 2 SOL per request)
//   - The deploy keypair must be target/deploy/crowdmarkets-keypair.json
//
// Flow: create_market -> buy YES -> buy NO -> sell some YES
//       -> wait for end_time -> resolve (YES) -> claim winner -> claim loser
//       -> double-claim must fail. Every signature is printed with its
//       Solana Explorer (devnet) link, and on-chain state is asserted.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";

const RPC = "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt");
const IDL = JSON.parse(
  readFileSync(new URL("../target/idl/crowdmarkets.json", import.meta.url), "utf8")
);
const MARKET_ID = Number(process.argv[2] ?? 1);
const QUESTION = "Will SOL close above $300 by Jan 2027?";
const YES = 1;
const NO = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const explorer = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

function discriminator(name) {
  const ix = IDL.instructions.find((i) => i.name === name);
  if (!ix) throw new Error(`no ix ${name} in IDL`);
  return Buffer.from(ix.discriminator);
}

function u64le(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}
function i64le(n) {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(n));
  return b;
}
function strArg(s) {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
}

function marketPda(creator, id) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), u64le(id)],
    PROGRAM_ID
  )[0];
}
function positionPda(market, user) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), user.toBuffer()],
    PROGRAM_ID
  )[0];
}

function decodeMarket(buf) {
  let o = 8;
  const creator = new PublicKey(buf.subarray(o, o + 32)); o += 32;
  const qlen = buf.readUInt32LE(o); o += 4;
  const question = buf.subarray(o, o + qlen).toString("utf8"); o += qlen;
  const endTime = Number(buf.readBigInt64LE(o)); o += 8;
  const qYes = Number(buf.readBigUInt64LE(o)); o += 8;
  const qNo = Number(buf.readBigUInt64LE(o)); o += 8;
  const resolved = buf[o] === 1; o += 1;
  const winner = buf[o];
  return { creator: creator.toBase58(), question, endTime, qYes, qNo, resolved, winner };
}
function decodePosition(buf) {
  return {
    yesShares: Number(buf.readBigUInt64LE(8)),
    noShares: Number(buf.readBigUInt64LE(16)),
  };
}

async function sendIx(conn, payer, signers, ix, label) {
  const tx = new Transaction().add(ix);
  const sig = await sendAndConfirmTransaction(conn, tx, signers, {
    commitment: "confirmed",
  });
  console.log(`  ${label}: ${sig}`);
  console.log(`    ${explorer(sig)}`);
  return sig;
}

async function expectFail(conn, payer, signers, ix, label) {
  try {
    const tx = new Transaction().add(ix);
    const sig = await sendAndConfirmTransaction(conn, tx, signers, {
      commitment: "confirmed",
    });
    throw new Error(`${label}: expected failure but tx succeeded: ${sig}`);
  } catch (e) {
    if (e.message.startsWith(label)) throw e;
    console.log(`  ${label}: rejected as expected (${String(e.message).slice(0, 120)})`);
  }
}

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const wallet = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(readFileSync(join(homedir(), ".config/solana/id.json"), "utf8")))
  );
  console.log(`wallet: ${wallet.publicKey.toBase58()}`);
  console.log(`balance: ${(await conn.getBalance(wallet.publicKey)) / LAMPORTS_PER_SOL} SOL`);
  console.log(`program: ${PROGRAM_ID.toBase58()}`);
  console.log(`market id: ${MARKET_ID}`);

  const trader = Keypair.generate();
  console.log(`trader: ${trader.publicKey.toBase58()}`);

  const now = Math.floor(Date.now() / 1000);
  const endTime = now + 90; // 90s market so the script can resolve it
  const market = marketPda(wallet.publicKey, MARKET_ID);
  const creatorPos = positionPda(market, wallet.publicKey);
  const traderPos = positionPda(market, trader.publicKey);
  console.log(`market PDA: ${market.toBase58()}`);

  // Fund the trader with 0.5 SOL for fees + buys.
  {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: wallet.publicKey,
        toPubkey: trader.publicKey,
        lamports: 0.5 * LAMPORTS_PER_SOL,
      })
    );
    const sig = await sendAndConfirmTransaction(conn, tx, [wallet], { commitment: "confirmed" });
    console.log(`  fund trader: ${sig}`);
  }

  // 1. create_market
  {
    const data = Buffer.concat([
      discriminator("create_market"),
      strArg(QUESTION),
      i64le(endTime),
      u64le(MARKET_ID),
    ]);
    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });
    await sendIx(conn, wallet, [wallet], ix, "create_market");
    const m = decodeMarket((await conn.getAccountInfo(market)).data);
    console.log(`  market: ${JSON.stringify(m)}`);
    if (m.question !== QUESTION || m.endTime !== endTime || m.resolved) {
      throw new Error("market state mismatch after create");
    }
    const vault = await conn.getBalance(market);
    console.log(`  vault balance: ${vault} lamports (subsidy 69314718 + rent)`);
    if (vault < 69_314_718) throw new Error("vault below subsidy");
  }

  // 2. resolve before end_time must fail
  {
    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
      ],
      data: Buffer.concat([discriminator("resolve"), Buffer.from([YES])]),
    });
    await expectFail(conn, wallet, [wallet], ix, "resolve before end_time");
  }

  // 3. buy YES 100_000_000 (creator) and buy NO 50_000_000 (trader)
  const buy = (user, pos, outcome, shares) =>
    new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: pos, isSigner: false, isWritable: true },
        { pubkey: user.publicKey, isSigner: true, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([discriminator("buy"), Buffer.from([outcome]), u64le(shares)]),
    });
  await sendIx(conn, wallet, [wallet], buy(wallet, creatorPos, YES, 100_000_000), "buy YES 100M (creator)");
  await sendIx(conn, trader, [trader], buy(trader, traderPos, NO, 50_000_000), "buy NO 50M (trader)");
  {
    const m = decodeMarket((await conn.getAccountInfo(market)).data);
    const cp = decodePosition((await conn.getAccountInfo(creatorPos)).data);
    const tp = decodePosition((await conn.getAccountInfo(traderPos)).data);
    console.log(`  market q_yes=${m.qYes} q_no=${m.qNo} (expect 100000000 / 50000000)`);
    console.log(`  creator pos: ${JSON.stringify(cp)}, trader pos: ${JSON.stringify(tp)}`);
    if (m.qYes !== 100_000_000 || m.qNo !== 50_000_000) throw new Error("q mismatch after buys");
  }

  // 4. invalid buy (outcome 3) must fail
  await expectFail(conn, wallet, [wallet], buy(wallet, creatorPos, 3, 1), "buy outcome=3");

  // 5. sell 40_000_000 YES (creator)
  {
    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: creatorPos, isSigner: false, isWritable: true },
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      ],
      data: Buffer.concat([discriminator("sell"), Buffer.from([YES]), u64le(40_000_000)]),
    });
    await sendIx(conn, wallet, [wallet], ix, "sell YES 40M (creator)");
    const m = decodeMarket((await conn.getAccountInfo(market)).data);
    const cp = decodePosition((await conn.getAccountInfo(creatorPos)).data);
    console.log(`  after sell: q_yes=${m.qYes} (expect 60000000), creator yes=${cp.yesShares}`);
    if (m.qYes !== 60_000_000 || cp.yesShares !== 60_000_000) throw new Error("mismatch after sell");
  }

  // 6. wait for end_time, then buy must fail and resolve by non-creator must fail
  {
    const waitMs = (endTime + 2 - Math.floor(Date.now() / 1000)) * 1000;
    console.log(`  waiting ${Math.ceil(waitMs / 1000)}s for end_time...`);
    if (waitMs > 0) await sleep(waitMs);
    await expectFail(conn, trader, [trader], buy(trader, traderPos, NO, 1_000_000), "buy after end_time");
    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: trader.publicKey, isSigner: true, isWritable: false },
      ],
      data: Buffer.concat([discriminator("resolve"), Buffer.from([YES])]),
    });
    await expectFail(conn, trader, [trader], ix, "resolve by non-creator");
  }

  // 7. resolve YES (creator)
  {
    const ix = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
      ],
      data: Buffer.concat([discriminator("resolve"), Buffer.from([YES])]),
    });
    await sendIx(conn, wallet, [wallet], ix, "resolve YES");
    const m = decodeMarket((await conn.getAccountInfo(market)).data);
    if (!m.resolved || m.winner !== YES) throw new Error("market not resolved YES");
  }

  // 8. claim winner (creator, 60M of 60M YES) then loser (trader, 0)
  const claim = (user, pos) =>
    new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: market, isSigner: false, isWritable: true },
        { pubkey: pos, isSigner: false, isWritable: true },
        { pubkey: user.publicKey, isSigner: true, isWritable: true },
      ],
      data: discriminator("claim"),
    });
  {
    const vaultBefore = await conn.getBalance(market);
    const balBefore = await conn.getBalance(wallet.publicKey);
    await sendIx(conn, wallet, [wallet], claim(wallet, creatorPos), "claim winner (creator)");
    const cp = decodePosition((await conn.getAccountInfo(creatorPos)).data);
    const balAfter = await conn.getBalance(wallet.publicKey);
    console.log(`  winner payout: ${balAfter - balBefore} lamports net of fee (vault was ${vaultBefore})`);
    console.log(`  creator pos after claim: ${JSON.stringify(cp)} (expect 0/0)`);
    if (cp.yesShares !== 0 || cp.noShares !== 0) throw new Error("position not zeroed");
    if (balAfter <= balBefore) throw new Error("winner received nothing");
  }
  await sendIx(conn, trader, [trader], claim(trader, traderPos), "claim loser (trader, expect 0)");
  {
    const tp = decodePosition((await conn.getAccountInfo(traderPos)).data);
    if (tp.yesShares !== 0 || tp.noShares !== 0) throw new Error("loser position not zeroed");
  }

  // 9. double claim must fail
  await expectFail(conn, wallet, [wallet], claim(wallet, creatorPos), "double claim");

  console.log("\nE2E DEVNET: ALL CHECKS PASSED");
  console.log(`market: https://explorer.solana.com/address/${market.toBase58()}?cluster=devnet`);
}

main().catch((e) => {
  console.error("\nE2E FAILED:", e);
  process.exit(1);
});
