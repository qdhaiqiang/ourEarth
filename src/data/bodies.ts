/**
 * 天体真源表（构建期数据，运行时只读）。
 *
 * 原则：界面上出现的每一个数字都要能答出「凭什么在这儿」。因此每条记录都带
 * `src` 指向 content/sources.json 登记的 src.* 出处（SOURCES 为同一份 id 的运行时视图），估计数一律标 `est: true`。
 *
 * 轨道根数：JPL Standish Table 1（公共领域）。
 * 物理参数：NASA NSSDC Planetary Fact Sheets（公共领域）。
 */

import sourceRegistry from '../../content/sources.json';
import type { StandishRow } from '../science/orbits.js';

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'small';

export interface Source {
  publisher: string;
  title: string;
  url: string;
  /** 我们核对数据的日期，不是页面发布日期 */
  accessed: string;
}

/** 由 content/sources.json 派生，避免运行时再手抄一份出处（两份 schema 必然漂移） */
export const SOURCES: Record<string, Source> = Object.fromEntries(
  sourceRegistry.sources.map((s) => [s.id, { publisher: s.publisher, title: s.title, url: s.canonicalUrl, accessed: s.accessed }]),
);

export interface Body {
  id: string;
  zh: string;
  en: string;
  kind: BodyKind;
  /** 平均半径 km */
  radiusKm: number;
  /** 质量 kg，估计数标 est */
  massKg?: number;
  /** 自转周期小时，负值 = 逆行 */
  rotationHours?: number;
  /** 赤道倾角（相对轨道面）deg */
  obliquityDeg?: number;
  /** Standish 表内天体 */
  standishKey?: keyof typeof STANDISH;
  /** 相对颜色，用于程序化贴图上色 */
  tint: [number, number, number];
  /** 环系：[内, 外, 不透明度]，单位为行星赤道半径倍数 */
  ring?: [number, number, number];
  parent?: string;
  /** 一句话科学说明，点选卡片直接读它 */
  note: string;
  src: string;
  est?: boolean;
}

