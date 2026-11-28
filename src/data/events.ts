/**
 * 2025–2035 经典天象时刻表（一键穿越）。
 * 日期为食甚 / 冲日参考 UTC 时刻（来源于 NASA Five Millennium Canon of Solar/Lunar Eclipses 公开历表）。
 */

export type CelestialEventKind = 'solar-eclipse' | 'lunar-eclipse';

export interface CelestialEvent {
  id: string;
  dateIso: string;
  year: number;
  title: string;
  kind: CelestialEventKind;
  route: '/lab/moon/' | '/lab/earth/';
  region: string;
  note: string;
  lat?: number;
  lon?: number;
}

export const CELESTIAL_EVENTS: readonly CelestialEvent[] = [
  {
    id: 'lunar-2025-09',
    dateIso: '2025-09-07T18:12:00Z',
    year: 2025,
    title: '2025-09 月全食（红月亮）',
    kind: 'lunar-eclipse',
    route: '/lab/moon/',
    region: '中国全境 · 亚洲 · 欧洲',
    note: '月球完全深入地球本影，中国各地夜间均可观测到红铜色全食阶段。',
  },
  {
    id: 'lunar-2026-03',
    dateIso: '2026-03-03T11:34:00Z',
    year: 2026,
    title: '2026-03 元宵夜月全食',
    kind: 'lunar-eclipse',
    route: '/lab/moon/',
    region: '东亚 · 太平洋 · 美洲',
    note: '元宵节当晚月升带食，可直观观察地球影子锥覆盖月面的几何过程。',
  },
  {
    id: 'solar-2026-08',
    dateIso: '2026-08-12T17:47:00Z',
    year: 2026,
    title: '2026-08 冰岛与西班牙日全食',
    kind: 'solar-eclipse',
    route: '/lab/moon/',
    region: '格陵兰 · 冰岛 · 西班牙',
    note: '全食带掠过北极圈、冰岛西部并斜穿西班牙伊比利亚半岛。',
    lat: 64.15,
    lon: -21.94,
  },
  {
    id: 'solar-2027-08',
    dateIso: '2027-08-02T10:07:00Z',
    year: 2027,
    title: '2027-08 世纪超长日全食',
    kind: 'solar-eclipse',
    route: '/lab/moon/',
    region: '埃及卢克索 · 北非 · 红海',
    note: '21 世纪陆地可见持续时间最长的日全食之一，卢克索全食长达 6 分 23 秒。',
    lat: 25.69,
    lon: 32.64,
  },
  {
    id: 'solar-2028-07',
    dateIso: '2028-07-22T02:56:00Z',
    year: 2028,
    title: '2028-07 悉尼日全食',
    kind: 'solar-eclipse',
    route: '/lab/moon/',
    region: '澳大利亚 · 悉尼 · 新西兰',
    note: '本影中心线直接穿过悉尼市区，是南半球少见的大都市日全食。',
    lat: -33.87,
    lon: 151.21,
  },
  {
    id: 'lunar-2028-12',
    dateIso: '2028-12-31T16:52:00Z',
    year: 2028,
    title: '2028-12 跨年夜月全食',
    kind: 'lunar-eclipse',
    route: '/lab/moon/',
    region: '亚洲 · 欧洲 · 非洲',
    note: '公历跨年之夜的月全食，中国午夜前后迎来食甚。',
  },
  {
    id: 'solar-2030-11',
    dateIso: '2030-11-25T06:51:00Z',
    year: 2030,
    title: '2030-11 南半球日全食',
    kind: 'solar-eclipse',
    route: '/lab/moon/',
    region: '纳米比亚 · 南非 · 澳大利亚',
    note: '全食带横跨南印度洋，连接非洲南部与澳大利亚内陆。',
  },
  {
    id: 'solar-2035-09',
    dateIso: '2035-09-02T01:55:00Z',
    year: 2035,
    title: '2035-09 北京与中国北方日全食',
    kind: 'solar-eclipse',
    route: '/lab/moon/',
    region: '新疆 · 甘肃 · 内蒙古 · 北京 · 日本',
    note: '百年难遇穿过北京城区的超级日全食，中国北方多省在上午迎来白昼变黑夜。',
    lat: 39.9,
    lon: 116.4,
  },
];
