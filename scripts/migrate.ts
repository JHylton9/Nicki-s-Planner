import { readFileSync } from 'node:fs';
import { Client } from '@neondatabase/serverless';

/** Creates or updates the tables. Safe to run again: it never drops or rewrites data. */
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Run `vercel env pull .env.local` first.');
  process.exit(1);
}
const { host, pathname } = new URL(url);
if (!process.argv.includes('--confirm-production')) {
  console.log(`This will set up tables in ${host}${pathname}.\nTo go ahead: npm run db:migrate -- --confirm-production`);
  process.exit(1);
}
const client = new Client(url);
await client.connect();
try {
  await client.query(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  console.log(`Tables are ready in ${host}${pathname}.`);
} finally {
  await client.end();
}
