import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// shared/ lives next to frontend/ in the repo (contract, zones.json, mock_*.json)
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('../shared', import.meta.url)) },
  },
  server: {
    host: true, // lets you open the app from your phone on the same Wi-Fi
    fs: { allow: ['..'] },
  },
})
