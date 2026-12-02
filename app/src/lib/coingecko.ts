// CoinGecko market-data layer for CrowdMarkets (Long Tail hackathon).
//
// Fetches live prices for the tokens prediction markets resolve against,
// so traders see resolution context (e.g. BTC vs the $100,000 level)
// next to the on-chain LMSR prices.
//
// Endpoints (PUBLIC only, no auth, no API key in the browser):
//   GET /coins/markets  — price, 24h change, 24h volume, market cap
//   GET /simple/price  — lightweight fallback if /coins/markets fails
//
// First paint comes from a build-time seed (src/lib/cg-seed.json), fetched
// from the CoinGecko PRO API by scripts/fetch-cg-seed.mjs and bundled as
// plain price data. The Pro API key is used ONLY by that script, on the
// build machine — it is never sent to the browser, never bundled, never
// committed (a leaked key disqualifies the Long Tail entry). Seeded prices
// are shown with the "Cached" badge and their real fetch age, then replaced
// by a live public-endpoint fetch within 60 seconds.

import { useCallback, useEffect, useRef, useState } from 'react';
import seedData from './cg-seed.json';

const API_BASE = 'https://api.coingecko.com/api/v3';
const CACHE_KEY = 'crowdmarkets:cg-prices-v1';
const REFRESH_MS = 60_000;

export interface TrackedCoin {
  id: string;
  symbol: string;
  name: string;
}

/** Tokens whose live price is resolution context for our markets. */
export const TRACKED_COINS: TrackedCoin[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { id: 'solana', symbol: 'SOL', name: 'Solana' },
  { id: 'jupiter-exchange-solana', symbol: 'JUP', name: 'Jupiter' },
];

export interface CoinPrice {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24h: number | null;
  volume24h: number | null;
  marketCap: number | null;
}

export type PriceSource = 'live' | 'cache' | 'unavailable';

export interface PriceResult {
  prices: CoinPrice[];
  source: PriceSource;
  rateLimited: boolean;
  /** ms epoch of the data actually shown (live fetch time or cache time). */
  fetchedAt: number;
  stale: boolean;
  error: string | null;
  /** true when the shown data is the build-time seed (not a live fetch). */
  seeded: boolean;
}

interface SeedFile {
  source: string;
  endpoint: string;
  fetchedAt: number;
  prices: CoinPrice[];
}

/**
 * Build-time seed, fetched from the CoinGecko Pro API by
 * scripts/fetch-cg-seed.mjs. Price data only — no key, no secret.
 */
const seed = seedData as SeedFile;

function seedResult(): PriceResult {
  return {
    prices: seed.prices,
    source: 'cache',
    rateLimited: false,
    fetchedAt: seed.fetchedAt,
    stale: true,
    error: null,
    seeded: true,
  };
}

function readCache(): { fetchedAt: number; prices: CoinPrice[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { fetchedAt: number; prices: CoinPrice[] };
    if (!parsed || !Array.isArray(parsed.prices) || parsed.prices.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(prices: CoinPrice[], fetchedAt: number): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ fetchedAt, prices }));
  } catch {
    // storage full / private mode — cache is best-effort only
  }
}

interface MarketsRow {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number | null;
  total_volume: number | null;
  market_cap: number | null;
}

function fromMarkets(rows: MarketsRow[]): CoinPrice[] {
  const byId = new Map(TRACKED_COINS.map((c) => [c.id, c]));
  return rows
    .filter((r) => byId.has(r.id) && typeof r.current_price === 'number')
    .map((r) => {
      const coin = byId.get(r.id) as TrackedCoin;
      return {
        id: r.id,
        symbol: coin.symbol,
        name: coin.name,
        priceUsd: r.current_price,
        change24h: r.price_change_percentage_24h,
        volume24h: r.total_volume,
        marketCap: r.market_cap,
      };
    });
}

async function fetchMarkets(signal: AbortSignal): Promise<CoinPrice[]> {
  const ids = TRACKED_COINS.map((c) => c.id).join(',');
  const url =
    `${API_BASE}/coins/markets?vs_currency=usd&ids=${ids}` +
    `&price_change_percentage=24h&per_page=10&page=1`;
  const res = await fetch(url, { signal });
  if (res.status === 429) {
    const err = new Error('CoinGecko rate limit (HTTP 429)');
    (err as Error & { rateLimited?: boolean }).rateLimited = true;
    throw err;
  }
  if (!res.ok) throw new Error(`CoinGecko request failed (HTTP ${res.status})`);
  const rows = (await res.json()) as MarketsRow[];
  const prices = fromMarkets(rows);
  if (prices.length === 0) throw new Error('CoinGecko returned no prices');
  return prices;
}

