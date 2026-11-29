/**
 * Phase 1 极端天体物理与太阳风暴纯函数计算模块（零 DOM / Three.js 依赖）：
 * - P1-01：双黑洞并合与引力波啁啾（Chirp Mass、引力波频率扫描、辐射能量）
 * - P1-02：脉冲星（中子星）自转频率、赤道线速度与磁场等级
 * - P1-03：恒星一生演化（太阳 1 M☉ 130 亿年演化 vs 大质量 20 M☉ 超新星）
 * - P1-04：太阳耀斑 / 日冕物质抛射（CME）跨 1 AU 抵达时间与地磁暴等级（G1–G5）
 */

import { AU_KM, SPEED_OF_LIGHT_KM_S } from './phenomena.js';

// ---------- P1-01 双黑洞并合 & 引力波 ----------

export interface MergerPreset {
  id: string;
  name: string;
  m1Solar: number;
  m2Solar: number;
  distanceMly: number;
  note: string;
}

export const MERGER_PRESETS: MergerPreset[] = [
  {
    id: 'gw150914',
    name: 'GW150914（人类首测）',
    m1Solar: 36,
    m2Solar: 29,
    distanceMly: 1300,
    note: '2015 年 LIGO 首次直接探测到的双黑洞并合，约 3 个太阳质量在 0.2 秒内化为引力波辐射。',
  },
  {
    id: 'gw170817',
    name: 'GW170817（双中子星）',
    m1Solar: 1.46,
    m2Solar: 1.27,
    distanceMly: 130,
    note: '首例引力波与电磁波多信使联合观测，千新星合成了大量金、铂等重元素。',
  },
  {
    id: 'gw190521',
    name: 'GW190521（中等质量）',
    m1Solar: 85,
    m2Solar: 66,
    distanceMly: 17000,
    note: '两颗大质量黑洞并合诞生约 142 倍太阳质量的中等质量黑洞。',
  },
];

export interface MergerMetrics {
  totalMassSolar: number;
  chirpMassSolar: number;
  radiatedMassSolar: number;
  finalMassSolar: number;
  iscoFreqHz: number;
  peakFreqHz: number;
}

export function mergerMetrics(m1Solar: number, m2Solar: number): MergerMetrics {
  const m1 = Math.max(1, m1Solar);
  const m2 = Math.max(1, m2Solar);
  const totalMassSolar = m1 + m2;
  const chirpMassSolar = Math.pow(m1 * m2, 0.6) / Math.pow(totalMassSolar, 0.2);
  // 近似对称质量比 η 决定的引力波辐射质量亏损（等质量并合约 4.8%）
  const eta = (m1 * m2) / (totalMassSolar * totalMassSolar);
  const radiatedMassSolar = totalMassSolar * Math.min(0.05, 0.19 * eta);
  const finalMassSolar = totalMassSolar - radiatedMassSolar;
  // 史瓦西 ISCO 处引力波频率 f_gw ≈ 4400 / M_total (Hz)
  const iscoFreqHz = 4400 / totalMassSolar;
  const peakFreqHz = iscoFreqHz * 2.6;
  return {
    totalMassSolar,
    chirpMassSolar,
    radiatedMassSolar,
    finalMassSolar,
    iscoFreqHz,
    peakFreqHz,
  };
}

// ---------- P1-02 脉冲星（中子星） ----------

export interface PulsarPreset {
  id: string;
  name: string;
  periodMs: number;
  obliquityDeg: number;
  bFieldGauss: string;
  note: string;
}

export const PULSAR_PRESETS: PulsarPreset[] = [
  {
    id: 'crab',
    name: '蟹状星云脉冲星（33 ms）',
    periodMs: 33.4,
    obliquityDeg: 45,
    bFieldGauss: '3.8 × 10¹² G',
    note: '1054 年宋代记录的“天关客星”超新星遗迹核心，每秒高速旋转约 30 圈。',
  },
  {
    id: 'fastest',
    name: '毫秒脉冲星 J1748（1.4 ms）',
    periodMs: 1.396,
    obliquityDeg: 32,
    bFieldGauss: '1.0 × 10⁸ G',
    note: '已知自转最快脉冲星，每秒旋转 716 圈，赤道表面线速度接近光速的 24%。',
  },
  {
    id: 'first',
    name: '首颗脉冲星 B1919（1.34 s）',
    periodMs: 1337,
    obliquityDeg: 55,
    bFieldGauss: '1.4 × 10¹² G',
    note: '1967 年乔丝琳·贝尔发现的第一颗射电脉冲星，精准如宇宙原子钟。',
  },
];

export interface PulsarMetrics {
  spinHz: number;
  equatorialSpeedKmS: number;
  speedFractionC: number;
}

export function pulsarMetrics(periodMs: number): PulsarMetrics {
  const pSec = Math.max(0.001, periodMs / 1000);
  const spinHz = 1 / pSec;
  // 典型中子星半径约 12 km
  const R_NS_KM = 12;
  const equatorialSpeedKmS = 2 * Math.PI * R_NS_KM * spinHz;
  return {
    spinHz,
    equatorialSpeedKmS,
    speedFractionC: Math.min(0.99, equatorialSpeedKmS / SPEED_OF_LIGHT_KM_S),
  };
}

// ---------- P1-03 太阳 100 亿年演化时间轴 ----------

