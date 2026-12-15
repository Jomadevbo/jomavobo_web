import type { APIRoute } from 'astro';
import { run, json } from '../../lib/db';
import { getProject } from '../../lib/projects';

export const prerender = false;

const KINDS = new Set(['bug', 'idea', 'message']);
const LIMIT = 5; // per IP and 10 minutes

async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(ip + (process.env.ADMIN_KEY ?? 'salt'));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let body: Record<string, unknown>;
  try {
    body = request.headers.get('content-type')?.includes('json')
      ? await request.json()
      : Object.fromEntries(await request.formData());
  } catch {
    return json({ error: 'invalid body' }, { status: 400 });
  }
  // Honeypot: real visitors never fill this field
  if (body.website) return json({ ok: true });

  const kind = String(body.kind ?? 'message');
  const message = String(body.message ?? '').trim();
  const contact = String(body.contact ?? '').trim().slice(0, 200) || null;
  const projectId = body.project ? String(body.project) : null;
  if (!KINDS.has(kind)) return json({ error: 'kind must be bug, idea or message' }, { status: 400 });
  if (message.length < 3 || message.length > 5000) return json({ error: 'message must be 3 to 5000 characters' }, { status: 400 });
  if (projectId && !(await getProject(projectId))) return json({ error: 'unknown project' }, { status: 400 });

  try {
    const ip = await hashIp(request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || clientAddress || 'unknown');
    const recent = await run("SELECT COUNT(*) AS n FROM feedback WHERE ip_hash = ? AND created_at > datetime('now', '-10 minutes')", [ip]);
    if (Number(recent.rows[0]?.n ?? 0) >= LIMIT) return json({ error: 'too many messages, try again later' }, { status: 429 });
    await run('INSERT INTO feedback (project, kind, message, contact, ip_hash) VALUES (?, ?, ?, ?, ?)', [projectId, kind, message, contact, ip]);
    return json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error('[feedback]', err);
    return json({ error: 'could not save, try again later' }, { status: 503 });
  }
};

/** Reading feedback needs ADMIN_KEY: /api/feedback?key=... */
export const GET: APIRoute = async ({ url }) => {
  const key = process.env.ADMIN_KEY;
  if (!key || url.searchParams.get('key') !== key) return json({ error: 'forbidden' }, { status: 403 });
  const res = await run('SELECT id, project, kind, message, contact, status, created_at FROM feedback ORDER BY id DESC LIMIT 200');
  return json(res.rows);
};
