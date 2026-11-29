/**
 * P3-03：虚拟望远镜目镜光学参数计算（瑞利衍射极限 θ = 1.22λ/D 与极限星等）。
 */

export type TelescopeId = 'off' | 'binoculars' | 'dob8' | 'hubble' | 'jwst';

export interface TelescopeSpec {
  id: TelescopeId;
  name: string;
  apertureM: number;
  wavelengthNm: number;
  fovDeg: number;
  limitingMag: number;
  spaceBased: boolean;
  note: string;
}

export const TELESCOPE_SPECS: TelescopeSpec[] = [
  {
    id: 'off',
    name: '标准 3D 视口',
    apertureM: 0.007,
    wavelengthNm: 550,
    fovDeg: 46,
    limitingMag: 6.0,
    spaceBased: false,
    note: '关闭光学目镜遮罩，恢复全视口自由观测。',
  },
  {
    id: 'binoculars',
    name: '10×50 双筒望远镜',
    apertureM: 0.05,
    wavelengthNm: 550,
    fovDeg: 28,
    limitingMag: 10.5,
    spaceBased: false,
    note: '广角巡天利器，可清晰分辨木星四大伽利略卫星与月球大环形山。',
  },
  {
    id: 'dob8',
    name: '8 寸反射望远镜',
    apertureM: 0.203,
    wavelengthNm: 550,
    fovDeg: 18,
    limitingMag: 14.0,
    spaceBased: false,
    note: '经典业余深空口径，可直视土星卡西尼环缝与木星云带，受地球大气视宁度制约。',
  },
  {
    id: 'hubble',
    name: '哈勃太空望远镜',
    apertureM: 2.4,
    wavelengthNm: 550,
    fovDeg: 11,
    limitingMag: 31.0,
    spaceBased: true,
    note: '2.4 m 轨道主镜完全摆脱大气湍流，达到接近衍射极限的 0.058 角秒锐度。',
  },
  {
    id: 'jwst',
    name: '韦伯 JWST（6.5 m）',
    apertureM: 6.5,
    wavelengthNm: 2000,
    fovDeg: 8,
    limitingMag: 34.0,
    spaceBased: true,
    note: '18 块镀金六边形拼接主镜，标志性六芒星衍射星芒，工作在日地 L2 红外深空。',
  },
];

/** 计算瑞利角分辨率（角秒 arcsec）：θ = 1.22 * λ / D * 206265 */
export function rayleighArcsec(spec: TelescopeSpec): number {
  const lambdaM = spec.wavelengthNm * 1e-9;
  return (1.22 * lambdaM / spec.apertureM) * 206265;
}