export interface StellarStage {
  progress: number; // 0..1
  ageGyr: number;
  name: string;
  radiusSolar: number;
  tempK: number;
  colorHex: number;
  nebulaOpacity: number;
  summary: string;
}

export const SUN_EVOLUTION_STAGES: StellarStage[] = [
  {
    progress: 0.0,
    ageGyr: 0.05,
    name: '原恒星坍缩',
    radiusSolar: 1.8,
    tempK: 4200,
    colorHex: 0xff9a52,
    nebulaOpacity: 0.55,
    summary: '星际分子云在引力下坍缩升温，核心尚未稳定点燃氢核聚变。',
  },
  {
    progress: 0.25,
    ageGyr: 4.6,
    name: '今日太阳（主序星）',
    radiusSolar: 1.0,
    tempK: 5778,
    colorHex: 0xffe49e,
    nebulaOpacity: 0,
    summary: '氢聚变稳定期（当前时刻），光热恰使 1 AU 处的地球维持液态海洋。',
  },
  {
    progress: 0.5,
    ageGyr: 10.2,
    name: '次巨星阶段',
    radiusSolar: 2.3,
    tempK: 5100,
    colorHex: 0xffc66e,
    nebulaOpacity: 0,
    summary: '核心氢耗尽，外壳开始缓慢膨胀变亮，地球海洋将因失控温室效应蒸发。',
  },
  {
    progress: 0.72,
    ageGyr: 12.1,
    name: '红巨星膨胀高峰',
    radiusSolar: 180,
    tempK: 3100,
    colorHex: 0xff5a36,
    nebulaOpacity: 0.15,
    summary: '半径暴涨至接近 1 AU，水星与金星被吞没，地球处于炙热边缘。',
  },
  {
    progress: 0.88,
    ageGyr: 12.35,
    name: '行星状星云抛射',
    radiusSolar: 0.4,
    tempK: 45000,
    colorHex: 0x9fd8ff,
    nebulaOpacity: 0.92,
    summary: '外层大气被恒星风彻底吹散，形成绚丽发光星云，暴露炙热碳氧核心。',
  },
  {
    progress: 1.0,
    ageGyr: 13.5,
    name: '致密白矮星残骸',
    radiusSolar: 0.01,
    tempK: 18000,
    colorHex: 0xcce4ff,
    nebulaOpacity: 0.12,
    summary: '地球大小的碳氧简并核心，无核聚变仅靠余热在千亿年中缓慢冷却。',
  },
];

export function evaluateSunEvolution(progress: number): StellarStage {
  const p = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < SUN_EVOLUTION_STAGES.length - 1; i++) {
    const a = SUN_EVOLUTION_STAGES[i]!;
    const b = SUN_EVOLUTION_STAGES[i + 1]!;
    if (p <= b.progress) {
      const t = (p - a.progress) / Math.max(0.0001, b.progress - a.progress);
      const nearest = t < 0.5 ? a : b;
      // 半径用对数插值让红巨星膨胀平滑自然
      const rLog = Math.log(a.radiusSolar) * (1 - t) + Math.log(b.radiusSolar) * t;
      return {
        progress: p,
        ageGyr: a.ageGyr + (b.ageGyr - a.ageGyr) * t,
        name: nearest.name,
        radiusSolar: Math.exp(rLog),
        tempK: Math.round(a.tempK + (b.tempK - a.tempK) * t),
        colorHex: nearest.colorHex,
        nebulaOpacity: a.nebulaOpacity + (b.nebulaOpacity - a.nebulaOpacity) * t,
        summary: nearest.summary,
      };
    }
  }
  return SUN_EVOLUTION_STAGES[SUN_EVOLUTION_STAGES.length - 1]!;
}

// ---------- P1-04 太阳耀斑 / CME 地磁暴 ----------

export interface CmeStormMetrics {
  speedKmS: number;
  transitHours: number;
  noaaScale: string;
  auroraMinLatDeg: number;
  summary: string;
}

export function evaluateCmeStorm(speedKmS: number): CmeStormMetrics {
  const v = Math.max(350, Math.min(3000, speedKmS));
  const transitHours = AU_KM / v / 3600;
  if (v >= 2000) {
    return {
      speedKmS: v,
      transitHours,
      noaaScale: 'G5 极端地磁暴（卡林顿级）',
      auroraMinLatDeg: 38,
      summary: '高能等离子体云最快约 18 小时抵地，极光可南扩至中低纬度，威胁卫星与高压电网。',
    };
  }
  if (v >= 1300) {
    return {
      speedKmS: v,
      transitHours,
      noaaScale: 'G4 严重地磁暴',
      auroraMinLatDeg: 45,
      summary: '强烈压缩向日面磁层顶，中国东北、新疆与欧美中纬地区均可观测到绚丽极光。',
    };
  }
  if (v >= 800) {
    return {
      speedKmS: v,
      transitHours,
      noaaScale: 'G2–G3 中强地磁暴',
      auroraMinLatDeg: 54,
      summary: '约 1.5–2 天抵达地球，高纬地区极光活跃，短波无线电出现轻微衰落。',
    };
  }
  return {
    speedKmS: v,
    transitHours,
    noaaScale: 'G1 弱地磁扰动',
    auroraMinLatDeg: 64,
    summary: '常规高速太阳风流，极光主要维持在南北极圈附近。',
  };
}
