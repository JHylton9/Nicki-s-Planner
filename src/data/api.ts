import type { Pending, PushResult, Row } from '../core/sync/sync.ts';

export interface User {
  id: string;
  email: string;
  name: string;
}
export interface Page {
  user: User;
  rev: number;
  more: boolean;
  rows: Row[];
}

export class ApiError extends Error {
  readonly status: number;
  readonly missing: string[];
  constructor(status: number, missing: string[] = []) {
    super(`The server answered ${status}`);
    this.status = status;
    this.missing = missing;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { 'x-requested-with': 'nickis-planner', ...(init?.body ? { 'content-type': 'application/json' } : {}) } });
  if (!r.ok) throw new ApiError(r.status, ((await r.json().catch(() => ({}))) as { missing?: string[] }).missing);
  return r.json() as Promise<T>;
}

export const pull = (since: number) => call<Page>(`/api/sync?since=${since}`);
export const push = (batch: Pending[]) =>
  call<{ results: PushResult[] }>('/api/sync', { method: 'POST', body: JSON.stringify({ changes: batch.map(({ kind, id, data, base }) => ({ kind, id, data, base })) }) });
export const logout = () => call('/api/auth/logout', { method: 'POST' });
