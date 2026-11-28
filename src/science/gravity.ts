/**
 * 天体表面重力与自由落体物理模型（M1 匀强近地表无空气阻力近似）。
 * 表面重力加速度 g 与逃逸速度取 NASA Planetary Fact Sheets 公开值。
 */

export const EARTH_STANDARD_G = 9.80665;

export interface BodyGravitySpec {
  bodyId: string;
  zh: string;
  /** 表面（或 1 bar 云顶）重力加速度 m/s² */
  gravityMS2: number;
  /** 表面逃逸速度 km/s */
  escapeVelocityKmS: number;
  /** 参考说明（气巨星为 1 bar 气压面） */
  surfaceNote: string;
}

export const BODY_GRAVITY: Record<string, BodyGravitySpec> = {
  sun: { bodyId: 'sun', zh: '太阳', gravityMS2: 274.0, escapeVelocityKmS: 617.7, surfaceNote: '光球层表面重力' },
  mercury: { bodyId: 'mercury', zh: '水星', gravityMS2: 3.70, escapeVelocityKmS: 4.25, surfaceNote: '岩石地表重力' },
  venus: { bodyId: 'venus', zh: '金星', gravityMS2: 8.87, escapeVelocityKmS: 10.36, surfaceNote: '地表重力（约 0.90g）' },
  earth: { bodyId: 'earth', zh: '地球', gravityMS2: 9.80665, escapeVelocityKmS: 11.186, surfaceNote: '标准海平面重力（1.00g）' },
  moon: { bodyId: 'moon', zh: '月球', gravityMS2: 1.62, escapeVelocityKmS: 2.38, surfaceNote: '月面重力（约地球 1/6）' },
  mars: { bodyId: 'mars', zh: '火星', gravityMS2: 3.721, escapeVelocityKmS: 5.027, surfaceNote: '火面重力（约 0.38g）' },
  jupiter: { bodyId: 'jupiter', zh: '木星', gravityMS2: 24.79, escapeVelocityKmS: 59.5, surfaceNote: '1 bar 云顶重力（约 2.53g）' },
  saturn: { bodyId: 'saturn', zh: '土星', gravityMS2: 10.44, escapeVelocityKmS: 35.5, surfaceNote: '1 bar 云顶重力（约 1.06g）' },
  uranus: { bodyId: 'uranus', zh: '天王星', gravityMS2: 8.69, escapeVelocityKmS: 21.3, surfaceNote: '1 bar 云顶重力（约 0.89g）' },
  neptune: { bodyId: 'neptune', zh: '海王星', gravityMS2: 11.15, escapeVelocityKmS: 23.5, surfaceNote: '1 bar 云顶重力（约 1.14g）' },
  pluto: { bodyId: 'pluto', zh: '冥王星', gravityMS2: 0.62, escapeVelocityKmS: 1.212, surfaceNote: '冰岩地表重力（约 0.06g）' },
  ceres: { bodyId: 'ceres', zh: '谷神星', gravityMS2: 0.28, escapeVelocityKmS: 0.51, surfaceNote: '主带矮行星地表重力' },
};

export interface FreeFallResult {
  heightMeters: number;
  gravityMS2: number;
  relativeG: number;
  fallTimeSec: number;
  impactSpeedMS: number;
  weightOf60KgN: number;
  apparentKgOf60Kg: number;
}

/** 计算给定高度（m）与重力加速度（m/s²）的真空自由落体耗时、落地速度与 60 kg 宇航员等效体重 */
export function evaluateFreeFall(heightMeters: number, gravityMS2: number): FreeFallResult {
  const h = Math.max(0.1, heightMeters);
  const g = Math.max(0.01, gravityMS2);
  const fallTimeSec = Math.sqrt((2 * h) / g);
  const impactSpeedMS = Math.sqrt(2 * g * h);
  const relativeG = g / EARTH_STANDARD_G;
  return {
    heightMeters: h,
    gravityMS2: g,
    relativeG,
    fallTimeSec,
    impactSpeedMS,
    weightOf60KgN: 60 * g,
    apparentKgOf60Kg: 60 * relativeG,
  };
}
