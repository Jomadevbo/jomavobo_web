import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Stylised look over the finished, tone mapped image. One pass for every look: a look is only a set
 * of weights, so a new one is a new entry in LOOKS, not a new shader.
 *
 * It renders a cheap prepass of view space normals plus depth (geometry normals, so texture bumps
 * never draw lines), finds silhouettes and creases in it and draws them as ink. Shadows get
 * hand drawn hatching, light is stepped into soft tonal bands and the whole frame sits on paper.
 */
export type LookName = 'ink' | 'photo';

/** Layer for objects that must not get ink outlines (glow sprites, light washes, glass) */
export const NO_INK = 2;

type Look = { lines: number; hatch: number; bands: number; tint: number; paper: number; vignette: number };
export const LOOKS: Record<LookName, Look> = {
  ink: { lines: 0.82, hatch: 0.3, bands: 0.35, tint: 1, paper: 1, vignette: 1 },
  photo: { lines: 0, hatch: 0, bands: 0, tint: 0, paper: 0, vignette: 0.4 }
};
const KEYS = Object.keys(LOOKS.ink) as (keyof Look)[];

const shader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tNormal: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    pixelRatio: { value: 1 },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 30 },
    ink: { value: new THREE.Color('#2a241d') },
    shade: { value: new THREE.Color('#5c6f8a') },
    light: { value: new THREE.Color('#fff8ee') },
    lines: { value: 0 }, hatch: { value: 0 }, bands: { value: 0 }, tint: { value: 0 }, paper: { value: 0 }, vignette: { value: 0 },
    calm: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse, tNormal, tDepth;
    uniform vec2 resolution;
    uniform float pixelRatio, cameraNear, cameraFar;
    uniform vec3 ink, shade, light;
    uniform float lines, hatch, bands, tint, paper, vignette, calm;
    varying vec2 vUv;

    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }
    float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar); }
    vec3 nrm(vec2 uv) { return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }

    // One family of parallel strokes in CSS pixels, with a slow wobble so they read as drawn
    float strokes(vec2 p, vec2 dir, float spacing, float width) {
      float wob = (noise(p * 0.035) - 0.5) * 0.9 + (noise(p * 0.21) - 0.5) * 0.15;
      float d = dot(p, dir) / spacing + wob;
      float f = abs(fract(d) - 0.5) * spacing;
      float gap = smoothstep(0.25, 0.75, noise(p * vec2(0.06, 0.012) + dir * 7.0));
      return (1.0 - smoothstep(width * 0.5, width * 0.5 + 0.9, f)) * mix(0.55, 1.0, gap);
    }

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 css = gl_FragCoord.xy / pixelRatio;
      float l = dot(c, vec3(0.299, 0.587, 0.114));

      // Ink lines: depth second derivative catches silhouettes without flagging slanted floors,
      // the normal difference catches creases. Lines thin out with distance.
      vec2 px = max(1.0, pixelRatio * 0.9) / resolution;
      float z = viewZ(vUv);
      float zl = viewZ(vUv - vec2(px.x, 0.0)), zr = viewZ(vUv + vec2(px.x, 0.0));
      float zd = viewZ(vUv - vec2(0.0, px.y)), zu = viewZ(vUv + vec2(0.0, px.y));
      float lap = abs(zl + zr + zu + zd - 4.0 * z) / z;
      float eDepth = smoothstep(0.012, 0.045, lap);
      vec3 n = nrm(vUv);
      float dn = max(max(1.0 - dot(n, nrm(vUv - vec2(px.x, 0.0))), 1.0 - dot(n, nrm(vUv + vec2(px.x, 0.0)))),
                     max(1.0 - dot(n, nrm(vUv - vec2(0.0, px.y))), 1.0 - dot(n, nrm(vUv + vec2(0.0, px.y)))));
      float eNorm = smoothstep(0.18, 0.5, dn);
      float edge = max(eDepth, eNorm) * (1.0 - smoothstep(3.5, 8.0, z));
      // Broken pen pressure along the line
      edge *= mix(0.7, 1.0, noise(css * 0.08));

      // Soft tonal bands: light is stepped, the step edges stay smooth
      float q = l * 6.0;
      float stepped = (floor(q) + smoothstep(0.35, 0.65, fract(q))) / 6.0;
      c *= mix(1.0, clamp(stepped / max(l, 0.04), 0.6, 1.4), bands);

      // Split tone: cool, slightly desaturated shade, warm paper light
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 shaded = mix(vec3(lum), c, 0.75) * mix(vec3(1.0), shade * 1.6, 0.22);
      c = mix(c, shaded, tint * 0.8 * (1.0 - smoothstep(0.55, 0.9, lum)));
      c = mix(c, c * light * 1.02, tint * 0.5 * smoothstep(0.6, 1.0, lum));

      // Hatching: one direction in shade, crossed in deep shade. The room is bright, so thresholds sit high
      float h = (1.0 - smoothstep(0.5, 0.6, lum)) * strokes(css, normalize(vec2(1.0, 1.0)), 5.0, 1.0)
              + (1.0 - smoothstep(0.26, 0.36, lum)) * strokes(css, normalize(vec2(1.0, -1.0)), 5.0, 1.0);
      float k = 1.0 - calm;
      c = mix(c, ink, clamp(h, 0.0, 1.0) * hatch * k);
      c = mix(c, ink, edge * lines * mix(0.35, 1.0, k));

      // Paper: fine grain plus long fibres
      float grain = noise(css * 0.9) * 0.6 + noise(css * vec2(0.04, 0.4)) * 0.4;
      c *= 1.0 - paper * 0.045 * grain;

      vec2 v = vUv - 0.5;
      c *= 1.0 - vignette * 0.16 * smoothstep(0.25, 0.85, dot(v, v) * 2.2);
      gl_FragColor = vec4(c, 1.0);
    }`
};

export class StylePass extends Pass {
  private quad: FullScreenQuad;
  private material: THREE.ShaderMaterial;
  private prepass: THREE.WebGLRenderTarget;
  private normalMat = new THREE.MeshNormalMaterial();
  private current: Look = { ...LOOKS.ink };
  private target: Look = { ...LOOKS.ink };
  /** 0..1, softens hatching while a book is open so page text stays clean */
  calmTarget = 0;
  name: LookName = 'ink';

  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, look: LookName = 'ink') {
    super();
    this.material = new THREE.ShaderMaterial({ ...shader, uniforms: THREE.UniformsUtils.clone(shader.uniforms) });
    this.quad = new FullScreenQuad(this.material);
    this.prepass = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType), type: THREE.UnsignedByteType });
    this.setLook(look, true);
  }

  setLook(name: LookName, instant = false) {
    this.name = name;
    this.target = { ...LOOKS[name] };
    if (instant) this.current = { ...this.target };
  }

  setSize(w: number, h: number) {
    this.prepass.setSize(w, h);
    this.material.uniforms.resolution.value.set(w, h);
  }

  /** Eases look weights and the calm factor toward their targets, frame rate independent */
  /** True while a look or the calm factor is still blending */
  get settling(): boolean {
    return KEYS.some((k) => Math.abs(this.target[k] - this.current[k]) > 1e-3) || Math.abs(this.calmTarget - this.material.uniforms.calm.value) > 1e-3;
  }

  update(dt: number) {
    const a = 1 - Math.exp(-dt * 6);
    for (const k of KEYS) this.current[k] += (this.target[k] - this.current[k]) * a;
    const u = this.material.uniforms;
    u.calm.value += (this.calmTarget - u.calm.value) * a;
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    for (const k of KEYS) u[k].value = this.current[k];
    const needsGeometry = this.current.lines > 0.002;

    if (needsGeometry) {
      // Prepass: geometry normals and depth, no shadows, no background
      const bg = this.scene.background, override = this.scene.overrideMaterial, auto = renderer.shadowMap.autoUpdate;
      const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
      this.scene.background = null;
      this.scene.overrideMaterial = this.normalMat;
      renderer.shadowMap.autoUpdate = false;
      renderer.setClearColor(0x8080ff, 1);
      renderer.setRenderTarget(this.prepass);
      renderer.clear();
      // Glows and see-through things have no outline: they live on the NO_INK layer, which the prepass skips
      this.camera.layers.disable(NO_INK);
      renderer.render(this.scene, this.camera);
      this.camera.layers.enable(NO_INK);
      this.scene.background = bg;
      this.scene.overrideMaterial = override;
      renderer.shadowMap.autoUpdate = auto;
      renderer.setClearColor(clear, alpha);
    }

    u.tDiffuse.value = readBuffer.texture;
    u.tNormal.value = this.prepass.texture;
    u.tDepth.value = this.prepass.depthTexture;
    u.cameraNear.value = this.camera.near;
    u.cameraFar.value = this.camera.far;
    u.pixelRatio.value = renderer.getPixelRatio();
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.prepass.dispose();
    this.material.dispose();
    this.normalMat.dispose();
    this.quad.dispose();
  }
}
