/**
 * 程序化贴图：全部在 canvas 上算出来，运行时不外链任何图片，也无第三方素材许可风险。
 * 做法参考 solar-system-atlas-oss（MIT）的「星体表面用 CanvasTexture 生成」思路，
 * 代码为本地重写。
 *
 * 说明：地球未使用真实海陆掩膜，因此表面只保留纬度色带与极冠（可辩护的真实特征），
 * 云场标注为示意；真实海陆数据接入前不得声称「显示地球大陆分布」。
 */

import * as THREE from 'three';
import { CONTINENT_OUTLINES } from '../data/geography.js';

export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(i: number, j: number, k: number): number {
  let n = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177) | 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** 3D 值噪声，采样点放在圆柱上即可经度无缝 */
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  let acc = 0;
  for (let dz = 0; dz < 2; dz++) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const w =
          (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
        acc += w * hash3(xi + dx, yi + dy, zi + dz);
      }
    }
  }
  return acc;
}

function fbmCyl(u: number, v: number, freq: number, octaves: number, seed: number): number {
  const theta = u * Math.PI * 2;
  const px = Math.cos(theta) * freq;
  const pz = Math.sin(theta) * freq;
  const py = (v - 0.5) * freq * 2;
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3(px * f + seed, py * f, pz * f + seed * 1.7);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('无法创建 2D 上下文，画布不可用');
  return [cv, ctx];
}

function toTexture(cv: HTMLCanvasElement, quality: 'low' | 'high'): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = quality === 'high' ? 4 : 1;
  tex.needsUpdate = true;
  return tex;
}

