/**
 * 宇宙尺度阶梯、光行时与哈勃定律示意计算（M0/M1）。
 *
 * 本模块无 DOM、无 three 依赖，可直接迁入 Web Worker。
 * - 哈勃常数采用代表性平坦 ΛCDM 近似值 H0 = 67.4 km/s/Mpc（Planck 2018 公开口径）；
 * - 明确排除引力束缚系统（太阳系、银河系、本星系群内部不参与宇宙学膨胀）；
 * - 低红移线性哈勃关系 v = H0·d 仅作尺度与膨胀概念示意，不作为精密宇宙学距离模数计算。
 */

export const KM_PER_LY = 9.4607304725808e12;
export const AU_KM = 149597870.7;
export const LY_PER_AU = AU_KM / KM_PER_LY;
export const LY_PER_MPC = 3.261563777e6;
export const SPEED_OF_LIGHT_KM_S = 299792.458;
export const HUBBLE_H0_KM_S_MPC = 67.4;

export type CosmicStopId =
  | 'earth-moon'
  | 'solar-system'
  | 'solar-neighborhood'
  | 'milky-way'
  | 'local-group'
  | 'observable-universe';

export interface CosmicStop {
  id: CosmicStopId;
  index: number;
  name: string;
  en: string;
  /** 本层级典型跨度（光年） */
  spanLy: number;
  /** 对数尺度位置 log10(spanLy) */
  log10Ly: number;
  spanLabel: string;
  gravitationallyBound: boolean;
  scaleBreakpoint: string;
  summary: string;
  modelNote: string;
}

export interface NearbyStar {
  name: string;
  en: string;
  distanceLy: number;
  /** 近似银道/赤道方向单位向量（用于三维空间排布示意） */
  dir: readonly [number, number, number];
  color: string;
}

export interface LocalGroupGalaxy {
  name: string;
  en: string;
  distanceMly: number;
  radiusMly: number;
  pos: readonly [number, number, number];
  color: string;
}

export interface HubbleEstimate {
  distanceMly: number;
  distanceMpc: number;
  velocityKmS: number;
  redshiftApprox: number;
  gravitationallyBound: boolean;
  note: string;
}

export const COSMIC_STOPS: readonly CosmicStop[] = [
  {
    id: 'earth-moon',
    index: 0,
    name: '地月系',
    en: 'EARTH–MOON',
    spanLy: 384400 / KM_PER_LY,
    log10Ly: Math.log10(384400 / KM_PER_LY),
    spanLabel: '38.4 万 km',
    gravitationallyBound: true,
    scaleBreakpoint: '行星–卫星引力系统',
    summary: '地球与月球平均相距约 384,400 公里，光走完这段距离仅需 1.28 秒。',
    modelNote: 'M1 距离基准；天体视觉半径放大以便辨识。',
  },
  {
    id: 'solar-system',
    index: 1,
    name: '太阳系',
    en: 'SOLAR SYSTEM',
    spanLy: 80 * LY_PER_AU,
    log10Ly: Math.log10(80 * LY_PER_AU),
    spanLabel: '约 80 AU（含柯伊伯带）',
    gravitationallyBound: true,
    scaleBreakpoint: '跨越 3 万倍：恒星主导引力区',
    summary: '从太阳到海王星约 30 AU，到柯伊伯带外缘约 50 AU；阳光到达海王星需要超过 4 小时。',
    modelNote: 'M1 行星轨道尺度；外围奥尔特云仍远在数万 AU 之外。',
  },
  {
    id: 'solar-neighborhood',
    index: 2,
    name: '太阳邻域',
    en: 'SOLAR NEIGHBORHOOD',
    spanLy: 100,
    log10Ly: 2,
    spanLabel: '直径 100 光年',
    gravitationallyBound: true,
    scaleBreakpoint: '跨越 10 万倍：恒星间虚空',
    summary: '离太阳最近的恒星比邻星在 4.24 光年外；百光年球壳内分布着天狼星、织女星、大角星等邻近亮星。',
    modelNote: 'M1 邻近亮星距离取自公开视差星表，星体点尺寸为可读性示意。',
  },
  {
    id: 'milky-way',
    index: 3,
    name: '银河系',
    en: 'MILKY WAY',
    spanLy: 1.05e5,
    log10Ly: Math.log10(1.05e5),
    spanLabel: '直径约 10.5 万光年',
    gravitationallyBound: true,
    scaleBreakpoint: '跨越 1,000 倍：棒旋星系盘',
    summary: '约 1,000 亿至 4,000 亿颗恒星构成棒旋盘；太阳位于猎户臂内侧，距银心约 2.6 万光年。',
    modelNote: 'M0 旋臂结构点云示意，不代表全银河恒星普查或完整动力学模拟。',
  },
  {
    id: 'local-group',
    index: 4,
    name: '本星系群',
    en: 'LOCAL GROUP',
    spanLy: 1.0e7,
    log10Ly: 7,
    spanLabel: '跨度约 1,000 万光年',
    gravitationallyBound: true,
    scaleBreakpoint: '跨越 100 倍：星系群引力边界',
    summary: '由银河系与仙女座星系（M31，约 254 万光年外）主导的引力束缚星系群，内部不参与哈勃退行。',
    modelNote: 'M0/M1 星系相对距离示意；M31 与银河系受引力吸引正在互相靠近。',
  },
  {
    id: 'observable-universe',
    index: 5,
    name: '可观测宇宙',
    en: 'OBSERVABLE UNIVERSE',
    spanLy: 9.3e10,
    log10Ly: Math.log10(9.3e10),
    spanLabel: '直径约 930 亿光年',
    gravitationallyBound: false,
    scaleBreakpoint: '跨越 9,300 倍：宇宙网与哈勃流',
    summary: '亿光年以上呈现由纤维、节点与空洞编织的宇宙网；在大尺度上空间膨胀带来红移与哈勃退行。',
    modelNote: 'M0 固定宇宙网结构示意 + M1 线性哈勃定律；快照不是“同一此刻”的实时切片。',
  },
];

