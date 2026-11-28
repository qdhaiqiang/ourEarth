/**
 * 木星伽利略卫星（1:2:4 拉普拉斯轨道共振）与土星主要卫星数据。
 * 轨道周期与物理半径取 NASA Planetary Fact Sheets 公开值；
 * 视觉轨道半径以宿主行星半径为单位（确保土星卫星位于土星光环外侧）。
 */

export interface MajorMoon {
  id: string;
  hostId: 'jupiter' | 'saturn';
  zh: string;
  en: string;
  periodDays: number;
  radiusKm: number;
  /** 视觉轨道半径（宿主行星渲染半径的倍数） */
  orbitHostRadii: number;
  /** 视觉球体半径（宿主行星渲染半径的倍数） */
  sizeHostRadii: number;
  /** J2000 初始相位（度） */
  phase0Deg: number;
  color: string;
  note: string;
}

export const MAJOR_MOONS: readonly MajorMoon[] = [
  {
    id: 'io',
    hostId: 'jupiter',
    zh: '木卫一 · 艾奥',
    en: 'Io',
    periodDays: 1.769138,
    radiusKm: 1821.6,
    orbitHostRadii: 1.85,
    sizeHostRadii: 0.11,
    phase0Deg: 0,
    color: '#e8c45a',
    note: '太阳系火山活动最剧烈的天体，受木星与拉普拉斯共振潮汐加热。',
  },
  {
    id: 'europa',
    hostId: 'jupiter',
    zh: '木卫二 · 欧罗巴',
    en: 'Europa',
    periodDays: 3.551181,
    radiusKm: 1560.8,
    orbitHostRadii: 2.55,
    sizeHostRadii: 0.098,
    phase0Deg: 95,
    color: '#d9e4ec',
    note: '冰壳之下封存着全球性液态咸水海洋，是地外生命搜寻重点目标。',
  },
  {
    id: 'ganymede',
    hostId: 'jupiter',
    zh: '木卫三 · 盖尼米得',
    en: 'Ganymede',
    periodDays: 7.154553,
    radiusKm: 2634.1,
    orbitHostRadii: 3.45,
    sizeHostRadii: 0.145,
    phase0Deg: 205,
    color: '#afa496',
    note: '太阳系体积最大的卫星（比水星还大），也是唯一拥有自身内禀磁场的卫星。',
  },
  {
    id: 'callisto',
    hostId: 'jupiter',
    zh: '木卫四 · 卡利斯托',
    en: 'Callisto',
    periodDays: 16.689018,
    radiusKm: 2410.3,
    orbitHostRadii: 4.55,
    sizeHostRadii: 0.132,
    phase0Deg: 310,
    color: '#7f766c',
    note: '太阳系撞击坑最密集的古老冰岩世界，位于木星强辐射带外缘。',
  },
  {
    id: 'enceladus',
    hostId: 'saturn',
    zh: '土卫二 · 恩克拉多斯',
    en: 'Enceladus',
    periodDays: 1.370218,
    radiusKm: 252.1,
    orbitHostRadii: 2.75,
    sizeHostRadii: 0.078,
    phase0Deg: 40,
    color: '#eef6ff',
    note: '南极冰裂缝持续向太空喷射水冰羽流，为土星 E 环提供物质来源。',
  },
  {
    id: 'titan',
    hostId: 'saturn',
    zh: '土卫六 · 泰坦',
    en: 'Titan',
    periodDays: 15.945421,
    radiusKm: 2574.7,
    orbitHostRadii: 4.15,
    sizeHostRadii: 0.155,
    phase0Deg: 185,
    color: '#e0a958',
    note: '太阳系唯一拥有浓厚大气层（气压 1.45 倍地球）与地表液态甲烷湖泊的卫星。',
  },
];
