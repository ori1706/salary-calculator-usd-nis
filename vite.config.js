import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const frankfurterProxy = {
  target: 'https://api.frankfurter.dev',
  changeOrigin: true,
  rewrite: (path) => path.replace(/^\/fx/, '/v1'),
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/fx': frankfurterProxy,
    },
  },
  preview: {
    proxy: {
      '/fx': frankfurterProxy,
    },
  },
})
