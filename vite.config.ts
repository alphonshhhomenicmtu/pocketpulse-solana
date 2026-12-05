import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      buffer: 'buffer/',
    },
  },
  define: {
    'process.env': {},
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          solana: ['@solana/web3.js', 'buffer'],
          vendor: ['react', 'react-dom', 'lucide-react', 'qrcode'],
        },
      },
    },
  },
});
