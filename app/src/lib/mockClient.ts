// ---------------------------------------------------------------------------
// MOCK CLIENT — clearly labeled dev scaffold.
// In-memory LMSR markets with realistic seed data so the full UI works
// end-to-end in the browser today, with no program deployed yet.
// State persists to localStorage (key below) so created markets and positions
// survive a reload. DO NOT DELETE — it stays in the repo as the offline demo.
// The deployed site switches to the real client (realClient.ts) once the
// program is live; see marketClient.ts / shouldUseMock().
// ---------------------------------------------------------------------------

import { LAMPORTS_PER_SOL, buyCost, sellProceeds } from './lmsr';
import type {
  BuyResult,
  ClaimResult,
  CreateMarketParams,
  Market,
  MarketClient,
  Outcome,
  Position,
  SellResult,
  TxResult,
} from './marketClient';

const STORAGE_KEY = 'crowdmarkets-mock-v1';
const MOCK_STARTING_BALANCE = 10 * LAMPORTS_PER_SOL; // 10 demo SOL per wallet
const CREATOR_SUBSIDY = 69_314_718; // b * ln(2) lamports, seeded at creation

function randomBase58(len: number): string {
  const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
  return out;
}

function fakeSignature(): string {
  return randomBase58(88);
}

interface MockState {
  markets: Market[];
  // `${marketPubkey}:${user}` -> position
  positions: Record<string, Position>;
  // user -> demo SOL balance (lamports)
  balances: Record<string, number>;
  // `${marketPubkey}:${user}` -> claimed?
  claimed: Record<string, boolean>;
}

function seedMarkets(): Market[] {
  const now = Math.floor(Date.now() / 1000);
  const day = 86400;
  const creatorA = randomBase58(44);
  const creatorB = randomBase58(44);
  // qYes/qNo start at the subsidy (b*ln2) each; spreads below set the prices.
  const mk = (
    id: number,
    creator: string,
    question: string,
    endTime: number,
    qYes: number,
    qNo: number,
    resolved: boolean,
    winner: 0 | 1 | 2,
    volumeSol: number,
  ): Market => ({
    pubkey: randomBase58(44),
    id,
    creator,
    question,
    endTime,
    qYes,
    qNo,
    resolved,
    winner,
    volumeLamports: Math.round(volumeSol * LAMPORTS_PER_SOL),
  });
  return [
    mk(1, creatorA, 'Will SOL close above $250 on Dec 9, 2026?', now + 7 * day, 118_200_000, 69_314_718, false, 0, 42.5),
    mk(2, creatorB, 'Will the Solana Foundation Perps & Prediction Markets hackathon get 100+ submissions?', now + 8 * day, 69_314_718, 88_900_000, false, 0, 18.2),
    mk(3, creatorA, 'Will BTC break $150,000 before Jan 1, 2027?', now + 30 * day, 69_314_718, 151_000_000, false, 0, 96.7),
    mk(4, creatorB, 'Will Solana sustain 10,000+ TPS for a full day in December 2026?', now + 12 * day, 141_500_000, 69_314_718, false, 0, 23.9),
    mk(5, creatorA, 'Did Firedancer go live on Solana mainnet in 2026?', now - 1 * day, 210_400_000, 69_314_718, true, 1, 61.3),
    mk(6, creatorB, 'Will the next Solana validator client ship before the hackathon demo day?', now - 2 * 3600, 96_800_000, 69_314_718, false, 0, 7.4),
  ];
}

function loadState(): MockState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockState;
      if (Array.isArray(parsed.markets) && parsed.markets.length > 0) return parsed;
    }
  } catch {
    // fall through to seed
  }
  return { markets: seedMarkets(), positions: {}, balances: {}, claimed: {} };
}

function saveState(s: MockState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // storage full/blocked — mock keeps working in memory
  }
}

