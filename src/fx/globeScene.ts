import * as THREE from 'three';
import {
  angleBetween,
  arcPoint,
  GEO_NODES,
  geoToVec,
  orbitFraction,
  orbitPoint,
  Route,
  SATELLITES,
  sunDirection,
  Vec3,
} from '../data/globeRoutes';
import { LAKE_RINGS, LAND_RINGS, paintLandMask, Ring } from '../data/worldMap';
import { GLOBE_FOV, GlobeView } from './globeView';
import { pixelRatio } from './useCanvasLoop';

export interface GlobeScene {
  setRoutes(routes: Route[]): void;
  /** Index of the route to emphasize, -1 for none */
  setHighlight(index: number): void;
  /** Sends a shock wave over the land, starting at the given place */
  ping(at: Vec3): void;
  render(view: GlobeView, t: number, dt: number, surge: boolean): void;
  dispose(): void;
}

// ------------------------------------------------------------------ land data

interface LandData {
  /** red = land, green = land blurred outwards (glow along the coast) */
  mask: HTMLCanvasElement;
  dots: Float32Array;
  seeds: Float32Array;
  coast: Float32Array;
}

let landCache: LandData | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: w < 1500 })!];
}

function buildMask(): HTMLCanvasElement {
  const [w, h] = [2048, 1024];
  const [land, landCtx] = makeCanvas(w, h);
  paintLandMask(landCtx, w, h);

  // Blur by shrinking and enlarging: works in every browser, unlike ctx.filter
  const [small, smallCtx] = makeCanvas(w / 8, h / 8);
  smallCtx.drawImage(land, 0, 0, w / 8, h / 8);
  const [tiny, tinyCtx] = makeCanvas(w / 24, h / 24);
  tinyCtx.drawImage(small, 0, 0, w / 24, h / 24);
  smallCtx.drawImage(tiny, 0, 0, w / 8, h / 8);

  const [mask, ctx] = makeCanvas(w, h);
  ctx.drawImage(small, 0, 0, w, h);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#0f0';
  ctx.fillRect(0, 0, w, h);
  landCtx.globalCompositeOperation = 'multiply';
  landCtx.fillStyle = '#f00';
  landCtx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(land, 0, 0);
  return mask;
}

