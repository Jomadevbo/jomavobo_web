import type { APIRoute } from 'astro';
import { db, run, json } from '../../../lib/db';
import { isAdmin } from '../../../lib/auth';

export const prerender = false;

interface RoomObject {
  id: string; src: string; name?: string;
  position: [number, number, number]; rotation: [number, number, number]; scale: number;
}

const finite = (n: unknown, lim = 50) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= lim;

function valid(o: unknown): o is RoomObject {
  const x = o as RoomObject;
  return !!x && typeof x.id === 'string' && x.id.length <= 64 && typeof x.src === 'string' && x.src.length <= 1000
    && (x.src.startsWith('builtin:') || x.src.startsWith('https://'))
    && Array.isArray(x.position) && x.position.length === 3 && x.position.every((n) => finite(n))
    && Array.isArray(x.rotation) && x.rotation.length === 3 && x.rotation.every((n) => finite(n, 10))
    && finite(x.scale, 100) && x.scale > 0;
}

/** Current room. `saved: false` means it was never saved, so the client shows the default decoration. */
export const GET: APIRoute = async () => {
  try {
    const meta = await run("SELECT value FROM room_meta WHERE key = 'saved'");
    const rows = await run('SELECT * FROM room_objects ORDER BY sort, id');
    const objects = rows.rows.map((r) => ({
      id: String(r.id), src: String(r.src), name: String(r.name ?? ''),
      position: [Number(r.px), Number(r.py), Number(r.pz)],
      rotation: [Number(r.rx), Number(r.ry), Number(r.rz)],
      scale: Number(r.scale)
    }));
    return json({ saved: meta.rows.length > 0, objects }, { headers: { 'cache-control': 'public, s-maxage=30, stale-while-revalidate=300' } });
  } catch {
    return json({ saved: false, objects: [] }, { status: 503 });
  }
};

/** Replaces the whole room in one transaction. */
export const PUT: APIRoute = async ({ request }) => {
  if (!isAdmin(request)) return json({ error: 'forbidden' }, { status: 403 });
  let body: { objects?: unknown[] };
  try { body = await request.json(); } catch { return json({ error: 'invalid body' }, { status: 400 }); }
  const objects = body.objects ?? [];
  if (!Array.isArray(objects) || objects.length > 300 || !objects.every(valid)) return json({ error: 'invalid objects' }, { status: 400 });

  const tx = await db().transaction('write');
  try {
    await tx.execute('DELETE FROM room_objects');
    for (const [i, o] of (objects as RoomObject[]).entries()) {
      await tx.execute({
        sql: 'INSERT INTO room_objects (id, src, name, px, py, pz, rx, ry, rz, scale, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        args: [o.id, o.src, (o.name ?? '').slice(0, 120), ...o.position, ...o.rotation, o.scale, i]
      });
    }
    await tx.execute("INSERT INTO room_meta (key, value) VALUES ('saved', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
    await tx.commit();
    return json({ ok: true, count: objects.length });
  } catch (err) {
    await tx.rollback();
    console.error('[room]', err);
    return json({ error: 'could not save' }, { status: 503 });
  }
};