export const STANDISH = {
  Mercury: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.2503235, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
  Venus: [0.72333566, 0.0000039, 0.00677672, -0.00004107, 3.39467605, -0.0007889, 181.9790995, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
  Earth: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
  Mars: [1.52371034, 0.00001847, 0.0933941, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
  Jupiter: [5.202887, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
  Saturn: [9.53667594, -0.0012506, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
  Uranus: [19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939, 313.23810451, 428.48202785, 170.9542763, 0.40805281, 74.01692503, 0.04240589],
  Neptune: [30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372, -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664],
  Pluto: [39.48211675, -0.00031596, 0.2488273, 0.0000517, 17.14001206, 0.00004818, 238.92903833, 145.20780515, 224.06891629, -0.04062942, 110.30393684, -0.01183482],
} satisfies Record<string, StandishRow>;

export const BODIES: Body[] = [
  {
    id: 'sun', zh: '太阳', en: 'Sun', kind: 'star', radiusKm: 695700,
    massKg: 1.9885e30, rotationHours: 609.12, obliquityDeg: 7.25,
    tint: [1.0, 0.78, 0.36],
    note: '占太阳系总质量 99.86%；赤道自转周期约 25.4 天，两极更慢。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'mercury', zh: '水星', en: 'Mercury', kind: 'planet', radiusKm: 2439.7,
    massKg: 3.301e23, rotationHours: 1407.6, obliquityDeg: 0.034,
    standishKey: 'Mercury', tint: [0.56, 0.53, 0.5],
    note: '轨道偏心率 0.206，是八大行星中最大；一个恒星日 58.6 天。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'venus', zh: '金星', en: 'Venus', kind: 'planet', radiusKm: 6051.8,
    massKg: 4.867e24, rotationHours: -5832.5, obliquityDeg: 177.36,
    standishKey: 'Venus', tint: [0.92, 0.8, 0.55],
    note: '自转为逆行（负值），且慢于公转；表面温度由二氧化碳温室效应维持。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'earth', zh: '地球', en: 'Earth', kind: 'planet', radiusKm: 6371,
    massKg: 5.9722e24, rotationHours: 23.9345, obliquityDeg: 23.44,
    standishKey: 'Earth', tint: [0.18, 0.42, 0.68],
    note: '自转轴倾角 23.44° 造成季节与昼夜长短的纬度差异。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'mars', zh: '火星', en: 'Mars', kind: 'planet', radiusKm: 3389.5,
    massKg: 6.417e23, rotationHours: 24.6229, obliquityDeg: 25.19,
    standishKey: 'Mars', tint: [0.7, 0.36, 0.22],
    note: '自转周期与地球最接近；倾角 25.2° 使其季节幅度略大于地球。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'jupiter', zh: '木星', en: 'Jupiter', kind: 'planet', radiusKm: 69911,
    massKg: 1.898e27, rotationHours: 9.925, obliquityDeg: 3.13,
    standishKey: 'Jupiter', tint: [0.82, 0.68, 0.5], ring: [1.72, 1.81, 0.06],
    note: '自转最快（9.9 小时），因此扁率明显；其共振决定了主带的柯克伍德空隙。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'saturn', zh: '土星', en: 'Saturn', kind: 'planet', radiusKm: 58232,
    massKg: 5.683e26, rotationHours: 10.656, obliquityDeg: 26.73,
    standishKey: 'Saturn', tint: [0.88, 0.76, 0.53], ring: [1.24, 2.27, 1],
    note: '环系以卡西尼缝（1.95–2.02 R）分隔 A/B 环；环面倾角随季节变化。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'uranus', zh: '天王星', en: 'Uranus', kind: 'planet', radiusKm: 25362,
    massKg: 8.681e25, rotationHours: -17.24, obliquityDeg: 97.77,
    standishKey: 'Uranus', tint: [0.55, 0.82, 0.85], ring: [1.64, 2.0, 0.12],
    note: '倾角 97.8°：几乎躺着公转，两极各有一次长达 42 年的极昼。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'neptune', zh: '海王星', en: 'Neptune', kind: 'planet', radiusKm: 24622,
    massKg: 1.024e26, rotationHours: 16.11, obliquityDeg: 28.32,
    standishKey: 'Neptune', tint: [0.3, 0.45, 0.78], ring: [1.65, 2.6, 0.08],
    note: '由勒维耶/亚当斯据天王星轨道摄动计算后于 1846 年观测证实。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'pluto', zh: '冥王星', en: 'Pluto', kind: 'dwarf', radiusKm: 1188,
    massKg: 1.303e22, rotationHours: -153.29, obliquityDeg: 119.51,
    standishKey: 'Pluto', tint: [0.78, 0.68, 0.58],
    note: '2006-08-24 IAU 决议 6A 归为矮行星原型；与海王星保持 3:2 平均运动共振。',
    src: 'src.nasa-pluto-fact-sheet',
  },
  {
    id: 'moon', zh: '月球', en: 'Moon', kind: 'moon', radiusKm: 1737.4,
    massKg: 7.346e22, rotationHours: 655.72, parent: 'earth', tint: [0.66, 0.65, 0.62],
    note: '潮汐锁定：自转周期等于公转周期 27.3 天，因此同一面朝向地球。',
    src: 'src.nasa-planetary-fact-sheets',
  },
  {
    id: 'ceres', zh: '谷神星', en: 'Ceres', kind: 'small', radiusKm: 469.7,
    massKg: 9.38e20, rotationHours: 9.07, tint: [0.6, 0.57, 0.53],
    note: '主带中唯一的矮行星，占主带总质量约三分之一。',
    src: 'src.nasa-planetary-fact-sheets', est: true,
  },
];

/** 月球平均轨道根数（Meeus，精度约 1°），用于地月系统演示 */
export const MOON_MEAN = {
  aKm: 384400,
  e: 0.0549,
  iDeg: 5.145,
  /** 平黄经 / 升交点 / 近日点 的 J2000 值与世纪速率，单位 deg */
  L0: 218.3165, LDot: 481267.8813,
  O0: 125.0445, ODot: -1934.1363,
  V0: 83.3532, VDot: 4069.0137,
  src: 'src.nasa-planetary-fact-sheets',
};

export const BODIES_BY_ID = new Map(BODIES.map((b) => [b.id, b]));
export const PLANETS = BODIES.filter((b) => b.kind === 'planet');