function buildDots(): Pick<LandData, 'dots' | 'seeds'> {
  const [w, h] = [1080, 540];
  const [, ctx] = makeCanvas(w, h);
  paintLandMask(ctx, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const dots: number[] = [];
  const seeds: number[] = [];
  const step = 1.15;
  let seed = 133742;
  for (let lat = -78; lat < 84; lat += step) {
    const lonStep = step / Math.cos((lat * Math.PI) / 180);
    // Every other row is shifted by half a step: a honeycomb reads finer than a square grid
    const shift = Math.round(lat / step) % 2 ? lonStep / 2 : 0;
    for (let lon = -180 + shift; lon < 180; lon += lonStep) {
      const px = Math.floor(((lon + 180) / 360) * w);
      const py = Math.floor(((90 - lat) / 180) * h);
      if (pixels[(py * w + px) * 4] < 128) continue;
      dots.push(...geoToVec({ lat, lon }, 1.003));
      seed = (seed * 16807) % 2147483647;
      seeds.push(seed / 2147483647);
    }
  }
  return { dots: new Float32Array(dots), seeds: new Float32Array(seeds) };
}

function buildCoast(): Float32Array {
  const out: number[] = [];
  const addRing = (ring: Ring) => {
    ring.forEach(([lon, lat], i) => {
      const [lon2, lat2] = ring[(i + 1) % ring.length];
      if (lat <= -78 && lat2 <= -78 && Math.abs(lon) + Math.abs(lon2) > 337) return; // map edge, not a coast
      const parts = Math.max(1, Math.ceil(Math.hypot(lon2 - lon, lat2 - lat) / 3));
      for (let k = 0; k < parts; k++) {
        const at = (u: number) =>
          geoToVec({ lat: lat + (lat2 - lat) * u, lon: lon + (lon2 - lon) * u }, 1.004);
        out.push(...at(k / parts), ...at((k + 1) / parts));
      }
    });
  };
  [...LAND_RINGS, ...LAKE_RINGS].forEach(addRing);
  return new Float32Array(out);
}

function getLand(): LandData {
  landCache ??= { mask: buildMask(), ...buildDots(), coast: buildCoast() };
  return landCache;
}

function buildGraticule(): Float32Array {
  const out: number[] = [];
  const seg = (a: Vec3, b: Vec3) => out.push(...a, ...b);
  for (let lat = -75; lat <= 75; lat += 15) {
    for (let lon = -180; lon < 180; lon += 4) {
      seg(geoToVec({ lat, lon }, 1.001), geoToVec({ lat, lon: lon + 4 }, 1.001));
    }
  }
  for (let lon = -180; lon < 180; lon += 15) {
    for (let lat = -84; lat < 84; lat += 4) {
      seg(geoToVec({ lat, lon }, 1.001), geoToVec({ lat: lat + 4, lon }, 1.001));
    }
  }
  return new Float32Array(out);
}

// ------------------------------------------------------------------ shaders

const PING_GLSL = /* glsl */ `
uniform vec4 uPing; // xyz = where, w = seconds since
float pingWave(vec3 p) {
  float d = acos(clamp(dot(p, uPing.xyz), -1.0, 1.0));
  float gap = (d - uPing.w * 0.95) * 16.0;
  return exp(-gap * gap) * exp(-uPing.w * 1.25);
}`;

const SURFACE_VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalV;
varying vec3 vToEye;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vLocal = position;
  vNormalV = normalMatrix * normal;
  vToEye = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const SURFACE_FRAG = /* glsl */ `
uniform sampler2D uMask;
uniform vec3 uSun;
varying vec3 vLocal;
varying vec3 vNormalV;
varying vec3 vToEye;
${PING_GLSL}
void main() {
  vec3 p = normalize(vLocal);
  vec2 uv = vec2(atan(-p.z, p.x) / 6.2831853 + 0.5, asin(clamp(p.y, -1.0, 1.0)) / 3.1415927 + 0.5);
  vec2 mask = texture2D(uMask, uv).rg;
  float sun = dot(p, uSun);
  float day = smoothstep(-0.16, 0.34, sun);
  float rim = pow(1.0 - max(dot(normalize(vNormalV), normalize(vToEye)), 0.0), 3.0);

  vec3 sea = mix(vec3(0.010, 0.021, 0.040), vec3(0.012, 0.058, 0.096), day);
  vec3 land = mix(vec3(0.010, 0.052, 0.074), vec3(0.016, 0.150, 0.182), day);
  vec3 color = mix(sea, land, mask.r);
  color += vec3(0.0, 0.50, 0.62) * mask.g * (1.0 - mask.r) * (0.13 + 0.26 * day);
  color += vec3(0.05, 0.34, 0.46) * (1.0 - smoothstep(0.0, 0.007, abs(sun))) * 0.22; // terminator
  color += vec3(0.05, 0.55, 0.62) * pingWave(p) * 0.6;
  color += vec3(0.0, 0.66, 0.86) * rim * (0.34 + 0.36 * day);
  gl_FragColor = vec4(color, 1.0);
}`;

const DOTS_VERT = /* glsl */ `
attribute float aSeed;
uniform float uSize;
uniform float uTime;
uniform vec3 uSun;
varying vec3 vColor;
varying float vAlpha;
${PING_GLSL}
void main() {
  vec3 p = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float facing = dot(normalize(normalMatrix * p), normalize(-mv.xyz));
  float day = smoothstep(-0.14, 0.30, dot(p, uSun));
  float city = step(0.84, aSeed) * (1.0 - day);
  float wave = pingWave(p);
  vColor = mix(vec3(0.05, 0.40, 0.52), vec3(0.20, 0.93, 1.0), day);
  vColor = mix(vColor, vec3(1.0, 0.72, 0.30), city) + wave * vec3(0.6, 0.9, 0.9);
  float twinkle = 0.86 + 0.14 * sin(uTime * 1.7 + aSeed * 60.0);
  vAlpha = (mix(0.55, 0.92, day) + city * 0.4) * twinkle * smoothstep(0.02, 0.4, facing) + wave;
  gl_PointSize = uSize * (0.6 + 0.4 * facing) * (1.0 + wave * 1.1 + city * 0.25);
  gl_Position = projectionMatrix * mv;
}`;

const DOTS_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float a = smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5)) * vAlpha;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
}`;

const LINE_VERT = /* glsl */ `
varying float vFacing;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFacing = smoothstep(0.0, 0.45, dot(normalize(normalMatrix * normalize(position)), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;

const LINE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vFacing;
void main() { gl_FragColor = vec4(uColor, uAlpha * vFacing); }`;

// Seen from the inside: brightest where it touches the planet, gone at its own edge
const ATMOSPHERE_FRAG = /* glsl */ `
uniform vec3 uSun;
varying vec3 vLocal;
varying vec3 vNormalV;
varying vec3 vToEye;
void main() {
  float depth = clamp(-dot(normalize(vNormalV), normalize(vToEye)) * 1.75, 0.0, 1.0);
  float day = 0.42 + 0.58 * smoothstep(-0.5, 0.6, dot(normalize(vLocal), uSun));
  gl_FragColor = vec4(vec3(0.02, 0.66, 0.95) * pow(depth, 2.4) * day * 0.85, 1.0);
}`;

const ARC_VERT = /* glsl */ `
uniform float uWidth;
uniform float uPhase;
uniform float uCount;
varying float vT;
void main() {
  vT = uv.x;
  float behind = fract((uPhase - uv.x) * uCount) / uCount;
  float swell = 1.0 + 2.1 * exp(-behind * 34.0) * smoothstep(0.0, 0.016, behind);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * uWidth * swell, 1.0);
}`;

const ARC_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uPhase;
uniform float uCount;
uniform float uReveal;
uniform float uHot;
uniform float uDashes;
varying float vT;
void main() {
  if (vT > uReveal) discard;
  float behind = fract((uPhase - vT) * uCount) / uCount;
  float tail = exp(-behind * 8.5);
  float head = exp(-behind * 60.0);
  float front = uReveal < 1.0 ? exp(-(uReveal - vT) * 26.0) : 0.0;
  float dash = 0.45 + 0.55 * smoothstep(0.35, 0.5, abs(fract((vT - uPhase * 0.35) * uDashes) - 0.5));
  float alpha = (0.30 + 0.45 * uHot) * dash + tail * 0.72 + head * 0.5 + front;
  gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(head * 0.9 + front, 0.0, 1.0)) * alpha, 1.0);
}`;

const RIPPLE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const RIPPLE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAge;
varying vec2 vUv;
float ring(float r, float age) {
  float edge = (r - age) * 15.0;
  return exp(-edge * edge) * clamp(1.0 - age, 0.0, 1.0);
}
void main() {
  float r = length(vUv);
  float a = ring(r, uAge) + 0.6 * ring(r, uAge - 0.22) * step(0.22, uAge) + 0.5 * exp(-r * 13.0) * exp(-uAge * 3.0);
  gl_FragColor = vec4(uColor * a * smoothstep(1.0, 0.85, r), 1.0);
}`;

const NODE_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aActive;
uniform float uSize;
uniform float uTime;
varying vec3 vColor;
varying float vActive;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float facing = dot(normalize(normalMatrix * normalize(position)), normalize(-mv.xyz));
  vColor = aColor * smoothstep(-0.02, 0.2, facing);
  vActive = aActive;
  gl_PointSize = uSize * mix(0.55, 1.0 + 0.10 * sin(uTime * 3.0 + position.x * 9.0), aActive);
  gl_Position = projectionMatrix * mv;
}`;

const NODE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vActive;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.26, 0.18, r);
  float ring = exp(-pow((r - 0.52) * 13.0, 2.0)) * vActive;
  float halo = exp(-r * 3.4) * smoothstep(1.0, 0.7, r) * (0.25 + 0.5 * vActive);
  gl_FragColor = vec4(mix(vColor, vColor + 0.55, core) * (core + ring * 0.9 + halo), 1.0);
}`;

const ORBIT_VERT = /* glsl */ `
attribute float aAt;
varying float vAt;
void main() { vAt = aAt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const ORBIT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uHead;
varying float vAt;
void main() {
  float behind = fract(uHead - vAt);
  gl_FragColor = vec4(uColor * (0.10 + 0.8 * exp(-behind * 11.0)), 1.0);
}`;

const STAR_VERT = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uRatio;
varying float vAlpha;
void main() {
  vAlpha = 0.14 + 0.5 * aSeed * aSeed * (0.75 + 0.25 * sin(uTime * (0.6 + aSeed) + aSeed * 90.0));
  gl_PointSize = (0.9 + aSeed * 1.1) * uRatio;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const STAR_FRAG = /* glsl */ `
varying float vAlpha;
void main() { gl_FragColor = vec4(vec3(0.62, 0.86, 1.0) * vAlpha, 1.0); }`;

// ------------------------------------------------------------------ scene

class GreatCircle extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly a: Vec3,
    private readonly b: Vec3
  ) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    return target.set(...arcPoint(this.a, this.b, t));
  }
}

interface Arc {
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  ripple: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  phase: number;
  speed: number;
  bornAt: number;
  arrivals: number;
}

// Adds light without touching the canvas' alpha, so glows also work over the page behind it
const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

/** Returns null when the browser has no WebGL */
export function createGlobeScene(container: HTMLElement): GlobeScene | null {
  // Ask for the context first: three.js reports a missing one as a console error
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);
  canvas.className = 'bw-globe-gl';
  container.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(GLOBE_FOV, 1, 0.1, 60);
  const globe = new THREE.Group();
  globe.rotation.order = 'XYZ';
  scene.add(globe);

  const land = getLand();
  const uTime = { value: 0 };
  const uSun = { value: new THREE.Vector3(...sunDirection()) };
  const uPing = { value: new THREE.Vector4(0, 1, 0, 99) };

  // Planet
  const mask = new THREE.CanvasTexture(land.mask);
  mask.wrapS = THREE.RepeatWrapping;
  mask.generateMipmaps = false;
  mask.minFilter = THREE.LinearFilter;
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms: { uMask: { value: mask }, uSun, uPing },
    })
  );
  globe.add(surface);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(1.19, 64, 48),
    new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: ATMOSPHERE_FRAG,
      uniforms: { uSun },
      side: THREE.BackSide,
      ...additive,
    })
  );
  globe.add(atmosphere);

  // Vector layers
  const addLines = (positions: Float32Array, color: number, alpha: number) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    globe.add(
      new THREE.LineSegments(
        geometry,
        new THREE.ShaderMaterial({
          vertexShader: LINE_VERT,
          fragmentShader: LINE_FRAG,
          uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: alpha } },
          transparent: true,
          depthWrite: false,
        })
      )
    );
  };
  addLines(buildGraticule(), 0x3fd8ff, 0.13);
  addLines(land.coast, 0x38f6ff, 0.62);

  // Land dots
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute('position', new THREE.BufferAttribute(land.dots, 3));
  dotGeometry.setAttribute('aSeed', new THREE.BufferAttribute(land.seeds, 1));
  const dotMaterial = new THREE.ShaderMaterial({
    vertexShader: DOTS_VERT,
    fragmentShader: DOTS_FRAG,
    uniforms: { uSize: { value: 2 }, uTime, uSun, uPing },
    transparent: true,
    depthWrite: false,
  });
  globe.add(new THREE.Points(dotGeometry, dotMaterial));

  // Stars turn with the planet, as if the camera was the one moving
  const starCount = 420;
  const starPositions = new Float32Array(starCount * 3);
  const starSeeds = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(22);
    starPositions.set([v.x, v.y, v.z], i * 3);
    starSeeds[i] = Math.random();
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('aSeed', new THREE.BufferAttribute(starSeeds, 1));
  globe.add(
    new THREE.Points(
      starGeometry,
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: { uTime, uRatio: { value: pixelRatio() } },
        ...additive,
      })
    )
  );

  // Nodes
  const nodeList = Object.values(GEO_NODES);
  const nodeGeometry = new THREE.BufferGeometry();
  nodeGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(nodeList.flatMap((n) => geoToVec(n, 1.008)), 3)
  );
  nodeGeometry.setAttribute(
    'aColor',
    new THREE.Float32BufferAttribute(nodeList.flatMap((n) => {
      const c = new THREE.Color().setStyle(n.color, THREE.LinearSRGBColorSpace);
      return [c.r, c.g, c.b];
    }), 3)
  );
  const nodeActive = new THREE.Float32BufferAttribute(new Float32Array(nodeList.length), 1);
  nodeGeometry.setAttribute('aActive', nodeActive);
  const nodeMaterial = new THREE.ShaderMaterial({
    vertexShader: NODE_VERT,
    fragmentShader: NODE_FRAG,
    uniforms: { uSize: { value: 40 }, uTime },
    ...additive,
  });
  const nodes = new THREE.Points(nodeGeometry, nodeMaterial);
  nodes.renderOrder = 3;
  globe.add(nodes);

  // Orbits
  const orbits = SATELLITES.map((sat) => {
    const steps = 180;
    const positions: number[] = [];
    const at: number[] = [];
    for (let i = 0; i <= steps; i++) {
      positions.push(...orbitPoint(sat, i / steps));
      at.push(i / steps);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: ORBIT_VERT,
      fragmentShader: ORBIT_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color().setStyle(sat.imaging ? '#00ff88' : '#7fd9ff', THREE.LinearSRGBColorSpace) },
        uHead: { value: 0 },
      },
      ...additive,
    });
    globe.add(new THREE.Line(geometry, material));
    return { sat, material };
  });

  // Routes
  let arcs: Arc[] = [];
  let highlight = -1;
  let now = 0;

  const clearArcs = () => {
    arcs.forEach(({ tube, ripple }) => {
      [tube, ripple].forEach((mesh) => {
        globe.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
    });
    arcs = [];
  };

  const setRoutes = (routes: Route[]) => {
    clearArcs();
    const active = new Set(routes.flatMap((r) => [r.from, r.to]));
    nodeList.forEach((n, i) => nodeActive.setX(i, active.has(n.id) ? 1 : 0));
    nodeActive.needsUpdate = true;

    arcs = routes.map((route, i) => {
      const a = geoToVec(GEO_NODES[route.from]);
      const b = geoToVec(GEO_NODES[route.to]);
      const angle = angleBetween(a, b);
      const color = new THREE.Color().setStyle(route.color, THREE.LinearSRGBColorSpace);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new GreatCircle(a, b), 24 + Math.ceil(angle * 40), 0.0012, 6),
        new THREE.ShaderMaterial({
          vertexShader: ARC_VERT,
          fragmentShader: ARC_FRAG,
          uniforms: {
            uColor: { value: color },
            uWidth: { value: 0.004 },
            uPhase: { value: 0 },
            uCount: { value: 1 },
            uReveal: { value: 0 },
            uHot: { value: 0 },
            uDashes: { value: Math.max(6, Math.round(angle * 22)) },
          },
          ...additive,
        })
      );
      tube.renderOrder = 2;
      const ripple = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.ShaderMaterial({
          vertexShader: RIPPLE_VERT,
          fragmentShader: RIPPLE_FRAG,
          uniforms: { uColor: { value: color }, uAge: { value: 9 } },
          ...additive,
        })
      );
      const up = new THREE.Vector3(...b);
      ripple.position.copy(up).multiplyScalar(1.006);
      ripple.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
      globe.add(tube, ripple);
      return { tube, ripple, phase: 0, speed: 0.42 / Math.sqrt(Math.max(0.2, angle)), bornAt: now + 250 + i * 320, arrivals: 0 };
    });
  };

  let width = 0;
  let height = 0;
  let sunAge = 0;

  return {
    setRoutes,

    setHighlight(index) {
      highlight = index;
    },

    ping(at) {
      uPing.value.set(at[0], at[1], at[2], 0);
    },

    render(view, t, dt, surge) {
      now = t;
      if (view.w !== width || view.h !== height) {
        width = view.w;
        height = view.h;
        renderer.setPixelRatio(pixelRatio());
        renderer.setSize(width, height);
        camera.aspect = width / height;
      }
      camera.position.z = view.dist;
      camera.setViewOffset(width, height, width / 2 - view.cx, height / 2 - view.cy, width, height);
      globe.rotation.set(view.pitch, view.yaw, 0);

      uTime.value = t / 1000;
      uPing.value.w += dt / 1000;
      sunAge += dt;
      if (sunAge > 30_000) {
        sunAge = 0;
        uSun.value.set(...sunDirection());
      }
      dotMaterial.uniforms.uSize.value = Math.max(1.25, view.radius * 0.0135) * pixelRatio();
      nodeMaterial.uniforms.uSize.value = Math.min(46, 16 + view.radius * 0.14) * pixelRatio();
      orbits.forEach(({ sat, material }) => {
        material.uniforms.uHead.value = orbitFraction(sat, t);
      });

      // Beams keep their thickness on screen, however large the planet is
      const beam = 0.75 / view.radius;
      arcs.forEach((arc, i) => {
        const u = arc.tube.material.uniforms;
        const count = surge ? 2 : 1;
        const age = t - arc.bornAt;
        arc.phase += (dt / 1000) * arc.speed * (surge ? 1.35 : 1) * (age > 0 ? 1 : 0);
        u.uCount.value = count;
        u.uPhase.value = arc.phase;
        u.uReveal.value = Math.min(1, Math.max(0, age / 900)) * 1.001;
        u.uHot.value += ((highlight === i ? 1 : 0) - u.uHot.value) * Math.min(1, dt / 90);
        u.uWidth.value = beam * (1 + u.uHot.value * 0.9);

        const ripple = arc.ripple.material.uniforms.uAge;
        const arrivals = Math.floor(arc.phase * count);
        ripple.value = arrivals !== arc.arrivals ? 0 : ripple.value + dt / 1100;
        arc.arrivals = arrivals;
      });

      renderer.render(scene, camera);
    },

    dispose() {
      clearArcs();
      scene.traverse((object) => {
        const { geometry, material } = object as Partial<THREE.Mesh<THREE.BufferGeometry, THREE.Material>>;
        geometry?.dispose();
        material?.dispose();
      });
      mask.dispose();
      renderer.dispose();
      // Browsers allow only a handful of live contexts: give this one back immediately
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
