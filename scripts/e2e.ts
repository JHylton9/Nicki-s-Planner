import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/**
 * Serves the production build for the browser tests, with its own empty Convex server.
 * Called again with `site` once that server is up, because the build needs its address.
 */
const HOME = 'test-results/backend';
if (process.argv[2] === 'site') {
  process.chdir('../..');
  const url = /^(?:VITE_)?CONVEX_URL=(\S+)/m.exec(readFileSync(`${HOME}/.env.local`, 'utf8'))?.[1];
  if (!url) throw new Error('The test server did not say where it is.');
  spawn('npx vite build && npx vite preview', { shell: true, stdio: 'inherit', env: { ...process.env, VITE_CONVEX_URL: url } }).on('exit', (code) => process.exit(code ?? 0));
} else {
  rmSync(HOME, { recursive: true, force: true });
  mkdirSync(HOME, { recursive: true });
  for (const path of ['convex', 'convex.json', 'src/core', 'src/config', 'tsconfig.json']) cpSync(path, `${HOME}/${path}`, { recursive: true });
  const { name, type, dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
  writeFileSync(`${HOME}/package.json`, JSON.stringify({ name, type, dependencies }));
  writeFileSync(`${HOME}/.gitignore`, '.env.local\n');
  const { CONVEX_DEPLOY_KEY: _, CONVEX_DEPLOYMENT: __, VITE_CONVEX_URL: ___, ...env } = process.env;
  // Made-up keys switch the Google button on, so the tests can follow it as far as Google's door.
  const convex = 'npx convex';
  const steps = [`${convex} dev --once --typecheck disable`, `${convex} env set AUTH_GOOGLE_CLIENT_ID test-id`, `${convex} env set AUTH_GOOGLE_CLIENT_SECRET test-secret`, `${convex} dev --typecheck disable --tail-logs disable --start "node ../../scripts/e2e.ts site"`];
  spawn(steps.join(' && '), { shell: true, stdio: 'inherit', cwd: HOME, env: { ...env, CONVEX_AGENT_MODE: 'anonymous' } }).on('exit', (code) => process.exit(code ?? 0));
}
