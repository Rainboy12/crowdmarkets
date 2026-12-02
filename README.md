# CrowdMarkets — Solana Prediction Markets

Frontend for the Solana Foundation **Perps and Prediction Markets** hackathon
(deadline Wed 9 Dec 2026 04:00 WIB). LMSR prediction markets on Solana devnet:
trade YES/NO shares, creators resolve, winners claim. All SOL-native, no SPL tokens.

Live demo: https://rainboy12.github.io/crowdmarkets/

## Stack

- Vite + React 19 + TypeScript
- `@solana/web3.js` + `@solana/wallet-adapter-react` (Phantom, Solflare)
- Devnet only — RPC defaults to `https://api.devnet.solana.com`
  (override with `VITE_RPC_URL`; never mainnet)

## Run locally

```bash
cd app
npm install
npm run dev
```

## Mock-first architecture

All chain interaction goes through **one module**: `app/src/lib/marketClient.ts`
(`listMarkets`, `getMarket`, `getPosition`, `createMarket`, `buy`, `sell`,
`resolve`, `claim`, plus LMSR price helpers in `app/src/lib/lmsr.ts`).

- `mockClient.ts` — in-memory mock with realistic seed markets, persisted to
  localStorage. Clearly labeled "MOCK MODE" in the UI. Kept in the repo as the
  offline demo; do not delete.
- `realClient.ts` — real on-chain client (manual web3.js v3 instructions, no
  Anchor dependency; discriminators read from `src/lib/idl/crowdmarkets.json`,
  PDAs via `@solana/addresses`). **LIVE since 2 Dec 2026**: the program is
  deployed on devnet (`846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt`) and the
  site runs in on-chain mode (built with `VITE_USE_MOCK=false`).
- Flip with `VITE_USE_MOCK` (`true` = mock, `false` = on-chain) +
  `VITE_PROGRAM_ID=846RAdtVtgmbKfp1Hym4JnZFSbxXyX3d8R4PNdD3kewt`. Default is
  mock unless `VITE_PROGRAM_ID` is set.

## Deploy (GitHub Pages)

```bash
cd app
npm run build        # static build -> app/dist
npm run deploy       # publishes dist/ to the gh-pages branch
```

`vite.config.ts` sets `base: '/crowdmarkets/'` for GitHub Pages project hosting.
`gh-pages` is a devDependency; deployment is done from this repo's `frontend`
branch via `gh-pages -d dist`.

## LMSR pricing

- Liquidity `b = 100,000,000` lamports (0.1 SOL)
- YES price = `exp(q_yes/b) / (exp(q_yes/b) + exp(q_no/b))`
- Cost `C = b · ln(exp(q_yes/b) + exp(q_no/b))`; buy/sell cost is the change in C
- 1 share = 1 lamport of payout if its outcome wins
- Creator seeds ~69,314,718 lamports (`b · ln 2`) at market creation
