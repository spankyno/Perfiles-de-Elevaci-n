import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 3000,
    // Solo localhost por defecto (A2): no exponer el dev server en red.
    host: 'localhost',
  },
  build: {
    outDir: 'dist',
    sourcemap: false, // B6: no publicar source maps en producción
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          echarts: ['echarts'],
          leaflet: ['leaflet'],
          icons: ['lucide-react'],
        },
      },
    },
  },
});
