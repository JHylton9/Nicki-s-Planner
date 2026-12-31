import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const json = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));

/** Serves /api from an in-process Postgres, so `npm run dev` needs no accounts and cannot reach real data. */
function localApi(): Plugin {
  let app: Promise<(r: Request) => Promise<Response>> | undefined;
  const start = () =>
    (app ??= import('./server/local.ts').then((m) => m.createLocalApp(process.env.PLANNER_DB === 'memory' ? undefined : '.local-db')));
  const handle = async (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => {
    if (!req.url?.startsWith('/api/')) return next();
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks);
      const reply = await (await start())(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body }));
      res.statusCode = reply.status;
      for (const [k, v] of reply.headers) if (k !== 'set-cookie') res.setHeader(k, v);
      const cookies = reply.headers.getSetCookie();
      if (cookies.length) res.setHeader('set-cookie', cookies);
      res.end(Buffer.from(await reply.arrayBuffer()));
    } catch (e) {
      next(e);
    }
  };
  return {
    name: 'planner-local-api',
    configureServer: (server) => void server.middlewares.use(handle),
    configurePreviewServer(server) {
      // The preview sends the same headers as the deployed site, so a policy mistake shows up here.
      const { headers } = json('./vercel.json').headers[0] as { headers: Array<{ key: string; value: string }> };
      server.middlewares.use((_req, res, next) => {
        for (const h of headers) if (h.key !== 'Strict-Transport-Security') res.setHeader(h.key, h.value);
        next();
      });
      server.middlewares.use(handle);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  define: { __APP_VERSION__: JSON.stringify(json('./package.json').version) },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, watch: { ignored: ['**/.local-db/**'] } },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022' },
});
