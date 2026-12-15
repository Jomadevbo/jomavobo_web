import { timingSafeEqual } from 'node:crypto';

/** Checks a key against ADMIN_KEY in constant time. Without ADMIN_KEY nothing is admin. */
export function isAdminKey(key: string | null | undefined): boolean {
  const real = process.env.ADMIN_KEY;
  if (!real || !key) return false;
  const a = Buffer.from(key), b = Buffer.from(real);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAdmin(request: Request): boolean {
  return isAdminKey(request.headers.get('x-admin-key'));
}
