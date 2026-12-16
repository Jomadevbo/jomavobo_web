import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rainbowTexture } from './textures';

/**
 * Everything placed in the room is a RoomObject: built-in decoration and uploaded
 * models alike. Position, rotation and scale live on a wrapper group; the content
 * inside is either built here or loaded from a .glb.
 */
export interface RoomObjectSpec {
  id: string;
  src: string; // builtin:<name> or https://... .glb
  name?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}

export const BUILTINS = ['prism', 'vase', 'sphere'] as const;

let rainbow: THREE.Texture | null = null;
let shared: { white: THREE.Material; ceramic: THREE.Material; black: THREE.Material; glass: THREE.Material } | null = null;

function materials() {
  if (shared) return shared;
  shared = {
    white: new THREE.MeshPhysicalMaterial({ color: '#fbfaf7', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    ceramic: new THREE.MeshPhysicalMaterial({ color: '#e9e3d8', roughness: 0.5, clearcoat: 0.3 }),
    black: new THREE.MeshPhysicalMaterial({ color: '#1a1814', roughness: 0.32, clearcoat: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#ffffff', transmission: 1, thickness: 0.09, ior: 1.6, dispersion: 8, roughness: 0.01, metalness: 0, envMapIntensity: 1.6,
      specularIntensity: 1, attenuationColor: new THREE.Color('#d8e8f6'), attenuationDistance: 0.25, clearcoat: 1, clearcoatRoughness: 0
    })
  };
  return shared;
}

function plinth(): THREE.Mesh {
  const m = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.05, 0.11, 2, 0.004), materials().white);
  m.position.y = 0.025;
  return m;
}

/** Built-in pieces. Origin sits at the bottom center, so they stand on whatever surface they are placed on. */
function builtin(name: string): THREE.Object3D {
  const g = new THREE.Group();
  const mats = materials();
  if (name === 'prism') {
    const tri = new THREE.Shape([new THREE.Vector2(-0.055, 0), new THREE.Vector2(0.055, 0), new THREE.Vector2(0, 0.095)]);
    const geo = new THREE.ExtrudeGeometry(tri, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 3 });
    geo.translate(0, 0.0025, -0.0425);
    const prism = new THREE.Mesh(geo, mats.glass);
    prism.position.y = 0.05;
    prism.userData.glass = true;
    rainbow ??= rainbowTexture();
    // The rainbow it throws, on the wall behind and on the surface beside it
    const bowMat = new THREE.MeshBasicMaterial({ map: rainbow, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const wallBow = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.075), bowMat);
    wallBow.position.set(0.17, 0.12, -0.115);
    wallBow.rotation.z = -0.42;
    const floorBow = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.05), bowMat.clone());
    (floorBow.material as THREE.MeshBasicMaterial).opacity = 0.4;
    floorBow.rotation.set(-Math.PI / 2, 0, -0.6);
    floorBow.position.set(0.14, 0.0015, 0);
    g.add(plinth(), prism, wallBow, floorBow);
  } else if (name === 'vase') {
    const pts = [0, 0.032, 0.036, 0.038, 0.036, 0.024, 0.02, 0.026].map((r, i) => new THREE.Vector2(r || 0.001, (i / 7) * 0.17));
    const vase = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), mats.ceramic);
    g.add(vase);
  } else {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 48, 32), mats.black);
    ball.position.y = 0.095;
    g.add(plinth(), ball);
  }
  return g;
}

/** Fires 'change' when a model finishes loading, so the renderer knows to draw a fresh frame */
export const objectEvents = new EventTarget();

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Object3D>>();

function loadModel(url: string): Promise<THREE.Object3D> {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then((g) => g.scene));
  return cache.get(url)!.then((s) => s.clone(true));
}

function prepare(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material & { transmission?: number };
    if (mat.type === 'MeshBasicMaterial') return;
    m.receiveShadow = true;
    m.castShadow = !(mat.transmission && mat.transmission > 0);
  });
}

/** Builds the wrapper for a spec. Uploaded models load in the background and appear when ready. */
export function createObject(spec: RoomObjectSpec): THREE.Group {
  const wrap = new THREE.Group();
  wrap.name = spec.name ?? spec.src;
  wrap.userData.spec = spec;
  wrap.userData.roomObject = true;
  applySpec(wrap, spec);
  if (spec.src.startsWith('builtin:')) {
    const content = builtin(spec.src.slice(8));
    prepare(content);
    wrap.add(content);
  } else {
    loadModel(spec.src).then((model) => { prepare(model); wrap.add(model); objectEvents.dispatchEvent(new Event('change')); }).catch((err) => console.error('[room] model failed', spec.src, err));
  }
  return wrap;
}

export function applySpec(o: THREE.Object3D, s: RoomObjectSpec) {
  o.position.fromArray(s.position);
  o.rotation.set(s.rotation[0], s.rotation[1], s.rotation[2]);
  o.scale.setScalar(s.scale);
}

/** Reads the current transform back into a spec, for saving. */
export function specOf(o: THREE.Object3D): RoomObjectSpec {
  const base = o.userData.spec as RoomObjectSpec;
  const r = (n: number) => Math.round(n * 10000) / 10000;
  return {
    ...base,
    position: [r(o.position.x), r(o.position.y), r(o.position.z)],
    rotation: [r(o.rotation.x), r(o.rotation.y), r(o.rotation.z)],
    scale: r(o.scale.x)
  };
}

/** Scale that makes a freshly loaded model about `size` meters across. */
export async function fitScale(url: string, size = 0.16): Promise<number> {
  const model = await loadModel(url);
  const box = new THREE.Box3().setFromObject(model);
  const dim = box.getSize(new THREE.Vector3());
  const max = Math.max(dim.x, dim.y, dim.z) || 1;
  return size / max;
}
