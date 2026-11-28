/**
 * 粒子群：主带（含柯克伍德空隙）、希尔达群、特洛伊群、柯伊伯带、离散盘、
 * 半人马群、黄道尘埃、奥尔特云。
 *
 * 布点是「代表性分布」而非真实小行星目录：每条种群的 a/e/i 范围按公开文献的
 * 分布特征取样，空隙位置由木星共振直接算出（见 science/orbits.kirkwoodGaps）。
 * 界面标签必须写明「示意分布」，不得声称对应编号天体。
 *
 * 轨道推进用预旋转基向量 + 小偏心率级数，避免每颗粒子做牛顿迭代；
 * 更新频率上限 8 Hz（位置变化在此尺度下肉眼无差）。
 */

import * as THREE from 'three';
import { GAUSSIAN_K } from '../science/time.js';
import { kirkwoodGaps, solveKepler } from '../science/orbits.js';
import { auToUnits } from './scale.js';
import { dotSprite, mulberry32 } from './textures.js';

const D2R = Math.PI / 180;

export type BeltLayer = 'belts' | 'kuiper' | 'oort';

interface PopulationSpec {
  name: string;
  zh: string;
  layer: BeltLayer;
  color: number;
  size: number;
  opacity: number;
  count: number;
  /** 宿主行星（特洛伊群跟随其升交点系） */
  host?: string;
  gen: (rand: () => number, gauss: () => number, k: number) => Seed;
}

interface Seed {
  a: number;
  e: number;
  iDeg: number;
  ODeg: number;
  wDeg: number;
  MDeg: number;
  /** 特洛伊相对宿主的经度偏移 */
  tro?: number;
}

interface Population extends PopulationSpec {
  a: Float64Array;
  e: Float64Array;
  n: Float64Array;
  M0: Float64Array;
  /** 轨道面基向量（黄道系） */
  basis: Float64Array;
  obj: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.PointsMaterial;
}

const GAPS = kirkwoodGaps();

