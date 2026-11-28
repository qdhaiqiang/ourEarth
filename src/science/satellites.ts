/**
 * 人造地球卫星轨道力学（M1 二体开普勒圆轨道模型）。
 *
 * 本模块无 DOM、无 three 依赖，可直接迁入 Web Worker。
 * 常量采用 WGS84 / IAU 公开标准值：
 * - 地球引力常数 μ = 398600.4418 km³/s²
 * - 地球平均半径 R_E = 6371.0 km
 * - 地球恒星日 T_sidereal = 86164.0905 s（23h 56m 4.09s）
 */

import { DEG_TO_RAD, RAD_TO_DEG } from './time.js';
import { assertScienceRange } from './models.js';

export const EARTH_MU_KM3_S2 = 398600.4418;
export const EARTH_MEAN_RADIUS_KM = 6371.0;
export const SIDEREAL_DAY_SECONDS = 86164.0905;
export const GEO_ALTITUDE_KM = 35786;

export type OrbitRegime = 'LEO 低地球轨道' | 'MEO 中地球轨道' | 'GEO 地球同步轨道' | 'HEO 高轨道';

export interface SatellitePreset {
  id: string;
  name: string;
  tag: string;
  altitudeKm: number;
  inclinationDeg: number;
  count: number;
  planes: number;
  interSatelliteLinks: boolean;
  note: string;
}

export interface SatelliteOrbitMetrics {
  altitudeKm: number;
  inclinationDeg: number;
  orbitalRadiusKm: number;
  velocityKmS: number;
  periodSeconds: number;
  periodMinutes: number;
  revolutionsPerDay: number;
  footprintHalfAngleDeg: number;
  footprintRadiusKm: number;
  horizonDistanceKm: number;
  maxLatitudeDeg: number;
  regime: OrbitRegime;
  isGeosynchronous: boolean;
}

export const SATELLITE_PRESETS: readonly SatellitePreset[] = [
  {
    id: 'tiangong',
    name: '中国空间站（天宫）',
    tag: 'LEO · 载人',
    altitudeKm: 400,
    inclinationDeg: 41.5,
    count: 1,
    planes: 1,
    interSatelliteLinks: false,
    note: '近圆低轨约 400 km、倾角 41.5°，每 92.6 分钟绕地一圈，覆盖中低纬地区。',
  },
  {
    id: 'iss',
    name: '国际空间站（ISS）',
    tag: 'LEO · 载人',
    altitudeKm: 420,
    inclinationDeg: 51.6,
    count: 1,
    planes: 1,
    interSatelliteLinks: false,
    note: '高度约 420 km、倾角 51.6°，高倾角可覆盖欧洲、北美与亚洲大部分人口区。',
  },
  {
    id: 'starlink',
    name: 'Starlink 壳层示意',
    tag: 'LEO · 巨型星座',
    altitudeKm: 550,
    inclinationDeg: 53.0,
    count: 144,
    planes: 12,
    interSatelliteLinks: true,
    note: '典型 550 km / 53° 低轨通信壳层；多轨道面 + 星间激光链路实现低时延连续接力（示意数量）。',
  },
  {
    id: 'beidou',
    name: '北斗 / GPS 导航壳层',
    tag: 'MEO · 导航',
    altitudeKm: 21500,
    inclinationDeg: 55.0,
    count: 24,
    planes: 3,
    interSatelliteLinks: true,
    note: '中地球轨道约 21,500 km、周期近 12.9 小时，三轨道面协同保证全球随时多星可见。',
  },
  {
    id: 'fengyun-geo',
    name: '气象地球同步卫星',
    tag: 'GEO · 凝视观测',
    altitudeKm: 35786,
    inclinationDeg: 0.2,
    count: 3,
    planes: 1,
    interSatelliteLinks: false,
    note: '高度约 35,786 km、周期等于 23h 56m 4s 恒星日，相对赤道上空近乎静止，适合气象连续监测。',
  },
  {
    id: 'sso',
    name: '太阳同步极地遥感',
    tag: 'SSO · 全球扫描',
    altitudeKm: 705,
    inclinationDeg: 98.2,
    count: 4,
    planes: 2,
    interSatelliteLinks: false,
    note: '约 705 km 逆行近极轨（98.2°），可扫描包含南北极在内的全球地表，每次过境光照角接近。',
  },
];

