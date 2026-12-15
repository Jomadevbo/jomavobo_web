import type { APIRoute } from 'astro';
import { json } from '../../../lib/db';
import { isAdmin } from '../../../lib/auth';

export const prerender = false;

/** Lets the editor check a key before showing its tools. */
export const POST: APIRoute = ({ request }) =>
  isAdmin(request) ? json({ ok: true }) : json({ error: 'wrong key' }, { status: 403 });
