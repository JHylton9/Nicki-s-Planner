import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/**
 * Serves the production build for the browser tests, with its own empty Convex server.
 * Called again with `site` once that server is up, because the build needs its address.
 */
const HOME = 'test-results/backend';
if (process.argv[2] === 'site') {
  process.chdir('../..');
  const url = /VITE_CONVEX_URL=(\S+)/.exec(readFileSync(`${HOME}/.env.local`, 'utf8'))?.[1];
  spawn('npx vite build && npx vite preview', { shell: true, stdio: 'inherit', env: { ...process.env, VITE_CONVEX_URL: url } }).on('exit', (code) => process.exit(code ?? 0));
} else {
  rmSync(HOME, { recursive: true, force: true });
  mkdirSync(HOME, { recursive: true });
  for (const path of ['convex', 'convex.json', 'src/core', 'src/config', 'tsconfig.json']) cpSync(path, `${HOME}/${path}`, { recursive: true });
  const { name, type, dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
  writeFileSync(`${HOME}/package.json`, JSON.stringify({ name, type, dependencies }));
  writeFileSync(`${HOME}/.gitignore`, '.env.local\n');
  const { CONVEX_DEPLOY_KEY: _, CONVEX_DEPLOYMENT: __, VITE_CONVEX_URL: ___, ...env } = process.env;
  spawn('npx convex dev --typecheck disable --tail-logs disable --start "node ../../scripts/e2e.ts site"', { shell: true, stdio: 'inherit', cwd: HOME, env: { ...env, CONVEX_AGENT_MODE: 'anonymous' } }).on('exit', (code) => process.exit(code ?? 0));
}
