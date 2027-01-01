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
          if (path === '/fourmiliere/public' || path === '/fourmiliere/public/') {
            const flag = String(process.env.FOURMILIERE_PUBLIC || '').trim().toLowerCase();
            if (flag !== '1' && flag !== 'true' && flag !== 'on') {
              _res.statusCode = 404;
              _res.end('Not found');
              return;
            }
            req.url = '/fourmiliere-public.html';
          }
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
        fourmilierePublic: resolve(__dirname, 'fourmiliere-public.html'),
      },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
