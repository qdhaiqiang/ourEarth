import * as THREE from 'three';

import { STANDISH } from '../data/bodies.js';
import { DEG_TO_RAD, RAD_TO_DEG } from '../science/time.js';
import {
  ellipseToEcliptic,
  J2000_JD,
  standishElements,
  wrapAngle,
} from '../science/orbits.js';
import { normalizeDeg } from '../science/solarGeometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
export const REAL_EARTH_OBLIQUITY_DEG = 23.44;
const EARTH_ROTATION_HOURS = 23.9345;

export function earthPoleForObliquity(obliquityDeg = REAL_EARTH_OBLIQUITY_DEG): THREE.Vector3 {
  const rad = obliquityDeg * DEG_TO_RAD;
  return new THREE.Vector3(0, Math.cos(rad), -Math.sin(rad));
}

export function earthTiltQuaternion(obliquityDeg = REAL_EARTH_OBLIQUITY_DEG): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(UP, earthPoleForObliquity(obliquityDeg));
}

export const EARTH_POLE_SCENE = earthPoleForObliquity(REAL_EARTH_OBLIQUITY_DEG);
export const EARTH_TILT_QUATERNION = earthTiltQuaternion(REAL_EARTH_OBLIQUITY_DEG);
export const EARTH_TILT_INVERSE = EARTH_TILT_QUATERNION.clone().invert();

export function earthSunDirectionScene(jd: number): THREE.Vector3 {
  const elements = standishElements(STANDISH.Earth, jd);
  const position: [number, number, number] = [0, 0, 0];
  ellipseToEcliptic(elements, position);
  return new THREE.Vector3(-position[0], -position[2], position[1]).normalize();
}

const j2000SunInTiltFrame = earthSunDirectionScene(J2000_JD).applyQuaternion(EARTH_TILT_INVERSE);

/** 让 J2000 正午的本初子午线对准太阳，之后只靠儒略日驱动，拖动时间不会丢相位。 */
export const EARTH_SPIN_OFFSET = Math.atan2(j2000SunInTiltFrame.z, -j2000SunInTiltFrame.x);

export function earthSpinRadians(jd: number): number {
  const sidereal = ((jd - J2000_JD) * 24 / EARTH_ROTATION_HOURS) * Math.PI * 2;
  return wrapAngle(sidereal + EARTH_SPIN_OFFSET);
}

export function earthSunInTiltFrame(jd: number, obliquityDeg = REAL_EARTH_OBLIQUITY_DEG): THREE.Vector3 {
  const inv = obliquityDeg === REAL_EARTH_OBLIQUITY_DEG
    ? EARTH_TILT_INVERSE
    : earthTiltQuaternion(obliquityDeg).invert();
  return earthSunDirectionScene(jd).applyQuaternion(inv);
}

export function solarDeclinationDeg(jd: number, obliquityDeg = REAL_EARTH_OBLIQUITY_DEG): number {
  return Math.asin(Math.max(-1, Math.min(1, earthSunInTiltFrame(jd, obliquityDeg).y))) * RAD_TO_DEG;
}

export function subsolarLongitudeDeg(jd: number, obliquityDeg = REAL_EARTH_OBLIQUITY_DEG): number {
  const localSun = earthSunInTiltFrame(jd, obliquityDeg).applyAxisAngle(UP, -earthSpinRadians(jd));
  return normalizeDeg(Math.atan2(localSun.z, -localSun.x) * RAD_TO_DEG);
}

export function latLonToLocal(latDeg: number, lonDeg: number, radius = 1): THREE.Vector3 {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  return new THREE.Vector3(
    -Math.cos(lat) * Math.cos(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.sin(lon),
  ).multiplyScalar(radius);
}

export function orientDiscToDirection(object: THREE.Object3D, direction: THREE.Vector3): void {
  object.quaternion.setFromUnitVectors(Z_AXIS, direction);
}
