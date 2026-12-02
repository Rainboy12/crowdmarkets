# CrowdMarkets

Solana prediction markets for the **Solana Foundation Perps and Prediction
Markets hackathon** (deadline Wed 9 Dec 2026 04:00 WIB).

Users trade YES/NO shares on a question. Prices come from an LMSR automated
market maker, everything settles in native SOL (no SPL tokens), and the
market creator resolves the outcome. Built with Anchor.

- **Program ID (devnet):** `846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt`
- **Status: DEPLOYED LIVE on devnet 2 Dec 2026** — deploy tx
  [`2ZahJxrEMyqRFpSAvDcCjMV5sBKD4hy4iJ5FbZbbaFzpWQ9D97BJEevcmBLts1nKtL6yb1exeHcaLb22Dx9Z9YtR`](https://explorer.solana.com/tx/2ZahJxrEMyqRFpSAvDcCjMV5sBKD4hy4iJ5FbZbbaFzpWQ9D97BJEevcmBLts1nKtL6yb1exeHcaLb22Dx9Z9YtR?cluster=devnet)
  (slot 528595036). ProgramData
  `3PuKYXRNWKnZy7oSY31CA8DKUSwnfVpj6RtYYuDo4Puj`.
- **Live demo:** https://rainboy12.github.io/crowdmarkets/ — **on-chain mode**
  (real devnet markets, no mock data).
- **Demo video:** `demo-video/crowdmarkets-demo-vo.mp4` (150s, voiced) —
  YouTube URL added at submission time.
- **IDL:** [`target/idl/crowdmarkets.json`](target/idl/crowdmarkets.json)
- **Program source:** [`programs/crowdmarkets/`](programs/crowdmarkets/)
- **Live demo:** https://rainboy12.github.io/crowdmarkets/

> Devnet only. Never mainnet, never real funds.

## Live on devnet (verified 2 Dec 2026)

End-to-end test `node scripts/e2e-devnet.mjs 1` — **ALL CHECKS PASSED** with
real transactions on market 1, "Will SOL close above $300 by Jan 2027?"
(PDA [`AeZbd3LPUQR35kFzwDqvxFWgo3btW3V1pK1myAEoThjT`](https://explorer.solana.com/address/AeZbd3LPUQR35kFzwDqvxFWgo3btW3V1pK1myAEoThjT?cluster=devnet)):

| Step | Signature |
| --- | --- |
| create_market | [`46iF4x4BU2Q4evjhSUcYa7Lgm2pszP3mnsvx3jK7yWugDVmqpiKhTjGdNKcJ5uXsJTgT2EZQznEYA44KQFgk2ahR`](https://explorer.solana.com/tx/46iF4x4BU2Q4evjhSUcYa7Lgm2pszP3mnsvx3jK7yWugDVmqpiKhTjGdNKcJ5uXsJTgT2EZQznEYA44KQFgk2ahR?cluster=devnet) |
| buy YES 100M shares | [`3nyoLYD7PziJrmcifPB26yNTBw3ugAYo4Y5XpNM889VwVKsPZmDcGjEP3qBzGWW6iVNnUBjWMzSQHN4NRS7eCcPW`](https://explorer.solana.com/tx/3nyoLYD7PziJrmcifPB26yNTBw3ugAYo4Y5XpNM889VwVKsPZmDcGjEP3qBzGWW6iVNnUBjWMzSQHN4NRS7eCcPW?cluster=devnet) |
| buy NO 50M shares | [`4FZpwURGJdvpbXT8pqQcE5djPq9DxTuU1cpZ531Ae5PQGwrDwDgEwr2BMzzZUDtNfCxGsCsmzh1ridgmrcrhb8QZ`](https://explorer.solana.com/tx/4FZpwURGJdvpbXT8pqQcE5djPq9DxTuU1cpZ531Ae5PQGwrDwDgEwr2BMzzZUDtNfCxGsCsmzh1ridgmrcrhb8QZ?cluster=devnet) |
| sell YES 40M shares | [`2bbarjt5nAQ4YKiXYhwKR6KLcxYqcS6ZmhqSAiMVgJPk8Q9XeDnVnVRQUrtrWzVAjRtTMRnd39wXRcY1A8bC2aEV`](https://explorer.solana.com/tx/2bbarjt5nAQ4YKiXYhwKR6KLcxYqcS6ZmhqSAiMVgJPk8Q9XeDnVnVRQUrtrWzVAjRtTMRnd39wXRcY1A8bC2aEV?cluster=devnet) |
| resolve YES | [`2ZfJSndMiZhMSBtE7H2XKtkHrVWm7zGfv88Do3B7QZUaZRhjBuVTbcXxtK5DdGuHkxtnCZX4VN2RoATKbWannqjK`](https://explorer.solana.com/tx/2ZfJSndMiZhMSBtE7H2XKtkHrVWm7zGfv88Do3B7QZUaZRhjBuVTbcXxtK5DdGuHkxtnCZX4VN2RoATKbWannqjK?cluster=devnet) |
| claim winner (124,434,667 lamports) | [`HjrqReNFJ2ko2rN4YUeLQ3Z6rZby9sZ9TtvuLCmobrEUjX9LjaNYNhrv3FHvi6ffJjK2oo9a4NB3eGNGkhzPeev`](https://explorer.solana.com/tx/HjrqReNFJ2ko2rN4YUeLQ3Z6rZby9sZ9TtvuLCmobrEUjX9LjaNYNhrv3FHvi6ffJjK2oo9a4NB3eGNGkhzPeev?cluster=devnet) |
| claim loser (0) | [`5xst9hUjNeH8fyaGsvoVJ2ztgfQaxiCD6BzKwwka4SZHNDdv39LavUFPxzYnSMtyG1vdZWKzcnVvYpJ2E4PFR49k`](https://explorer.solana.com/tx/5xst9hUjNeH8fyaGsvoVJ2ztgfQaxiCD6BzKwwka4SZHNDdv39LavUFPxzYnSMtyG1vdZWKzcnVvYpJ2E4PFR49k?cluster=devnet) |

Negative paths all rejected on-chain as designed: resolve before `end_time`,
invalid outcome, buy after `end_time`, resolve by non-creator, double claim.

Live demo market 2, "Will BTC close above $100,000 by Jan 2027?" (PDA
[`DPVamqi8TjoyXtx6JtMjriFH6v4FNy2m1yBkYRxMJBvB`](https://explorer.solana.com/address/DPVamqi8TjoyXtx6JtMjriFH6v4FNy2m1yBkYRxMJBvB?cluster=devnet),
ends 3 Dec 2026 07:53 WIB): created
[`3tShk64Wi995Eafs5SAudG7PJTcquaGKYrgudW8z855nmkxYHNLupiq7RzTPDviLf9VCBsMTUU3pzxKNTuT7WKiN`](https://explorer.solana.com/tx/3tShk64Wi995Eafs5SAudG7PJTcquaGKYrgudW8z855nmkxYHNLupiq7RzTPDviLf9VCBsMTUU3pzxKNTuT7WKiN?cluster=devnet),
YES 62.2% / NO 37.8%, Vol 0.0781 SOL.

## How it works

### LMSR pricing

Liquidity parameter `b = 100_000_000` lamports (0.1 SOL).

- Cost function: `C(q_yes, q_no) = b * ln(exp(q_yes/b) + exp(q_no/b))`
- YES price: `exp(q_yes/b) / (exp(q_yes/b) + exp(q_no/b))`
- A buy of Δ shares costs `ceil(C(q+Δ) - C(q))` lamports; a sell refunds
  `floor(C(q) - C(q-Δ))`. Math is `f64` with a log-sum-exp trick, so it stays
  finite for any `u64` share count.
- The creator seeds a subsidy of `b * ln(2) = 69_314_718` lamports into the
  market PDA at creation. The PDA itself is the SOL vault: it holds the rent,
  the subsidy, and all trade proceeds.

### Accounts

| Account | PDA seeds | Fields |
| --- | --- | --- |
| `Market` | `["market", creator, id.to_le_bytes()]` | `creator: Pubkey`, `question: String` (max 200 chars), `end_time: i64` (unix), `q_yes: u64`, `q_no: u64`, `resolved: bool`, `winner: u8` (0 = unresolved, 1 = YES, 2 = NO), `id: u64`, `volume: u64` (cumulative traded volume, lamports) |
| `Position` | `["position", market, user]` | `yes_shares: u64`, `no_shares: u64` |

### Instructions

| Instruction | Args | Rules |
| --- | --- | --- |
| `create_market` | `question: String, end_time: i64, id: u64` | Question non-empty, ≤ 200 chars; `end_time` in the future; creator pays the 69,314,718-lamport subsidy into the market PDA. |
| `buy` | `outcome: u8 (1=YES, 2=NO), shares: u64` | User pays the LMSR cost to the PDA; position gains shares; `volume += cost`. Rejected after `end_time` or after resolution. |
| `sell` | `outcome: u8, shares: u64` | Reverse of buy; user receives the LMSR refund from the PDA; `volume += refund`. Rejected after resolution (allowed after `end_time` while unresolved). |
| `resolve` | `winner: u8 (1=YES, 2=NO)` | Only the creator, only at/after `end_time`. Sets `resolved = true`. |
| `claim` | — | After resolution. Winners get `winning_shares * (vault_balance / total_winning_shares)` where `vault_balance` is the market PDA balance minus its rent-exempt minimum (the rent stays so the account survives for later claimants). Losers get 0 but their position is zeroed. A second claim fails (`AlreadyClaimed`). |

Events emitted: `MarketCreated`, `Trade` (buy/sell), `MarketResolved`, `Claimed`.

Error codes (see the IDL `errors` section): `InvalidOutcome`, `ZeroShares`,
`InvalidQuestion`, `EndTimeInPast`, `MarketEnded`, `MarketResolved`,
`MarketNotResolved`, `ResolveTooEarly`, `InvalidWinner`,
`InsufficientShares`, `AlreadyClaimed`, `ArithmeticError`,
`NoWinningShares`.

### Frontend contract

- Read the IDL at `target/idl/crowdmarkets.json` — it carries every
  instruction, account layout, error, event, and constant
  (`B_LAMPORTS = 100_000_000`, `SUBSIDY_LAMPORTS = 69_314_718`).
- Derive PDAs with the seeds above. `id` is a per-creator `u64` market
  number (use an incrementing counter or a timestamp; collisions just fail
  the `create_market` tx because the PDA already exists).
- Client-side price/cost preview: implement the same `C(q)` in JS —
  `b * (m + ln(exp(qy/b - m) + exp(qn/b - m)))` with `m = max(qy, qn)/b` —
  or read `q_yes`/`q_no` from the `Market` account and quote `ceil`/`floor`
  exactly as the program does.
- One share is one unit in the program; the UI chooses the granularity
  (e.g. display prices per share in lamports, or scale shares 1:1_000_000
  to SOL — the program does not care).

## Frontend

- Vite + React 19 + TypeScript
- `@solana/web3.js` + `@solana/wallet-adapter-react` (Phantom, Solflare)
- Devnet only — RPC defaults to `https://api.devnet.solana.com`
  (override with `VITE_RPC_URL`; never mainnet)

### Run locally

```bash
cd app
npm install
npm run dev
```

### Mock-first architecture

All chain interaction goes through **one module**: `app/src/lib/marketClient.ts`
(`listMarkets`, `getMarket`, `getPosition`, `createMarket`, `buy`, `sell`,
`resolve`, `claim`, plus LMSR price helpers in `app/src/lib/lmsr.ts`).

- `mockClient.ts` — in-memory mock with realistic seed markets, persisted to
  localStorage. Clearly labeled "MOCK MODE" in the UI. Kept in the repo as the
  offline demo; do not delete.
- `realClient.ts` — real on-chain client (manual web3.js v3 instructions, no
  Anchor dependency; discriminators read from `src/lib/idl/crowdmarkets.json`,
  PDAs via `@solana/addresses`). **LIVE since 2 Dec 2026**: the program is
  deployed on devnet and the site runs in on-chain mode by default
  (`VITE_USE_MOCK=false` + `VITE_PROGRAM_ID` at build time).
- Flip with `VITE_USE_MOCK` (`true` = mock, `false` = on-chain) +
  `VITE_PROGRAM_ID=846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt`. Default is
  mock unless `VITE_PROGRAM_ID` is set.

### Market Prices — CoinGecko API (Long Tail hackathon)

Also entered in the **Long Tail hackathon** (Superteam × CoinGecko API,
1–15 Dec 2026, **Trading and Financial Markets** track, submissions close
16 Dec 2026 06:59 WIB). The new feature is a **"Market Prices" panel**
(`app/src/lib/coingecko.ts` + `app/src/components/PricePanel.tsx`) that
fetches live prices from the CoinGecko API (`/coins/markets`, with
`/simple/price` as fallback) for BTC, ETH, SOL and JUP and shows them
alongside the prediction markets — so traders see resolution context
(e.g. BTC vs the $100,000 level) next to the on-chain LMSR prices. Each
market detail page also shows a live "Resolution context" line when its
question bets on a price level. Prices are display-only and never touch a
transaction; if CoinGecko is down or rate-limited, the on-chain markets
keep working and the panel shows last-known prices with a clear note.

- No API key in the browser: the live panel uses the public CoinGecko
  endpoint only. First-paint prices come from a build-time seed
  (`app/src/lib/cg-seed.json`, fetched from the CoinGecko Pro API by
  `app/scripts/fetch-cg-seed.mjs`); the Pro key is used only by that script
  on the build machine and is never bundled or committed. **No key is ever
  hardcoded or committed** (see `app/.env.example`).
- Every screen showing CoinGecko data carries the text
  "Data by CoinGecko API" (required by the hackathon rules).

### Deploy (GitHub Pages)

```bash
cd app
npm run build        # static build -> app/dist
npm run deploy       # publishes dist/ to the gh-pages branch
```

`vite.config.ts` sets `base: '/crowdmarkets/'` for GitHub Pages project hosting.
`gh-pages` is a devDependency; deployment is done from this repo's `frontend`
branch via `gh-pages -d dist`.

## Development

### Toolchain (verified on this repo)

- Rust 1.89.0 (pinned by `rust-toolchain.toml`; `rustup` installs it)
- Solana CLI 4.4.2 (Agave) — install the prebuilt release from
  `https://release.anza.xyz/stable/install`
- Anchor CLI 1.2.2 — prebuilt binary from the Anchor releases
  (`anchor-1.2.2-x86_64-unknown-linux-gnu`)

```sh
# Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
# Solana CLI (release.solana.com is blocked behind some proxies; Anza's host works)
curl -sSfL -o /tmp/anza-install.sh https://release.anza.xyz/stable/install && sh /tmp/anza-install.sh
# Anchor CLI (prebuilt)
curl -sSL -o ~/.local/bin/anchor https://github.com/otter-sec/anchor/releases/download/v1.2.2/anchor-1.2.2-x86_64-unknown-linux-gnu
chmod +x ~/.local/bin/anchor

export PATH="$HOME/.local/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$PATH"
cargo --version && solana --version && anchor --version
```

Notes from getting this running:

- Anchor 1.2.2 needs the `init-if-needed` cargo feature on `anchor-lang`
  for `init_if_needed` accounts, and its `CpiContext::new` takes the program
  ID `Pubkey` (not an `AccountInfo`) as the first argument.
- `#[constant]` does not support `usize` — keep such constants plain.
- `anchor build` downloads ~370 crates on first run; if the proxy stalls
  it, retry with `CARGO_NET_RETRY=10` — cargo resumes incrementally.

### Build, test, deploy (devnet)

```sh
anchor build            # -> target/deploy/crowdmarkets.so, target/idl/crowdmarkets.json
cargo test -p crowdmarkets
#   6 LMSR unit tests + 1 full-lifecycle LiteSVM test
#   (create -> buy YES/NO -> sell -> warp past end -> resolve -> claim ->
#    double-claim rejected). No validator needed; `anchor test` runs the same
#   suite but also tries to deploy to the configured cluster first.

solana config set --url devnet
solana-keygen new -o ~/.config/solana/id.json   # devnet wallet
solana airdrop 2                                # 2 SOL from the devnet faucet
anchor deploy                                   # uses target/deploy/crowdmarkets-keypair.json
```

The program keypair lives at `target/deploy/crowdmarkets-keypair.json`
(gitignored) and must match the `declare_id!` in
`programs/crowdmarkets/src/lib.rs` (`846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt`).

### Devnet end-to-end test (real transactions)

```sh
node scripts/e2e-devnet.mjs [market-id]   # default market id 1
```

Creates a 90-second market, buys YES/NO, sells some YES, waits for
`end_time`, resolves YES, claims the winner and the loser, and checks that a
double claim fails. Prints every transaction signature with its Solana
Explorer (devnet) link and asserts on-chain state at each step. Requires the
program deployed and the wallet funded (a market creation costs the
69,314,718-lamport subsidy plus rent; a deploy costs ~1.5–2 SOL for the
program account).

## Repo layout

```text
Anchor.toml                      # cluster = devnet, program ids
Cargo.toml                       # workspace (programs/*)
programs/crowdmarkets/
  src/
    lib.rs                       # program entrypoint + declare_id
    constants.rs                 # b, subsidy, seeds, outcome codes
    state.rs                     # Market + Position accounts
    error.rs                     # ErrorCode
    lmsr.rs                      # LMSR cost/price math + unit tests
    instructions/                # create_market, buy, sell, resolve, claim
  tests/test_e2e.rs              # LiteSVM full-lifecycle test
scripts/e2e-devnet.mjs           # real-transaction devnet test
target/idl/crowdmarkets.json     # generated IDL (committed for the frontend)
app/                             # Vite + React + TS frontend (GitHub Pages)
  src/lib/marketClient.ts        # single chain-access interface
  src/lib/mockClient.ts          # mock implementation (offline demo)
  src/lib/realClient.ts          # real on-chain client (web3.js v3)
  src/lib/idl/crowdmarkets.json  # IDL copy for the frontend
```