const SPECS: PopulationSpec[] = [
  {
    name: 'main-belt', zh: '主小行星带', layer: 'belts', color: 0xa89a88, size: 1.5, opacity: 0.72, count: 6000,
    gen: (r, g) => {
      let a = 0;
      for (let tries = 0; tries < 12; tries++) {
        a = 2.06 + Math.pow(r(), 1.05) * 1.22;
        const clear = GAPS.every((gap) => Math.abs(a - gap.a) > gap.width * (0.7 + r() * 1.1));
        if (clear) break;
      }
      return { a, e: Math.abs(g()) * 0.085, iDeg: Math.abs(g()) * 7.2, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 };
    },
  },
  {
    name: 'hungaria', zh: '匈牙利群', layer: 'belts', color: 0xc9b8a0, size: 1.5, opacity: 0.6, count: 260,
    gen: (r, g) => ({ a: 1.78 + r() * 0.22, e: r() * 0.18, iDeg: 16 + Math.abs(g()) * 4, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'hilda', zh: '希尔达群（3:2 共振）', layer: 'belts', color: 0xb6c79a, size: 1.5, opacity: 0.62, count: 520,
    gen: (r, g) => ({ a: 3.9 + g() * 0.06, e: 0.08 + r() * 0.22, iDeg: Math.abs(g()) * 9, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'jupiter-trojan', zh: '木星特洛伊群', layer: 'belts', color: 0xc7a26a, size: 1.6, opacity: 0.66, count: 1100, host: 'Jupiter',
    gen: (r, g, k) => ({ a: 5.203 + g() * 0.09, e: Math.abs(g()) * 0.07, iDeg: Math.abs(g()) * 13, ODeg: r() * 360, wDeg: 0, MDeg: 0, tro: (k % 2 ? 60 : -60) + g() * 13 }),
  },
  {
    name: 'neptune-trojan', zh: '海王星特洛伊群', layer: 'kuiper', color: 0x9fb4e0, size: 1.6, opacity: 0.55, count: 320, host: 'Neptune',
    gen: (r, g, k) => ({ a: 30.07 + g() * 0.16, e: Math.abs(g()) * 0.05, iDeg: Math.abs(g()) * 12, ODeg: r() * 360, wDeg: 0, MDeg: 0, tro: (k % 2 ? 60 : -60) + g() * 11 }),
  },
  {
    name: 'centaur', zh: '半人马群', layer: 'belts', color: 0x9ab8c7, size: 1.7, opacity: 0.5, count: 300,
    gen: (r, g) => ({ a: 5.5 + Math.pow(r(), 1.4) * 24, e: 0.1 + r() * 0.5, iDeg: Math.abs(g()) * 16, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'near-earth', zh: '近地小天体（示意样本）', layer: 'belts', color: 0xe08a6a, size: 1.8, opacity: 0.5, count: 240,
    gen: (r, g) => ({ a: 0.8 + r() * 1.8, e: 0.1 + r() * 0.5, iDeg: Math.abs(g()) * 11, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'zodiacal', zh: '黄道尘埃', layer: 'belts', color: 0xe8d9b0, size: 1.2, opacity: 0.2, count: 900,
    gen: (r, g) => ({ a: 0.3 + Math.pow(r(), 0.7) * 2.7, e: r() * 0.15, iDeg: Math.abs(g()) * 8, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'kuiper-cold', zh: '柯伊伯带·冷经典群', layer: 'kuiper', color: 0x8fa6c8, size: 1.5, opacity: 0.6, count: 2600,
    gen: (r, g) => ({ a: 42 + r() * 5.5, e: r() * 0.08, iDeg: Math.abs(g()) * 2.6, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'kuiper-hot', zh: '柯伊伯带·热经典群', layer: 'kuiper', color: 0x9db0d0, size: 1.5, opacity: 0.5, count: 1400,
    gen: (r, g) => ({ a: 40 + r() * 8, e: r() * 0.16, iDeg: Math.abs(g()) * 15, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'plutino', zh: '冥族小天体（3:2 共振）', layer: 'kuiper', color: 0xc0a0b8, size: 1.6, opacity: 0.55, count: 420,
    gen: (r, g) => ({ a: 39.44 + g() * 0.2, e: 0.1 + r() * 0.22, iDeg: Math.abs(g()) * 11, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'scattered', zh: '离散盘', layer: 'kuiper', color: 0x7f96b8, size: 1.5, opacity: 0.4, count: 900,
    gen: (r, g) => ({ a: 60 * Math.pow(24, r()), e: 0.3 + r() * 0.55, iDeg: Math.abs(g()) * 19, ODeg: r() * 360, wDeg: r() * 360, MDeg: r() * 360 }),
  },
  {
    name: 'oort-cloud', zh: '奥尔特云（示意）', layer: 'oort', color: 0x6f7f96, size: 1.4, opacity: 0.32, count: 4200,
    gen: (r, _g) => ({
      a: 4000 * Math.pow(22, r()),
      e: 0.55 + r() * 0.42,
      iDeg: Math.acos(1 - 2 * r()) / D2R,
      ODeg: r() * 360,
      wDeg: r() * 360,
      MDeg: r() * 360,
    }),
  },
];

function rotBasis(iDeg: number, ODeg: number, wDeg: number, out: Float64Array, off: number) {
  const i = iDeg * D2R, O = ODeg * D2R, w = wDeg * D2R;
  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(O), sO = Math.sin(O);
  const ci = Math.cos(i), si = Math.sin(i);
  out[off] = cw * cO - sw * sO * ci;
  out[off + 1] = cw * sO + sw * cO * ci;
  out[off + 2] = sw * si;
  out[off + 3] = -sw * cO - cw * sO * ci;
  out[off + 4] = -sw * sO + cw * cO * ci;
  out[off + 5] = cw * si;
}

export interface BeltSystem {
  groups: Record<BeltLayer, THREE.Group>;
  populations: Population[];
  /** jd 与宿主行星平黄经（弧度）用于特洛伊群 */
  update(jd: number, hostLongitude: (name: string) => number | undefined): void;
  setLayer(layer: BeltLayer, visible: boolean): void;
  dispose(): void;
  stats(): { total: number; perPopulation: Array<{ zh: string; count: number }> };
}

export async function buildBelts(
  quality: 'low' | 'high',
  jd0: number,
  onProgress?: (done: number, total: number) => Promise<void> | void,
): Promise<BeltSystem> {
  const sprite = dotSprite(0.44, 32);
  const scale = quality === 'high' ? 1 : 0.4;
  const groups: Record<BeltLayer, THREE.Group> = {
    belts: namedGroup('layer:belts'),
    kuiper: namedGroup('layer:kuiper'),
    oort: namedGroup('layer:oort'),
  };
  const populations: Population[] = [];

  for (let pi = 0; pi < SPECS.length; pi++) {
    const spec = SPECS[pi]!;
    if (onProgress) await onProgress(pi, SPECS.length);
    const count = Math.max(40, Math.round(spec.count * scale));
    const a = new Float64Array(count);
    const e = new Float64Array(count);
    const n = new Float64Array(count);
    const M0 = new Float64Array(count);
    const basis = new Float64Array(count * 6);
    const positions = new Float32Array(count * 3);
    const rand = mulberry32(hashName(spec.name));
    const gauss = () => {
      let u = 0, v = 0;
      while (u === 0) u = rand();
      v = rand();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };

    for (let k = 0; k < count; k++) {
      const s = spec.gen(rand, gauss, k);
      const g_lib = gauss() * 6;
      a[k] = s.a;
      e[k] = s.e;
      n[k] = GAUSSIAN_K / Math.pow(Math.abs(s.a), 1.5);
      const mBase = s.MDeg * D2R;
      if (spec.host === undefined) {
        M0[k] = mBase;
      } else {
        // 特洛伊：角位置锁定为「宿主黄经 ±60° + 天平动」，运行时按宿主补齐
        M0[k] = (s.tro ?? 0) * D2R + g_lib * D2R;
        n[k] = 0;
      }
      rotBasis(s.iDeg, s.ODeg, s.wDeg, basis, k * 6);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: spec.color,
      size: spec.size,
      map: sprite,
      sizeAttenuation: false,
      transparent: true,
      opacity: spec.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const obj = new THREE.Points(geo, mat);
    obj.name = `layer:${spec.name}`;
    obj.frustumCulled = false;
    groups[spec.layer].add(obj);

    const pop: Population = { ...spec, count, a, e, n, M0, basis, obj, geo, mat };
    populations.push(pop);
  }
  if (onProgress) await onProgress(SPECS.length, SPECS.length);

  return {
    groups,
    populations,
    update(jd, hostLongitude) {
      const dt = jd - jd0;
      for (const p of populations) {
        const attr = p.geo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const hostLong = p.host ? hostLongitude(p.host) : undefined;
        for (let k = 0; k < p.count; k++) {
          const ek = p.e[k]!;
          let M = p.M0[k]! + p.n[k]! * dt;
          if (p.host && hostLong !== undefined) M = hostLong + p.M0[k]!;
          M = M % (Math.PI * 2);
          let xp: number, yp: number;
          const aK = p.a[k]!;
          if (ek < 0.12) {
            // E = M + e·sinM + (e²/2)·sin2M：e<0.12 时误差约 1e-5 弧度
            const E = M + ek * Math.sin(M) + 0.5 * ek * ek * Math.sin(2 * M);
            xp = aK * (Math.cos(E) - ek);
            yp = aK * Math.sqrt(1 - ek * ek) * Math.sin(E);
          } else {
            const E = solveKepler(M, ek);
            xp = aK * (Math.cos(E) - ek);
            yp = aK * Math.sqrt(1 - ek * ek) * Math.sin(E);
          }
          const b = k * 6;
          let x = xp * p.basis[b]! + yp * p.basis[b + 3]!;
          let y = xp * p.basis[b + 1]! + yp * p.basis[b + 4]!;
          let z = xp * p.basis[b + 2]! + yp * p.basis[b + 5]!;
          const rAu = Math.sqrt(x * x + y * y + z * z) || 1e-9;
          const k2 = auToUnits(rAu) / rAu;
          x *= k2; y *= k2; z *= k2;
          arr[k * 3] = x;
          arr[k * 3 + 1] = y;
          arr[k * 3 + 2] = z;
        }
        attr.needsUpdate = true;
      }
    },
    setLayer(layer, visible) {
      groups[layer].visible = visible;
    },
    dispose() {
      for (const p of populations) {
        p.geo.dispose();
        p.mat.dispose();
      }
      sprite.dispose();
    },
    stats() {
      return {
        total: populations.reduce((s, p) => s + p.count, 0),
        perPopulation: populations.map((p) => ({ zh: p.zh, count: p.count })),
      };
    },
  };
}

function namedGroup(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  return g;
}

function hashName(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const KIRKWOOD = GAPS;
