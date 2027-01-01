import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Writes /sw.js with the exact files of this build, so a new build means a new offline copy. Full-size backgrounds are kept only once seen. */
const serviceWorker = (): Plugin => ({
  name: 'planner-service-worker', apply: 'build', enforce: 'post',
  generateBundle(_, bundle) {
    const files = ['/', ...readdirSync('public').map((f) => `/${f}`), ...Object.keys(bundle).filter((f) => f !== 'index.html' && !/\.(large|medium)-[^/]+$/.test(f)).map((f) => `/${f}`)].sort();
    const hash = createHash('sha256').update(files.join());
    for (const f of readdirSync('public')) hash.update(readFileSync(`public/${f}`));
    hash.update(readFileSync('index.html'));
    const source = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12))).replace('__FILES__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

/** The preview sends the same headers as the deployed site, so a policy mistake shows up here. Only the database address differs. */
const siteHeaders = (backend: string | undefined): Plugin => ({
  name: 'planner-site-headers',
  configurePreviewServer(server) {
    const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0] as { headers: Array<{ key: string; value: string }> };
    server.middlewares.use((_req, res, next) => {
      for (const { key, value } of headers) {
        if (key === 'Strict-Transport-Security') continue;
        res.setHeader(key, backend ? value.replace(/https:\/\/[\w-]+\.convex\.cloud/g, backend).replace(/wss:\/\/[\w-]+\.convex\.cloud/g, backend.replace('http', 'ws')) : value);
      }
      next();
    });
  },
});

export default defineConfig(({ mode }) => {
  const backend = loadEnv(mode, process.cwd(), 'VITE_').VITE_CONVEX_URL;
  return {
    plugins: [react(), tailwindcss(), serviceWorker(), siteHeaders(backend)],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, watch: { ignored: ['**/.convex/**', '**/test-results/**'] } },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    build: { target: 'es2022' },
  };
});