export type RGB = [number, number, number];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** 岩质天体：fbm 明暗 + 撞击坑 */
export function rockyTexture(
  tint: RGB,
  seed: number,
  opts: { size?: [number, number]; craters?: number; contrast?: number; polar?: RGB } = {},
): THREE.CanvasTexture {
  const [w, h] = opts.size ?? [512, 256];
  const [cv, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const contrast = opts.contrast ?? 0.34;
  const dark = mix(tint, [0, 0, 0], 0.45);
  const light = mix(tint, [1, 1, 1], 0.42);

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = fbmCyl(u, v, 5.5, 5, seed) * 0.65 + fbmCyl(u, v, 22, 3, seed + 91) * 0.35;
      const t = Math.min(1, Math.max(0, 0.5 + (n - 0.5) * (1 + contrast * 2)));
      let c = mix(dark, light, t);
      if (opts.polar) {
        const lat = Math.abs(v - 0.5) * 2;
        const cap = Math.max(0, (lat - 0.86) / 0.14);
        if (cap > 0) c = mix(c, opts.polar, Math.min(1, cap * 1.2) * 0.8);
      }
      const i = (y * w + x) * 4;
      img.data[i] = c[0] * 255;
      img.data[i + 1] = c[1] * 255;
      img.data[i + 2] = c[2] * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const rand = mulberry32(seed * 7919 + 13);
  const craters = opts.craters ?? 0;
  for (let k = 0; k < craters; k++) {
    const cx = rand() * w;
    const cy = (0.06 + rand() * 0.88) * h;
    const r = (0.004 + Math.pow(rand(), 2.6) * 0.045) * w;
    const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    g.addColorStop(0, 'rgba(0,0,0,0.34)');
    g.addColorStop(0.72, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    if (cx < r) { ctx.translate(w, 0); ctx.fill(); ctx.translate(-w, 0); }
    if (cx > w - r) { ctx.translate(-w, 0); ctx.fill(); ctx.translate(w, 0); }
  }
  return toTexture(cv, 'high');
}

/** 带纹理气巨星：纬度带 + 湍流位移 + 可选风暴椭圆 */
export function bandedTexture(
  bands: RGB[],
  seed: number,
  opts: {
    size?: [number, number];
    turbulence?: number;
    storm?: { u: number; v: number; rx: number; ry: number; color: string };
    haze?: RGB;
  } = {},
): THREE.CanvasTexture {
  const [w, h] = opts.size ?? [512, 256];
  const [cv, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const turb = opts.turbulence ?? 0.02;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warp = (fbmCyl(u, v, 9, 4, seed) - 0.5) * turb;
      let lat = v + warp;
      lat = Math.min(0.999, Math.max(0, lat));
      // 纬度带：用正弦叠加构造多条带，极区变暗
      const s = lat * Math.PI;
      let band = 0.5 + 0.5 * Math.sin(s * 9.3 + Math.sin(s * 3.1) * 1.4);
      band = band * 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(s * 21 + warp * 30));
      const pole = Math.pow(Math.abs(lat - 0.5) * 2, 2.2) * 0.4;
      const idx = band * (bands.length - 1);
      const lo = Math.floor(idx);
      const hi = Math.min(bands.length - 1, lo + 1);
      let c = mix(bands[lo]!, bands[hi]!, idx - lo);
      c = mix(c, opts.haze ?? [0.86, 0.88, 0.92], pole);
      const i = (y * w + x) * 4;
      img.data[i] = c[0] * 255;
      img.data[i + 1] = c[1] * 255;
      img.data[i + 2] = c[2] * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  if (opts.storm) {
    const { u, v, rx, ry, color } = opts.storm;
    ctx.save();
    ctx.translate(u * w, v * h);
    ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(0.62, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return toTexture(cv, 'high');
}

/** 地球表面贴图 + 粗糙度贴图（海面镜面高光 + 真实大洲轮廓哑光陆地 + 极冠） */
export function earthSurfaceTextures(seed = 7): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [w, h] = [512, 256];
  const [cv, ctx] = makeCanvas(w, h);
  const [rcv, rctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const lat = Math.abs(v - 0.5) * 2;
    const base = mix([0.04, 0.19, 0.37], [0.02, 0.08, 0.19], Math.pow(lat, 1.35));
    const c = mix(base, [0.88, 0.94, 0.98], Math.max(0, (lat - 0.84) / 0.16) ** 1.5);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = (fbmCyl(u, v, 14, 3, seed) - 0.5) * 0.045;
      const i = (y * w + x) * 4;
      img.data[i] = Math.min(1, Math.max(0, c[0] + n)) * 255;
      img.data[i + 1] = Math.min(1, Math.max(0, c[1] + n)) * 255;
      img.data[i + 2] = Math.min(1, Math.max(0, c[2] + n)) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 海洋低粗糙度（0x5c ≈ 0.36，呈现太阳高光反射），陆地与极冠高粗糙度（0xe8 ≈ 0.91）
  rctx.fillStyle = '#5c5c5c';
  rctx.fillRect(0, 0, w, h);

  const tracePoly = (target: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>, offsetX: number) => {
    target.beginPath();
    let prevLon = pts[0]![1];
    let unwrapped = ((prevLon % 360) + 360) % 360;
    const startX = (unwrapped / 360) * w + offsetX;
    const startY = ((90 - pts[0]![0]) / 180) * h;
    target.moveTo(startX, startY);
    for (let k = 1; k < pts.length; k++) {
      const [lat, lon] = pts[k]!;
      let delta = lon - prevLon;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      unwrapped += delta;
      prevLon = lon;
      target.lineTo((unwrapped / 360) * w + offsetX, ((90 - lat) / 180) * h);
    }
    target.closePath();
  };

  for (const poly of CONTINENT_OUTLINES) {
    if (!poly.closed || poly.points.length < 3) continue;
    const isPolar = poly.name === 'antarctica' || poly.name === 'greenland';
    const landColor = isPolar ? 'rgba(214,226,238,0.88)' : 'rgba(42,84,74,0.78)';
    for (const shift of [-w, 0, w]) {
      tracePoly(ctx, poly.points, shift);
      ctx.fillStyle = landColor;
      ctx.fill();
      tracePoly(rctx, poly.points, shift);
      rctx.fillStyle = '#ebebe8';
      rctx.fill();
    }
  }

  // 极地冰盖哑光粗糙度
  const polarH = Math.round(h * 0.09);
  rctx.fillStyle = '#f0f0f0';
  rctx.fillRect(0, 0, w, polarH);
  rctx.fillRect(0, h - polarH, w, polarH);

  const map = toTexture(cv, 'high');
  const roughnessMap = new THREE.CanvasTexture(rcv);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;
  return { map, roughnessMap };
}

/** 兼容保留：单贴图海洋基色 */
export function oceanTexture(seed = 7): THREE.CanvasTexture {
  return earthSurfaceTextures(seed).map;
}

/** 示意云场（带 alpha），自转速率与地面略不同以产生相对运动 */
export function cloudTexture(seed = 21, density = 0.56): THREE.CanvasTexture {
  const [w, h] = [512, 256];
  const [cv, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const bandBias = 0.6 + 0.4 * Math.abs(Math.sin(v * Math.PI * 3.1));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      let n = fbmCyl(u, v, 6, 5, seed) * 0.7 + fbmCyl(u, v, 17, 3, seed + 5) * 0.3;
      n = n * bandBias;
      const a = Math.max(0, (n - (1 - density)) / density) * 255;
      const i = (y * w + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.min(255, a * 1.5);
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(cv, 'high');
}

/**
 * 环系：沿径向的 1D 条带，含卡西尼缝。
 * UV 由环几何体按半径重新映射，见 solar.ts。
 */
export function ringTexture(opts: {
  color: RGB;
  bands: number;
  gapAt: number;
  gapWidth: number;
  innerFade: number;
  outerFade: number;
  seed?: number;
}): THREE.CanvasTexture {
  const w = 512, h = 2;
  const [cv, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const rand = mulberry32(opts.seed ?? 33);
  const jitter = new Float32Array(w);
  for (let x = 0; x < w; x++) jitter[x] = rand();

  for (let x = 0; x < w; x++) {
    const t = x / (w - 1);
    let alpha = 1;
    alpha *= Math.min(1, t / opts.innerFade);
    alpha *= Math.min(1, (1 - t) / opts.outerFade);
    const gap = Math.abs(t - opts.gapAt) < opts.gapWidth ? 0.06 : 1;
    const fine = 0.72 + 0.28 * Math.sin(t * opts.bands * Math.PI * 2)
      + 0.12 * (jitter[x]! - 0.5);
    alpha *= Math.max(0, gap * Math.min(1, fine));
    const bright = 0.82 + 0.18 * Math.sin(t * 31) + (jitter[Math.floor(t * (w - 1))]! - 0.5) * 0.12;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      img.data[i] = Math.min(1, opts.color[0] * bright) * 255;
      img.data[i + 1] = Math.min(1, opts.color[1] * bright) * 255;
      img.data[i + 2] = Math.min(1, opts.color[2] * bright) * 255;
      img.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = toTexture(cv, 'high');
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** 柔边圆形点精灵：星野与尘埃共用，避免默认方点 */
export function dotSprite(softness = 0.42, size = 64): THREE.CanvasTexture {
  const [cv, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(softness * 0.4, 'rgba(255,255,255,0.75)');
  g.addColorStop(softness, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(cv, 'low');
}

/** 日冕辉光 */
export function glowSprite(core: string, halo: string, size = 256): THREE.CanvasTexture {
  const [cv, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, core);
  g.addColorStop(0.16, core);
  g.addColorStop(0.34, halo);
  g.addColorStop(0.68, 'rgba(242,179,61,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return toTexture(cv, 'high');
}

/** 银河流带：沿银道面的稀疏发光带，作为背景层 */
export function galaxyBandTexture(seed = 51): THREE.CanvasTexture {
  const [w, h] = [1024, 128];
  const [cv, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    // 收窄到高斯 ±18° 左右：太宽时整屏被抬成灰色，银河就不像「一条河」而像雾
    const prof = Math.exp(-Math.pow((v - 0.5) * 7.6, 2));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const cloud = fbmCyl(u, v, 7, 5, seed);
      const lane = 1 - Math.max(0, (fbmCyl(u, v, 3.2, 3, seed + 33) - 0.46)) * 1.9;
      const a = Math.max(0, prof * (cloud * 1.5 - 0.52) * lane);
      const warm = mix([0.62, 0.68, 0.86], [0.92, 0.86, 0.74], cloud);
      for (let c = 0; c < 1; c++) {
        const i = (y * w + x) * 4;
        img.data[i] = warm[0] * 255;
        img.data[i + 1] = warm[1] * 255;
        img.data[i + 2] = warm[2] * 255;
        img.data[i + 3] = Math.min(1, a) * 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(cv, 'high');
}
