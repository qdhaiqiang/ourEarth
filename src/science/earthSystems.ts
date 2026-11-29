/**
 * Phase 2 地球深时地质与大气气候系统纯函数计算模块（零 DOM / Three.js 依赖）：
 * - P2-01：2.5 亿年大陆漂移（-250 Ma 盘古大陆 → 现代 → +250 Ma 终极盘古示意）
 * - P2-02：全球海平面上升沙盒（0–66 m 冰盖融化与受淹沿海城市评估）
 * - P2-03：大气垂直剖面「太空电梯」（0–500 km ISA 标准大气温度/气压/层结）
 * - P2-04：科氏力与台风/飓风气旋（f = 2Ω sin φ、南北半球旋转方向与赤道无台风区）
 */

import { DEG_TO_RAD } from './time.js';

// ---------- P2-01 2.5 亿年大陆漂移 ----------

export interface DriftEpochInfo {
  ageMa: number; // 负值=过去（百万年前），0=现代，正值=未来
  eraName: string;
  summary: string;
  /** 各主要大陆轮廓相对现代的经纬度漂移偏移（度，示意古地理重构） */
  offsets: Record<string, { dLat: number; dLon: number }>;
}

const DRIFT_KEYFRAMES: DriftEpochInfo[] = [
  {
    ageMa: -250,
    eraName: '二叠纪 · 盘古超级大陆（Pangaea）',
    summary: '全球陆地拼合为单一超级大陆，大西洋尚未诞生，泛大洋环绕全球。',
    offsets: {
      eurasia: { dLat: -10, dLon: -26 },
      africa: { dLat: -14, dLon: -14 },
      'north-america': { dLat: -16, dLon: 44 },
      'south-america': { dLat: -10, dLon: 36 },
      australia: { dLat: -28, dLon: -58 },
      antarctica: { dLat: 6, dLon: -12 },
      greenland: { dLat: -18, dLon: 28 },
    },
  },
  {
    ageMa: -150,
    eraName: '侏罗纪 · 劳亚与冈瓦纳分裂',
    summary: '盘古大陆南北裂解，北大西洋开始张开，恐龙称霸温暖湿润的陆地。',
    offsets: {
      eurasia: { dLat: -5, dLon: -14 },
      africa: { dLat: -8, dLon: -8 },
      'north-america': { dLat: -8, dLon: 26 },
      'south-america': { dLat: -6, dLon: 24 },
      australia: { dLat: -20, dLon: -34 },
      antarctica: { dLat: 3, dLon: -6 },
      greenland: { dLat: -10, dLon: 16 },
    },
  },
  {
    ageMa: -66,
    eraName: '白垩纪末 · 大西洋展宽',
    summary: '南美与非洲彻底分离，印度次大陆正高速向北漂移逼近亚欧板块。',
    offsets: {
      eurasia: { dLat: -2, dLon: -5 },
      africa: { dLat: -4, dLon: -3 },
      'north-america': { dLat: -3, dLon: 11 },
      'south-america': { dLat: -3, dLon: 10 },
      australia: { dLat: -12, dLon: -12 },
      antarctica: { dLat: 1, dLon: -2 },
      greenland: { dLat: -4, dLon: 6 },
    },
  },
  {
    ageMa: 0,
    eraName: '现代第四纪 · 七大洲格局',
    summary: '喜马拉雅山脉仍在以每年数毫米抬升，大西洋每年加宽约 2.5 厘米。',
    offsets: {
      eurasia: { dLat: 0, dLon: 0 },
      africa: { dLat: 0, dLon: 0 },
      'north-america': { dLat: 0, dLon: 0 },
      'south-america': { dLat: 0, dLon: 0 },
      australia: { dLat: 0, dLon: 0 },
      antarctica: { dLat: 0, dLon: 0 },
      greenland: { dLat: 0, dLon: 0 },
    },
  },
  {
    ageMa: 250,
    eraName: '未来 +2.5 亿年 · 终极盘古（示意）',
    summary: '预测大西洋俯冲闭合，美洲、非洲与亚欧再度汇聚为新超级大陆（M0 假说示意）。',
    offsets: {
      eurasia: { dLat: 6, dLon: -18 },
      africa: { dLat: 14, dLon: -6 },
      'north-america': { dLat: -4, dLon: 42 },
      'south-america': { dLat: 4, dLon: 34 },
      australia: { dLat: 26, dLon: -28 },
      antarctica: { dLat: 22, dLon: 12 },
      greenland: { dLat: -6, dLon: 22 },
    },
  },
];

