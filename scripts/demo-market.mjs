// Create a LIVE demo market on devnet for the CrowdMarkets site + demo video.
//   node scripts/demo-market.mjs
// Creates market id 2 ("Will BTC close above $100,000 by Jan 2027?",
// end_time now + 24h), buys YES 100M (creator) and NO 50M (funded trader)
// so the market shows real volume and a moved LMSR price. All real txs.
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
const MARKET_ID = 2;
const QUESTION = "Will BTC close above $100,000 by Jan 2027?";
const YES = 1;
const NO = 2;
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

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const wallet = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(readFileSync(join(homedir(), ".config/solana/id.json"), "utf8")))
  );
  const trader = Keypair.generate();
  const now = Math.floor(Date.now() / 1000);
  const endTime = now + 24 * 3600;
  const market = marketPda(wallet.publicKey, MARKET_ID);
  console.log(`wallet: ${wallet.publicKey.toBase58()}`);
  console.log(`market PDA: ${market.toBase58()}`);
  console.log(`end_time: ${endTime} (now + 24h)`);

  const fundSig = await sendAndConfirmTransaction(
    conn,
    new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: wallet.publicKey,
        toPubkey: trader.publicKey,
        lamports: 0.5 * LAMPORTS_PER_SOL,
      })
    ),
    [wallet],
    { commitment: "confirmed" }
  );
  console.log(`fund trader: ${fundSig}\n  ${explorer(fundSig)}`);

  const createIx = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([discriminator("create_market"), strArg(QUESTION), i64le(endTime), u64le(MARKET_ID)]),
  });
  const createSig = await sendAndConfirmTransaction(conn, new Transaction().add(createIx), [wallet], { commitment: "confirmed" });
  console.log(`create_market: ${createSig}\n  ${explorer(createSig)}`);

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
  const buyYesSig = await sendAndConfirmTransaction(
    conn, new Transaction().add(buy(wallet, positionPda(market, wallet.publicKey), YES, 100_000_000)), [wallet], { commitment: "confirmed" }
  );
  console.log(`buy YES 100M: ${buyYesSig}\n  ${explorer(buyYesSig)}`);
  const buyNoSig = await sendAndConfirmTransaction(
    conn, new Transaction().add(buy(trader, positionPda(market, trader.publicKey), NO, 50_000_000)), [trader], { commitment: "confirmed" }
  );
  console.log(`buy NO 50M: ${buyNoSig}\n  ${explorer(buyNoSig)}`);

  const m = await conn.getAccountInfo(market);
  console.log(`market: https://explorer.solana.com/address/${market.toBase58()}?cluster=devnet`);
  console.log(`vault: ${await conn.getBalance(market)} lamports`);
  console.log("DEMO MARKET LIVE");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
