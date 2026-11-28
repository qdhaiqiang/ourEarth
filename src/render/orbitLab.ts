/**
 * 人造卫星与近地轨道 3D 实验室（/lab/orbits）。
 *
 * 挂在地球的 tiltGroup 下（赤道面与地球真实地轴倾角一致，但不随地表自转），
 * 因此地球同步卫星（GEO，周期 = 恒星日）会精确悬停在自转地球的同一经度上方，
 * 低轨卫星则会以高角速度飞越发光大洲轮廓。
 */

import * as THREE from 'three';

import {
  evaluateSatelliteOrbit,
  SATELLITE_PRESETS,
  satellitePositionEquatorial,
  SIDEREAL_DAY_SECONDS,
  type SatelliteOrbitMetrics,
} from '../science/satellites.js';
import { DEG_TO_RAD, RAD_TO_DEG } from '../science/time.js';
import { earthSpinRadians, latLonToLocal } from './earthFrame.js';
import { dotSprite } from './textures.js';

export type OrbitLabLayer = 'rings' | 'footprint' | 'links' | 'groundTrack';

export interface OrbitLabConfig {
  presetId: string | null;
  altitudeKm: number;
  inclinationDeg: number;
  count: number;
  planes: number;
  simSpeed: number; // 实时倍速（例如 60 = 1 分钟/秒）
}

export interface OrbitLabReading {
  config: OrbitLabConfig;
  metrics: SatelliteOrbitMetrics;
  primaryLatDeg: number;
  primaryLonDeg: number;
}

export interface OrbitPrimaryPose {
  position: THREE.Vector3;
  forward: THREE.Vector3;
  up: THREE.Vector3;
  earthCenter: THREE.Vector3;
}

export interface OrbitLab {
  setVisible(on: boolean): void;
  setConfig(partial: Partial<OrbitLabConfig>): void;
  applyPreset(presetId: string): OrbitLabConfig | null;
  setLayer(layer: OrbitLabLayer, on: boolean): void;
  orbitDisplayRadius(): number;
  primaryWorldPose(): OrbitPrimaryPose;
  update(dtSec: number, jd: number): OrbitLabReading;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

/** 将真实轨道高度（160–50,000 km）平滑映射到视觉清晰的三维半径 */
export function orbitDisplayRadiusForAltitude(altitudeKm: number, earthRadius: number): number {
  return earthRadius * (1.14 + 0.62 * Math.pow(Math.max(160, altitudeKm) / 1000, 0.47));
}

export function createOrbitLab(
  earthTiltGroup: THREE.Group,
  earthMesh: THREE.Mesh,
  earthRadius: number,
): OrbitLab {
  const root = new THREE.Group();
  root.name = 'layer:orbit-lab';
  root.visible = false;
  earthTiltGroup.add(root);

  const groundGroup = new THREE.Group();
  groundGroup.name = 'orbit-lab:ground-track';
  groundGroup.visible = false;
  earthMesh.add(groundGroup);

  const ringsGroup = new THREE.Group();
  ringsGroup.name = 'orbit-lab:rings';
  root.add(ringsGroup);

  const footprintGroup = new THREE.Group();
  footprintGroup.name = 'orbit-lab:footprint';
  root.add(footprintGroup);

  const linksGroup = new THREE.Group();
  linksGroup.name = 'orbit-lab:links';
  root.add(linksGroup);

  const satSprite = dotSprite(0.45, 64);

  // 主星高亮节点 + 星座批量点云
  const primaryMesh = new THREE.Mesh(
    new THREE.SphereGeometry(earthRadius * 0.048, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xf2b33d }),
  );
  primaryMesh.name = 'orbit-lab:primary-sat';
  root.add(primaryMesh);

  const primaryHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: satSprite,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  primaryHalo.scale.setScalar(earthRadius * 0.24);
  primaryMesh.add(primaryHalo);

