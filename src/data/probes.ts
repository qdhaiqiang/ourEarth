/**
 * 人类深空探测器名录（示意方位与量级距离）。
 * 旅行者 1/2 号、新视野号取 J2000 黄道方向与 2026 年量级日心距；
 * 韦伯望远镜绑定于日地 L2（地球背日方向 +150 万 km）；帕克太阳探测器在内日球层公转。
 */

export interface DeepSpaceProbe {
  id: string;
  zh: string;
  en: string;
  launchYear: number;
  /** 2026 年参考日心距（AU） */
  distanceAu: number;
  /** J2000 黄经（度） */
  eclipticLonDeg: number;
  /** J2000 黄纬（度） */
  eclipticLatDeg: number;
  /** 当前巡航速度（km/s） */
  speedKmS: number;
  /** 'radial' 沿星际航线外飞 | 'earth-l2' 随地球 L2 点 | 'inner-orbit' 内日球层 */
  mode: 'radial' | 'earth-l2' | 'inner-orbit';
  color: string;
  note: string;
}

export const DEEP_SPACE_PROBES: readonly DeepSpaceProbe[] = [
  {
    id: 'voyager-1',
    zh: '旅行者 1 号',
    en: 'Voyager 1',
    launchYear: 1977,
    distanceAu: 166.0,
    eclipticLonDeg: 255.4,
    eclipticLatDeg: 35.1,
    speedKmS: 16.9,
    mode: 'radial',
    color: '#f2b33d',
    note: '人类距地球最远的航天器，已越过日球层顶进入星际空间，无线电单程通信约 23 小时。',
  },
  {
    id: 'voyager-2',
    zh: '旅行者 2 号',
    en: 'Voyager 2',
    launchYear: 1977,
    distanceAu: 139.0,
    eclipticLonDeg: 291.7,
    eclipticLatDeg: -38.2,
    speedKmS: 15.4,
    mode: 'radial',
    color: '#fbbf24',
    note: '唯一近距离飞掠木星、土星、天王星与海王星四颗气冰巨星的探测器，正向南银纬飞入星际介质。',
  },
  {
    id: 'new-horizons',
    zh: '新视野号',
    en: 'New Horizons',
    launchYear: 2006,
    distanceAu: 61.2,
    eclipticLonDeg: 290.6,
    eclipticLatDeg: 1.5,
    speedKmS: 13.7,
    mode: 'radial',
    color: '#60a5fa',
    note: '2015 年飞掠冥王星系统、2019 年探访柯伊伯带天体阿罗科斯，目前正穿越外柯伊伯带。',
  },
  {
    id: 'jwst',
    zh: '韦伯望远镜',
    en: 'JWST · L2',
    launchYear: 2021,
    distanceAu: 1.01,
    eclipticLonDeg: 0,
    eclipticLatDeg: 0,
    speedKmS: 29.8,
    mode: 'earth-l2',
    color: '#5ad1c0',
    note: '驻守在距地球背日侧约 150 万公里的日地拉格朗日 L2 晕轨道，用 6.5 米镀金镜面观测深空红外宇宙。',
  },
  {
    id: 'parker',
    zh: '帕克太阳探测器',
    en: 'Parker Solar Probe',
    launchYear: 2018,
    distanceAu: 0.14,
    eclipticLonDeg: 45,
    eclipticLatDeg: 3.4,
    speedKmS: 192.0,
    mode: 'inner-orbit',
    color: '#fb7185',
    note: '人类速度最快的人造物体，近日点深入太阳日冕内层，速度高达约 192 km/s。',
  },
];
