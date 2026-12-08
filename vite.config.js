import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@google/genai')) return 'vendor-genai';
            if (id.includes('jszip')) return 'vendor-jszip';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) return 'vendor-react';
          }
        },
      },
    },
  },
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
