import { spawn } from 'node:child_process';

/** Runs the planner against a Convex server on this computer. It needs no account and cannot reach the real plans. */
const { CONVEX_DEPLOY_KEY: _, CONVEX_DEPLOYMENT: __, ...env } = process.env;
const child = spawn('npx convex dev --tail-logs disable --start "npx vite"', { shell: true, stdio: 'inherit', env: { ...env, CONVEX_AGENT_MODE: 'anonymous' } });
child.on('exit', (code) => process.exit(code ?? 0));
