/**
 * 开普勒轨道求解：黄道坐标系下的位置与轨道线。
 *
 * 实现参考（MIT）：ChrisJDiMarco/solar-system-atlas，见 THIRD_PARTY_NOTICES.md。
 * 数据来源：E. M. Standish, "Keplerian Elements for Approximate Positions of the
 * Major Planets", JPL SSD（https://ssd.jpl.nasa.gov/planets/approx_pos.html），
 * Table 1，适用区间 1800–2050 AD，J2000 黄道系。
 *
 * 本模块是纯函数：不引用 DOM、不引用 three，可直接整体搬进 Web Worker。
 */

import {
  DEG_TO_RAD,
  DAYS_PER_JULIAN_CENTURY,
  GAUSSIAN_K,
  J2000,
  julianCenturies,
} from './time.js';
import { assertScienceRange } from './models.js';

/** 轨道根数（角度为弧度，长度为 AU） */
export interface OrbitalElements {
  a: number;   // 半长轴
  e: number;   // 偏心率
  i: number;   // 倾角
  O: number;   // 升交点黄经 Ω
  w: number;   // 近日点幅角 ω
  M: number;   // 平近点角
}

/** Standish Table 1：[a, da, e, de, I, dI, L, dL, ϖ, dϖ, Ω, dΩ]，角度 deg，世纪变化率 */
export type StandishRow = readonly [
  number, number, number, number, number, number,
  number, number, number, number, number, number,
];

