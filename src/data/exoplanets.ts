/**
 * 系外行星系统与宜居带（Goldilocks Habitable Zone）对比数据。
 * 数值取自 NASA Exoplanet Archive 公开口径（M1 教学/探索对比示意）。
 */

export interface ExoPlanet {
  name: string;
  orbitAU: number;
  periodDays: number;
  radiusEarth: number;
  inHabitableZone: boolean;
  color: string;
}

export interface ExoSystem {
  id: string;
  name: string;
  starType: string;
  starTempK: number;
  starColor: string;
  distanceLy: number;
  hzInnerAU: number;
  hzOuterAU: number;
  maxDisplayAU: number;
  note: string;
  planets: ExoPlanet[];
}

export const EXO_SYSTEMS: ExoSystem[] = [
  {
    id: 'solar',
    name: '太阳系（参照）',
    starType: 'G2V 黄矮星',
    starTempK: 5778,
    starColor: '#ffe49e',
    distanceLy: 0,
    hzInnerAU: 0.95,
    hzOuterAU: 1.67,
    maxDisplayAU: 1.85,
    note: '地球位于 1.00 AU 宜居带内缘附近，金星过热失控、火星位于外缘。',
    planets: [
      { name: '水星', orbitAU: 0.39, periodDays: 88, radiusEarth: 0.38, inHabitableZone: false, color: '#b5ada3' },
      { name: '金星', orbitAU: 0.72, periodDays: 225, radiusEarth: 0.95, inHabitableZone: false, color: '#e8c48b' },
      { name: '地球', orbitAU: 1.0, periodDays: 365.25, radiusEarth: 1.0, inHabitableZone: true, color: '#5ad1c0' },
      { name: '火星', orbitAU: 1.52, periodDays: 687, radiusEarth: 0.53, inHabitableZone: true, color: '#e07a5f' },
    ],
  },
  {
    id: 'trappist1',
    name: 'TRAPPIST-1 七星系',
    starType: 'M8V 超冷红矮星',
    starTempK: 2566,
    starColor: '#ff6944',
    distanceLy: 40.7,
    hzInnerAU: 0.025,
    hzOuterAU: 0.052,
    maxDisplayAU: 0.072,
    note: '7 颗类地行星全部挤在水星轨道以内，其中 e / f / g 三颗落在液态水宜居带。',
    planets: [
      { name: 'b', orbitAU: 0.0115, periodDays: 1.51, radiusEarth: 1.12, inHabitableZone: false, color: '#e09a7a' },
      { name: 'c', orbitAU: 0.0158, periodDays: 2.42, radiusEarth: 1.1, inHabitableZone: false, color: '#d8b288' },
      { name: 'd', orbitAU: 0.0223, periodDays: 4.05, radiusEarth: 0.79, inHabitableZone: false, color: '#c4b89c' },
      { name: 'e', orbitAU: 0.0293, periodDays: 6.1, radiusEarth: 0.92, inHabitableZone: true, color: '#5ad1c0' },
      { name: 'f', orbitAU: 0.0385, periodDays: 9.21, radiusEarth: 1.04, inHabitableZone: true, color: '#63c7ff' },
      { name: 'g', orbitAU: 0.0468, periodDays: 12.35, radiusEarth: 1.13, inHabitableZone: true, color: '#7ef2e2' },
      { name: 'h', orbitAU: 0.0619, periodDays: 18.77, radiusEarth: 0.76, inHabitableZone: false, color: '#8fa6c2' },
    ],
  },
  {
    id: 'proxima',
    name: '比邻星系统',
    starType: 'M5.5Ve 红矮星',
    starTempK: 3042,
    starColor: '#ff7b54',
    distanceLy: 4.24,
    hzInnerAU: 0.042,
    hzOuterAU: 0.082,
    maxDisplayAU: 0.1,
    note: '距太阳最近的系外行星系统，比邻星 b 公转仅 11.2 天，可能处于潮汐锁定。',
    planets: [
      { name: 'd', orbitAU: 0.0289, periodDays: 5.12, radiusEarth: 0.81, inHabitableZone: false, color: '#d99c7a' },
      { name: 'b', orbitAU: 0.0486, periodDays: 11.19, radiusEarth: 1.07, inHabitableZone: true, color: '#5ad1c0' },
    ],
  },
  {
    id: 'kepler186',
    name: '开普勒-186',
    starType: 'M1V 红矮星',
    starTempK: 3755,
    starColor: '#ff9452',
    distanceLy: 582,
    hzInnerAU: 0.23,
    hzOuterAU: 0.46,
    maxDisplayAU: 0.52,
    note: 'Kepler-186f 是人类首颗在宜居带内发现的地球尺寸系外行星（1.17 倍地球半径）。',
    planets: [
      { name: 'b', orbitAU: 0.034, periodDays: 3.89, radiusEarth: 1.07, inHabitableZone: false, color: '#d89b72' },
      { name: 'c', orbitAU: 0.045, periodDays: 7.27, radiusEarth: 1.25, inHabitableZone: false, color: '#d2aa7f' },
      { name: 'd', orbitAU: 0.078, periodDays: 13.34, radiusEarth: 1.4, inHabitableZone: false, color: '#c4b199' },
      { name: 'e', orbitAU: 0.11, periodDays: 22.41, radiusEarth: 1.27, inHabitableZone: false, color: '#aeb8c6' },
      { name: 'f', orbitAU: 0.432, periodDays: 129.9, radiusEarth: 1.17, inHabitableZone: true, color: '#5ad1c0' },
    ],
  },
  {
    id: 'kepler452',
    name: '开普勒-452',
    starType: 'G2V 类太阳恒星',
    starTempK: 5757,
    starColor: '#ffe7a8',
    distanceLy: 1800,
    hzInnerAU: 0.96,
    hzOuterAU: 1.72,
    maxDisplayAU: 1.85,
    note: 'Kepler-452b 绕类太阳恒星以 385 天周期运行，常被称为“地球表兄”。',
    planets: [
      { name: '452b', orbitAU: 1.046, periodDays: 384.8, radiusEarth: 1.63, inHabitableZone: true, color: '#5ad1c0' },
    ],
  },
];
