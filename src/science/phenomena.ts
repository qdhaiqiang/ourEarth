/**
 * 高阶天体物理与行星科学纯函数计算模块（零 DOM / Three.js 依赖）：
 * 1. 黑洞史瓦西半径、光子球与引力时间膨胀（广义相对论静态黑洞解）
 * 2. 小行星撞击动能、TNT 当量、陨石坑尺度与等效震级（Collins–Melosh 简化标度律）
 * 3. 木星引力弹弓（重力助推）双曲线偏转角与太阳系逃逸速度判定
 * 4. 真空光速星际通信单程/往返光行时
 */

export const SPEED_OF_LIGHT_KM_S = 299792.458;
export const AU_KM = 149597870.7;

// ---------- 1. 黑洞物理（史瓦西解） ----------

export interface BlackHolePreset {
  id: string;
  name: string;
  massSolar: number;
  note: string;
}

export const BLACK_HOLE_PRESETS: BlackHolePreset[] = [
  {
    id: 'stellar',
    name: '恒星级黑洞（10 M☉）',
    massSolar: 10,
    note: '大质量恒星超新星坍缩残骸，事件视界半径仅约 29.5 km，与一座城市相当。',
  },
  {
    id: 'sgra',
    name: '银心人马座 A*（430 万 M☉）',
    massSolar: 4.3e6,
    note: '银河系中心超大质量黑洞，距地球约 2.6 万光年，EHT 已拍摄其阴影环。',
  },
  {
    id: 'm87',
    name: 'M87* 超巨黑洞（65 亿 M☉）',
    massSolar: 6.5e9,
    note: '室女座 M87 星系核心黑洞，事件视界半径超过 128 AU，大于整个太阳系行星区。',
  },
];

export interface BlackHoleMetrics {
  schwarzschildKm: number;
  schwarzschildAu: number;
  photonSphereKm: number;
  iscoKm: number;
  timeDilationFactor: number; // 飞船 1 小时 = 远方地球多少小时
  orbitalSpeedFractionC: number;
}

export function blackHoleMetrics(massSolar: number, distanceInRs: number): BlackHoleMetrics {
  // 太阳史瓦西半径 2GM☉/c² ≈ 2.95325 km
  const rsKm = Math.max(1e-6, massSolar) * 2.95325;
  const rRatio = Math.max(1.005, distanceInRs);
  const timeDilationFactor = 1 / Math.sqrt(1 - 1 / rRatio);
  // 相对论圆轨道速度近似 v/c = sqrt(1 / (2*(r/rs - 1))) 截断于光子球外
  const orbitalSpeedFractionC = rRatio > 1.5 ? Math.min(0.99, Math.sqrt(1 / (2 * (rRatio - 1)))) : 1;
  return {
    schwarzschildKm: rsKm,
    schwarzschildAu: rsKm / AU_KM,
    photonSphereKm: rsKm * 1.5,
    iscoKm: rsKm * 3.0,
    timeDilationFactor,
    orbitalSpeedFractionC,
  };
}

// ---------- 2. 小行星撞击地球 ----------

export interface ImpactPreset {
  id: string;
  name: string;
  diameterM: number;
  speedKmS: number;
  densityKgM3: number;
  note: string;
}

export const IMPACT_PRESETS: ImpactPreset[] = [
  {
    id: 'chelyabinsk',
    name: '车里雅宾斯克（20m）',
    diameterM: 20,
    speedKmS: 19,
    densityKgM3: 3300,
    note: '2013 年在 29 km 高空空爆，释放约 50 万吨 TNT 当量，震碎数千栋建筑玻璃。',
  },
  {
    id: 'tunguska',
    name: '通古斯事件（60m）',
    diameterM: 60,
    speedKmS: 20,
    densityKgM3: 1500,
    note: '1908 年西伯利亚上空剧烈空爆，夷平约 2,150 平方公里森林。',
  },
  {
    id: 'barringer',
    name: '巴林杰铁陨石（50m）',
    diameterM: 50,
    speedKmS: 13,
    densityKgM3: 7800,
    note: '约 5 万年前致密铁镍陨石直击地表，砸出直径约 1.2 km 的亚利桑那陨石坑。',
  },
  {
    id: 'chicxulub',
    name: '希克苏鲁伯（10 km）',
    diameterM: 10000,
    speedKmS: 20,
    densityKgM3: 3000,
    note: '6,600 万年前撞击尤卡坦半岛，引发全球撞击冬天与非鸟恐龙灭绝。',
  },
];

export interface AsteroidImpactMetrics {
  massKg: number;
  energyJoules: number;
  megatonsTnt: number;
  craterDiameterKm: number;
  seismicMagnitude: number;
  severity: string;
}