export function evaluateContinentalDrift(ageMa: number): DriftEpochInfo {
  const clamped = Math.max(-250, Math.min(250, ageMa));
  for (let i = 0; i < DRIFT_KEYFRAMES.length - 1; i++) {
    const a = DRIFT_KEYFRAMES[i]!;
    const b = DRIFT_KEYFRAMES[i + 1]!;
    if (clamped <= b.ageMa) {
      const t = (clamped - a.ageMa) / Math.max(0.001, b.ageMa - a.ageMa);
      const nearest = t < 0.5 ? a : b;
      const offsets: Record<string, { dLat: number; dLon: number }> = {};
      for (const key of Object.keys(a.offsets)) {
        const oa = a.offsets[key]!;
        const ob = b.offsets[key]!;
        offsets[key] = {
          dLat: oa.dLat + (ob.dLat - oa.dLat) * t,
          dLon: oa.dLon + (ob.dLon - oa.dLon) * t,
        };
      }
      return {
        ageMa: clamped,
        eraName: nearest.eraName,
        summary: nearest.summary,
        offsets,
      };
    }
  }
  return DRIFT_KEYFRAMES[DRIFT_KEYFRAMES.length - 1]!;
}

// ---------- P2-02 全球海平面上升沙盒 ----------

export interface CoastalCityRisk {
  id: string;
  name: string;
  lat: number;
  lon: number;
  elevationM: number;
}

export const COASTAL_RISK_CITIES: CoastalCityRisk[] = [
  { id: 'shanghai', name: '上海', lat: 31.23, lon: 121.47, elevationM: 4 },
  { id: 'tokyo', name: '东京湾', lat: 35.68, lon: 139.69, elevationM: 6 },
  { id: 'newyork', name: '纽约曼哈顿', lat: 40.71, lon: -74.01, elevationM: 10 },
  { id: 'london', name: '伦敦泰晤士', lat: 51.51, lon: -0.13, elevationM: 11 },
  { id: 'singapore', name: '新加坡', lat: 1.35, lon: 103.82, elevationM: 15 },
  { id: 'sydney', name: '悉尼港', lat: -33.87, lon: 151.21, elevationM: 19 },
  { id: 'miami', name: '迈阿密', lat: 25.76, lon: -80.19, elevationM: 2 },
  { id: 'venice', name: '威尼斯', lat: 45.44, lon: 12.32, elevationM: 1 },
  { id: 'bangkok', name: '曼谷', lat: 13.76, lon: 100.5, elevationM: 2 },
  { id: 'cairo', name: '尼罗河三角洲', lat: 31.2, lon: 29.92, elevationM: 5 },
];

export interface SeaLevelMetrics {
  riseMeters: number;
  iceMeltPercent: number;
  floodedLandMillionKm2: number;
  floodedCities: CoastalCityRisk[];
  scenario: string;
}

export function evaluateSeaLevelRise(riseMeters: number): SeaLevelMetrics {
  const m = Math.max(0, Math.min(66, riseMeters));
  const iceMeltPercent = (m / 66) * 100;
  // 全球陆地低海拔面积简化估计（66m 淹没约 1,500 万 km² ≈ 10% 陆地）
  const floodedLandMillionKm2 = m === 0 ? 0 : 0.42 * Math.pow(m, 0.85);
  const floodedCities = COASTAL_RISK_CITIES.filter((c) => m >= c.elevationM);
  const scenario =
    m === 0
      ? '现代基准海平面（0 m）'
      : m <= 2
        ? '2100 世纪末高排放情景（沿海低洼区受威胁）'
        : m <= 8
          ? '格陵兰冰盖全融情景（+7 m）'
          : m <= 35
            ? '格陵兰 + 西南极冰盖坍塌情景'
            : '两极冰盖完全融化极端情景（+66 m，全球海岸线剧变）';
  return {
    riseMeters: m,
    iceMeltPercent,
    floodedLandMillionKm2,
    floodedCities,
    scenario,
  };
}