export const NEARBY_STARS: readonly NearbyStar[] = [
  { name: '比邻星', en: 'Proxima Centauri', distanceLy: 4.24, dir: [0.42, -0.62, 0.66], color: '#ff9d78' },
  { name: '天狼星', en: 'Sirius', distanceLy: 8.6, dir: [-0.34, -0.28, -0.89], color: '#cfe4ff' },
  { name: '南河三', en: 'Procyon', distanceLy: 11.46, dir: [-0.52, 0.1, -0.84], color: '#fff3d6' },
  { name: '牛郎星', en: 'Altair', distanceLy: 16.73, dir: [0.76, 0.16, 0.63], color: '#e5efff' },
  { name: '织女星', en: 'Vega', distanceLy: 25.04, dir: [0.54, 0.62, 0.56], color: '#cfe0ff' },
  { name: '北落师门', en: 'Fomalhaut', distanceLy: 25.13, dir: [0.46, -0.49, -0.74], color: '#dceaff' },
  { name: '大角星', en: 'Arcturus', distanceLy: 36.7, dir: [0.22, 0.34, 0.91], color: '#ffbe7d' },
  { name: '五车二', en: 'Capella', distanceLy: 42.9, dir: [-0.78, 0.58, -0.22], color: '#ffe5a3' },
];

export const LOCAL_GROUP_GALAXIES: readonly LocalGroupGalaxy[] = [
  { name: '银河系', en: 'Milky Way', distanceMly: 0, radiusMly: 0.052, pos: [0, 0, 0], color: '#f2b33d' },
  { name: '大麦哲伦云', en: 'LMC', distanceMly: 0.163, radiusMly: 0.014, pos: [-0.24, -0.18, 0.12], color: '#9ecbff' },
  { name: '小麦哲伦云', en: 'SMC', distanceMly: 0.2, radiusMly: 0.009, pos: [-0.18, -0.26, 0.22], color: '#9ecbff' },
  { name: '仙女座星系 (M31)', en: 'Andromeda', distanceMly: 2.54, radiusMly: 0.11, pos: [2.1, 0.72, -1.2], color: '#b7d4ff' },
  { name: '三角座星系 (M33)', en: 'Triangulum', distanceMly: 2.73, radiusMly: 0.03, pos: [2.45, 0.25, -1.35], color: '#8ad4d4' },
  { name: 'NGC 6822', en: 'Barnard Galaxy', distanceMly: 1.63, radiusMly: 0.007, pos: [-1.15, -0.45, 1.08], color: '#a5b7d4' },
];

export function hubbleRecession(distanceMly: number, gravitationallyBound: boolean): HubbleEstimate {
  if (!Number.isFinite(distanceMly) || distanceMly < 0) {
    throw new Error(`无效星系距离（Mly）：${distanceMly}`);
  }
  const distanceMpc = distanceMly / (LY_PER_MPC / 1e6);
  if (gravitationallyBound || distanceMly < 10) {
    return {
      distanceMly,
      distanceMpc,
      velocityKmS: 0,
      redshiftApprox: 0,
      gravitationallyBound: true,
      note: '引力束缚系统（本星系群及更小尺度）内部不发生宇宙学哈勃膨胀。',
    };
  }
  const velocityKmS = HUBBLE_H0_KM_S_MPC * distanceMpc;
  return {
    distanceMly,
    distanceMpc,
    velocityKmS,
    redshiftApprox: velocityKmS / SPEED_OF_LIGHT_KM_S,
    gravitationallyBound: false,
    note: `按固定 H₀ = ${HUBBLE_H0_KM_S_MPC} km/s/Mpc 的低红移线性哈勃关系示意。`,
  };
}

export function formatLightTime(distanceLy: number): string {
  if (distanceLy < 1 / 365.25) {
    const seconds = distanceLy * 365.25 * 86400;
    if (seconds < 120) return `${seconds.toFixed(2)} 秒`;
    if (seconds < 7200) return `${(seconds / 60).toFixed(1)} 分钟`;
    return `${(seconds / 3600).toFixed(2)} 小时`;
  }
  if (distanceLy < 1e4) return `${distanceLy.toFixed(distanceLy < 100 ? 1 : 0)} 年`;
  if (distanceLy < 1e8) return `${(distanceLy / 1e4).toFixed(1)} 万年`;
  return `${(distanceLy / 1e8).toFixed(1)} 亿年`;
}

export function formatSpanFromLog(log10Ly: number): string {
  const ly = Math.pow(10, log10Ly);
  if (ly < 1e-4) return `${(ly * KM_PER_LY / 1e4).toFixed(1)} 万 km`;
  if (ly < 0.05) return `${(ly / LY_PER_AU).toFixed(1)} AU`;
  if (ly < 1e4) return `${ly.toFixed(ly < 100 ? 1 : 0)} 光年`;
  if (ly < 1e8) return `${(ly / 1e4).toFixed(1)} 万光年`;
  return `${(ly / 1e8).toFixed(1)} 亿光年`;
}
