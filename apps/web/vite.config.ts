import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = `http://127.0.0.1:${process.env.PORT || 4870}`;
export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.WEB_PORT || 5174), strictPort: true, host: '127.0.0.1', proxy: { '/api': { target: api, changeOrigin: false } } },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1200 },
});
