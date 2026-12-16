import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Spring1 } from '../motion';
import { type Hit } from './pageRenderer';
import { renderCover, renderSpineArt, type CoverInfo } from './coverArt';
import type { ShelfProject } from './types';
import type { SurfaceMaps } from './textures';

export const BOOK_DEPTH = 0.165;
const COVER = 0.0032;
const OPEN_ANGLE = Math.PI * 0.985;
const PX_PER_M = 2400;

export interface PageTex { tex: THREE.CanvasTexture; hits: Hit[] }
export interface Spread { left: PageTex; right: PageTex }

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * One book: a hinged 3D model that can rest on a shelf, slide out, turn to the
 * camera, open and flip pages. All books share this class and differ only in data.
 */
/** Moves 0..1 toward a target at a fixed speed (duration in seconds for the whole way) */
class Glide {
  x = 0;
  constructor(public duration: number) {}
  step(target: number, dt: number) {
    const d = dt / this.duration;
    this.x = target > this.x ? Math.min(target, this.x + d) : Math.max(target, this.x - d);
    return this.x;
  }
}
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export class Book {
  readonly group = new THREE.Group();
  readonly hitMeshes: THREE.Object3D[] = [];
  readonly leftPage: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly rightPage: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly frontPivot = new THREE.Group();
  private readonly leafPivot = new THREE.Group();
  private readonly leafFront: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly leafBack: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;

  readonly shelfPos = new THREE.Vector3();
  readonly presentPos = new THREE.Vector3();
  readonly presentQuat = new THREE.Quaternion();

  private hover = new Spring1(0, 0.12, 0.7);
  // Taking a book out and opening it are timed glides, not springs: no overshoot, no snap,
  // the same calm speed every time. The path itself adds the easing per phase.
  private present = new Glide(2.4);
  private opening = new Glide(1.6);
  hoverTarget = 0;
  presentTarget = 0;
  private openGoal = 0;
  openTarget = 0;

  spreads: Spread[] | null = null;
  spread = 0;
  private flip = 0;
  private flipDir = 0;
  private flipDone: (() => void) | null = null;

  readonly t: number;
  readonly h: number;
  readonly d = BOOK_DEPTH;

  constructor(readonly project: ShelfProject, paperMat: THREE.Material, edgeTex: THREE.Texture, cloth: SurfaceMaps) {
    const { t, h, d } = { t: project.t, h: project.h, d: BOOK_DEPTH };
    this.t = t;
    this.h = h;
    // Cloth bound in the project colour; front and spine carry generated art (see coverArt.ts)
    const clothBase = { normalMap: cloth.normal, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: cloth.roughness, roughness: 1, sheen: 0.5, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffffff'), specularIntensity: 0.5 };
    const cover = new THREE.MeshPhysicalMaterial({ color: project.spine, ...clothBase });
    const info: CoverInfo = { id: project.id, title: project.title, category: project.category, categoryName: project.categoryName, version: project.releases[0]?.version ?? '', spine: project.spine, ink: project.ink };
    const art = (c: HTMLCanvasElement) => { const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex; };

    const back = new THREE.Mesh(new RoundedBoxGeometry(COVER, h, d, 2, 0.0012), cover);
    back.position.set(-t / 2 + COVER / 2, 0, 0);

    const spine = new THREE.Mesh(new RoundedBoxGeometry(t, h, COVER * 1.4, 2, 0.0012), cover);
    spine.position.set(0, 0, d / 2 - COVER * 0.7);

    const blockW = t - COVER * 2 - 0.0008;
    const blockL = d - COVER - 0.004;
    const blockZ = (-COVER + 0.004) / 2;
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.95, map: edgeTex });
    const block = new THREE.Mesh(new THREE.BoxGeometry(blockW, h - 0.008, blockL), [edgeMat, edgeMat, edgeMat, edgeMat, edgeMat, edgeMat]);
    block.position.set(0, 0, blockZ);

    const spineTex = art(renderSpineArt(info, Math.round(t * PX_PER_M), Math.round(h * PX_PER_M)));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(t * 0.96, h * 0.985), new THREE.MeshPhysicalMaterial({ map: spineTex, ...clothBase }));
    label.position.set(0, 0, d / 2 + 0.0003);

    // Front cover hinges at the spine edge
    this.frontPivot.position.set(t / 2, 0, d / 2);
    const front = new THREE.Mesh(new RoundedBoxGeometry(COVER, h, d, 2, 0.0012), cover);
    front.position.set(-COVER / 2, 0, -d / 2);
    const pageGeo = new THREE.PlaneGeometry(blockL, h - 0.014);
    // Fixed pages sit a hair behind in depth, so the turning leaf always wins where they meet
    // (without this the leaf and the left page fight at the end of a turn)
    const fixedPage = () => { const m = paperMat.clone() as THREE.MeshStandardMaterial; m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 4; return m; };
    this.leftPage = new THREE.Mesh(pageGeo, fixedPage());
    this.leftPage.rotation.y = -Math.PI / 2;
    this.leftPage.position.set(-COVER - 0.0006, 0, (-d + 0.004 - COVER) / 2);
    this.frontPivot.add(front, this.leftPage);

    // Front cover art, on the outside of the front board; seen as the book comes off the shelf
    const coverArt = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.003, h * 0.985),
      new THREE.MeshPhysicalMaterial({ map: art(renderCover(info, Math.round((d - 0.003) * PX_PER_M * 1.4), Math.round(h * PX_PER_M * 1.4))), ...clothBase }));
    coverArt.rotation.y = Math.PI / 2;
    coverArt.position.set(0.0004, 0, -d / 2);
    this.frontPivot.add(coverArt);

    this.rightPage = new THREE.Mesh(pageGeo, fixedPage());
    this.rightPage.rotation.y = Math.PI / 2;
    this.rightPage.position.set(blockW / 2 + 0.0006, 0, blockZ);

    // A loose leaf for page turns, hinged where the pages meet the spine
    this.leafPivot.position.set(blockW / 2 + 0.0012, 0, d / 2 - COVER);
    this.leafFront = new THREE.Mesh(pageGeo, paperMat.clone() as THREE.MeshStandardMaterial);
    this.leafFront.rotation.y = Math.PI / 2;
    this.leafFront.position.set(0.0002, 0, -blockL / 2);
    this.leafBack = new THREE.Mesh(pageGeo, paperMat.clone() as THREE.MeshStandardMaterial);
    this.leafBack.rotation.y = -Math.PI / 2;
    this.leafBack.position.set(-0.0002, 0, -blockL / 2);
    this.leafPivot.add(this.leafFront, this.leafBack);
    this.leafPivot.visible = false;

    this.group.add(back, spine, block, label, this.frontPivot, this.rightPage, this.leafPivot);
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.book = this;
      }
    });
    for (const p of [this.leftPage, this.rightPage, this.leafFront, this.leafBack]) p.castShadow = false;
    this.leftPage.userData.page = 'left';
    this.rightPage.userData.page = 'right';
    this.hitMeshes.push(back, spine, block, label, front, coverArt);
  }

  get isOpen(): boolean { return this.opening.x > 0.9; }
  get isAway(): boolean { return this.present.x > 0.02; }
  get spreadCount(): number { return this.spreads?.length ?? 0; }
  get flipping(): boolean { return this.flipDir !== 0; }

  setSpreads(spreads: Spread[]) {
    this.spreads = spreads;
    this.spread = 0;
    this.applySpread();
  }

  private applySpread() {
    if (!this.spreads) return;
    const s = this.spreads[this.spread];
    this.setMap(this.leftPage, s.left.tex);
    this.setMap(this.rightPage, s.right.tex);
  }

  private setMap(m: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>, tex: THREE.Texture) {
    m.material.map = tex;
    m.material.color.set('#ffffff');
    m.material.needsUpdate = true;
  }

  /** Turns one page forward (+1) or back (-1). */
  turn(dir: 1 | -1): boolean {
    if (!this.spreads || this.flipDir || !this.isOpen) return false;
    const next = this.spread + dir;
    if (next < 0 || next >= this.spreads.length) return false;
    const cur = this.spreads[this.spread], to = this.spreads[next];
    if (dir > 0) {
      this.setMap(this.leafFront, cur.right.tex);
      this.setMap(this.leafBack, to.left.tex);
      this.setMap(this.rightPage, to.right.tex);
      this.flip = 0;
      this.flipDone = () => { this.setMap(this.leftPage, to.left.tex); };
    } else {
      this.setMap(this.leafBack, cur.left.tex);
      this.setMap(this.leafFront, to.right.tex);
      this.setMap(this.leftPage, to.left.tex);
      this.flip = 1;
      this.flipDone = () => { this.setMap(this.rightPage, to.right.tex); };
    }
    this.flipDir = dir;
    this.spread = next;
    this.leafPivot.visible = true;
    return true;
  }

  /** True while any part of the book is still animating */
  get moving(): boolean {
    if (this.flipDir) return true;
    return Math.abs(this.hover.v) > 1e-5 || Math.abs(this.hover.x - this.hoverTarget) > 1e-4
      || this.present.x !== this.presentTarget || this.opening.x !== this.openGoal;
  }

  update(dt: number) {
    // Springs are tuned per 60 Hz frame: step them as often as 60 Hz would, so speed is the same on every display
    const steps = Math.min(4, Math.max(1, Math.round(dt * 60)));
    let hv = 0;
    for (let i = 0; i < steps; i++) hv = this.hover.step(this.hoverTarget);
    // Closing runs the other way round: the cover shuts before the book travels back
    const closing = this.openTarget === 0 && this.opening.x > 0;
    const pr = this.present.step(closing ? Math.max(this.presentTarget, 1) : this.presentTarget, dt);
    // The cover starts to open while the book is still settling into place
    this.openGoal = pr >= 0.8 ? this.openTarget : 0;
    const op = smoother(this.opening.step(this.openGoal, dt));

    // Path: slide straight out of the shelf first, then travel and turn
    const out = ease(clamp01(pr * 3));
    const travel = ease(clamp01((pr - 0.2) / 0.8));
    const start = new THREE.Vector3(this.shelfPos.x, this.shelfPos.y + 0.004 * hv, this.shelfPos.z + 0.035 * hv + 0.2 * out);
    this.group.position.lerpVectors(start, this.presentPos, travel);
    this.group.position.y += Math.sin(travel * Math.PI) * 0.04;
    this.group.quaternion.slerpQuaternions(new THREE.Quaternion(), this.presentQuat, ease(clamp01((pr - 0.25) / 0.75)));

    this.frontPivot.rotation.y = -OPEN_ANGLE * op;
    this.leftPage.visible = this.rightPage.visible = op > 0.02;

    if (this.flipDir) {
      this.flip = clamp01(this.flip + this.flipDir * dt * 1.05);
      const e = ease(this.flip);
      this.leafPivot.rotation.y = -OPEN_ANGLE * e;
      // A slight lift while turning, like a real page
      this.leafPivot.position.x = this.rightPage.position.x + 0.0006 + Math.sin(e * Math.PI) * 0.004;
      if ((this.flipDir > 0 && this.flip >= 1) || (this.flipDir < 0 && this.flip <= 0)) {
        this.flipDone?.();
        this.flipDone = null;
        this.flipDir = 0;
        this.leafPivot.visible = false;
      }
    }
    // Inner pages are hidden inside a closed book; skipping them saves four draws per book, per pass
    const inside = this.opening.x > 0.002 || this.present.x > 0.5;
    this.leftPage.visible = this.rightPage.visible = inside;
    this.leafPivot.visible = inside && this.flipDir !== 0;
  }
}
