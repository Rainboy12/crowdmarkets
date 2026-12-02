import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves the site under /crowdmarkets/, so the build base must match.
export default defineConfig({
  base: '/crowdmarkets/',
  plugins: [react()],
  // No COINGECKO_* env prefix: the CoinGecko Pro key is build-time only
  // (scripts/fetch-cg-seed.mjs) and must never reach the client bundle.
  // @solana/web3.js expects a Node-style `global` / Buffer in the browser.
  define: { global: 'globalThis' },
  resolve: { alias: { buffer: 'buffer' } },
})
