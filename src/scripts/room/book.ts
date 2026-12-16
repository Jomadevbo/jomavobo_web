import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Spring1 } from '../motion';
import { renderSpine, type Hit, type SpineStyle } from './pageRenderer';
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
  private present = new Spring1(0, 0.045, 0.8);
  private opening = new Spring1(0, 0.05, 0.78);
  hoverTarget = 0;
  presentTarget = 0;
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
    // White book with one mark of the project color; the look varies by a stable hash of the id
    let hash = 2166136261;
    for (const ch of project.id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
    const style: SpineStyle = (['band', 'patch', 'cap'] as const)[hash % 3];
    const band = style === 'cap' ? { y: 0.035, h: 0.07 } : { y: 0.12 + ((hash >>> 4) % 5) * 0.02, h: 0.09 + ((hash >>> 9) % 3) * 0.02 };
    const paperWhite = ['#f7f5f1', '#f2efe9', '#ece9e3'][(hash >>> 12) % 3];
    const clothBase = { normalMap: cloth.normal, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: cloth.roughness, roughness: 1, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffffff'), specularIntensity: 0.6 };
    const cover = new THREE.MeshPhysicalMaterial({ color: paperWhite, ...clothBase });
    const accentMat = new THREE.MeshPhysicalMaterial({ color: project.spine, ...clothBase });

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

    const spineCanvas = renderSpine(project.title, project.releases[0]?.version ?? '', project.spine, style, band, Math.round(t * PX_PER_M), Math.round(h * PX_PER_M));
    const spineTex = new THREE.CanvasTexture(spineCanvas);
    spineTex.colorSpace = THREE.SRGBColorSpace;
    spineTex.anisotropy = 8;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(t * 0.96, h * 0.985), new THREE.MeshPhysicalMaterial({ map: spineTex, ...clothBase }));
    label.position.set(0, 0, d / 2 + 0.0003);

    // Front cover hinges at the spine edge
    this.frontPivot.position.set(t / 2, 0, d / 2);
    const front = new THREE.Mesh(new RoundedBoxGeometry(COVER, h, d, 2, 0.0012), cover);
    front.position.set(-COVER / 2, 0, -d / 2);
    const pageGeo = new THREE.PlaneGeometry(blockL, h - 0.014);
    this.leftPage = new THREE.Mesh(pageGeo, paperMat.clone() as THREE.MeshStandardMaterial);
    this.leftPage.rotation.y = -Math.PI / 2;
    this.leftPage.position.set(-COVER - 0.0006, 0, (-d + 0.004 - COVER) / 2);
    this.frontPivot.add(front, this.leftPage);

    // The spine band continues across both covers
    if (style !== 'patch') {
      const bandH = band.h * h * 0.985;
      const bandY = h * 0.985 / 2 - (band.y + band.h / 2) * h * 0.985;
      const bandGeo = new THREE.PlaneGeometry(d - 0.003, bandH);
      const frontBand = new THREE.Mesh(bandGeo, accentMat);
      frontBand.rotation.y = Math.PI / 2;
      frontBand.position.set(0.0004, bandY, -d / 2);
      this.frontPivot.add(frontBand);
      const backBand = new THREE.Mesh(bandGeo, accentMat);
      backBand.rotation.y = -Math.PI / 2;
      backBand.position.set(-t / 2 - 0.0004, bandY, 0);
      this.group.add(backBand);
    }

    this.rightPage = new THREE.Mesh(pageGeo, paperMat.clone() as THREE.MeshStandardMaterial);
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
    this.hitMeshes.push(back, spine, block, label, front);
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
    return [this.hover, this.present, this.opening].some((s) => Math.abs(s.v) > 1e-5)
      || Math.abs(this.hover.x - this.hoverTarget) > 1e-4 || Math.abs(this.present.x - this.presentTarget) > 1e-4;
  }

  update(dt: number) {
    // Springs are tuned per 60 Hz frame: step them as often as 60 Hz would, so speed is the same on every display
    const steps = Math.min(4, Math.max(1, Math.round(dt * 60)));
    let hv = 0, pr = 0, op = 0;
    for (let i = 0; i < steps; i++) {
      hv = this.hover.step(this.hoverTarget);
      pr = clamp01(this.present.step(this.presentTarget));
      op = clamp01(this.opening.step(this.openTarget * clamp01((pr - 0.82) / 0.18)));
    }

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
      this.flip = clamp01(this.flip + this.flipDir * dt * 1.6);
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