/** 将角度归一到 (-π, π] */
export function wrapAngle(rad: number): number {
  let a = rad % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** 椭圆开普勒方程 M = E − e·sinE，牛顿迭代到 1e-12 */
export function solveKepler(M: number, e: number): number {
  const Mrad = wrapAngle(M);
  let E = e < 0.8 ? Mrad : (Mrad >= 0 ? Math.PI : -Math.PI);
  for (let iter = 0; iter < 60; iter++) {
    const delta = (E - e * Math.sin(E) - Mrad) / (1 - e * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return E;
}

/** 双曲开普勒方程 M = e·sinhH − H，用于抛物线/双曲线轨道（星际天体） */
export function solveHyperKepler(M: number, e: number): number {
  let H = Math.asinh(M / e);
  for (let iter = 0; iter < 60; iter++) {
    const delta = (e * Math.sinh(H) - H - M) / (e * Math.cosh(H) - 1);
    H -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return H;
}

/** 轨道面内坐标 -> 黄道坐标（z 为黄道北向） */
export function rotateToEcliptic(
  xp: number,
  yp: number,
  i: number,
  O: number,
  w: number,
  out: [number, number, number],
): [number, number, number] {
  const cw = Math.cos(w), sw = Math.sin(w);
  const cO = Math.cos(O), sO = Math.sin(O);
  const ci = Math.cos(i), si = Math.sin(i);
  out[0] = (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp;
  out[1] = (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp;
  out[2] = sw * si * xp + cw * si * yp;
  return out;
}

/** 由轨道根数与平近点角求黄道位置（AU） */
export function ellipseToEcliptic(
  el: OrbitalElements,
  out: [number, number, number],
): [number, number, number] {
  if (el.e < 1) {
    const E = solveKepler(el.M, el.e);
    return rotateToEcliptic(
      el.a * (Math.cos(E) - el.e),
      el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E),
      el.i, el.O, el.w, out,
    );
  }
  // 双曲：以近日点距 q 与 e>1 求解
  const aHyp = Math.abs(el.a);
  const H = solveHyperKepler(el.M, el.e);
  return rotateToEcliptic(
    aHyp * (el.e - Math.cosh(H)),
    aHyp * Math.sqrt(el.e * el.e - 1) * Math.sinh(H),
    el.i, el.O, el.w, out,
  );
}

/** 展开 Standish 线性变化率到指定儒略日 */
export function standishElements(row: StandishRow, jd: number): OrbitalElements {
  assertScienceRange('ephemeris.standish', jd);
  const T = julianCenturies(jd);
  const a = row[0] + row[1] * T;
  const e = row[2] + row[3] * T;
  const i = (row[4] + row[5] * T) * DEG_TO_RAD;
  const L = (row[6] + row[7] * T) * DEG_TO_RAD;
  const varpi = (row[8] + row[9] * T) * DEG_TO_RAD;
  const O = (row[10] + row[11] * T) * DEG_TO_RAD;
  return { a, e, i, O, w: varpi - O, M: wrapAngle(L - varpi) };
}

/** 已知近日点时刻 tp 的小天体/彗星根数 */
export interface SmallBodyElements {
  a?: number;
  q: number;   // 近日点距 AU（双曲体必填）
  e: number;
  iDeg: number;
  ODeg: number;
  wDeg: number;
  tpJd: number;
}

export function smallBodyElements(o: SmallBodyElements, jd: number): OrbitalElements {
  const i = o.iDeg * DEG_TO_RAD;
  const O = o.ODeg * DEG_TO_RAD;
  const w = o.wDeg * DEG_TO_RAD;
  if (o.e < 1) {
    const a = o.a ?? o.q / (1 - o.e);
    const n = GAUSSIAN_K / Math.pow(a, 1.5);
    return { a, e: o.e, i, O, w, M: wrapAngle(n * (jd - o.tpJd)) };
  }
  const aAbs = o.q / (o.e - 1);
  const n = GAUSSIAN_K / Math.pow(aAbs, 1.5);
  return { a: aAbs, e: o.e, i, O, w, M: wrapAngle(n * (jd - o.tpJd)) };
}

/** 开普勒第三定律：由半长轴（AU）求轨道周期（年） */
export function periodYears(a: number): number {
  return Math.pow(a, 1.5);
}

/** 由周期（年）求半长轴（AU） */
export function semiMajorFromPeriod(P: number): number {
  return Math.pow(P, 2 / 3);
}

/**
 * 柯克伍德空隙：与木星的中长期共振位置。
 * 记 p:q 为「小行星绕 p 圈时木星绕 q 圈」，则 P_ast = P_jup · q/p，
 * 再由开普勒第三定律 a = P^(2/3) 求得共振半长轴。数值全部由木星轨道推出，
 * 不写死，便于说明来源。
 *
 * 木星 a=5.2028 AU -> P≈11.862 yr，得到 4:1=2.07、3:1=2.50、5:2=2.83、
 * 7:3=2.96、2:1=3.28 AU，与观测到的主带密度极小值一致。
 */
export interface KirkwoodGap {
  label: string;
  a: number;
  width: number;
}

export function kirkwoodGaps(
  jupiterA = 5.2028,
  resonances: ReadonlyArray<readonly [number, number]> = [[4, 1], [3, 1], [5, 2], [7, 3], [2, 1]],
): KirkwoodGap[] {
  const Pj = periodYears(jupiterA);
  return resonances.map(([p, q]) => {
    const a = semiMajorFromPeriod((Pj * q) / p);
    return { label: `${p}:${q}`, a, width: a * 0.022 };
  });
}

/**
 * 采样轨道线（黄道系，AU）。用真近点角直接画圆锥曲线，
 * 椭圆扫 0–2π，双曲扫到渐近线前，两种情况共用同一套旋转。
 */
export function sampleOrbitPath(el: OrbitalElements, segments = 256): number[] {
  const pts: number[] = [];
  const out: [number, number, number] = [0, 0, 0];
  const semiLatus = el.e < 1
    ? el.a * (1 - el.e * el.e)
    : Math.abs(el.a) * (el.e * el.e - 1);
  // 双曲体 r>0 要求 |ν| < arccos(-1/e)
  const nuMax = el.e < 1 ? Math.PI : Math.acos(-1 / el.e) * 0.92;

  for (let s = 0; s <= segments; s++) {
    const nu = -nuMax + (2 * nuMax * s) / segments;
    const r = semiLatus / (1 + el.e * Math.cos(nu));
    rotateToEcliptic(r * Math.cos(nu), r * Math.sin(nu), el.i, el.O, el.w, out);
    pts.push(out[0], out[1], out[2]);
  }
  return pts;
}

/** 黄道经度（deg），用于 HUD 实时读数 */
export function heliocentricLongitudeAU(x: number, y: number): number {
  const deg = Math.atan2(y, x) / DEG_TO_RAD;
  return (deg + 360) % 360;
}

export const J2000_JD = J2000;
export const CENTURY_DAYS = DAYS_PER_JULIAN_CENTURY;