async function fetchSimple(signal: AbortSignal): Promise<CoinPrice[]> {
  const ids = TRACKED_COINS.map((c) => c.id).join(',');
  const url =
    `${API_BASE}/simple/price?ids=${ids}&vs_currencies=usd` +
    `&include_24hr_change=true&include_24hr_vol=true`;
  const res = await fetch(url, { signal });
  if (res.status === 429) {
    const err = new Error('CoinGecko rate limit (HTTP 429)');
    (err as Error & { rateLimited?: boolean }).rateLimited = true;
    throw err;
  }
  if (!res.ok) throw new Error(`CoinGecko request failed (HTTP ${res.status})`);
  const data = (await res.json()) as Record<
    string,
    { usd?: number; usd_24h_change?: number; usd_24h_vol?: number }
  >;
  return TRACKED_COINS.filter((c) => typeof data[c.id]?.usd === 'number').map((c) => ({
    id: c.id,
    symbol: c.symbol,
    name: c.name,
    priceUsd: data[c.id].usd as number,
    change24h: data[c.id].usd_24h_change ?? null,
    volume24h: data[c.id].usd_24h_vol ?? null,
    marketCap: null,
  }));
}

/** One fetch attempt: rich endpoint first, lightweight endpoint as fallback. */
export async function fetchCoinPrices(signal?: AbortSignal): Promise<PriceResult> {
  const ctrl = signal ?? new AbortController().signal;
  try {
    let prices: CoinPrice[];
    try {
      prices = await fetchMarkets(ctrl);
    } catch (e) {
      if ((e as Error & { rateLimited?: boolean }).rateLimited) throw e;
      prices = await fetchSimple(ctrl);
    }
    const fetchedAt = Date.now();
    writeCache(prices, fetchedAt);
    return {
      prices,
      source: 'live',
      rateLimited: false,
      fetchedAt,
      stale: false,
      error: null,
      seeded: false,
    };
  } catch (e) {
    const rateLimited = (e as Error & { rateLimited?: boolean }).rateLimited === true;
    const cached = readCache();
    if (cached) {
      return {
        prices: cached.prices,
        source: 'cache',
        rateLimited,
        fetchedAt: cached.fetchedAt,
        stale: true,
        error: e instanceof Error ? e.message : String(e),
        seeded: false,
      };
    }
    // Last resort: the build-time seed bundled with the app.
    if (seed.prices.length > 0) {
      return {
        ...seedResult(),
        rateLimited,
        error: e instanceof Error ? e.message : String(e),
      };
    }
    return {
      prices: [],
      source: 'unavailable',
      rateLimited,
      fetchedAt: Date.now(),
      stale: false,
      error: e instanceof Error ? e.message : String(e),
      seeded: false,
    };
  }
}

// In-memory dedupe so the list panel and the market detail don't double-fetch.
let memCache: PriceResult | null = null;

export function useCoinPrices(refreshMs: number = REFRESH_MS) {
  const [result, setResult] = useState<PriceResult>(() => memCache ?? seedResult());
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<number | null>(null);

  const load = useCallback(async (force = false) => {
    if (!force && memCache && Date.now() - memCache.fetchedAt < REFRESH_MS) {
      setResult(memCache);
      return;
    }
    setRefreshing(true);
    try {
      const r = await fetchCoinPrices();
      memCache = r;
      setResult(r);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    timer.current = window.setInterval(() => void load(true), refreshMs);
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current);
    };
  }, [load, refreshMs]);

  const refresh = useCallback(() => void load(true), [load]);
  return { result, refreshing, refresh };
}

/** Format a USD price: $97,412.10 / $0.2413. */
export function formatUsd(n: number): string {
  if (n >= 1000) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1) return '$' + n.toFixed(2);
  return '$' + n.toFixed(4);
}

/** Compact USD: $1.24B / $63.7M / $812K. */
export function formatUsdCompact(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

export interface ResolutionContext {
  coin: CoinPrice;
  threshold: number;
  direction: 'above' | 'below';
  /** signed distance from the level in USD (positive = above it). */
  distanceUsd: number;
  distancePct: number;
  text: string;
}

/**
 * Resolution context for a market question like
 * "Will BTC close above $100,000 by Jan 2027?": finds the tracked coin and
 * the $ threshold mentioned, and reports where the live price sits vs the
 * level. Returns null when the question names no tracked coin or no level.
 */
export function resolutionContext(question: string, prices: CoinPrice[]): ResolutionContext | null {
  const lower = question.toLowerCase();
  const coin = TRACKED_COINS.map((c) => ({
    ...c,
    price: prices.find((p) => p.id === c.id) ?? null,
  })).find(
    (c) =>
      c.price !== null &&
      (lower.includes(c.symbol.toLowerCase()) || lower.includes(c.name.toLowerCase())),
  );
  if (!coin || !coin.price) return null;
  const thresholdMatch = question.match(/\$\s?([\d,]+(?:\.\d+)?)/);
  if (!thresholdMatch) return null;
  const threshold = Number(thresholdMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(threshold) || threshold <= 0) return null;
  const direction: 'above' | 'below' = lower.includes('below') && !lower.includes('above')
    ? 'below'
    : 'above';
  const distanceUsd = coin.price.priceUsd - threshold;
  const distancePct = (distanceUsd / threshold) * 100;
  const absUsd = formatUsd(Math.abs(distanceUsd));
  const absPct = Math.abs(distancePct).toFixed(1);
  const side = distanceUsd >= 0 ? 'above' : 'below';
  return {
    coin: coin.price,
    threshold,
    direction,
    distanceUsd,
    distancePct,
    text:
      `${coin.symbol} is ${formatUsd(coin.price.priceUsd)} — ${absUsd} (${absPct}%) ${side} ` +
      `the ${formatUsd(threshold)} level this market resolves ${direction}.`,
  };
}
