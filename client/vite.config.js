import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { cors: false, proxy: { '/api': 'http://127.0.0.1:3100', '/license-sdk.js': 'http://127.0.0.1:3100' } },
})

