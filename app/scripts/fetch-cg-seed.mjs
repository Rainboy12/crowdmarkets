// Build-time CoinGecko Pro seed fetcher for CrowdMarkets (Long Tail hackathon).
//
// Fetches current BTC/ETH/SOL/JUP prices from the CoinGecko PRO API and writes
// them to src/lib/cg-seed.json, which the frontend bundles as first-paint
// data (labelled "Cached", with its fetch timestamp) so the Market Prices
// panel never starts empty even if the public endpoint is throttled.
//
// SECURITY — read this before touching this file:
// - The Pro API key is used ONLY here, at build time, on this machine. It is
//   NEVER sent to the browser, NEVER bundled, NEVER committed.
// - The key is read from the file at COINGECKO_KEY_FILE (default:
//   ~/workspace/goals/solana-perps-and-prediction-markets-hackathon/
//   hidden_files/.coingecko-api-key, mode 600) or from the COINGECKO_API_KEY
//   environment variable. This script NEVER prints the key.
// - The output file contains price DATA only (no key, no header, no secret).
// - Long Tail rules disqualify leaked keys: never add a key to .env, to any
//   VITE_* variable, or to any file under src/ or public/.
//
// Usage:
//   node scripts/fetch-cg-seed.mjs
//   COINGECKO_KEY_FILE=/path/to/key node scripts/fetch-cg-seed.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_KEY_FILE =
  '/home/hatch/workspace/goals/solana-perps-and-prediction-markets-hackathon/hidden_files/.coingecko-api-key';

function readKey() {
  if (process.env.COINGECKO_API_KEY?.trim()) return process.env.COINGECKO_API_KEY.trim();
  const file = process.env.COINGECKO_KEY_FILE ?? DEFAULT_KEY_FILE;
  return readFileSync(file, 'utf8').trim();
}

const COINS = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  solana: 'SOL',
  'jupiter-exchange-solana': 'JUP',
};

const ids = Object.keys(COINS).join(',');
const url =
  `https://pro-api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}` +
  `&price_change_percentage=24h&per_page=10&page=1`;

const key = readKey();
const ctrl = new AbortController();
const timer = setTimeout(() => ctrl.abort(), 90_000);
let res;
try {
  res = await fetch(url, { headers: { 'x-cg-pro-api-key': key }, signal: ctrl.signal });
} finally {
  clearTimeout(timer);
}
if (!res.ok) {
  console.error(`CoinGecko Pro request failed: HTTP ${res.status}`);
  process.exit(1);
}
const rows = await res.json();
const prices = rows
  .filter((r) => COINS[r.id] && typeof r.current_price === 'number')
  .map((r) => ({
    id: r.id,
    symbol: COINS[r.id],
    name: r.name,
    priceUsd: r.current_price,
    change24h: r.price_change_percentage_24h,
    volume24h: r.total_volume,
    marketCap: r.market_cap,
  }));
if (prices.length !== Object.keys(COINS).length) {
  console.error(`Expected ${Object.keys(COINS).length} coins, got ${prices.length}`);
  process.exit(1);
}
const seed = {
  source: 'coingecko-pro',
  endpoint: '/coins/markets',
  fetchedAt: Date.now(),
  prices,
};
writeFileSync(join(ROOT, 'src', 'lib', 'cg-seed.json'), JSON.stringify(seed, null, 2) + '\n');
console.log(
  `seed written (${prices.length} coins): ` +
    prices.map((p) => `${p.symbol} $${p.priceUsd}`).join(', '),
);
console.log(`fetchedAt: ${new Date(seed.fetchedAt).toISOString()}`);
