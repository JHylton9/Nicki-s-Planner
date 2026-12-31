import { neon } from '@neondatabase/serverless';

/** The only thing the app knows about its database. Any Postgres can sit behind it. */
export interface Db {
  query(text: string, params: unknown[]): Promise<Record<string, unknown>[]>;
}

export function neonDb(url: string): Db {
  const sql = neon(url);
  return { query: (text, params) => sql.query(text, params) };
}
