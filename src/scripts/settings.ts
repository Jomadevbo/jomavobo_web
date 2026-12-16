/**
 * Site settings and admin session in one place. Settings persist per browser, the admin key only
 * for the tab session. Everything that reacts to a setting subscribes here instead of keeping its
 * own storage.
 */
export type LookName = 'ink' | 'photo';
export interface Settings { look: LookName; cursor: 'custom' | 'system' }

const STORE = 'site-settings';
const ADMIN_STORE = 'room-admin-key';
const DEFAULTS: Settings = { look: 'ink', cursor: 'custom' };

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    // Older builds kept the render style on its own key
    const legacyLook = localStorage.getItem('room-look');
    return { ...DEFAULTS, ...(legacyLook ? { look: legacyLook as LookName } : {}), ...(raw ?? {}) };
  } catch { return { ...DEFAULTS }; }
}

let current = typeof localStorage === 'undefined' ? { ...DEFAULTS } : load();
const subs = new Set<(s: Settings) => void>();

export const settings = {
  get: () => current,
  set(patch: Partial<Settings>) {
    current = { ...current, ...patch };
    try { localStorage.setItem(STORE, JSON.stringify(current)); } catch { /* private mode */ }
    subs.forEach((f) => f(current));
  },
  /** Calls fn now and on every change */
  sub(fn: (s: Settings) => void) { subs.add(fn); fn(current); return () => subs.delete(fn); }
};

const adminSubs = new Set<(key: string | null) => void>();
const readKey = () => { try { return sessionStorage.getItem(ADMIN_STORE); } catch { return null; } };

export const admin = {
  key: readKey,
  async signIn(key: string): Promise<boolean> {
    const r = await fetch('/api/room/auth', { method: 'POST', headers: { 'x-admin-key': key } }).catch(() => null);
    if (!r?.ok) return false;
    try { sessionStorage.setItem(ADMIN_STORE, key); } catch { /* ignore */ }
    adminSubs.forEach((f) => f(key));
    return true;
  },
  signOut() {
    try { sessionStorage.removeItem(ADMIN_STORE); } catch { /* ignore */ }
    adminSubs.forEach((f) => f(null));
  },
  sub(fn: (key: string | null) => void) { adminSubs.add(fn); fn(readKey()); return () => adminSubs.delete(fn); }
};

/** Site wide commands, e.g. 'edit-room' from the settings menu, handled by the shelf */
export const commands = new EventTarget();
