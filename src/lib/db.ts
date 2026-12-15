import { createClient, type Client, type InValue } from '@libsql/client';

let client: Client | null = null;

/**
 * One database client for the whole site.
 * Production: Turso, set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.
 * Local: falls back to ./local.db (created by `npm run db:migrate`).
 */
export function db(): Client {
  if (client) return client;
  const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
  if (process.env.VERCEL && url.startsWith('file:')) {
    throw new Error('TURSO_DATABASE_URL is not set: a file database does not persist on Vercel.');
  }
  client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  return client;
}

export async function run(sql: string, args: InValue[] = []) {
  return db().execute({ sql, args });
}

/** Runs a query and never throws: for side effects that must not break the request (counters). */
export async function tryRun(sql: string, args: InValue[] = []): Promise<boolean> {
  try {
    await run(sql, args);
    return true;
  } catch (err) {
    console.error('[db]', err instanceof Error ? err.message : err);
    return false;
  }
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', ...(init.headers || {}) }
  });
}
