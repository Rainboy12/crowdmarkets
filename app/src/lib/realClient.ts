// ---------------------------------------------------------------------------
// REAL CLIENT — on-chain Anchor program client for CrowdMarkets (devnet).
//
// Program: crowdmarkets, id 846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt
// IDL: src/lib/idl/crowdmarkets.json (copied from the program's
// target/idl/crowdmarkets.json). Instruction + account discriminators are
// read from that IDL at runtime, exactly like the program agent's
// scripts/e2e-devnet.mjs — never hardcoded.
//
// Implementation choice: MANUAL web3.js v3 instructions, NO
// @coral-xyz/anchor. Anchor 0.31+ is built on the web3.js v2/kit stack and
// would fight the installed @solana/web3.js 3.2.1 + wallet adapters; the
// five instructions are simple enough to build by hand (TransactionInstruction
// + Borsh-style args: string = u32 LE length + UTF-8 bytes, i64/u64 LE).
// Two v3 gotchas this code works around:
//   - PublicKey.findProgramAddressSync does NOT exist in web3.js v3; PDA
//     derivation is getProgramDerivedAddress() from @solana/addresses
//     (async — verified byte-identical to legacy v1.99 findProgramAddressSync
//     for both the market and position PDAs).
//   - getAccountInfo().data is a Uint8Array in v3 (not a Buffer), and
//     lamport/rent values come back as bigint — decoders use DataView and
//     Number() conversions throughout.
//
// Market accounts now store `id` (u64, as passed to create_market) and a
// cumulative `volume` counter (u64 lamports: sum of all LMSR buy costs
// plus all LMSR sell proceeds), so listMarkets() reports real ids and
// volumes. createMarket() still returns the id from the call params.
// Known on-chain limitation:
//   - claim() pays the vault balance MINUS the market account's rent-exempt
//     minimum (the rent stays locked so the account survives for later
//     claimants). Payouts are computed from live on-chain state before
//     sending — never by assuming the full vault. Loser claims succeed with
//     payout 0 and zero the position; a second claim fails AlreadyClaimed.
// ---------------------------------------------------------------------------

import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import { address as toAddress, getProgramDerivedAddress } from '@solana/addresses';
import type { ClientDeps, MarketClient, WalletLike } from './marketClient';
import type { BuyResult, ClaimResult, CreateMarketParams, Market, Outcome, Position, SellResult, TxResult } from './types';
import idlJson from './idl/crowdmarkets.json';

/** Minimal shape of the IDL we actually read (the full JSON is much bigger). */
interface IdlDoc {
  address: string;
  instructions: { name: string; discriminator: number[] }[];
  accounts: { name: string; discriminator: number[] }[];
  errors: { code: number; name: string; msg: string }[];
}

const IDL = idlJson as unknown as IdlDoc;

/** Vite env, read defensively so the module also loads under plain node. */
function readEnv(name: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.[name] ?? '';
  } catch {
    return '';
  }
}

// ---------- base58 (encode only; needed for the getProgramAccounts memcmp) ----------

const B58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) {
    out = B58_ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out || '1';
}

// ---------- Borsh-style arg encoding ----------

function concatParts(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function u64le(n: number | bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
  return b;
}

export function i64le(n: number | bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, BigInt(n), true);
  return b;
}

/** Anchor string arg: u32 LE byte-length + UTF-8 bytes. */
export function strArg(s: string): Uint8Array {
  const utf8 = new TextEncoder().encode(s);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, utf8.length, true);
  return concatParts(len, utf8);
}

// ---------- PDA derivation (web3.js v3: getProgramDerivedAddress, async) ----------

/** Market PDA: ["market", creator, id LE bytes]. */
export async function marketPda(
  programAddress: string,
  creator: PublicKey,
  id: number,
): Promise<PublicKey> {
  const [addr] = await getProgramDerivedAddress({
    programAddress: toAddress(programAddress),
    seeds: [new TextEncoder().encode('market'), creator.toBytes(), u64le(id)],
  });
  return new PublicKey(addr);
}

