import { DEG_TO_RAD, RAD_TO_DEG, isoToJd } from './time.js';
import {
  ellipseToEcliptic,
  heliocentricLongitudeAU,
  standishElements,
} from './orbits.js';
import { STANDISH } from '../data/bodies.js';

export interface ObserverSolarGeometry {
  subsolarLatDeg: number;
  subsolarLonDeg: number;
  declinationDeg: number;
  hourAngleDeg: number;
  altitudeDeg: number;
  azimuthDeg: number;
  localSolarTimeHours: number;
  standardTimezoneOffsetHours: number;
  climateZone: string;
  sunriseHours: number | null;
  sunsetHours: number | null;
  dayLengthHours: number;
  phase: '极昼' | '极夜' | '白天' | '夜晚';
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function normalizeHour(hour: number): number {
  return ((hour % 24) + 24) % 24;
}

export function solarAltitudeDeg(latDeg: number, declinationDeg: number, hourAngleDeg: number): number {
  const lat = latDeg * DEG_TO_RAD;
  const decl = declinationDeg * DEG_TO_RAD;
  const hourAngle = hourAngleDeg * DEG_TO_RAD;
  const sinAltitude = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle);
  return Math.asin(Math.max(-1, Math.min(1, sinAltitude))) * RAD_TO_DEG;
}

/** 太阳方位角（0° 正北，90° 正东，180° 正南，270° 正西） */
export function solarAzimuthDeg(latDeg: number, declinationDeg: number, hourAngleDeg: number): number {
  const lat = latDeg * DEG_TO_RAD;
  const decl = declinationDeg * DEG_TO_RAD;
  const ha = hourAngleDeg * DEG_TO_RAD;
  const y = -Math.sin(ha) * Math.cos(decl);
  const x = Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(ha);
  return normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG);
}

/** 根据纬度与地轴倾角返回所属五带 */
export function climateZoneForLat(latDeg: number, obliquityDeg = 23.44): string {
  const absLat = Math.abs(latDeg);
  const tropic = Math.min(90, Math.max(0, obliquityDeg));
  const polar = Math.max(0, 90 - tropic);
  if (tropic > 0 && absLat <= tropic) return '热带（有太阳直射）';
  if (polar < 90 && absLat >= polar) return latDeg >= 0 ? '北寒带（有极昼极夜）' : '南寒带（有极昼极夜）';
  return latDeg >= 0 ? '北温带' : '南温带';
}

export function standardTimezoneOffsetHours(lonDeg: number): number {
  return Math.round(lonDeg / 15);
}

export function sunriseSunsetHours(latDeg: number, declinationDeg: number): {
  sunrise: number | null;
  sunset: number | null;
  dayLength: number;
} {
  const lat = latDeg * DEG_TO_RAD;
  const decl = declinationDeg * DEG_TO_RAD;
  const cosHourAngle = -Math.tan(lat) * Math.tan(decl);
  if (cosHourAngle <= -1) return { sunrise: null, sunset: null, dayLength: 24 };
  if (cosHourAngle >= 1) return { sunrise: null, sunset: null, dayLength: 0 };
  const hourAngle = Math.acos(cosHourAngle) * RAD_TO_DEG;
  return {
    sunrise: 12 - hourAngle / 15,
    sunset: 12 + hourAngle / 15,
    dayLength: (hourAngle * 2) / 15,
  };
}

export function observerSolarGeometry(
  latDeg: number,
  lonDeg: number,
  subsolarLonDeg: number,
  declinationDeg: number,
  obliquityDeg = 23.44,
): ObserverSolarGeometry {
  const hourAngleDeg = ((lonDeg - subsolarLonDeg + 540) % 360) - 180;
  const altitudeDeg = solarAltitudeDeg(latDeg, declinationDeg, hourAngleDeg);
  const azimuthDeg = solarAzimuthDeg(latDeg, declinationDeg, hourAngleDeg);
  const { sunrise, sunset, dayLength } = sunriseSunsetHours(latDeg, declinationDeg);
  const phase = dayLength === 24 ? '极昼' : dayLength === 0 ? '极夜' : altitudeDeg > 0 ? '白天' : '夜晚';
  return {
    subsolarLatDeg: declinationDeg,
    subsolarLonDeg: normalizeDeg(subsolarLonDeg),
    declinationDeg,
    hourAngleDeg,
    altitudeDeg,
    azimuthDeg,
    localSolarTimeHours: normalizeHour(12 + hourAngleDeg / 15),
    standardTimezoneOffsetHours: standardTimezoneOffsetHours(lonDeg),
    climateZone: climateZoneForLat(latDeg, obliquityDeg),
    sunriseHours: sunrise,
    sunsetHours: sunset,
    dayLengthHours: dayLength,
    phase,
  };
}

export function apparentSolarLongitudeDeg(jd: number): number {
  const elements = standishElements(STANDISH.Earth, jd);
  const position: [number, number, number] = [0, 0, 0];
  ellipseToEcliptic(elements, position);
  return normalizeDeg(heliocentricLongitudeAU(position[0], position[1]) + 180);
}

export function findSolarEvent(year: number, targetLongitudeDeg: number): number {
  const start = isoToJd(`${year}-01-01`);
  const end = isoToJd(`${year + 1}-01-01`);
  const step = 0.25;
  let previousJd = start;
  let previousDelta = ((apparentSolarLongitudeDeg(start) - targetLongitudeDeg + 540) % 360) - 180;
  for (let jd = start + step; jd <= end; jd += step) {
    const delta = ((apparentSolarLongitudeDeg(jd) - targetLongitudeDeg + 540) % 360) - 180;
    if (previousDelta < 0 && delta >= 0) {
      let low = previousJd;
      let high = jd;
      for (let i = 0; i < 40; i++) {
        const mid = (low + high) / 2;
        const midDelta = ((apparentSolarLongitudeDeg(mid) - targetLongitudeDeg + 540) % 360) - 180;
        if (midDelta < 0) low = mid;
        else high = mid;
      }
      return (low + high) / 2;
    }
    previousJd = jd;
    previousDelta = delta;
  }
  throw new Error(`无法在 ${year} 年找到太阳黄经 ${targetLongitudeDeg} 的节气`);
}

export function formatHour(hour: number | null): string {
  if (hour === null) return '—';
  const totalMinutes = Math.round(hour * 60);
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