export function asteroidImpactMetrics(
  diameterM: number,
  speedKmS: number,
  densityKgM3: number,
): AsteroidImpactMetrics {
  const d = Math.max(1, diameterM);
  const v = Math.max(11.2, speedKmS) * 1000; // m/s
  const rho = Math.max(500, densityKgM3);
  const r = d * 0.5;
  const massKg = (4 / 3) * Math.PI * r * r * r * rho;
  const energyJoules = 0.5 * massKg * v * v;
  const megatonsTnt = energyJoules / 4.184e15;
  // Collins-Melosh 简化地表最终坑径标度律（单位 km：50m 铁陨石 ~1.2 km，10km 希克苏鲁伯 ~180 km）
  const craterDiameterKm = Math.max(0.05, 0.85 * Math.pow(megatonsTnt, 0.294) * Math.pow(rho / 3000, 0.12));
  const seismicMagnitude = Math.max(1.5, Math.min(12.5, 0.67 * Math.log10(Math.max(1e9, energyJoules)) - 5.87));
  const severity =
    megatonsTnt >= 1e6
      ? '全球灭绝级（撞击冬天与全球海啸）'
      : megatonsTnt >= 1e3
        ? '洲际灾难级（区域气候剧变）'
        : megatonsTnt >= 5
          ? '城市摧毁级（百公里冲击波）'
          : '高空空爆 / 局地冲击波';
  return {
    massKg,
    energyJoules,
    megatonsTnt,
    craterDiameterKm,
    seismicMagnitude,
    severity,
  };
}

// ---------- 3. 木星引力弹弓（重力助推） ----------

export interface GravityAssistMetrics {
  turnAngleDeg: number;
  deltaVKmS: number;
  exitHelioSpeedKmS: number;
  solarEscapeSpeedKmS: number;
  escapesSolarSystem: boolean;
}

export function gravityAssistMetrics(
  vInfKmS: number,
  periapsisRj: number,
): GravityAssistMetrics {
  const MU_JUPITER = 1.26686534e8; // km³/s²
  const R_JUPITER = 71492;         // km
  const V_JUPITER = 13.07;         // km/s 木星平均公转速度
  const V_ESC_SOLAR_AT_JUP = V_JUPITER * Math.SQRT2; // ≈ 18.48 km/s

  const vInf = Math.max(2, Math.min(20, vInfKmS));
  const rp = Math.max(1.5, Math.min(40, periapsisRj)) * R_JUPITER;
  const ecc = 1 + (rp * vInf * vInf) / MU_JUPITER;
  const turnRad = 2 * Math.asin(Math.min(0.999, 1 / ecc));
  // 顺行掠过木星背向公转面：入射相对速度近似垂直于木星公转，偏转后沿木星公转方向叠加最大动能
  const deltaVKmS = 2 * vInf * Math.sin(turnRad * 0.5);
  // 简化的最优尾随掠过出射日心速度：v_out = sqrt(v_J² + v_inf² + 2*v_J*v_inf*sin(turnRad))
  const exitHelioSpeedKmS = Math.sqrt(
    V_JUPITER * V_JUPITER + vInf * vInf + 2 * V_JUPITER * vInf * Math.sin(Math.min(Math.PI / 2, turnRad)),
  );
  return {
    turnAngleDeg: (turnRad * 180) / Math.PI,
    deltaVKmS,
    exitHelioSpeedKmS,
    solarEscapeSpeedKmS: V_ESC_SOLAR_AT_JUP,
    escapesSolarSystem: exitHelioSpeedKmS >= V_ESC_SOLAR_AT_JUP,
  };
}

// ---------- 4. 光速脉冲与星际通信延迟 ----------

export interface LightPulseMetrics {
  distanceKm: number;
  oneWaySec: number;
  roundTripSec: number;
  oneWayLabel: string;
  roundTripLabel: string;
}

export function formatDurationCompact(sec: number): string {
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 2 : 1)} 秒`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m} 分 ${s} 秒`;
  }
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return `${h} 小时 ${m} 分`;
}

export function lightPulseMetrics(distanceAu: number): LightPulseMetrics {
  const distanceKm = Math.max(0.0001, distanceAu) * AU_KM;
  const oneWaySec = distanceKm / SPEED_OF_LIGHT_KM_S;
  const roundTripSec = oneWaySec * 2;
  return {
    distanceKm,
    oneWaySec,
    roundTripSec,
    oneWayLabel: formatDurationCompact(oneWaySec),
    roundTripLabel: formatDurationCompact(roundTripSec),
  };
}
