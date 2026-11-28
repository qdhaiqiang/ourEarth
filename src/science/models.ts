export type ModelLevel = 'M0' | 'M1' | 'M2';

export interface ScienceModel {
  id: string;
  op: string;
  version: string;
  level: ModelLevel;
  validFromJd: number;
  validToJd: number;
  sourceIds: string[];
  implementation: string;
  limitations: string;
}

export const SCIENCE_MODELS = [
  {
    id: 'time.utc-jd', op: 'time.jd', version: '1.0.0', level: 'M1',
    validFromJd: 2415021.5, validToJd: 2469807.5, sourceIds: [], implementation: 'src/science/time.ts',
    limitations: 'UTC 直接作为均匀时间轴，不处理闰秒、TT 与 UTC 的细微差别。',
  },
  {
    id: 'orbit.kepler', op: 'orbit.sample', version: '1.0.0', level: 'M1',
    validFromJd: 2415021.5, validToJd: 2469807.5, sourceIds: [], implementation: 'src/science/orbits.ts',
    limitations: '二体圆锥曲线；不包含摄动、相对论修正和行星引力积分。',
  },
  {
    id: 'ephemeris.standish', op: 'ephemeris.positions', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.jpl-standish'], implementation: 'src/science/orbits.ts',
    limitations: 'Standish Table 1 近似根数，适用 1800–2050 AD；不是 JPL Horizons 参考星历。',
  },
  {
    id: 'solar.longitude', op: 'solar.longitude', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.jpl-standish'], implementation: 'src/science/solarGeometry.ts',
    limitations: '由地球近似日心位置反推太阳黄经；未做视差、光行时和章动修正。',
  },
  {
    id: 'daylight.at-location', op: 'daylight.at-location', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-earth-facts'], implementation: 'src/science/solarGeometry.ts',
    limitations: '几何太阳中心高度；不计大气折射、太阳视半径、地形和时区。',
  },
  {
    id: 'moon.position', op: 'moon.position', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-moon-facts'], implementation: 'src/science/lunar.ts',
    limitations: 'Meeus 截断级数；用于连续演示月相与轨道几何，不用于观测预报。',
  },
  {
    id: 'moon.phase', op: 'moon.phase', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-moon-facts'], implementation: 'src/science/lunar.ts',
    limitations: '月龄按固定朔望月换算，只作连续读数；亮面比例由日月月几何计算。',
  },
  {
    id: 'events.solar-term', op: 'events.search', version: '1.0.0', level: 'M1',
    validFromJd: 2415021.5, validToJd: 2469807.5, sourceIds: ['src.jpl-standish'], implementation: 'src/science/solarGeometry.ts',
    limitations: '在简化太阳黄经上二分求解；与精密节气时刻可相差数小时。',
  },
  {
    id: 'events.moon-phase', op: 'events.search', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-moon-facts'], implementation: 'src/science/lunar.ts',
    limitations: '在简化月相黄经差上二分求解；不预测具体地点食象。',
  },
  {
    id: 'satellite.kepler', op: 'orbit.sample', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-earth-facts'], implementation: 'src/science/satellites.ts',
    limitations: '二体圆轨道近似（忽略 J2 摄动、大气阻力与日月引力）；不用于真实 TLE 追踪或避碰。',
  },
  {
    id: 'cosmic.hubble', op: 'scene.snapshot', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: [], implementation: 'src/science/cosmic.ts',
    limitations: '固定 H0 = 67.4 km/s/Mpc 线性低红移示意，且明确排除引力束缚系统（本星系群及更小尺度）。',
  },
  {
    id: 'geo.great-circle', op: 'geo.distance', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-earth-facts'], implementation: 'src/science/geography.ts',
    limitations: 'WGS84 平均球面半径（6,371.0088 km）Haversine 大圆距离与初始航向；未计椭球扁率与空域绕飞。',
  },
  {
    id: 'transfer.hohmann', op: 'orbit.transfer', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.jpl-standish'], implementation: 'src/science/transfer.ts',
    limitations: '共面圆轨道霍曼转移近似（1.0 AU → 1.523679 AU），用于演示地火发射窗口与相位角，不用于实际深空测控。',
  },
  {
    id: 'planet.gravity', op: 'physics.freefall', version: '1.0.0', level: 'M1',
    validFromJd: 2378497.5, validToJd: 2469807.5, sourceIds: ['src.nasa-planetary-fact-sheets'], implementation: 'src/science/gravity.ts',
    limitations: '匀强近地表真空自由落体（忽略空气阻力与自转离心力），气巨星取 1 bar 气压面参考重力。',
  },
] as const satisfies readonly ScienceModel[];

const modelsById = new Map<string, ScienceModel>(SCIENCE_MODELS.map((model) => [model.id, model]));

export function scienceModel(id: string): ScienceModel {
  const model = modelsById.get(id);
  if (!model) throw new Error(`未登记的科学模型：${id}`);
  return model;
}

export function assertScienceRange(id: string, jd: number): void {
  const model = scienceModel(id);
  if (!Number.isFinite(jd) || jd < model.validFromJd || jd > model.validToJd) {
    throw new Error(`${id} 的历元超出有效范围`);
  }
}
