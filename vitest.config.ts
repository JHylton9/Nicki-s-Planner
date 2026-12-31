import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

/** Convex loads WebAssembly itself; here it is turned into a module so the real password hashing runs in tests. */
const wasm: Plugin = {
  name: 'wasm-module', enforce: 'pre',
  load: (id) => (id.endsWith('.wasm') ? `export default new WebAssembly.Module(Uint8Array.from(atob('${readFileSync(id, 'base64')}'), (c) => c.charCodeAt(0)));` : undefined),
};

export default defineConfig({
  plugins: [wasm],
  test: {
    include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 20_000, hookTimeout: 30_000,
    server: { deps: { inline: ['convex-test', 'password-hash-wasm'] } },
  },
});
