/**
 * 世界与中国航天探索里程碑（K07 观测与探索）。
 * 点击任意里程碑可直接穿越至对应历史历元与 3D 场景/天体。
 */

export interface SpaceMilestone {
  id: string;
  year: number;
  dateIso: string;
  title: string;
  agency: string;
  route: '/' | '/lab/moon/' | '/lab/orbits/';
  bodyId?: string;
  orbitPreset?: string;
  summary: string;
}

export const SPACE_MILESTONES: SpaceMilestone[] = [
  {
    id: 'sputnik-1',
    year: 1957,
    dateIso: '1957-10-04T19:28:00Z',
    title: '斯普特尼克一号',
    agency: '苏联',
    route: '/lab/orbits/',
    summary: '人类第一颗人造地球卫星入轨，开启太空时代。',
  },
  {
    id: 'apollo-11',
    year: 1969,
    dateIso: '1969-07-20T20:17:00Z',
    title: '阿波罗 11 号登月',
    agency: 'NASA',
    route: '/lab/moon/',
    summary: '人类首次踏上月球静海，实现地月载人往返。',
  },
  {
    id: 'dfh-1',
    year: 1970,
    dateIso: '1970-04-24T13:35:00Z',
    title: '东方红一号',
    agency: '中国',
    route: '/lab/orbits/',
    summary: '中国第一颗人造地球卫星成功入轨，播发《东方红》乐曲。',
  },
  {
    id: 'voyager-1',
    year: 1977,
    dateIso: '1977-09-05T12:56:00Z',
    title: '旅行者号发射',
    agency: 'NASA',
    route: '/',
    bodyId: 'jupiter',
    summary: '借助 176 年一遇的外行星连珠飞掠木土天海，驶向星际空间。',
  },
  {
    id: 'hubble',
    year: 1990,
    dateIso: '1990-04-24T12:33:00Z',
    title: '哈勃望远镜升空',
    agency: 'NASA / ESA',
    route: '/lab/orbits/',
    summary: '540 km 近地轨道空间望远镜，彻底改写深空与宇宙膨胀观测。',
  },
  {
    id: 'shenzhou-5',
    year: 2003,
    dateIso: '2003-10-15T01:00:00Z',
    title: '神舟五号首飞',
    agency: '中国',
    route: '/lab/orbits/',
    orbitPreset: 'css',
    summary: '中国首次载人航天飞行，进入独立载人轨道时代。',
  },
  {
    id: 'change-4',
    year: 2019,
    dateIso: '2019-01-03T02:26:00Z',
    title: '嫦娥四号月背着陆',
    agency: 'CNSA',
    route: '/lab/moon/',
    summary: '人类探测器首次软着陆月球背面冯·卡门撞击坑。',
  },
  {
    id: 'jwst-tianwen',
    year: 2021,
    dateIso: '2021-12-25T12:20:00Z',
    title: '祝融号火星 & 韦伯发射',
    agency: 'CNSA / NASA',
    route: '/',
    bodyId: 'mars',
    summary: '天问一号着陆火星乌托邦平原，同年韦伯升空奔赴日地 L2 点。',
  },
  {
    id: 'tiangong',
    year: 2022,
    dateIso: '2022-11-03T01:32:00Z',
    title: '中国空间站建成',
    agency: 'CMSA',
    route: '/lab/orbits/',
    orbitPreset: 'css',
    summary: '天和、问天、梦天三舱完成 T 字构型在轨组装（~400 km）。',
  },
  {
    id: 'change-6',
    year: 2024,
    dateIso: '2024-06-01T22:23:00Z',
    title: '嫦娥六号月背采样',
    agency: 'CNSA',
    route: '/lab/moon/',
    summary: '世界首次月球背面自动采样并返回地球。',
  },
];
