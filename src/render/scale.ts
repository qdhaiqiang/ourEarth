/**
 * 尺度映射与视口裁剪面。
 *
 * 真实比例下海王星在内水星旁看不见，因此径向距离做幂律压缩；
 * 但轨道相位、相对顺序、共振位置全部来自真实计算，不做「假位置」。
 * 每一档视图显式给出 near/far，供 HUD 与走查脚本核对（16 章 §8.1）。
 */

/** 压缩后的场景单位：1 单位 ≈ 内行星区间的可分辨尺度 */
export const AU_UNIT = 46;
const RADIAL_EXPONENT = 0.58;

export function auToUnits(au: number): number {
  return AU_UNIT * Math.pow(Math.max(au, 1e-6), RADIAL_EXPONENT);
}

/** 反向：用于读数标注，避免把压缩距离当成真实 AU */
export function unitsToAu(units: number): number {
  return Math.pow(units / AU_UNIT, 1 / RADIAL_EXPONENT);
}

/** 天体显示半径：以地球半径为 1 做幂律压缩，保证水星可见、太阳不吞掉内行星轨道 */
const SIZE_COEF: Record<'star' | 'planet' | 'dwarf' | 'moon' | 'small', [number, number, number]> = {
  // [指数, 系数, 下限]
  star: [0.35, 1.1, 0],
  planet: [0.4, 1.55, 0.62],
  dwarf: [0.4, 1.25, 0.5],
  moon: [0.4, 0.85, 0.34],
  small: [0.4, 0.9, 0.3],
};

export function displayRadius(radiusKm: number, kind: 'star' | 'planet' | 'dwarf' | 'moon' | 'small'): number {
  const [exp, coef, min] = SIZE_COEF[kind];
  return Math.max(min, coef * Math.pow(radiusKm / 6371, exp));
}

export type ViewKey = 'inner' | 'full' | 'transneptunian' | 'oort' | 'compare';

export interface ViewPreset {
  key: ViewKey;
  zh: string;
  /** 相机默认距离（场景单位） */
  distance: number;
  near: number;
  far: number;
  /** 该档位需要显示的天体类别 */
  layers: string[];
}

export const VIEWS: Record<ViewKey, ViewPreset> = {
  inner: {
    key: 'inner', zh: '内行星', distance: 120, near: 0.05, far: 4000,
    layers: ['sun', 'planets', 'orbits', 'belts', 'stars'],
  },
  full: {
    key: 'full', zh: '全景', distance: 420, near: 0.2, far: 40000,
    layers: ['sun', 'planets', 'orbits', 'belts', 'kuiper', 'stars', 'galaxy'],
  },
  transneptunian: {
    key: 'transneptunian', zh: '海王星外', distance: 900, near: 0.6, far: 90000,
    layers: ['sun', 'planets', 'orbits', 'kuiper', 'stars', 'galaxy'],
  },
  oort: {
    key: 'oort', zh: '奥尔特云', distance: 3200, near: 2, far: 400000,
    layers: ['oort', 'stars', 'galaxy'],
  },
  compare: {
    key: 'compare', zh: '大小对比', distance: 92, near: 0.1, far: 12000,
    layers: ['sun', 'planets', 'labels', 'stars'],
  },
};

export const DEFAULT_VIEW: ViewKey = 'full';

/** 距离 -> 该距离下应有的裁剪面，缩放时同步收紧，避免远处粒子穿帮 */
/** 内嵌面板未展开时 innerWidth/innerHeight 会读到 0，按常见桌面尺寸兜底，避免 aspect=NaN 与 0×0 画布 */
export function viewportSize(): { width: number; height: number } {
  return { width: window.innerWidth || 1280, height: window.innerHeight || 720 };
}

export function clipForDistance(distance: number): { near: number; far: number } {
  return {
    near: Math.max(0.02, distance * 0.0012),
    far: Math.max(4000, distance * 90),
  };
}
