/**
 * Phase 2 地球深时地质与大气气候 3D 可视化套件（挂在地球自转网格 earth.mesh 上）：
 * - P2-01：2.5 亿年大陆漂移（盘古大陆 → 现代 → 终极盘古金色发光古地理板块轮廓）
 * - P2-02：全球海平面上升（透亮海面膨胀壳 + 受淹沿海大都市珊瑚红预警脉动环）
 * - P2-03：大气垂直剖面「太空电梯」（沿观察点垂直升空的缆绳 + 轿厢信标 + 对流层/卡门线/空间站高度标环）
 * - P2-04：科氏力台风/飓风气旋（5 条对数螺线云臂：北逆南顺，赤道不旋转）
 */

import * as THREE from 'three';

import { CONTINENT_OUTLINES } from '../data/geography.js';
import {
  COASTAL_RISK_CITIES,
  evaluateContinentalDrift,
  evaluateCoriolis,
  evaluateSeaLevelRise,
} from '../science/earthSystems.js';
import { latLonToLocal } from './earthFrame.js';

export interface EarthPhase2Rig {
  setVisible(on: boolean): void;
  setDriftAge(ageMa: number): void;
  setSeaLevel(riseMeters: number): void;
  setElevator(latDeg: number, lonDeg: number, altitudeKm: number, active: boolean): void;
  triggerCyclone(latDeg: number, lonDeg: number): void;
  update(dtSec: number): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function continentPlateKey(name: string): string {
  if (name.includes('北美')) return 'north-america';
  if (name.includes('南美')) return 'south-america';
  if (name.includes('非') || name.includes('马达加斯加')) return 'africa';
  if (name.includes('澳') || name.includes('新西')) return 'australia';
  if (name.includes('南极')) return 'antarctica';
  if (name.includes('格陵兰')) return 'greenland';
  return 'eurasia';
}

export function createEarthPhase2Rig(earthMesh: THREE.Mesh, radius: number): EarthPhase2Rig {
  const root = new THREE.Group();
  root.name = 'earth-lab:phase2';
  root.visible = false;
  earthMesh.add(root);

  // ---------- P2-01：2.5 亿年大陆漂移古地理轮廓 ----------
  const driftGroup = new THREE.Group();
  driftGroup.name = 'earth-phase2:drift';
  driftGroup.visible = false;
  root.add(driftGroup);

  const driftMat = new THREE.LineBasicMaterial({
    color: 0xf2b33d,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const driftEntries: Array<{
    plateKey: string;
    points: ReadonlyArray<readonly [number, number]>;
    closed: boolean;
    line: THREE.Line;
  }> = [];

  for (const poly of CONTINENT_OUTLINES) {
    const pts = poly.points.map(([lat, lon]) => latLonToLocal(lat, lon, radius * 1.012));
    if (poly.closed && pts.length > 0) pts.push(pts[0]!.clone());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, driftMat);
    driftGroup.add(line);
    driftEntries.push({
      plateKey: continentPlateKey(poly.name),
      points: poly.points,
      closed: poly.closed,
      line,
    });
  }

  // ---------- P2-02：全球海平面上升壳 + 受淹沿海城市预警环 ----------
  const seaGroup = new THREE.Group();
  seaGroup.name = 'earth-phase2:sea-level';
  seaGroup.visible = false;
  root.add(seaGroup);

  const seaShellMat = new THREE.MeshBasicMaterial({
    color: 0x3ac6e8,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const seaShell = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.011, 44, 32), seaShellMat);
  seaGroup.add(seaShell);

  const floodRingGeo = new THREE.RingGeometry(radius * 0.028, radius * 0.052, 24);
  floodRingGeo.rotateX(-Math.PI / 2);
  const floodMat = new THREE.MeshBasicMaterial({
    color: 0xff6b57,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floodMarkers = COASTAL_RISK_CITIES.map((city) => {
    const mesh = new THREE.Mesh(floodRingGeo, floodMat);
    const normal = latLonToLocal(city.lat, city.lon).normalize();
    mesh.position.copy(normal).multiplyScalar(radius * 1.014);
    mesh.quaternion.setFromUnitVectors(UP, normal);
    mesh.visible = false;
    seaGroup.add(mesh);
    return { city, mesh };
  });

  // ---------- P2-03：大气垂直剖面「太空电梯」 ----------
  const elevatorGroup = new THREE.Group();
  elevatorGroup.name = 'earth-phase2:elevator';
  elevatorGroup.visible = false;
  root.add(elevatorGroup);

  const maxElevH = radius * 0.65;
  const tether = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, radius * 1.005, 0),
      new THREE.Vector3(0, radius * 1.005 + maxElevH, 0),
    ]),
    new THREE.LineBasicMaterial({ color: 0x5ad1c0, transparent: true, opacity: 0.82, depthWrite: false }),
  );
  const cabin = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.036, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xf2b33d }),
  );
  elevatorGroup.add(tether, cabin);

  // 卡门线（100 km）与空间站（400 km）参考光环
  const elevRingGeo = new THREE.RingGeometry(radius * 0.05, radius * 0.064, 28);
  elevRingGeo.rotateX(-Math.PI / 2);
  const karmanRing = new THREE.Mesh(
    elevRingGeo,
    new THREE.MeshBasicMaterial({ color: 0x63c7ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  );
  karmanRing.position.y = radius * 1.005 + (100 / 500) * maxElevH;
  const issRing = new THREE.Mesh(
    elevRingGeo,
    new THREE.MeshBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }),
  );
  issRing.position.y = radius * 1.005 + (400 / 500) * maxElevH;
  elevatorGroup.add(karmanRing, issRing);

  // ---------- P2-04：科氏力台风/飓风 3D 螺旋气旋 ----------
  const cycloneGroup = new THREE.Group();
  cycloneGroup.name = 'earth-phase2:cyclone';
  cycloneGroup.visible = false;
  root.add(cycloneGroup);

  const cycloneSpin = new THREE.Group();
  cycloneSpin.position.y = radius * 1.016;
  cycloneGroup.add(cycloneSpin);

  const cycloneArms: THREE.Line[] = [];
  const cycloneMat = new THREE.LineBasicMaterial({
    color: 0x8ef7ea,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let arm = 0; arm < 5; arm++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 28; i++) {
      pts.push(new THREE.Vector3());
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cycloneMat);
    cycloneSpin.add(line);
    cycloneArms.push(line);
  }
  let cycloneDir: 'ccw' | 'cw' | 'none' = 'ccw';
  let cycloneTimer = 0;

  function rebuildCycloneGeometry(dir: 'ccw' | 'cw' | 'none') {
    const sign = dir === 'ccw' ? 1 : dir === 'cw' ? -1 : 0;
    for (let arm = 0; arm < cycloneArms.length; arm++) {
      const baseAng = (arm / cycloneArms.length) * Math.PI * 2;
      const attr = cycloneArms[arm]!.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const r = radius * (0.025 + t * 0.19);
        const theta = baseAng + sign * t * 3.6;
        attr.setXYZ(i, Math.cos(theta) * r, 0.002 * radius, Math.sin(theta) * r);
      }
      attr.needsUpdate = true;
    }
  }

  let pulseClock = 0;

  return {
    setVisible(on) {
      root.visible = on;
    },
    setDriftAge(ageMa) {
      const active = Math.abs(ageMa) >= 1;
      driftGroup.visible = active;
      if (!active) return;
      const info = evaluateContinentalDrift(ageMa);
      for (const entry of driftEntries) {
        const off = info.offsets[entry.plateKey] ?? { dLat: 0, dLon: 0 };
        const attr = entry.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < entry.points.length; i++) {
          const [lat, lon] = entry.points[i]!;
          const nLat = Math.max(-88, Math.min(88, lat + off.dLat));
          const nLon = lon + off.dLon;
          const v = latLonToLocal(nLat, nLon, radius * 1.012);
          attr.setXYZ(i, v.x, v.y, v.z);
        }
        if (entry.closed && entry.points.length > 0) {
          const [lat0, lon0] = entry.points[0]!;
          const v0 = latLonToLocal(Math.max(-88, Math.min(88, lat0 + off.dLat)), lon0 + off.dLon, radius * 1.012);
          attr.setXYZ(entry.points.length, v0.x, v0.y, v0.z);
        }
        attr.needsUpdate = true;
      }
    },
    setSeaLevel(riseMeters) {
      const m = evaluateSeaLevelRise(riseMeters);
      const on = m.riseMeters > 0;
      seaGroup.visible = on;
      seaShellMat.opacity = on ? 0.06 + (m.riseMeters / 66) * 0.2 : 0;
      const floodedIds = new Set(m.floodedCities.map((c) => c.id));
      for (const item of floodMarkers) {
        item.mesh.visible = on && floodedIds.has(item.city.id);
      }
    },
    setElevator(latDeg, lonDeg, altitudeKm, active) {
      elevatorGroup.visible = active;
      if (!active) return;
      const normal = latLonToLocal(latDeg, lonDeg).normalize();
      elevatorGroup.quaternion.setFromUnitVectors(UP, normal);
      const frac = Math.max(0, Math.min(1, altitudeKm / 500));
      cabin.position.set(0, radius * 1.005 + frac * maxElevH, 0);
    },
    triggerCyclone(latDeg, lonDeg) {
      const c = evaluateCoriolis(latDeg);
      cycloneDir = c.rotationDir;
      cycloneTimer = 10.0;
      const normal = latLonToLocal(latDeg, lonDeg).normalize();
      cycloneGroup.quaternion.setFromUnitVectors(UP, normal);
      rebuildCycloneGeometry(cycloneDir);
      cycloneGroup.visible = true;
    },
    update(dtSec) {
      if (!root.visible) return;
      pulseClock += dtSec;
      if (seaGroup.visible) {
        const s = 0.85 + 0.35 * Math.sin(pulseClock * 3.2);
        for (const item of floodMarkers) {
          if (item.mesh.visible) item.mesh.scale.setScalar(s);
        }
      }
      if (cycloneGroup.visible) {
        cycloneTimer -= dtSec;
        const omega = cycloneDir === 'ccw' ? 2.4 : cycloneDir === 'cw' ? -2.4 : 0;
        cycloneSpin.rotation.y += omega * dtSec;
        if (cycloneTimer <= 0) cycloneGroup.visible = false;
      }
    },
    dispose() {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose();
        }
      });
    },
  };
}