  const MAX_SATS = 240;
  const satPositions = new Float32Array(MAX_SATS * 3);
  const satGeo = new THREE.BufferGeometry();
  satGeo.setAttribute('position', new THREE.BufferAttribute(satPositions, 3));
  const satMat = new THREE.PointsMaterial({
    color: 0x7ef2e2,
    size: 5.5,
    map: satSprite,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const satPoints = new THREE.Points(satGeo, satMat);
  satPoints.name = 'orbit-lab:constellation';
  satPoints.frustumCulled = false;
  root.add(satPoints);

  // 激光星间链路
  const linkPositions = new Float32Array(MAX_SATS * 4 * 3);
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.BufferAttribute(linkPositions, 3));
  const linkMat = new THREE.LineBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const linkLines = new THREE.LineSegments(linkGeo, linkMat);
  linkLines.name = 'orbit-lab:isl';
  linkLines.frustumCulled = false;
  linksGroup.add(linkLines);

  // 星下点扫描覆盖锥 + 地表光环
  const coneGeo = new THREE.ConeGeometry(1, 1, 36, 1, true);
  coneGeo.translate(0, -0.5, 0); // 顶点在原点，底面在 y = -1
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coneMesh = new THREE.Mesh(coneGeo, coneMat);
  footprintGroup.add(coneMesh);

  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  const footRing = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  footprintGroup.add(footRing);

  const layerState: Record<OrbitLabLayer, boolean> = {
    rings: true,
    footprint: true,
    links: true,
    groundTrack: true,
  };

  let config: OrbitLabConfig = {
    presetId: 'starlink',
    altitudeKm: 550,
    inclinationDeg: 53,
    count: 144,
    planes: 12,
    simSpeed: 120,
  };
  let metrics = evaluateSatelliteOrbit(config.altitudeKm, config.inclinationDeg);
  let simElapsedSec = 0;
  let lastGroundTrackSpin = Number.NaN;
  let groundTrackLine: THREE.Line | null = null;
  let ringMaterials: THREE.LineBasicMaterial[] = [];

  function rebuildRings() {
    while (ringsGroup.children.length > 0) {
      const child = ringsGroup.children[0]!;
      ringsGroup.remove(child);
      if (child instanceof THREE.Line) child.geometry.dispose();
    }
    for (const m of ringMaterials) m.dispose();
    ringMaterials = [];

    const radius = orbitDisplayRadiusForAltitude(config.altitudeKm, earthRadius);
    const visiblePlanes = Math.min(config.planes, 12);
    const primaryMat = new THREE.LineBasicMaterial({
      color: 0xf2b33d,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const shellMat = new THREE.LineBasicMaterial({
      color: 0x5ad1c0,
      transparent: true,
      opacity: visiblePlanes > 3 ? 0.22 : 0.42,
      depthWrite: false,
    });
    ringMaterials.push(primaryMat, shellMat);

    for (let p = 0; p < visiblePlanes; p++) {
      const raanDeg = (p / config.planes) * 360;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s < 128; s++) {
        const [x, y, z] = satellitePositionEquatorial(radius, config.inclinationDeg, raanDeg, (s / 128) * 360);
        pts.push(new THREE.Vector3(x, y, z));
      }
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        p === 0 ? primaryMat : shellMat,
      );
      ringsGroup.add(line);
    }
  }

  function rebuildGroundTrack(earthSpinRad: number) {
    if (groundTrackLine) {
      groundGroup.remove(groundTrackLine);
      groundTrackLine.geometry.dispose();
      (groundTrackLine.material as THREE.Material).dispose();
      groundTrackLine = null;
    }
    const pts: THREE.Vector3[] = [];
    const steps = 160;
    const spanSec = metrics.periodSeconds * (metrics.isGeosynchronous ? 1 : 1.35);
    const earthRateRadPerSec = (Math.PI * 2) / SIDEREAL_DAY_SECONDS;
    for (let i = 0; i <= steps; i++) {
      const dt = (i / steps) * spanSec;
      const uDeg = (dt / metrics.periodSeconds) * 360;
      const [x, y, z] = satellitePositionEquatorial(1, config.inclinationDeg, 0, uDeg);
      const latDeg = Math.asin(Math.max(-1, Math.min(1, y))) * RAD_TO_DEG;
      const eciLonRad = Math.atan2(z, -x);
      const bodyLonDeg = (eciLonRad - (earthSpinRad + earthRateRadPerSec * dt)) * RAD_TO_DEG;
      pts.push(latLonToLocal(latDeg, bodyLonDeg, earthRadius * 1.008));
    }
    groundTrackLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    groundGroup.add(groundTrackLine);
  }

  function applyLayerVisibility() {
    ringsGroup.visible = layerState.rings;
    footprintGroup.visible = layerState.footprint;
    linksGroup.visible = layerState.links && config.count >= 4;
    groundGroup.visible = root.visible && layerState.groundTrack;
  }

  function recomputeModel() {
    metrics = evaluateSatelliteOrbit(config.altitudeKm, config.inclinationDeg);
    rebuildRings();
    lastGroundTrackSpin = Number.NaN;
    applyLayerVisibility();
  }

  recomputeModel();

  const tempSatPos = new THREE.Vector3();
  const tempDir = new THREE.Vector3();
  let lastBasePhaseDeg = 0;

  return {
    setVisible(on) {
      root.visible = on;
      applyLayerVisibility();
    },
    setConfig(partial) {
      config = {
        ...config,
        ...partial,
      };
      config.altitudeKm = Math.max(160, Math.min(50000, config.altitudeKm));
      config.inclinationDeg = Math.max(0, Math.min(180, config.inclinationDeg));
      config.count = Math.max(1, Math.min(MAX_SATS, Math.round(config.count)));
      config.planes = Math.max(1, Math.min(config.count, Math.round(config.planes)));
      recomputeModel();
    },
    applyPreset(presetId) {
      const preset = SATELLITE_PRESETS.find((item) => item.id === presetId);
      if (!preset) return null;
      config = {
        presetId: preset.id,
        altitudeKm: preset.altitudeKm,
        inclinationDeg: preset.inclinationDeg,
        count: preset.count,
        planes: preset.planes,
        simSpeed: preset.altitudeKm > 15000 ? 1800 : 120,
      };
      layerState.links = preset.interSatelliteLinks;
      recomputeModel();
      return { ...config };
    },
    setLayer(layer, on) {
      layerState[layer] = on;
      applyLayerVisibility();
    },
    orbitDisplayRadius() {
      return orbitDisplayRadiusForAltitude(config.altitudeKm, earthRadius);
    },
    primaryWorldPose() {
      root.updateWorldMatrix(true, false);
      const radius = orbitDisplayRadiusForAltitude(config.altitudeKm, earthRadius);
      const [nx, ny, nz] = satellitePositionEquatorial(radius, config.inclinationDeg, 0, lastBasePhaseDeg + 1.5);
      const curWorld = primaryMesh.getWorldPosition(new THREE.Vector3());
      const nextWorld = root.localToWorld(new THREE.Vector3(nx, ny, nz));
      const earthCenter = root.getWorldPosition(new THREE.Vector3());
      const forward = nextWorld.sub(curWorld).normalize();
      const up = curWorld.clone().sub(earthCenter).normalize();
      return { position: curWorld, forward, up, earthCenter };
    },
    update(dtSec, jd) {
      if (root.visible) simElapsedSec += dtSec * config.simSpeed;
      const radius = orbitDisplayRadiusForAltitude(config.altitudeKm, earthRadius);
      const basePhaseDeg = (simElapsedSec / metrics.periodSeconds) * 360;
      lastBasePhaseDeg = basePhaseDeg;
      const count = config.count;
      const planes = config.planes;
      const perPlane = Math.max(1, Math.ceil(count / planes));

      // 批量更新卫星点位
      let idx = 0;
      const grid: Array<Array<[number, number, number]>> = [];
      for (let p = 0; p < planes && idx < count; p++) {
        const raanDeg = (p / planes) * 360;
        const planeSats: Array<[number, number, number]> = [];
        for (let s = 0; s < perPlane && idx < count; s++) {
          const phaseStagger = (p / planes) * (360 / perPlane);
          const uDeg = basePhaseDeg + (s / perPlane) * 360 + phaseStagger;
          const pos = satellitePositionEquatorial(radius, config.inclinationDeg, raanDeg, uDeg);
          satPositions[idx * 3] = pos[0];
          satPositions[idx * 3 + 1] = pos[1];
          satPositions[idx * 3 + 2] = pos[2];
          planeSats.push(pos);
          idx++;
        }
        grid.push(planeSats);
      }
      satGeo.setDrawRange(0, idx);
      (satGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      // 主星位置 & 覆盖锥
      const p0 = grid[0]?.[0] ?? [radius, 0, 0];
      primaryMesh.position.set(p0[0], p0[1], p0[2]);
      tempSatPos.set(p0[0], p0[1], p0[2]);
      tempDir.copy(tempSatPos).normalize();

      const halfAngleRad = Math.min(metrics.footprintHalfAngleDeg * DEG_TO_RAD, Math.PI * 0.44);
      const surfaceCapR = Math.max(earthRadius * 0.14, earthRadius * Math.sin(halfAngleRad));
      const surfaceCapDist = earthRadius * Math.cos(halfAngleRad);
      const coneHeight = Math.max(0.05, radius - surfaceCapDist);

      coneMesh.position.copy(tempSatPos);
      coneMesh.quaternion.setFromUnitVectors(UP, tempDir);
      coneMesh.scale.set(surfaceCapR, coneHeight, surfaceCapR);

      footRing.position.copy(tempDir).multiplyScalar(Math.max(earthRadius * 1.007, surfaceCapDist));
      footRing.quaternion.setFromUnitVectors(UP, tempDir);
      footRing.scale.setScalar(surfaceCapR);

      // 星间链路（同轨前后 + 跨轨近邻）
      let segVerts = 0;
      if (linksGroup.visible && idx >= 4) {
        for (let p = 0; p < grid.length; p++) {
          const row = grid[p]!;
          for (let s = 0; s < row.length; s++) {
            const a = row[s]!;
            const b = row[(s + 1) % row.length]!;
            if (segVerts + 2 <= MAX_SATS * 4) {
              linkPositions[segVerts * 3] = a[0];
              linkPositions[segVerts * 3 + 1] = a[1];
              linkPositions[segVerts * 3 + 2] = a[2];
              linkPositions[(segVerts + 1) * 3] = b[0];
              linkPositions[(segVerts + 1) * 3 + 1] = b[1];
              linkPositions[(segVerts + 1) * 3 + 2] = b[2];
              segVerts += 2;
            }
            if (grid.length > 1) {
              const nextRow = grid[(p + 1) % grid.length]!;
              const c = nextRow[s % nextRow.length];
              if (c && segVerts + 2 <= MAX_SATS * 4) {
                linkPositions[segVerts * 3] = a[0];
                linkPositions[segVerts * 3 + 1] = a[1];
                linkPositions[segVerts * 3 + 2] = a[2];
                linkPositions[(segVerts + 1) * 3] = c[0];
                linkPositions[(segVerts + 1) * 3 + 1] = c[1];
                linkPositions[(segVerts + 1) * 3 + 2] = c[2];
                segVerts += 2;
              }
            }
          }
        }
      }
      linkGeo.setDrawRange(0, segVerts);
      (linkGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

      const spinRad = earthSpinRadians(jd);
      if (root.visible && (Number.isNaN(lastGroundTrackSpin) || Math.abs(spinRad - lastGroundTrackSpin) > 0.25)) {
        lastGroundTrackSpin = spinRad;
        rebuildGroundTrack(spinRad);
      }

      const primaryLatDeg = Math.asin(Math.max(-1, Math.min(1, tempDir.y))) * RAD_TO_DEG;
      const eciLonRad = Math.atan2(tempDir.z, -tempDir.x);
      const primaryLonDeg = (((eciLonRad - spinRad) * RAD_TO_DEG + 540) % 360) - 180;

      return {
        config: { ...config },
        metrics,
        primaryLatDeg,
        primaryLonDeg,
      };
    },
    dispose() {
      root.removeFromParent();
      groundGroup.removeFromParent();
      if (groundTrackLine) {
        groundTrackLine.geometry.dispose();
        (groundTrackLine.material as THREE.Material).dispose();
      }
      for (const m of ringMaterials) m.dispose();
      ringsGroup.traverse((o) => {
        if (o instanceof THREE.Line) o.geometry.dispose();
      });
      primaryMesh.geometry.dispose();
      (primaryMesh.material as THREE.Material).dispose();
      primaryHalo.material.dispose();
      satGeo.dispose();
      satMat.dispose();
      linkGeo.dispose();
      linkMat.dispose();
      coneGeo.dispose();
      coneMat.dispose();
      footRing.geometry.dispose();
      (footRing.material as THREE.Material).dispose();
      satSprite.dispose();
    },
  };
}
