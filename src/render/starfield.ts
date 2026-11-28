/**
 * 星野、银河带、真实 XHIP 星表与 3D 国际星座连线。
 *
 * - 默认加载程序化示意星野（零额外网络字节）
 * - 开启「真实星表」后惰性加载本地 XHIP 星表（5,044 颗 ≤6 等真实恒星）与 288 颗亮星中文/英文名，
 *   支持在 3D 天球中直接点击亮星查看视星等/赤经赤纬/光谱型并一键跳转至 2D 星图定位。
 * - 开启「星座连线」后惰性加载 89 组 IAU 国际星座连线并投影到同一 3D 天球。
 */

import * as THREE from 'three';
import { OBLIQUITY } from '../science/time.js';
import { dotSprite, galaxyBandTexture, mulberry32 } from './textures.js';

/** J2000 赤道坐标（度）→ 场景黄道系单位向量（与银河带坐标系严格一致） */
export function equatorialToSceneUnit(raDeg: number, decDeg: number): THREE.Vector3 {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const x = Math.cos(dec) * Math.cos(ra);
  const y = Math.cos(dec) * Math.sin(ra);
  const z = Math.sin(dec);
  return new THREE.Vector3(
    x,
    y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY),
    -y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY),
  ).normalize();
}

/** 银北极 J2000：赤经 192.8595°，赤纬 27.1284°（IAU 1958 定义） */
export function galacticNorthUnit(): THREE.Vector3 {
  return equatorialToSceneUnit(192.8595, 27.1284);
}

export interface BrightStar3D {
  hipId: string;
  name: string;
  originalName: string;
  mag: number;
  raDeg: number;
  decDeg: number;
  spect: string;
  dir: THREE.Vector3;
}

interface Shell {
  count: number;
  size: number;
  opacity: number;
  brightFraction: number;
  seed: number;
}

const SHELLS: Shell[] = [
  { count: 1400, size: 2.6, opacity: 0.95, brightFraction: 0.1, seed: 1013 },
  { count: 4200, size: 1.7, opacity: 0.72, brightFraction: 0.04, seed: 2027 },
  { count: 9000, size: 1.15, opacity: 0.45, brightFraction: 0.015, seed: 3041 },
];

function sampleDirection(rand: () => number, ngp: THREE.Vector3, concentration: number): THREE.Vector3 {
  for (let attempt = 0; attempt < 24; attempt++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const v = new THREE.Vector3(r * Math.cos(theta), r * Math.sin(theta), u);
    const lat = Math.abs(v.dot(ngp));
    const p = Math.exp(-Math.pow(lat / concentration, 2)) * 0.85 + 0.15;
    if (rand() < p) return v;
  }
  return new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
}

function starColor(rand: () => number, bright: number): THREE.Color {
  const roll = rand();
  if (roll < 0.03 * (1 + bright * 6)) return new THREE.Color('#bcd4ff');
  if (roll < 0.12) return new THREE.Color('#dbe6ff');
  if (roll < 0.36) return new THREE.Color('#fff6e8');
  if (roll < 0.68) return new THREE.Color('#ffd9a8');
  return new THREE.Color('#ffbe8f');
}

function bvToColor(bvRaw: unknown): THREE.Color {
  const bv = typeof bvRaw === 'number' ? bvRaw : Number(bvRaw);
  if (!Number.isFinite(bv)) return new THREE.Color('#eef3ff');
  const clamped = Math.max(-0.4, Math.min(2.0, bv));
  if (clamped < 0.0) return new THREE.Color('#a8c8ff').lerp(new THREE.Color('#d6e6ff'), (clamped + 0.4) / 0.4);
  if (clamped < 0.4) return new THREE.Color('#d6e6ff').lerp(new THREE.Color('#fff9f0'), clamped / 0.4);
  if (clamped < 0.9) return new THREE.Color('#fff9f0').lerp(new THREE.Color('#ffdca8'), (clamped - 0.4) / 0.5);
  return new THREE.Color('#ffdca8').lerp(new THREE.Color('#ff9d66'), (clamped - 0.9) / 1.1);
}

