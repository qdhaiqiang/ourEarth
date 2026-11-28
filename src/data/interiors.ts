/**
 * 行星与恒星内部结构分层数据（用于 3D 1/4 球壳剖面透视与分层读数）。
 * 半径归一化至 [0, 1]，温度与成分取 NASA Planetary Fact Sheets / 公开地球与行星物理量级。
 */

export interface InteriorLayer {
  name: string;
  /** 归一化外半径（0~1） */
  outerFraction: number;
  color: string;
  emissive?: string;
  tempLabel: string;
  composition: string;
}

export interface BodyInterior {
  bodyId: string;
  title: string;
  layers: readonly InteriorLayer[];
}

export const BODY_INTERIORS: Record<string, BodyInterior> = {
  sun: {
    bodyId: 'sun',
    title: '太阳内部结构',
    layers: [
      { name: '核聚变核心', outerFraction: 0.25, color: '#ffffff', emissive: '#fff9e6', tempLabel: '约 1,500 万 K', composition: '高温高压氢/氦等离子体' },
      { name: '辐射区', outerFraction: 0.70, color: '#ffd166', emissive: '#f59e0b', tempLabel: '700 万→200 万 K', composition: '光子随机漫步辐射传热' },
      { name: '对流区', outerFraction: 0.99, color: '#f97316', emissive: '#ea580c', tempLabel: '200 万→5,778 K', composition: '沸腾等离子体对流元胞' },
    ],
  },
  earth: {
    bodyId: 'earth',
    title: '地球内部圈层',
    layers: [
      { name: '固态内核', outerFraction: 0.19, color: '#fef08a', emissive: '#facc15', tempLabel: '约 5,400 °C', composition: '高压固态铁镍合金（R≈1,220 km）' },
      { name: '液态外核', outerFraction: 0.55, color: '#f97316', emissive: '#ea580c', tempLabel: '4,000–5,000 °C', composition: '对流液态铁镍，产生地磁场' },
      { name: '硅酸盐地幔', outerFraction: 0.96, color: '#b91c1c', emissive: '#7f1d1d', tempLabel: '1,000–3,700 °C', composition: '高温塑性橄榄岩，驱动板块运动' },
      { name: '岩石地壳', outerFraction: 0.995, color: '#475569', tempLabel: '地表–400 °C', composition: '花岗岩/玄武岩薄壳（5–70 km）' },
    ],
  },
  moon: {
    bodyId: 'moon',
    title: '月球内部结构',
    layers: [
      { name: '固态铁内核', outerFraction: 0.14, color: '#fbbf24', emissive: '#d97706', tempLabel: '约 1,400 °C', composition: '致密铁核心（R≈240 km）' },
      { name: '液态外核与熔融层', outerFraction: 0.28, color: '#ea580c', emissive: '#9a3412', tempLabel: '约 1,200 °C', composition: '部分熔融富铁过渡层' },
      { name: '月幔', outerFraction: 0.95, color: '#78716c', tempLabel: '500–1,100 °C', composition: '橄榄石与辉石为主的岩石幔' },
      { name: '月壳', outerFraction: 0.995, color: '#a8a29e', tempLabel: '−170–120 °C', composition: '斜长岩高地与玄武岩月海' },
    ],
  },
  mars: {
    bodyId: 'mars',
    title: '火星内部结构',
    layers: [
      { name: '液态铁镍硫核心', outerFraction: 0.52, color: '#f59e0b', emissive: '#b45309', tempLabel: '约 1,800 °C', composition: '洞察号地震仪测得较大液态核' },
      { name: '硅酸盐火幔', outerFraction: 0.95, color: '#9a3412', emissive: '#7c2d12', tempLabel: '800–1,500 °C', composition: '富铁硅酸盐岩石幔' },
      { name: '氧化铁玄武岩壳', outerFraction: 0.995, color: '#c2593f', tempLabel: '−63 °C 均温', composition: '厚约 24–72 km 的玄武岩壳' },
    ],
  },
  jupiter: {
    bodyId: 'jupiter',
    title: '木星内部结构',
    layers: [
      { name: '致密稀薄核', outerFraction: 0.22, color: '#e2e8f0', emissive: '#94a3b8', tempLabel: '约 24,000 °C', composition: '高压岩石、冰与金属重元素混合核' },
      { name: '液态金属氢层', outerFraction: 0.78, color: '#38bdf8', emissive: '#0284c7', tempLabel: '10,000–20,000 °C', composition: '超高压导电液态金属氢，产生超强磁场' },
      { name: '液态分子氢与大气', outerFraction: 0.99, color: '#d4b896', tempLabel: '−110 °C 顶层', composition: '氢 89% + 氦 10% + 氨云带' },
    ],
  },
  saturn: {
    bodyId: 'saturn',
    title: '土星内部结构',
    layers: [
      { name: '岩石冰混合核', outerFraction: 0.26, color: '#cbd5e1', emissive: '#64748b', tempLabel: '约 11,700 °C', composition: '约 9–22 倍地球质量的致密核心' },
      { name: '液态金属氢层', outerFraction: 0.60, color: '#60a5fa', emissive: '#2563eb', tempLabel: '6,000–10,000 °C', composition: '高压导电液态金属氢' },
      { name: '分子氢氦包层', outerFraction: 0.99, color: '#e5cf9b', tempLabel: '−140 °C 顶层', composition: '平均密度低于液态水的轻质气壳' },
    ],
  },
};
