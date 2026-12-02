import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves the site under /crowdmarkets/, so the build base must match.
export default defineConfig({
  base: '/crowdmarkets/',
  plugins: [react()],
  // @solana/web3.js expects a Node-style `global` / Buffer in the browser.
  define: { global: 'globalThis' },
  resolve: { alias: { buffer: 'buffer' } },
})
