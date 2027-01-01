import fs from 'node:fs';
import { defineConfig } from 'vite';
import { resolve } from 'path';
import { isPublicFourmiliereDirectPath, publicFourmiliereEnabled } from './api/fourmiliere-public.js';

const publicSource = resolve(__dirname, 'gated/fourmiliere-public.html');
const builtDir = resolve(__dirname, 'gated/built');

function notFound(res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }) {
  res.statusCode = 404;
  res.setHeader('Cache-Control', 'no-store');
  res.end('Not found');
}

function gatePublicFourmiliere(req: { url?: string }, res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string | Buffer) => void }, next: () => void) {
  const path = (req.url || '').split('?')[0];
  if (path === '/fourmiliere/public' || path === '/fourmiliere/public/') {
    if (!publicFourmiliereEnabled()) {
      notFound(res);
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(fs.readFileSync(publicSource));
    return;
  }
  if (isPublicFourmiliereDirectPath(path)) {
    const asset = path.startsWith('/src/fourmiliere/public.');
    if (!asset || !publicFourmiliereEnabled()) {
      notFound(res);
      return;
    }
  }
  next();
}

function sealPublicFourmiliereBuild() {
  const dist = resolve(__dirname, 'dist');
  const assets = resolve(dist, 'assets');
  fs.rmSync(builtDir, { recursive: true, force: true });
  fs.mkdirSync(resolve(builtDir, 'assets'), { recursive: true });

  const htmlCandidates = [
    resolve(dist, 'fourmiliere-public.html'),
    resolve(dist, 'gated/fourmiliere-public.html'),
  ];
  for (const candidate of htmlCandidates) {
    if (fs.existsSync(candidate)) {
      fs.renameSync(candidate, resolve(builtDir, 'fourmiliere-public.html'));
    }
  }
  if (fs.existsSync(resolve(dist, 'gated'))) fs.rmSync(resolve(dist, 'gated'), { recursive: true, force: true });

  if (fs.existsSync(assets)) {
    for (const name of fs.readdirSync(assets)) {
      if (!name.startsWith('fourmilierePublic-')) continue;
      fs.renameSync(resolve(assets, name), resolve(builtDir, 'assets', name));
    }
  }

  const leftovers: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/fourmiliere-public|fourmilierePublic/i.test(full)) leftovers.push(full);
    }
  };
  walk(dist);
  if (leftovers.length > 0 || !fs.existsSync(resolve(builtDir, 'fourmiliere-public.html'))) {
    throw new Error(`public anthill files still in dist: ${leftovers.join(', ') || 'built html missing'}`);
  }
}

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
        server.middlewares.use((req, res, next) => {
          const path = (req.url || '').split('?')[0];
          if (path === '/secours' || path === '/secours/') req.url = '/secours.html';
          if (path === '/ecrans' || path === '/ecrans/') req.url = '/index.html';
          if (path === '/carte' || path === '/carte/') req.url = '/carte.html';
          if (path === '/fourmiliere' || path === '/fourmiliere/') req.url = '/fourmiliere.html';
          gatePublicFourmiliere(req, res, next);
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const path = (req.url || '').split('?')[0];
          if (path === '/fourmiliere/public' || path === '/fourmiliere/public/') {
            if (!publicFourmiliereEnabled()) {
              notFound(res);
              return;
            }
            const htmlPath = resolve(builtDir, 'fourmiliere-public.html');
            if (!fs.existsSync(htmlPath)) {
              notFound(res);
              return;
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.end(fs.readFileSync(htmlPath));
            return;
          }
          if (path.startsWith('/assets/fourmilierePublic-')) {
            const filename = path.slice('/assets/'.length);
            const assetPath = resolve(builtDir, 'assets', filename);
            if (!publicFourmiliereEnabled() || !/^fourmilierePublic-[A-Za-z0-9_-]+\.js(\.map)?$/.test(filename) || !fs.existsSync(assetPath)) {
              notFound(res);
              return;
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', filename.endsWith('.map') ? 'application/json' : 'text/javascript; charset=utf-8');
            res.end(fs.readFileSync(assetPath));
            return;
          }
          if (isPublicFourmiliereDirectPath(path)) {
            notFound(res);
            return;
          }
          next();
        });
      },
      closeBundle: sealPublicFourmiliereBuild,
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
        fourmilierePublic: publicSource,
      },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
