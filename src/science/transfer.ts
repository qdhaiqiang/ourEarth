/**
 * 地火霍曼转移轨道（Hohmann Transfer）与真实发射窗口计算（M1 共面圆轨道 + Standish 实算相位角）。
 * 纯数学模块，供 3D 地火发射模拟器与 check-science 黄金回归测试共用。
 */

import { STANDISH } from '../data/bodies.js';
import { ellipseToEcliptic, heliocentricLongitudeAU, standishElements } from './orbits.js';

export const MU_SUN_KM3_S2 = 1.32712440018e11;
export const AU_KM = 149597870.7;
export const EARTH_ORBIT_AU = 1.0;
export const MARS_ORBIT_AU = 1.523679;
export const MARS_PERIOD_DAYS = 686.98;

export interface HohmannTransferMetrics {
  semiMajorAxisAu: number;
  transferDays: number;
  idealPhaseAngleDeg: number;
  deltaV1KmS: number;
  deltaV2KmS: number;
  totalDeltaVKmS: number;
}

/**
 * 计算两共面圆轨道间的理想霍曼转移参数（默认地球 1.0 AU → 火星 1.523679 AU）。
 */
export function hohmannTransferMetrics(
  r1Au = EARTH_ORBIT_AU,
  r2Au = MARS_ORBIT_AU,
): HohmannTransferMetrics {
  const r1 = r1Au * AU_KM;
  const r2 = r2Au * AU_KM;
  const aKm = 0.5 * (r1 + r2);
  const semiMajorAxisAu = 0.5 * (r1Au + r2Au);

  const v1Circ = Math.sqrt(MU_SUN_KM3_S2 / r1);
  const v2Circ = Math.sqrt(MU_SUN_KM3_S2 / r2);
  const vTransPeri = Math.sqrt(MU_SUN_KM3_S2 * (2 / r1 - 1 / aKm));
  const vTransApo = Math.sqrt(MU_SUN_KM3_S2 * (2 / r2 - 1 / aKm));

  const deltaV1KmS = Math.abs(vTransPeri - v1Circ);
  const deltaV2KmS = Math.abs(v2Circ - vTransApo);
  const transferSec = Math.PI * Math.sqrt((aKm * aKm * aKm) / MU_SUN_KM3_S2);
  const transferDays = transferSec / 86400;

  // 火星在探测器飞行期间公转的角度 → 发射时火星应领先地球的理想相位角（约 44.3°）
  const marsTravelDeg = (transferDays / MARS_PERIOD_DAYS) * 360;
  const idealPhaseAngleDeg = 180 - marsTravelDeg;

  return {
    semiMajorAxisAu,
    transferDays,
    idealPhaseAngleDeg,
    deltaV1KmS,
    deltaV2KmS,
    totalDeltaVKmS: deltaV1KmS + deltaV2KmS,
  };
}

/** 当前历元火星领先地球的黄经相位角（-180° ~ +180°） */
export function earthMarsPhaseAngleDeg(jd: number): number {
  const ePos: [number, number, number] = [0, 0, 0];
  const mPos: [number, number, number] = [0, 0, 0];
  ellipseToEcliptic(standishElements(STANDISH.Earth, jd), ePos);
  ellipseToEcliptic(standishElements(STANDISH.Mars, jd), mPos);
  const lonE = heliocentricLongitudeAU(ePos[0], ePos[1]);
  const lonM = heliocentricLongitudeAU(mPos[0], mPos[1]);
  return ((lonM - lonE + 540) % 360) - 180;
}

/** 从 startJd 起向后搜索下一次地火理想发射窗口（相位角 ≈ 44.3°） */
export function findNextMarsWindow(startJd: number): number {
  const target = hohmannTransferMetrics().idealPhaseAngleDeg;
  const diff = (jd: number) => ((earthMarsPhaseAngleDeg(jd) - target + 540) % 360) - 180;
  let prevJd = startJd;
  let prevD = diff(prevJd);
  for (let step = 4; step <= 900; step += 4) {
    const curJd = startJd + step;
    const curD = diff(curJd);
    // 地球追赶火星时相位角递减，过零点满足 prevD >= 0 && curD <= 0
    if (prevD >= 0 && curD <= 0 && Math.abs(prevD - curD) < 120) {
      let lo = prevJd;
      let hi = curJd;
      for (let i = 0; i < 28; i++) {
        const mid = (lo + hi) * 0.5;
        if (diff(mid) > 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    }
    prevJd = curJd;
    prevD = curD;
  }
  return startJd;
}
