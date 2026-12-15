// Applies db/migrations/*.sql in order, each one once.
// Uses TURSO_DATABASE_URL when set, otherwise ./local.db.
import { createClient } from '@libsql/client';
import { readdir, readFile } from 'node:fs/promises';

const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
if (process.env.VERCEL && url.startsWith('file:')) {
  console.log('[migrate] no TURSO_DATABASE_URL on Vercel, skipping');
  process.exit(0);
}
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

await db.execute(`CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`);
const done = new Set((await db.execute('SELECT name FROM _migrations')).rows.map((r) => r.name));
const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter((f) => f.endsWith('.sql')).sort();

for (const f of files) {
  if (done.has(f)) continue;
  const sql = await readFile(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8');
  await db.executeMultiple(sql);
  await db.execute({ sql: 'INSERT INTO _migrations (name) VALUES (?)', args: [f] });
  console.log(`[migrate] applied ${f}`);
}
console.log(`[migrate] ${url.startsWith('file:') ? url : 'turso'} is up to date`);
