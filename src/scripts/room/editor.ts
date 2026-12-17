import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { BUILTINS, fitScale, type RoomObjectSpec } from './objects';

interface RoomHandle {
  editor: {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    canvas: HTMLCanvasElement;
    objects: THREE.Group;
    look: () => THREE.Vector3;
    addObject: (spec: RoomObjectSpec) => THREE.Object3D;
    specs: () => RoomObjectSpec[];
    setEditing: (on: boolean, tick: (() => void) | null) => void;
  };
}

const KEY_STORE = 'room-admin-key';

const CSS = `
.re-panel{position:absolute;top:16px;right:16px;z-index:5;width:min(320px,calc(100% - 32px));max-height:calc(100% - 32px);overflow:auto;display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:16px;
background:rgba(255,255,255,.82);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);border:1px solid rgba(255,255,255,.95);box-shadow:0 24px 50px -24px rgba(60,45,25,.4);font:14px var(--sans)}
.re-row{display:flex;gap:6px;flex-wrap:wrap}
.re-panel h3{margin:0;font:500 12px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.re-btn{min-height:36px;padding:0 12px;border-radius:9px;border:1px solid rgba(26,24,20,.16);background:#fff;cursor:pointer;font:500 13px var(--sans);color:var(--ink)}
.re-btn:hover{background:#f4f1eb}
.re-btn[aria-pressed=true],.re-primary{background:var(--ink);color:#f6f1e8;border-color:var(--ink)}
.re-btn:disabled{opacity:.35;cursor:default}
.re-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.re-list button{width:100%;text-align:left;padding:8px 10px;border-radius:8px;border:0;background:transparent;cursor:pointer;font:13px var(--sans);display:flex;justify-content:space-between;gap:8px}
.re-list button[aria-current=true]{background:rgba(180,83,42,.12)}
.re-list span{font:11px var(--mono);color:var(--muted)}
.re-status{font:12px var(--mono);color:var(--muted);min-height:16px}
.re-gate{position:absolute;inset:0;z-index:6;display:grid;place-items:center;background:rgba(243,242,239,.6);backdrop-filter:blur(6px)}
.re-gate form{display:flex;flex-direction:column;gap:10px;width:min(320px,90%);padding:20px;border-radius:16px;background:#fff;box-shadow:0 30px 60px -30px rgba(0,0,0,.35)}
.re-gate input{font:16px var(--sans);padding:10px 12px;border-radius:9px;border:1px solid rgba(26,24,20,.2)}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  kids.forEach((k) => e.append(k));
  return e;
}

async function checkKey(key: string): Promise<boolean> {
  const r = await fetch('/api/room/auth', { method: 'POST', headers: { 'x-admin-key': key } }).catch(() => null);
  return !!r?.ok;
}

function askKey(stage: HTMLElement): Promise<string | null> {
  return new Promise((resolve) => {
    const input = el('input', { type: 'password', placeholder: 'ADMIN_KEY', autocomplete: 'current-password' });
    const status = el('div', { className: 're-status' });
    const form = el('form', {}, el('h3', { textContent: 'Raum bearbeiten' }), input, el('div', { className: 're-row' },
      el('button', { className: 're-btn re-primary', type: 'submit', textContent: 'Entsperren' }),
      el('button', { className: 're-btn', type: 'button', textContent: 'Abbrechen', onclick: () => { gate.remove(); resolve(null); } })), status);
    const gate = el('div', { className: 're-gate' }, form);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = 'Prüfe ...';
      if (await checkKey(input.value)) { gate.remove(); resolve(input.value); }
      else status.textContent = 'Falscher Schlüssel.';
    });
    stage.append(gate);
    input.focus();
  });
}

/** In-browser room editor: add, move, rotate, scale and delete objects, upload models, save. */
export async function startEditor(stage: HTMLElement, room: RoomHandle) {
  if (!document.getElementById('re-css')) document.head.append(el('style', { id: 're-css', textContent: CSS }));
  let key = sessionStorage.getItem(KEY_STORE);
  if (!key || !(await checkKey(key))) {
    key = await askKey(stage);
    if (!key) return;
    sessionStorage.setItem(KEY_STORE, key);
  }

  const { scene, camera, canvas, objects } = room.editor;
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.copy(room.editor.look());
  orbit.enableDamping = true;
  orbit.maxDistance = 6;
  const gizmo = new TransformControls(camera, canvas);
  gizmo.setSize(0.8);
  scene.add(gizmo.getHelper());
  gizmo.addEventListener('dragging-changed', (e) => { orbit.enabled = !(e as unknown as { value: boolean }).value; });
  gizmo.addEventListener('objectChange', () => { dirty = true; render(); });
  room.editor.setEditing(true, () => orbit.update());

  let selected: THREE.Object3D | null = null;
  let dirty = false;
  let snap = false;

  // Panel
  const status = el('div', { className: 're-status', role: 'status' });
  const list = el('ul', { className: 're-list' });
  const modeBtns = (['translate', 'rotate', 'scale'] as const).map((m, i) =>
    el('button', { className: 're-btn', textContent: ['Bewegen (W)', 'Drehen (E)', 'Skalieren (R)'][i], onclick: () => setMode(m) }));
  const snapBtn = el('button', { className: 're-btn', textContent: 'Raster', onclick: () => { snap = !snap; applySnap(); render(); } });
  const dupBtn = el('button', { className: 're-btn', textContent: 'Duplizieren', onclick: duplicate });
  const delBtn = el('button', { className: 're-btn', textContent: 'Löschen', onclick: remove });
  const file = el('input', { type: 'file', accept: '.glb,.gltf,model/gltf-binary', hidden: true });
  file.addEventListener('change', () => { if (file.files?.[0]) uploadModel(file.files[0]); file.value = ''; });
  // German names for the built-in shapes
  const BUILTIN_NAMES: Record<string, string> = { prism: 'Prisma', vase: 'Vase', sphere: 'Kugel' };
  const panel = el('div', { className: 're-panel' },
    el('h3', { textContent: 'Hinzufügen' }),
    el('div', { className: 're-row' },
      el('button', { className: 're-btn re-primary', textContent: '.glb hochladen', onclick: () => file.click() }),
      ...BUILTINS.map((b) => el('button', { className: 're-btn', textContent: BUILTIN_NAMES[b], onclick: () => addSpec({ src: `builtin:${b}`, name: b[0].toUpperCase() + b.slice(1), scale: 1 }) }))),
    file,
    el('h3', { textContent: 'Position' }),
    el('div', { className: 're-row' }, ...modeBtns, snapBtn),
    el('div', { className: 're-row' }, dupBtn, delBtn),
    el('h3', { textContent: 'Objekte' }),
    list,
    el('div', { className: 're-row' },
      el('button', { className: 're-btn re-primary', textContent: 'Speichern (Strg S)', onclick: save }),
      el('button', { className: 're-btn', textContent: 'Fertig', onclick: exit })),
    status);
  stage.append(panel);

  function setMode(m: 'translate' | 'rotate' | 'scale') {
    gizmo.setMode(m);
    modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(['translate', 'rotate', 'scale'][i] === m)));
  }
  function applySnap() {
    gizmo.setTranslationSnap(snap ? 0.01 : null);
    gizmo.setRotationSnap(snap ? THREE.MathUtils.degToRad(15) : null);
    gizmo.setScaleSnap(snap ? 0.05 : null);
    snapBtn.setAttribute('aria-pressed', String(snap));
  }
  function select(o: THREE.Object3D | null) {
    selected = o;
    if (o) gizmo.attach(o); else gizmo.detach();
    render();
  }
  function render() {
    list.replaceChildren(...objects.children.map((o) => {
      const b = el('button', { onclick: () => select(o) }, o.name || 'Objekt', el('span', { textContent: (o.userData.spec as RoomObjectSpec).src.startsWith('builtin:') ? 'eingebaut' : 'Modell' }));
      b.setAttribute('aria-current', String(o === selected));
      return el('li', {}, b);
    }));
    dupBtn.disabled = delBtn.disabled = !selected;
    status.textContent = dirty ? 'Ungespeichert' : 'Gespeichert';
  }

  function addSpec(partial: Pick<RoomObjectSpec, 'src' | 'name' | 'scale'>) {
    const t = orbit.target;
    const o = room.editor.addObject({ id: crypto.randomUUID(), position: [t.x, t.y, Math.max(t.z, 0)], rotation: [0, 0, 0], ...partial });
    dirty = true;
    select(o);
    return o;
  }
  function duplicate() {
    if (!selected) return;
    const s = selected.userData.spec as RoomObjectSpec;
    const o = addSpec({ src: s.src, name: s.name, scale: selected.scale.x });
    o.position.copy(selected.position).add(new THREE.Vector3(0.06, 0, 0));
    o.rotation.copy(selected.rotation);
  }
  function remove() {
    if (!selected) return;
    const o = selected;
    select(null);
    objects.remove(o);
    dirty = true;
    render();
  }

  async function uploadModel(f: File) {
    if (!/\.(glb|gltf)$/i.test(f.name)) { status.textContent = 'Nur .glb- oder .gltf-Dateien.'; return; }
    status.textContent = `Lade ${f.name} hoch ...`;
    try {
      // The server says which flow its Blob store supports: token based or presigned (OIDC)
      const info = await fetch('/api/room/upload').then((r) => r.json()).catch(() => ({ mode: null }));
      if (!info.mode) throw new Error('Blob-Speicher ist nicht verbunden');
      const client = await import('@vercel/blob/client');
      const send = info.mode === 'presigned' ? client.uploadPresigned : client.upload;
      const blob = await send(`room/${f.name}`, f, { access: 'public', handleUploadUrl: '/api/room/upload', clientPayload: key!, multipart: f.size > 8 * 1024 * 1024 });
      const scale = await fitScale(blob.url);
      addSpec({ src: blob.url, name: f.name.replace(/\.(glb|gltf)$/i, ''), scale });
    } catch (err) {
      status.textContent = `Hochladen fehlgeschlagen: ${err instanceof Error ? err.message : err}`;
    }
  }

  async function save() {
    status.textContent = 'Speichere ...';
    const res = await fetch('/api/room/scene', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-admin-key': key! }, body: JSON.stringify({ objects: room.editor.specs() }) }).catch(() => null);
    if (res?.ok) { dirty = false; render(); }
    else status.textContent = `Speichern fehlgeschlagen${res ? ` (${res.status})` : ''}`;
  }

  function exit() {
    if (dirty && !window.confirm('Leave without saving?')) return;
    select(null);
    gizmo.dispose();
    scene.remove(gizmo.getHelper());
    orbit.dispose();
    panel.remove();
    window.removeEventListener('keydown', onKey);
    canvas.removeEventListener('pointerup', onPick);
    room.editor.setEditing(false, null);
  }

  // Click to select: walk up to the wrapper of a placed object
  const ray = new THREE.Raycaster();
  let downAt = { x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  function onPick(e: PointerEvent) {
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5 || gizmo.dragging) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(objects.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.roomObject) o = o.parent;
    select(o);
  }
  canvas.addEventListener('pointerup', onPick);

  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'w') setMode('translate');
    else if (e.key === 'e') setMode('rotate');
    else if (e.key === 'r') setMode('scale');
    else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    else if (e.key === 'Escape') select(null);
    else if (e.key === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  }
  window.addEventListener('keydown', onKey);
  setMode('translate');
  applySnap();
  render();
}