export function createMockClient(deps: { wallet: { publicKey: { toBase58(): string } | null } | null }): MarketClient {
  let state = loadState();

  const requireWallet = (): string => {
    const pk = deps.wallet?.publicKey;
    if (!pk) throw new Error('Connect a wallet first.');
    return pk.toBase58();
  };

  const balanceOf = (user: string): number => {
    if (state.balances[user] === undefined) state.balances[user] = MOCK_STARTING_BALANCE;
    return state.balances[user];
  };

  /** Demo SOL balance for the connected wallet (mock only). */
  const getMockBalance = (): number => {
    const user = requireWallet();
    return balanceOf(user);
  };

  const findMarket = (pubkey: string): Market => {
    const m = state.markets.find((x) => x.pubkey === pubkey);
    if (!m) throw new Error('Market not found.');
    return m;
  };

  // Simulate network latency so loading states are real.
  const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));

  const client: MarketClient = {
    source: 'mock',

    async listMarkets(): Promise<Market[]> {
      await delay();
      return [...state.markets].sort((a, b) => b.endTime - a.endTime);
    },

    async getMarket(pubkey: string): Promise<Market | null> {
      await delay(150);
      return state.markets.find((x) => x.pubkey === pubkey) ?? null;
    },

    async getPosition(marketPubkey: string, user: string): Promise<Position> {
      await delay(150);
      return state.positions[`${marketPubkey}:${user}`] ?? { yesShares: 0, noShares: 0 };
    },

    async createMarket(params: CreateMarketParams): Promise<{ market: Market } & TxResult> {
      const user = requireWallet();
      if (params.question.trim().length === 0) throw new Error('Question is required.');
      if (params.question.length > 200) throw new Error('Question must be at most 200 characters.');
      if (params.endTime * 1000 <= Date.now()) throw new Error('End time must be in the future.');
      if (state.markets.some((m) => m.id === params.id && m.creator === user)) {
        throw new Error(`Market id ${params.id} already exists for your wallet.`);
      }
      await delay(400);
      const market: Market = {
        pubkey: randomBase58(44),
        id: params.id,
        creator: user,
        question: params.question.trim(),
        endTime: params.endTime,
        qYes: CREATOR_SUBSIDY,
        qNo: CREATOR_SUBSIDY,
        resolved: false,
        winner: 0,
        volumeLamports: 0,
      };
      state.markets.unshift(market);
      saveState(state);
      return { market, signature: fakeSignature() };
    },

    async buy(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<BuyResult> {
      const user = requireWallet();
      if (sharesLamports <= 0) throw new Error('Shares must be greater than 0.');
      const m = findMarket(marketPubkey);
      if (m.resolved) throw new Error('Market is already resolved.');
      if (Date.now() / 1000 >= m.endTime) throw new Error('Market has ended.');
      const cost = buyCost(m.qYes, m.qNo, outcome, sharesLamports);
      if (balanceOf(user) < cost) throw new Error('Insufficient demo SOL balance.');
      await delay(400);
      if (outcome === 1) m.qYes += sharesLamports;
      else m.qNo += sharesLamports;
      m.volumeLamports += cost;
      state.balances[user] = balanceOf(user) - cost;
      const key = `${marketPubkey}:${user}`;
      const pos = state.positions[key] ?? { yesShares: 0, noShares: 0 };
      if (outcome === 1) pos.yesShares += sharesLamports;
      else pos.noShares += sharesLamports;
      state.positions[key] = pos;
      saveState(state);
      return { signature: fakeSignature(), costLamports: cost };
    },

    async sell(marketPubkey: string, outcome: Outcome, sharesLamports: number): Promise<SellResult> {
      const user = requireWallet();
      if (sharesLamports <= 0) throw new Error('Shares must be greater than 0.');
      const m = findMarket(marketPubkey);
      if (m.resolved) throw new Error('Market is already resolved.');
      if (Date.now() / 1000 >= m.endTime) throw new Error('Market has ended.');
      const key = `${marketPubkey}:${user}`;
      const pos = state.positions[key] ?? { yesShares: 0, noShares: 0 };
      const held = outcome === 1 ? pos.yesShares : pos.noShares;
      if (held < sharesLamports) throw new Error('You do not hold that many shares.');
      const proceeds = sellProceeds(m.qYes, m.qNo, outcome, sharesLamports);
      await delay(400);
      if (outcome === 1) {
        m.qYes -= sharesLamports;
        pos.yesShares -= sharesLamports;
      } else {
        m.qNo -= sharesLamports;
        pos.noShares -= sharesLamports;
      }
      m.volumeLamports += proceeds;
      state.balances[user] = balanceOf(user) + proceeds;
      state.positions[key] = pos;
      saveState(state);
      return { signature: fakeSignature(), proceedsLamports: proceeds };
    },

    async resolve(marketPubkey: string, winner: Outcome): Promise<TxResult> {
      const user = requireWallet();
      const m = findMarket(marketPubkey);
      if (m.creator !== user) throw new Error('Only the market creator can resolve it.');
      if (m.resolved) throw new Error('Market is already resolved.');
      if (Date.now() / 1000 < m.endTime) throw new Error('Market has not ended yet.');
      await delay(400);
      m.resolved = true;
      m.winner = winner;
      saveState(state);
      return { signature: fakeSignature() };
    },

    async claim(marketPubkey: string): Promise<ClaimResult> {
      const user = requireWallet();
      const m = findMarket(marketPubkey);
      if (!m.resolved) throw new Error('Market is not resolved yet.');
      const key = `${marketPubkey}:${user}`;
      if (state.claimed[key]) throw new Error('Already claimed for this market.');
      const pos = state.positions[key] ?? { yesShares: 0, noShares: 0 };
      const payout = m.winner === 1 ? pos.yesShares : pos.noShares;
      if (payout <= 0) throw new Error('You hold no winning shares.');
      await delay(400);
      state.claimed[key] = true;
      state.balances[user] = balanceOf(user) + payout;
      saveState(state);
      return { signature: fakeSignature(), payoutLamports: payout };
    },
  };

  // Expose the demo balance on the client for the UI (mock-only extra).
  (client as unknown as { getMockBalance: () => number }).getMockBalance = getMockBalance;
  return client;
}
