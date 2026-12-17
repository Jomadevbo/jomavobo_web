/**
 * A small monitor for the sideboard: dark bezel, amber terminal that lists the shelf.
 * The screen is a canvas texture; tick() redraws it at a slow rate (cursor blink, a new
 * line now and then) and reports whether the frame needs a render.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ShelfProject } from './types';

const AMBER = '#ffb35c';

export function createMonitor(projects: ShelfProject[]) {
  const group = new THREE.Group();
  // Sized to fit under the lowest shelf: the screen top stays below its plank
  const W = 0.32, H = 0.2, LIFT = 0.07;
  const dark = new THREE.MeshPhysicalMaterial({ color: '#1f1c19', roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const shadowed = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const foot = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.012, 0.1, 2, 0.004), dark));
  foot.position.y = 0.006;
  const neck = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.03, LIFT + 0.02, 0.018, 2, 0.006), dark));
  neck.position.set(0, (LIFT + 0.02) / 2, -0.02);
  const bezel = shadowed(new THREE.Mesh(new RoundedBoxGeometry(W + 0.024, H + 0.024, 0.022, 3, 0.007), dark));
  bezel.position.set(0, LIFT + H / 2, 0);
  group.add(foot, neck, bezel);

  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Unlit: a screen gives off its own light and should not pick up shadows
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.set(0, LIFT + H / 2, 0.0115);
  group.add(screen);

  const lines: string[] = ['jomavobo shelf  v2', '', '> shelf --list'];
  for (const p of projects.slice(0, 8)) {
    const v = p.releases[0]?.version ?? '...';
    lines.push(`  ${p.title.toLowerCase().replace(/\s+/g, '-').padEnd(18).slice(0, 18)} ${v.padEnd(8)} ${p.categoryName.toLowerCase()}`);
  }
  lines.push('', `${projects.length} Bände, alles ok`, '');
  const tasks = ['> build --watch', '  Shader kompilieren', '  ok in 412 ms', '> sync devlog', '  3 Einträge', '> idle'];
  let shown = 0, taskAt = 0, blink = true, last = -1;

  function paint() {
    ctx.fillStyle = '#0f0c09';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Soft phosphor glow in the middle of the glass
    const g = ctx.createRadialGradient(512, 320, 40, 512, 320, 620);
    g.addColorStop(0, 'rgba(255, 170, 80, 0.09)'); g.addColorStop(1, 'rgba(255, 170, 80, 0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '500 28px "IBM Plex Mono", ui-monospace, monospace';
    ctx.textBaseline = 'top';
    const all = [...lines, ...tasks.slice(0, shown)];
    const rows = all.slice(-17);
    ctx.shadowColor = AMBER; ctx.shadowBlur = 10;
    rows.forEach((l, i) => {
      ctx.fillStyle = l.startsWith('>') ? AMBER : i === 0 ? '#ffd9a8' : 'rgba(255, 179, 92, 0.78)';
      ctx.fillText(l, 44, 36 + i * 34);
    });
    if (blink) { ctx.fillStyle = AMBER; ctx.fillRect(44 + ctx.measureText(rows[rows.length - 1] ?? '').width + 8, 36 + (rows.length - 1) * 34 + 2, 16, 28); }
    ctx.shadowBlur = 0;
    // Scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < canvas.height; y += 4) ctx.fillRect(0, y, canvas.width, 1.5);
    tex.needsUpdate = true;
  }
  paint();

  return {
    group,
    /** Returns true when the screen changed and the frame should be drawn */
    tick(t: number): boolean {
      const step = Math.floor(t / 0.7);
      if (step === last) return false;
      last = step;
      blink = !blink;
      if (t - taskAt > 4) { taskAt = t; shown = shown >= tasks.length ? 0 : shown + 1; }
      paint();
      return true;
    }
  };
}
