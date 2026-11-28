/**
 * 地球球面大圆测距与航线几何（M1 球面近似，WGS84 平均半径 6,371.0088 km）。
 * 纯数学模块，零渲染依赖，供 /lab/earth 与 check-science 黄金回归共用。
 */

import { DEG_TO_RAD, RAD_TO_DEG } from './time.js';

export const EARTH_MEAN_RADIUS_KM = 6371.0088;
const CRUISE_SPEED_KMH = 880;
const CRUISE_OVERHEAD_H = 0.45;

export interface GreatCircleMetrics {
  distanceKm: number;
  centralAngleDeg: number;
  initialBearingDeg: number;
  compassDirection: string;
  flightHours: number;
  timezoneDeltaHours: number;
}

const COMPASS_8 = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;

export function bearingToCompass(bearingDeg: number): string {
  const norm = ((bearingDeg % 360) + 360) % 360;
  return COMPASS_8[Math.round(norm / 45) % 8]!;
}

/**
 * Haversine 球面大圆距离、初始航向角、理论直飞耗时与标准太阳时区差。
 */
export function greatCircleRoute(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): GreatCircleMetrics {
  const phi1 = lat1Deg * DEG_TO_RAD;
  const phi2 = lat2Deg * DEG_TO_RAD;
  const dPhi = (lat2Deg - lat1Deg) * DEG_TO_RAD;
  const dLam = (lon2Deg - lon1Deg) * DEG_TO_RAD;

  const sinDPhi = Math.sin(dPhi * 0.5);
  const sinDLam = Math.sin(dLam * 0.5);
  const a = sinDPhi * sinDPhi + Math.cos(phi1) * Math.cos(phi2) * sinDLam * sinDLam;
  const centralAngleRad = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  const distanceKm = EARTH_MEAN_RADIUS_KM * centralAngleRad;

  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  const initialBearingDeg = ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;

  const flightHours = distanceKm < 1 ? 0 : distanceKm / CRUISE_SPEED_KMH + CRUISE_OVERHEAD_H;
  const tz1 = Math.round(lon1Deg / 15);
  const tz2 = Math.round(lon2Deg / 15);
  const timezoneDeltaHours = tz2 - tz1;

  return {
    distanceKm,
    centralAngleDeg: centralAngleRad * RAD_TO_DEG,
    initialBearingDeg,
    compassDirection: bearingToCompass(initialBearingDeg),
    flightHours,
    timezoneDeltaHours,
  };
}

/**
 * 球面线性插值（SLERP）生成大圆航线采样点：[latDeg, lonDeg, elevationFrac][]。
 * elevationFrac 在中点拱起，供 3D 地球仪绘制悬浮航线弧。
 */
export function sampleGreatCirclePoints(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
  segments = 64,
): Array<[number, number, number]> {
  const p1 = lat1Deg * DEG_TO_RAD;
  const l1 = lon1Deg * DEG_TO_RAD;
  const p2 = lat2Deg * DEG_TO_RAD;
  const l2 = lon2Deg * DEG_TO_RAD;

  const ax = Math.cos(p1) * Math.cos(l1);
  const ay = Math.sin(p1);
  const az = Math.cos(p1) * Math.sin(l1);

  const bx = Math.cos(p2) * Math.cos(l2);
  const by = Math.sin(p2);
  const bz = Math.cos(p2) * Math.sin(l2);

  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const maxLift = Math.min(0.22, 0.03 + (omega / Math.PI) * 0.18);

  const out: Array<[number, number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let vx: number;
    let vy: number;
    let vz: number;
    if (sinOmega < 1e-5) {
      vx = ax * (1 - t) + bx * t;
      vy = ay * (1 - t) + by * t;
      vz = az * (1 - t) + bz * t;
    } else {
      const s0 = Math.sin((1 - t) * omega) / sinOmega;
      const s1 = Math.sin(t * omega) / sinOmega;
      vx = ax * s0 + bx * s1;
      vy = ay * s0 + by * s1;
      vz = az * s0 + bz * s1;
    }
    const len = Math.hypot(vx, vy, vz) || 1;
    const lat = Math.asin(Math.max(-1, Math.min(1, vy / len))) * RAD_TO_DEG;
    const lon = Math.atan2(vz / len, vx / len) * RAD_TO_DEG;
    const lift = Math.sin(t * Math.PI) * maxLift;
    out.push([lat, lon, lift]);
  }
  return out;
}