/** Position PDA: ["position", market, user]. */
export async function positionPda(
  programAddress: string,
  market: PublicKey,
  user: PublicKey,
): Promise<PublicKey> {
  const [addr] = await getProgramDerivedAddress({
    programAddress: toAddress(programAddress),
    seeds: [new TextEncoder().encode('position'), market.toBytes(), user.toBytes()],
  });
  return new PublicKey(addr);
}

// ---------- IDL discriminators ----------

function ixDiscriminator(name: string): Uint8Array {
  const ix = IDL.instructions.find((i) => i.name === name);
  if (!ix) throw new Error(`IDL is missing instruction '${name}'.`);
  return new Uint8Array(ix.discriminator);
}

function accountDiscriminator(name: string): Uint8Array {
  const a = IDL.accounts.find((x) => x.name === name);
  if (!a) throw new Error(`IDL is missing account '${name}'.`);
  return new Uint8Array(a.discriminator);
}

// ---------- account decoding (DataView over the v3 Uint8Array data) ----------

/**
 * Market layout after the 8-byte discriminator:
 * creator pubkey (32), question string, end_time i64, q_yes u64, q_no u64,
 * resolved bool (1), winner u8 (1), id u64, volume u64.
 * (id + volume appended after winner; all earlier offsets unchanged.)
 */