// ---------- P2-03 大气垂直剖面「太空电梯」 ----------

export interface AtmosphereReading {
  altitudeKm: number;
  layerName: string;
  tempC: number;
  pressureHpa: number;
  pressurePercentSeaLevel: number;
  landmark: string;
}

export function evaluateAtmosphereProfile(altitudeKm: number): AtmosphereReading {
  const h = Math.max(0, Math.min(500, altitudeKm));
  let layerName: string;
  let tempC: number;
  if (h < 12) {
    layerName = '对流层（Troposphere）';
    tempC = 15 - 6.5 * h;
  } else if (h < 50) {
    layerName = '平流层（Stratosphere）';
    tempC = h < 20 ? -56.5 : -56.5 + (h - 20) * 1.85;
  } else if (h < 85) {
    layerName = '中间层（Mesosphere）';
    tempC = -1 - (h - 50) * 2.55;
  } else {
    layerName = '热层（Thermosphere）';
    tempC = Math.min(1000, -90 + (h - 85) * 3.8);
  }
  // 简化指数标高气压估算（海平面 1013.25 hPa，平均标高 ~7.6 km）
  const pressureHpa = h > 160 ? 0 : 1013.25 * Math.exp(-h / 7.6);
  const pressurePercentSeaLevel = (pressureHpa / 1013.25) * 100;

  let landmark: string;
  if (h < 2) landmark = '海平面与人类居住带';
  else if (h < 10) landmark = '珠穆朗玛峰（8.85 km）与积雨云顶';
  else if (h < 18) landmark = '民航客机巡航高度（10–12 km）';
  else if (h < 42) landmark = '平流层臭氧保护层（20–35 km）';
  else if (h < 90) landmark = '流星燃烧瓦解带（70–90 km）';
  else if (h < 130) landmark = '卡门线（100 km · 国际公认太空边界）';
  else if (h < 280) landmark = '两极极光发光核心带（110–250 km）';
  else landmark = '近地轨道 · 中国空间站天宫（~400 km）';

  return {
    altitudeKm: h,
    layerName,
    tempC,
    pressureHpa,
    pressurePercentSeaLevel,
    landmark,
  };
}

// ---------- P2-04 科氏力与台风/飓风气旋 ----------

export interface CoriolisMetrics {
  latDeg: number;
  coriolisParamRadS: number; // f = 2Ω sin(φ)
  accelFor30ms: number;      // 30 m/s 气团科氏加速度 (mm/s²)
  rotationDir: 'ccw' | 'cw' | 'none';
  label: string;
  summary: string;
}

export function evaluateCoriolis(latDeg: number): CoriolisMetrics {
  const OMEGA = 7.2921159e-5; // rad/s
  const lat = Math.max(-90, Math.min(90, latDeg));
  const f = 2 * OMEGA * Math.sin(lat * DEG_TO_RAD);
  const accelFor30ms = Math.abs(f) * 30 * 1000; // mm/s²
  if (Math.abs(lat) < 5) {
    return {
      latDeg: lat,
      coriolisParamRadS: f,
      accelFor30ms,
      rotationDir: 'none',
      label: '赤道无台风带（科氏力 ≈ 0）',
      summary: '南北纬 5° 以内水平地转偏向力几乎为零，气流直冲低压中心而无法旋转成台风。',
    };
  }
  if (lat > 0) {
    return {
      latDeg: lat,
      coriolisParamRadS: f,
      accelFor30ms,
      rotationDir: 'ccw',
      label: '北半球 · 逆时针气旋（台风 / 飓风）',
      summary: '北半球运动气团向右偏转，涌入低压中心时自然卷起逆时针旋转的台风云墙。',
    };
  }
  return {
    latDeg: lat,
    coriolisParamRadS: f,
    accelFor30ms,
    rotationDir: 'cw',
    label: '南半球 · 顺时针气旋（热带气旋）',
    summary: '南半球运动气团向左偏转，涌入低压中心时自然卷起顺时针旋转的螺旋云系。',
  };
}
