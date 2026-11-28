import { DEG_TO_RAD, RAD_TO_DEG } from './time.js';
import { STANDISH } from '../data/bodies.js';
import { ellipseToEcliptic, standishElements } from './orbits.js';
import { apparentSolarLongitudeDeg, normalizeDeg } from './solarGeometry.js';
import { assertScienceRange } from './models.js';

export const MOON_RADIUS_KM = 1737.4;
export const EARTH_RADIUS_KM = 6371;
export const SUN_RADIUS_KM = 695700;
export const AU_KM = 149597870.7;
export const SYNODIC_MONTH_DAYS = 29.530588853;

export interface MoonEclipticPosition {
  longitudeDeg: number;
  latitudeDeg: number;
  distanceKm: number;
}

export interface MoonSunGeometry {
  position: MoonEclipticPosition;
  sunLongitudeDeg: number;
  elongationDeg: number;
  illuminationFraction: number;
  phaseAgeDays: number;
  phaseName: string;
  angularSeparationDeg: number;
  eclipse: '无食几何' | '日食几何 · 中心' | '日食几何 · 偏食' | '月食几何 · 全食' | '月食几何 · 偏食' | '月食几何 · 半影';
}

const PHASE_NAMES = ['新月', '娥眉月', '上弦月', '盈凸月', '满月', '亏凸月', '下弦月', '残月'];

function signedAngle(deg: number): number {
  return ((deg + 540) % 360) - 180;
}

/** Meeus 截断级数：足以展示月相、交点和食的几何关系，不用于观测预报。 */
export function moonEclipticPosition(jd: number): MoonEclipticPosition {
  assertScienceRange('moon.position', jd);
  const T = (jd - 2451545) / 36525;
  const T2 = T * T;
  const T3 = T2 * T;
  const L = normalizeDeg(218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841);
  const D = normalizeDeg(297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T2 * T / 545868);
  const M = normalizeDeg(357.5291092 + 35999.0502909 * T - 0.0001536 * T2);
  const Mp = normalizeDeg(134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699);
  const F = normalizeDeg(93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000);
  const d = D * DEG_TO_RAD;
  const m = M * DEG_TO_RAD;
  const mp = Mp * DEG_TO_RAD;
  const f = F * DEG_TO_RAD;

  const longitude = L
    + 6.289 * Math.sin(mp)
    + 1.274 * Math.sin(2 * d - mp)
    + 0.658 * Math.sin(2 * d)
    + 0.214 * Math.sin(2 * mp)
    - 0.186 * Math.sin(m)
    - 0.114 * Math.sin(2 * f)
    + 0.059 * Math.sin(2 * d - 2 * mp)
    + 0.057 * Math.sin(2 * d - m - mp)
    + 0.053 * Math.sin(2 * d + mp)
    + 0.046 * Math.sin(2 * d - m)
    + 0.041 * Math.sin(mp - m)
    - 0.035 * Math.sin(d)
    - 0.031 * Math.sin(mp + m)
    - 0.015 * Math.sin(2 * f - 2 * d)
    + 0.011 * Math.sin(mp - 4 * d);

  const latitude = 5.128 * Math.sin(f)
    + 0.281 * Math.sin(mp + f)
    + 0.278 * Math.sin(mp - f)
    + 0.173 * Math.sin(2 * d - f)
    + 0.055 * Math.sin(2 * d + mp - f)
    + 0.046 * Math.sin(2 * d - mp - f)
    + 0.033 * Math.sin(2 * d + f)
    + 0.017 * Math.sin(2 * mp + f);

  const distanceKm = 385000.56
    - 20905 * Math.cos(mp)
    - 3699 * Math.cos(2 * d - mp)
    - 2956 * Math.cos(2 * d)
    - 570 * Math.cos(2 * mp)
    + 246 * Math.cos(2 * mp - 2 * d)
    - 205 * Math.cos(m - 2 * d)
    - 171 * Math.cos(mp + 2 * d)
    - 152 * Math.cos(mp + m - 2 * d);

  return { longitudeDeg: normalizeDeg(longitude), latitudeDeg: latitude, distanceKm };
}

export function moonPhaseName(elongationDeg: number): string {
  return PHASE_NAMES[Math.round(normalizeDeg(elongationDeg) / 45) % 8]!;
}

