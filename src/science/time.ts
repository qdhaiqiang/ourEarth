/**
 * 时间基准：儒略日与公历互转。
 * 数据基准：J2000.0 = JD 2451545.0 = 2000-01-01 12:00 TT（此处以 UTC 近似）。
 */

export const J2000 = 2451545.0;
export const UNIX_EPOCH_JD = 2440587.5;
export const MS_PER_DAY = 86400000;
export const DAYS_PER_JULIAN_CENTURY = 36525;

/** 高斯引力常数 k = 0.01720209895 rad/day，用于 a(AU) -> 平均运动 n */
export const GAUSSIAN_K = 0.01720209895;

/** 光行时：1 AU 的光传播秒数 */
export const LIGHT_TIME_S_PER_AU = 499.004784;

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/** 黄赤交角（J2000 平值） */
export const OBLIQUITY = 23.43928 * DEG_TO_RAD;

export function jdFromDate(date: Date): number {
  return date.getTime() / MS_PER_DAY + UNIX_EPOCH_JD;
}

export function dateFromJd(jd: number): Date {
  return new Date((jd - UNIX_EPOCH_JD) * MS_PER_DAY);
}

export function jdNow(): number {
  return jdFromDate(new Date());
}

/** ISO 日期（YYYY-MM-DD，按 UTC 零点）转儒略日 */
export function isoToJd(iso: string): number {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms)) throw new Error(`非法日期字符串: ${iso}`);
  return jdFromDate(new Date(ms));
}

/** 自 J2000 起的儒略世纪数 */
export function julianCenturies(jd: number): number {
  return (jd - J2000) / DAYS_PER_JULIAN_CENTURY;
}

export interface CalendarStamp {
  year: number;
  month: number;
  day: number;
  hour: number;
  iso: string;
}

export function stampFromJd(jd: number): CalendarStamp {
  const d = dateFromJd(jd);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    iso: `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
  };
}