export function evaluateSatelliteOrbit(altitudeKm: number, inclinationDeg: number): SatelliteOrbitMetrics {
  assertScienceRange('satellite.kepler', 2451545);
  if (!Number.isFinite(altitudeKm) || altitudeKm < 160 || altitudeKm > 50000) {
    throw new Error(`轨道高度超出有效范围（160–50000 km）：${altitudeKm}`);
  }
  if (!Number.isFinite(inclinationDeg) || inclinationDeg < 0 || inclinationDeg > 180) {
    throw new Error(`轨道倾角超出有效范围（0–180°）：${inclinationDeg}`);
  }

  const orbitalRadiusKm = EARTH_MEAN_RADIUS_KM + altitudeKm;
  const velocityKmS = Math.sqrt(EARTH_MU_KM3_S2 / orbitalRadiusKm);
  const periodSeconds = 2 * Math.PI * Math.sqrt((orbitalRadiusKm ** 3) / EARTH_MU_KM3_S2);
  const periodMinutes = periodSeconds / 60;
  const revolutionsPerDay = SIDEREAL_DAY_SECONDS / periodSeconds;
  const halfAngleRad = Math.acos(Math.min(1, EARTH_MEAN_RADIUS_KM / orbitalRadiusKm));
  const footprintHalfAngleDeg = halfAngleRad * RAD_TO_DEG;
  const footprintRadiusKm = EARTH_MEAN_RADIUS_KM * halfAngleRad;
  const horizonDistanceKm = Math.sqrt(Math.max(0, orbitalRadiusKm ** 2 - EARTH_MEAN_RADIUS_KM ** 2));
  const maxLatitudeDeg = inclinationDeg <= 90 ? inclinationDeg : 180 - inclinationDeg;
  const isGeosynchronous = Math.abs(periodSeconds - SIDEREAL_DAY_SECONDS) / SIDEREAL_DAY_SECONDS < 0.03;

  let regime: OrbitRegime = 'LEO 低地球轨道';
  if (isGeosynchronous) regime = 'GEO 地球同步轨道';
  else if (altitudeKm > 36500) regime = 'HEO 高轨道';
  else if (altitudeKm >= 2000) regime = 'MEO 中地球轨道';

  return {
    altitudeKm,
    inclinationDeg,
    orbitalRadiusKm,
    velocityKmS,
    periodSeconds,
    periodMinutes,
    revolutionsPerDay,
    footprintHalfAngleDeg,
    footprintRadiusKm,
    horizonDistanceKm,
    maxLatitudeDeg,
    regime,
    isGeosynchronous,
  };
}

/**
 * 与 earthFrame.ts 保持一致的地心赤道坐标系（+Y 为北极，lon=0 在 -X，lon=90°E 在 +Z）。
 * 返回半径为 radius 的三维坐标 [x, y, z]。
 */
export function satellitePositionEquatorial(
  radius: number,
  inclinationDeg: number,
  raanDeg: number,
  argLatDeg: number,
): [number, number, number] {
  const inc = inclinationDeg * DEG_TO_RAD;
  const raan = raanDeg * DEG_TO_RAD;
  const u = argLatDeg * DEG_TO_RAD;
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const co = Math.cos(raan);
  const so = Math.sin(raan);

  // N = (-cosΩ, 0, sinΩ), P = (sinΩ·cosi, sini, cosΩ·cosi)
  return [
    radius * (-co * cu + so * ci * su),
    radius * (si * su),
    radius * (so * cu + co * ci * su),
  ];
}

/** 格式化轨道周期为可读中文 */
export function formatOrbitPeriod(periodSeconds: number): string {
  if (periodSeconds < 7200) return `${(periodSeconds / 60).toFixed(1)} 分钟`;
  const totalMinutes = Math.round(periodSeconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h} 小时 ${String(m).padStart(2, '0')} 分`;
}
