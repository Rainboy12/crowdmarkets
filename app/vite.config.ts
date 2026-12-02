import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves the site under /crowdmarkets/, so the build base must match.
export default defineConfig({
  base: '/crowdmarkets/',
  plugins: [react()],
  // Expose COINGECKO_API_KEY (demo API key) to import.meta.env alongside
  // the default VITE_* prefix — see src/lib/coingecko.ts.
  envPrefix: ['VITE_', 'COINGECKO_'],
  // @solana/web3.js expects a Node-style `global` / Buffer in the browser.
  define: { global: 'globalThis' },
  resolve: { alias: { buffer: 'buffer' } },
})