interface XhipCollection {
  features?: Array<{
    id?: string | number;
    geometry?: { coordinates?: [number, number] };
    properties?: { mag?: number; bv?: string | number; spect?: string };
  }>;
}

interface ConstellationLinesCollection {
  features?: Array<{
    id?: string;
    geometry?: { coordinates?: number[][][] };
  }>;
}

type StarNameMap = Record<string, { name?: string; originalName?: string; desig?: string }>;

async function fetchSkyJson<T>(filename: string): Promise<T> {
  const candidates = [
    import.meta.url.includes('/src/render/')
      ? new URL(/* @vite-ignore */ `../data/sky/${filename}`, import.meta.url).href
      : new URL(/* @vite-ignore */ `./data/sky/${filename}`, import.meta.url).href,
    new URL(/* @vite-ignore */ `./data/sky/${filename}`, import.meta.url).href,
    new URL(/* @vite-ignore */ `../data/sky/${filename}`, import.meta.url).href,
    new URL(`/assets/data/sky/${filename}`, location.origin).href,
  ];
  const seen = new Set<string>();
  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const ctype = res.headers.get('content-type') ?? '';
      if (ctype.includes('text/html')) continue;
      return (await res.json()) as T;
    } catch {
      // 尝试下一个候选路径
    }
  }
  throw new Error(`无法装载本地星空文件：${filename}`);
}

export interface Starfield {
  group: THREE.Group;
  shells: THREE.Points[];
  galaxy: THREE.Mesh | null;
  /** 切换程序化星野 / 真实 XHIP 星表（惰性加载） */
  setRealStars(on: boolean): Promise<boolean>;
  /** 切换 89 组国际星座 3D 连线（惰性加载） */
  setConstellations(on: boolean): Promise<boolean>;
  /** 按射线方向拾取最接近的 3D 命名亮星 */
  pickBrightStar(rayDir: THREE.Vector3, maxAngleDeg?: number): BrightStar3D | null;
  /** 已加载的命名亮星数量 */
  brightStarCount(): number;
  fit(far: number): void;
  dispose(): void;
}