export function decodeMarket(pubkey: string, data: Uint8Array): Market {
  const disc = accountDiscriminator('Market');
  if (data.length < 8 || !disc.every((b, i) => data[i] === b)) {
    throw new Error(`Account ${pubkey} is not a CrowdMarkets market.`);
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8;
  const creator = new PublicKey(data.slice(o, o + 32));
  o += 32;
  const qlen = view.getUint32(o, true);
  o += 4;
  const question = new TextDecoder().decode(data.slice(o, o + qlen));
  o += qlen;
  const endTime = Number(view.getBigInt64(o, true));
  o += 8;
  const qYes = Number(view.getBigUint64(o, true));
  o += 8;
  const qNo = Number(view.getBigUint64(o, true));
  o += 8;
  const resolved = data[o] === 1;
  o += 1;
  const winner = data[o] as 0 | 1 | 2;
  o += 1;
  const id = Number(view.getBigUint64(o, true));
  o += 8;
  const volumeLamports = Number(view.getBigUint64(o, true));
  return { pubkey, id, creator: creator.toBase58(), question, endTime, qYes, qNo, resolved, winner, volumeLamports };
}

/** Position layout after the 8-byte discriminator: yes_shares u64, no_shares u64. */
export function decodePosition(data: Uint8Array): Position {
  const disc = accountDiscriminator('Position');
  if (data.length < 24 || !disc.every((b, i) => data[i] === b)) {
    throw new Error('Account is not a CrowdMarkets position.');
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    yesShares: Number(view.getBigUint64(8, true)),
    noShares: Number(view.getBigUint64(16, true)),
  };
}

// ---------- program errors ----------

/** Map a failed tx to the IDL's human-readable error message when possible. */
function mapProgramError(e: unknown): Error {
  if (e instanceof Error) {
    const logs = (e as { logs?: unknown }).logs;
    const hay = e.message + ' ' + (Array.isArray(logs) ? logs.join(' ') : '');
    for (const err of IDL.errors) {
      if (hay.includes(err.name)) return new Error(`On-chain error: ${err.msg} (${err.name})`);
    }
    return e;
  }
  return new Error(String(e));
}

export function createRealClient(deps: ClientDeps): MarketClient {
  const envProgramId = readEnv('VITE_PROGRAM_ID').trim();
  const programIdStr = envProgramId !== '' ? envProgramId : IDL.address;
  let programId: PublicKey;
  try {
    programId = new PublicKey(programIdStr);
  } catch {
    throw new Error(
      `Invalid program id '${programIdStr}'. Set VITE_PROGRAM_ID to the deployed CrowdMarkets program.`,
    );
  }

  const requireWallet = (): WalletLike & { publicKey: PublicKey } => {
    const w = deps.wallet;
    if (!w || !w.publicKey) throw new Error('Connect a wallet first.');
    return w as WalletLike & { publicKey: PublicKey };
  };

  /** Build, wallet-sign, send and confirm one program instruction. */
  async function sendIx(
    keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[],
    data: Uint8Array,
  ): Promise<string> {
    const wallet = requireWallet();
    const ix = new TransactionInstruction({ programId, keys, data });
    const tx = new Transaction().add(ix);
    try {
      const sig = await wallet.sendTransaction(tx, deps.connection);
      await deps.connection.confirmTransaction(sig, 'confirmed');
      return sig;
    } catch (e) {
      throw mapProgramError(e);
    }
  }

  const client: MarketClient = {
    source: 'on-chain',

    async listMarkets(): Promise<Market[]> {
      const accounts = await deps.connection.getProgramAccounts(programId, {
        filters: [{ memcmp: { offset: 0, bytes: base58Encode(accountDiscriminator('Market')) } }],
      });
      const markets = accounts.map(({ pubkey, account }) =>
        decodeMarket(pubkey.toBase58(), account.data),
      );
      // Newest (latest end time) first, matching the mock client.
      markets.sort((a, b) => b.endTime - a.endTime);
      return markets;
    },

    async getMarket(pubkey: string): Promise<Market | null> {
      const info = await deps.connection.getAccountInfo(new PublicKey(pubkey));
      if (!info) return null;
      // An existing account with the wrong discriminator is not a market.
      const disc = accountDiscriminator('Market');
      if (!disc.every((b, i) => info.data[i] === b)) return null;
      return decodeMarket(pubkey, info.data);
    },

    async getPosition(marketPubkey: string, user: string): Promise<Position> {
      const pos = await positionPda(programIdStr, new PublicKey(marketPubkey), new PublicKey(user));
      const info = await deps.connection.getAccountInfo(pos);
      if (!info) return { yesShares: 0, noShares: 0 };
      return decodePosition(info.data);
    },

    async createMarket(params: CreateMarketParams): Promise<{ market: Market } & TxResult> {
      const wallet = requireWallet();
      const creator = wallet.publicKey;
      const question = params.question;
      if (question.trim().length === 0) throw new Error('Question is required.');
      if (question.length > 200) throw new Error('Question must be at most 200 characters.');
      if (new TextEncoder().encode(question).length > 800) {
        throw new Error('Question must fit in 800 UTF-8 bytes.');
      }
      if (params.endTime * 1000 <= Date.now()) throw new Error('End time must be in the future.');
      if (!Number.isInteger(params.id) || params.id < 0) {
        throw new Error('Market id must be a non-negative integer.');
      }
      const market = await marketPda(programIdStr, creator, params.id);
      const data = concatParts(
        ixDiscriminator('create_market'),
        strArg(question),
        i64le(params.endTime),
        u64le(params.id),
      );
      const signature = await sendIx(
        [
          { pubkey: market, isSigner: false, isWritable: true },
          { pubkey: creator, isSigner: true, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        data,
      );
      const info = await deps.connection.getAccountInfo(market);
      const decoded = info
        ? decodeMarket(market.toBase58(), info.data)
        : {
            pubkey: market.toBase58(),
            id: params.id,
            creator: creator.toBase58(),
            question,
            endTime: params.endTime,
            qYes: 0,
            qNo: 0,
            resolved: false,
            winner: 0 as const,
            volumeLamports: 0,
          };
      // decodeMarket now reads the stored id; keep the call param as a
      // belt-and-braces fallback (identical value).
      return { market: { ...decoded, id: params.id }, signature };
    },

    async buy(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<BuyResult> {
      const wallet = requireWallet();
      const user = wallet.publicKey;
      if (!Number.isInteger(sharesLamports) || sharesLamports <= 0) {
        throw new Error('Shares must be greater than 0.');
      }
      const market = new PublicKey(marketPubkey);
      if (!(await deps.connection.getAccountInfo(market))) throw new Error('Market not found.');
      const position = await positionPda(programIdStr, market, user);
      const vaultBefore = Number(await deps.connection.getBalance(market));
      const signature = await sendIx(
        [
          { pubkey: market, isSigner: false, isWritable: true },
          { pubkey: position, isSigner: false, isWritable: true },
          { pubkey: user, isSigner: true, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        ],
        concatParts(ixDiscriminator('buy'), new Uint8Array([outcome]), u64le(sharesLamports)),
      );
      // Exact cost paid = vault growth (fees go to validators, not the vault).
      const vaultAfter = Number(await deps.connection.getBalance(market));
      const costLamports = vaultAfter - vaultBefore;
      if (costLamports <= 0) {
        throw new Error('Buy settled but the market vault did not increase — check the transaction.');
      }
      return { signature, costLamports };
    },

    async sell(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<SellResult> {
      const wallet = requireWallet();
      const user = wallet.publicKey;
      if (!Number.isInteger(sharesLamports) || sharesLamports <= 0) {
        throw new Error('Shares must be greater than 0.');
      }
      const market = new PublicKey(marketPubkey);
      if (!(await deps.connection.getAccountInfo(market))) throw new Error('Market not found.');
      const position = await positionPda(programIdStr, market, user);
      const vaultBefore = Number(await deps.connection.getBalance(market));
      const signature = await sendIx(
        [
          { pubkey: market, isSigner: false, isWritable: true },
          { pubkey: position, isSigner: false, isWritable: true },
          { pubkey: user, isSigner: true, isWritable: true },
        ],
        concatParts(ixDiscriminator('sell'), new Uint8Array([outcome]), u64le(sharesLamports)),
      );
      // Exact proceeds = vault shrinkage.
      const vaultAfter = Number(await deps.connection.getBalance(market));
      const proceedsLamports = vaultBefore - vaultAfter;
      if (proceedsLamports <= 0) {
        throw new Error('Sell settled but the market vault did not decrease — check the transaction.');
      }
      return { signature, proceedsLamports };
    },

    async resolve(marketPubkey: string, winner: Outcome): Promise<TxResult> {
      const wallet = requireWallet();
      const market = new PublicKey(marketPubkey);
      const signature = await sendIx(
        [
          { pubkey: market, isSigner: false, isWritable: true },
          { pubkey: wallet.publicKey, isSigner: true, isWritable: false },
        ],
        concatParts(ixDiscriminator('resolve'), new Uint8Array([winner])),
      );
      return { signature };
    },

    async claim(marketPubkey: string): Promise<ClaimResult> {
      const wallet = requireWallet();
      const user = wallet.publicKey;
      const market = new PublicKey(marketPubkey);
      const position = await positionPda(programIdStr, market, user);
      // Read live on-chain state BEFORE sending: payout is pro-rata over the
      // vault MINUS the market account's rent-exempt minimum (documented
      // deviation — the rent stays locked for later claimants).
      const [mInfo, pInfo] = await Promise.all([
        deps.connection.getAccountInfo(market),
        deps.connection.getAccountInfo(position),
      ]);
      if (!mInfo) throw new Error('Market not found.');
      const m = decodeMarket(marketPubkey, mInfo.data);
      if (!m.resolved) throw new Error('Market is not resolved yet.');
      if (!pInfo) throw new Error('You hold no position in this market — nothing to claim.');
      const pos = decodePosition(pInfo.data);
      const totalWinning = m.winner === 1 ? m.qYes : m.qNo;
      if (totalWinning <= 0) throw new Error('No winning shares exist for this market.');
      const myWinning = m.winner === 1 ? pos.yesShares : pos.noShares;
      const rentMin = Number(
        await deps.connection.getMinimumBalanceForRentExemption(mInfo.data.length),
      );
      const distributable = Math.max(0, Number(mInfo.lamports) - rentMin);
      const payoutLamports = Math.floor((myWinning * distributable) / totalWinning);
      const signature = await sendIx(
        [
          { pubkey: market, isSigner: false, isWritable: true },
          { pubkey: position, isSigner: false, isWritable: true },
          { pubkey: user, isSigner: true, isWritable: true },
        ],
        ixDiscriminator('claim'),
      );
      return { signature, payoutLamports };
    },
  };

  return client;
}