export function moonSunGeometry(jd: number): MoonSunGeometry {
  const position = moonEclipticPosition(jd);
  const sunLongitudeDeg = apparentSolarLongitudeDeg(jd);
  const elongationDeg = signedAngle(position.longitudeDeg - sunLongitudeDeg);
  const elongationRad = elongationDeg * DEG_TO_RAD;
  const latitudeRad = position.latitudeDeg * DEG_TO_RAD;
  const angularSeparationDeg = Math.acos(
    Math.max(-1, Math.min(1, Math.cos(latitudeRad) * Math.cos(elongationRad))),
  ) * RAD_TO_DEG;
  const antiSolarSeparationDeg = Math.acos(
    Math.max(-1, Math.min(1, -Math.cos(latitudeRad) * Math.cos(elongationRad))),
  ) * RAD_TO_DEG;

  const earthElements = standishElements(STANDISH.Earth, jd);
  const earthPosition: [number, number, number] = [0, 0, 0];
  ellipseToEcliptic(earthElements, earthPosition);
  const sunDistanceKm = Math.hypot(...earthPosition) * AU_KM;
  const moonAngularRadius = Math.asin(MOON_RADIUS_KM / position.distanceKm) * RAD_TO_DEG;
  const sunAngularRadius = Math.asin(SUN_RADIUS_KM / sunDistanceKm) * RAD_TO_DEG;
  // 地球地心视半径（月球水平视差 ≈ 0.95°）：日食发生在地球表面任意位置，需计入地球自身半径
  const earthParallaxDeg = Math.asin(EARTH_RADIUS_KM / position.distanceKm) * RAD_TO_DEG;
  const umbraRadiusKm = EARTH_RADIUS_KM * (1 - position.distanceKm / sunDistanceKm);
  const penumbraRadiusKm = EARTH_RADIUS_KM
    + ((SUN_RADIUS_KM + EARTH_RADIUS_KM) * position.distanceKm) / sunDistanceKm;
  const umbraAngularRadius = Math.asin(umbraRadiusKm / position.distanceKm) * RAD_TO_DEG;
  const penumbraAngularRadius = Math.asin(penumbraRadiusKm / position.distanceKm) * RAD_TO_DEG;

  let eclipse: MoonSunGeometry['eclipse'] = '无食几何';
  const newMoonDistance = Math.abs(signedAngle(position.longitudeDeg - sunLongitudeDeg));
  const fullMoonDistance = Math.abs(signedAngle(position.longitudeDeg - sunLongitudeDeg - 180));
  if (newMoonDistance < 8 && angularSeparationDeg < earthParallaxDeg + moonAngularRadius + sunAngularRadius) {
    eclipse = angularSeparationDeg < earthParallaxDeg + Math.abs(moonAngularRadius - sunAngularRadius)
      ? '日食几何 · 中心'
      : '日食几何 · 偏食';
  } else if (fullMoonDistance < 8 && antiSolarSeparationDeg < penumbraAngularRadius + moonAngularRadius) {
    eclipse = antiSolarSeparationDeg + moonAngularRadius < umbraAngularRadius
      ? '月食几何 · 全食'
      : antiSolarSeparationDeg < umbraAngularRadius + moonAngularRadius
        ? '月食几何 · 偏食'
        : '月食几何 · 半影';
  }

  return {
    position,
    sunLongitudeDeg,
    elongationDeg,
    illuminationFraction: (1 - Math.cos(elongationRad)) / 2,
    phaseAgeDays: normalizeDeg(elongationDeg) / 360 * SYNODIC_MONTH_DAYS,
    phaseName: moonPhaseName(elongationDeg),
    angularSeparationDeg,
    eclipse,
  };
}

/** 从给定历元之后寻找下一次指定月相；目标为月球相对太阳的黄经差。 */
export function findMoonPhase(startJd: number, targetElongationDeg: number): number {
  const step = 0.25;
  const signedTargetDelta = (jd: number) => signedAngle(
    moonEclipticPosition(jd).longitudeDeg - apparentSolarLongitudeDeg(jd) - targetElongationDeg,
  );
  let low = startJd + 0.001;
  let lowDelta = signedTargetDelta(low);
  for (let high = low + step; high <= startJd + 35; high += step) {
    const highDelta = signedTargetDelta(high);
    if (lowDelta < 0 && highDelta >= 0) {
      for (let i = 0; i < 42; i++) {
        const mid = (low + high) / 2;
        if (signedTargetDelta(mid) < 0) low = mid;
        else high = mid;
      }
      return (low + high) / 2;
    }
    low = high;
    lowDelta = highDelta;
  }
  throw new Error('无法在 35 天内找到指定月相');
}

export function moonOffsetEclipticAU(jd: number): [number, number, number] {
  const { longitudeDeg, latitudeDeg, distanceKm } = moonEclipticPosition(jd);
  const lon = longitudeDeg * DEG_TO_RAD;
  const lat = latitudeDeg * DEG_TO_RAD;
  const distanceAU = distanceKm / AU_KM;
  return [
    distanceAU * Math.cos(lat) * Math.cos(lon),
    distanceAU * Math.cos(lat) * Math.sin(lon),
    distanceAU * Math.sin(lat),
  ];
}

export function moonNodeLongitudeDeg(jd: number): number {
  const T = (jd - 2451545) / 36525;
  const L = normalizeDeg(218.3164477 + 481267.88123421 * T);
  const F = normalizeDeg(93.272095 + 483202.0175233 * T);
  return normalizeDeg(L - F);
}

export function moonOrbitUnitVector(jd: number, trueAnomalyDeg: number): [number, number, number] {
  const node = moonNodeLongitudeDeg(jd) * DEG_TO_RAD;
  const inclination = 5.145 * DEG_TO_RAD;
  const u = trueAnomalyDeg * DEG_TO_RAD;
  const n: [number, number, number] = [Math.cos(node), Math.sin(node), 0];
  const p: [number, number, number] = [
    -Math.sin(node) * Math.cos(inclination),
    Math.cos(node) * Math.cos(inclination),
    Math.sin(inclination),
  ];
  return [
    n[0] * Math.cos(u) + p[0] * Math.sin(u),
    n[1] * Math.cos(u) + p[1] * Math.sin(u),
    n[2] * Math.cos(u) + p[2] * Math.sin(u),
  ];
}