export function buildStarfield(quality: 'low' | 'high'): Starfield {
  const group = new THREE.Group();
  group.name = 'layer:starfield';
  const ngp = galacticNorthUnit();
  const sprite = dotSprite(0.4, quality === 'high' ? 64 : 32);
  const shells: THREE.Points[] = [];

  for (const shell of SHELLS) {
    const n = quality === 'high' ? shell.count : Math.round(shell.count * 0.45);
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const rand = mulberry32(shell.seed);
    for (let k = 0; k < n; k++) {
      const dir = sampleDirection(rand, ngp, 0.34);
      pos[k * 3] = dir.x;
      pos[k * 3 + 1] = dir.y;
      pos[k * 3 + 2] = dir.z;
      starColor(rand, shell.brightFraction).multiplyScalar(0.7 + rand() * 0.5).toArray(col, k * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: shell.size,
      map: sprite,
      vertexColors: true,
      transparent: true,
      opacity: shell.opacity,
      sizeAttenuation: false,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.name = `layer:stars-${SHELLS.indexOf(shell) + 1}`;
    pts.renderOrder = -10 - SHELLS.indexOf(shell);
    pts.frustumCulled = false;
    shells.push(pts);
    group.add(pts);
  }

  let galaxy: THREE.Mesh | null = null;
  const bandTex = galaxyBandTexture();
  const cyl = new THREE.CylinderGeometry(1, 1, 2.1, 96, 1, true);
  const bandMat = new THREE.MeshBasicMaterial({
    map: bandTex,
    side: THREE.BackSide,
    transparent: true,
    opacity: quality === 'high' ? 0.34 : 0.26,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  galaxy = new THREE.Mesh(cyl, bandMat);
  galaxy.name = 'layer:galaxy-band';
  galaxy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ngp);
  galaxy.renderOrder = -12;
  galaxy.frustumCulled = false;
  group.add(galaxy);

  let realPts: THREE.Points | null = null;
  let realLoad: Promise<THREE.Points | null> | null = null;
  let wantReal = false;
  let brightStars: BrightStar3D[] = [];

  let constellationLines: THREE.LineSegments | null = null;
  let constellationLoad: Promise<THREE.LineSegments | null> | null = null;
  let wantConstellations = false;

  let lastRadius = 20000;

  async function ensureRealStars(): Promise<THREE.Points | null> {
    if (realPts) return realPts;
    if (!realLoad) {
      realLoad = Promise.all([
        fetchSkyJson<XhipCollection>('stars.6.json'),
        fetchSkyJson<StarNameMap>('starnames.json').catch(() => ({} as StarNameMap)),
      ])
        .then(([catalog, nameMap]) => {
          const features = catalog.features ?? [];
          const pos = new Float32Array(features.length * 3);
          const col = new Float32Array(features.length * 3);
          const sizes = new Float32Array(features.length);
          const named: BrightStar3D[] = [];
          let count = 0;
          for (const f of features) {
            const coords = f.geometry?.coordinates;
            if (!coords || coords.length < 2) continue;
            const dir = equatorialToSceneUnit(coords[0], coords[1]);
            pos[count * 3] = dir.x;
            pos[count * 3 + 1] = dir.y;
            pos[count * 3 + 2] = dir.z;
            const mag = typeof f.properties?.mag === 'number' ? f.properties.mag : 5.5;
            const brightness = Math.max(0.28, Math.min(1.4, Math.pow(10, -0.16 * (mag - 1.5))));
            bvToColor(f.properties?.bv).multiplyScalar(brightness).toArray(col, count * 3);
            sizes[count] = Math.max(1.5, Math.min(8.5, (6.6 - mag) * 1.05));
            const hipId = f.id !== undefined ? String(f.id) : '';
            const info = hipId ? nameMap[hipId] : undefined;
            if (info && (info.name || info.originalName) && mag <= 3.2) {
              named.push({
                hipId,
                name: info.name || info.originalName || `HIP ${hipId}`,
                originalName: info.originalName || info.name || `HIP ${hipId}`,
                mag,
                raDeg: ((coords[0] % 360) + 360) % 360,
                decDeg: coords[1],
                spect: f.properties?.spect ?? '—',
                dir,
              });
            }
            count++;
          }
          brightStars = named.sort((a, b) => a.mag - b.mag);
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, count * 3), 3));
          geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, count * 3), 3));
          geo.setAttribute('aSize', new THREE.BufferAttribute(sizes.subarray(0, count), 1));
          const mat = new THREE.ShaderMaterial({
            uniforms: {
              uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            },
            vertexShader: /* glsl */ `
              attribute float aSize;
              varying vec3 vColor;
              uniform float uPixelRatio;
              void main() {
                vColor = color;
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = aSize * uPixelRatio;
                gl_Position = projectionMatrix * mv;
              }
            `,
            fragmentShader: /* glsl */ `
              varying vec3 vColor;
              void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float core = smoothstep(0.5, 0.06, d);
                float halo = exp(-d * 5.2);
                gl_FragColor = vec4(vColor, clamp(core * 0.85 + halo * 0.5, 0.0, 1.0));
              }
            `,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
          });
          const pts = new THREE.Points(geo, mat);
          pts.name = 'layer:stars-xhip';
          pts.renderOrder = -9;
          pts.frustumCulled = false;
          pts.scale.setScalar(lastRadius);
          pts.visible = wantReal;
          group.add(pts);
          realPts = pts;
          return pts;
        })
        .catch((err) => {
          console.warn('[starfield] 真实星表加载失败', err);
          realLoad = null;
          return null;
        });
    }
    return realLoad;
  }

  async function ensureConstellations(): Promise<THREE.LineSegments | null> {
    if (constellationLines) return constellationLines;
    if (!constellationLoad) {
      constellationLoad = fetchSkyJson<ConstellationLinesCollection>('constellations.lines.json')
        .then((collection) => {
          const verts: number[] = [];
          for (const feat of collection.features ?? []) {
            for (const polyline of feat.geometry?.coordinates ?? []) {
              for (let i = 0; i < polyline.length - 1; i++) {
                const a = polyline[i]!;
                const b = polyline[i + 1]!;
                if (a.length < 2 || b.length < 2) continue;
                const va = equatorialToSceneUnit(a[0]!, a[1]!);
                const vb = equatorialToSceneUnit(b[0]!, b[1]!);
                verts.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
              }
            }
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
          const mat = new THREE.LineBasicMaterial({
            color: 0x6ea8e6,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
          });
          const segs = new THREE.LineSegments(geo, mat);
          segs.name = 'layer:constellations-3d';
          segs.renderOrder = -10;
          segs.frustumCulled = false;
          segs.scale.setScalar(lastRadius * 0.99);
          segs.visible = wantConstellations;
          group.add(segs);
          constellationLines = segs;
          return segs;
        })
        .catch((err) => {
          console.warn('[starfield] 3D 星座连线加载失败', err);
          constellationLoad = null;
          return null;
        });
    }
    return constellationLoad;
  }

  return {
    group,
    shells,
    galaxy,
    async setRealStars(on: boolean) {
      wantReal = on;
      if (!on) {
        for (const pts of shells) pts.visible = true;
        if (realPts) realPts.visible = false;
        return false;
      }
      const pts = await ensureRealStars();
      if (!pts || !wantReal) return false;
      for (const s of shells) s.visible = false;
      pts.visible = true;
      return true;
    },
    async setConstellations(on: boolean) {
      wantConstellations = on;
      if (!on) {
        if (constellationLines) constellationLines.visible = false;
        return false;
      }
      const segs = await ensureConstellations();
      if (!segs || !wantConstellations) return false;
      segs.visible = true;
      return true;
    },
    pickBrightStar(rayDir: THREE.Vector3, maxAngleDeg = 2.6): BrightStar3D | null {
      if (!wantReal || brightStars.length === 0) return null;
      const unitRay = rayDir.clone().normalize();
      const minCos = Math.cos((maxAngleDeg * Math.PI) / 180);
      let best: BrightStar3D | null = null;
      let bestDot = minCos;
      for (const star of brightStars) {
        const dot = unitRay.dot(star.dir);
        if (dot > bestDot) {
          bestDot = dot;
          best = star;
        }
      }
      return best;
    },
    brightStarCount: () => brightStars.length,
    fit(far: number) {
      const r = far * 0.52;
      lastRadius = r;
      for (const pts of shells) pts.scale.setScalar(r);
      if (realPts) realPts.scale.setScalar(r);
      if (constellationLines) constellationLines.scale.setScalar(r * 0.99);
      if (galaxy) galaxy.scale.set(r * 0.98, r * 1.4, r * 0.98);
    },
    dispose() {
      for (const pts of shells) {
        pts.geometry.dispose();
        (pts.material as THREE.Material).dispose();
      }
      if (realPts) {
        realPts.geometry.dispose();
        (realPts.material as THREE.Material).dispose();
      }
      if (constellationLines) {
        constellationLines.geometry.dispose();
        (constellationLines.material as THREE.Material).dispose();
      }
      if (galaxy) {
        galaxy.geometry.dispose();
        (galaxy.material as THREE.Material).dispose();
      }
      bandTex.dispose();
      sprite.dispose();
    },
  };
}
