import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:3105', changeOrigin: true },
      '/mcp': { target: 'http://localhost:3105', changeOrigin: true },
      '/sse': { target: 'http://localhost:3105', changeOrigin: true },
      '/messages': { target: 'http://localhost:3105', changeOrigin: true },
      '/mcp-proxy.mjs': { target: 'http://localhost:3105', changeOrigin: true },
      '/generated-images': { target: 'http://localhost:3105', changeOrigin: true },
    },
    watch: {
      ignored: ['**/data/**', '**/generated-images/**'],
    },
  },
});
