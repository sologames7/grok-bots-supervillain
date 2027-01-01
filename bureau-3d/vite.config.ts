import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    {
      name: 'bureau-routes',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const path = (req.url || '').split('?')[0];
          if (path === '/secours' || path === '/secours/') req.url = '/secours.html';
          if (path === '/ecrans' || path === '/ecrans/') req.url = '/index.html';
          if (path === '/carte' || path === '/carte/') req.url = '/carte.html';
          if (path === '/fourmiliere' || path === '/fourmiliere/') req.url = '/fourmiliere.html';
          next();
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        gare: resolve(__dirname, 'gare.html'),
        carte: resolve(__dirname, 'carte.html'),
        fourmiliere: resolve(__dirname, 'fourmiliere.html'),
      },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
