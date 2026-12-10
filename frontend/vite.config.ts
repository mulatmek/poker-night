import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.POKER_PROXY_TARGET ?? 'http://localhost:8000',
        ws: true,
      },
    },
  },
})
