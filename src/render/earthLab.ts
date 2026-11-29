import * as THREE from 'three';

import type { PickableBody } from './solar.js';
import type { GeoOverlay } from './geoVectors.js';
import { dotSprite } from './textures.js';
import { createEarthPhase2Rig } from './earthPhase2.js';
import { GEO_CITIES, GEO_LANDMARKS, type GeoCity } from '../data/geography.js';
import { RAD_TO_DEG } from '../science/time.js';
import {
  earthSpinRadians,
  earthSunDirectionScene,
  earthSunInTiltFrame,
  earthTiltQuaternion,
  latLonToLocal,
  orientDiscToDirection,
  REAL_EARTH_OBLIQUITY_DEG,
  solarDeclinationDeg,
  subsolarLongitudeDeg,
} from './earthFrame.js';
import {
  observerSolarGeometry,
  type ObserverSolarGeometry,
} from '../science/solarGeometry.js';

export type EarthLabLayer =
  | 'continents'
  | 'nightLights'
  | 'aurora'
  | 'magnetosphere'
  | 'winds'
  | 'plates'
  | 'currents'
  | 'grid'
  | 'terminator'
  | 'subsolar'
  | 'observer';

export interface EarthSurfacePick {
  latDeg: number;
  lonDeg: number;
  city?: GeoCity;
}

export interface EarthLab {
  setVisible(on: boolean): void;
  setObserver(latDeg: number, lonDeg: number): void;
  setObliquity(obliquityDeg: number): void;
  getObliquity(): number;
  setLayer(layer: EarthLabLayer, on: boolean): void;
  setRoute(lat1: number, lon1: number, lat2: number, lon2: number): void;
  clearRoute(): void;
  triggerImpact(latDeg: number, lonDeg: number, severity01: number): void;
  triggerCmeStorm(speedKmS: number): void;
  setDriftAge(ageMa: number): void;
  setSeaLevel(riseMeters: number): void;
  setElevator(altitudeKm: number, active: boolean): void;
  triggerCyclone(): void;
  update(jd: number): ObserverSolarGeometry;
  pickSurface(raycaster: THREE.Raycaster): EarthSurfacePick | null;
  observerDirectionScene(): THREE.Vector3;
  subsolarDirectionScene(jd: number): THREE.Vector3;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function lineFromPoints(points: THREE.Vector3[], material: THREE.LineBasicMaterial): THREE.Line {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
}

export function createEarthLab(
  earth: PickableBody,
  earthTiltGroup: THREE.Group,
  geoOverlay: GeoOverlay,
): EarthLab {
  const radius = earth.radiusUnits;
  const root = new THREE.Group();
  root.name = 'layer:earth-lab';
  root.visible = false;
  earth.group.add(root);

  const grid = new THREE.Group();
  grid.name = 'earth-lab:grid';
  grid.visible = false;
  earth.mesh.add(grid);

  const specialLatGroup = new THREE.Group();
  specialLatGroup.name = 'earth-lab:special-lats';
  grid.add(specialLatGroup);

  const gridMaterial = new THREE.LineBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const primeMeridianMaterial = new THREE.LineBasicMaterial({
    color: 0xf2b33d,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const specialMaterial = new THREE.LineBasicMaterial({
    color: 0xf2b33d,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  for (let lat = -60; lat <= 60; lat += 30) {
    const points: THREE.Vector3[] = [];
    for (let lon = -180; lon <= 180; lon += 3) {
      points.push(latLonToLocal(lat, lon, radius * 1.003));
    }
    grid.add(lineFromPoints(points, lat === 0 ? specialMaterial : gridMaterial));
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const points: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 3) {
      points.push(latLonToLocal(lat, lon, radius * 1.003));
    }
    grid.add(lineFromPoints(points, lon === 0 ? primeMeridianMaterial : gridMaterial));
  }

  function rebuildSpecialLats(obliquityDeg: number) {
    while (specialLatGroup.children.length > 0) {
      const child = specialLatGroup.children[0]!;
      specialLatGroup.remove(child);
      if (child instanceof THREE.Line) child.geometry.dispose();
    }
    const tropic = Math.min(89, Math.max(0.5, obliquityDeg));
    const polar = Math.max(1, 90 - tropic);
    const lats = obliquityDeg < 0.5 ? [] : [-polar, -tropic, tropic, polar];
    for (const lat of lats) {
      const points: THREE.Vector3[] = [];
      for (let lon = -180; lon <= 180; lon += 3) {
        points.push(latLonToLocal(lat, lon, radius * 1.004));
      }
      specialLatGroup.add(lineFromPoints(points, specialMaterial));
    }
  }

  let obliquityDeg = REAL_EARTH_OBLIQUITY_DEG;
  rebuildSpecialLats(obliquityDeg);

  const terminatorPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 160; i++) {
    const angle = (i / 160) * Math.PI * 2;
    terminatorPoints.push(new THREE.Vector3(
      Math.cos(angle) * radius * 1.008,
      Math.sin(angle) * radius * 1.008,
      0,
    ));
  }
  const terminator = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(terminatorPoints),
    new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  terminator.name = 'earth-lab:terminator';
  root.add(terminator);

  const subsolar = new THREE.Group();
  subsolar.name = 'earth-lab:subsolar';
  const subsolarDot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.036, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd77a }),
  );
  const subsolarRing = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.06, radius * 0.078, 40),
    new THREE.MeshBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }),
  );
  subsolar.add(subsolarDot, subsolarRing);
  root.add(subsolar);

  // 3D 地球磁层偶极磁力线 + 向日面弓激波 + 太阳风粒子流（+Z 指向太阳）
  const magnetosphere = new THREE.Group();
  magnetosphere.name = 'earth-lab:magnetosphere';
  magnetosphere.visible = false;
  const innerFieldMat = new THREE.LineBasicMaterial({
    color: 0x63c7ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerFieldMat = new THREE.LineBasicMaterial({
    color: 0x9b82ff,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const shell of [
    { L: 2.05, mat: innerFieldMat },
    { L: 2.95, mat: outerFieldMat },
  ]) {
    const planes = 12;
    for (let p = 0; p < planes; p++) {
      const phi = (p / planes) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 44; s++) {
        const lam = -1.16 + (s / 44) * 2.32;
        const cosL = Math.cos(lam);
        const r = shell.L * radius * cosL * cosL;
        const x = r * cosL * Math.sin(phi);
        let y = r * Math.sin(lam);
        let z = r * cosL * Math.cos(phi);
        if (z > 0) z *= 0.66;
        else {
          z *= 1.85;
          y *= 1.08;
        }
        pts.push(new THREE.Vector3(x, y, z));
      }
      magnetosphere.add(lineFromPoints(pts, shell.mat));
    }
  }
  const bowShockMat = new THREE.LineBasicMaterial({
    color: 0xf2b33d,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const roll of [0, Math.PI / 3, (Math.PI * 2) / 3]) {
    const pts: THREE.Vector3[] = [];
    for (let i = -24; i <= 24; i++) {
      const u = (i / 24) * 2.55;
      const rho = Math.abs(u) * radius;
      const z = (2.35 - 0.56 * u * u) * radius;
      const sign = u < 0 ? -1 : 1;
      pts.push(new THREE.Vector3(sign * rho * Math.cos(roll), sign * rho * Math.sin(roll), z));
    }
    magnetosphere.add(lineFromPoints(pts, bowShockMat));
  }
  const WIND_COUNT = 220;
  const windPositions = new Float32Array(WIND_COUNT * 3);
  const windSeeds = new Float32Array(WIND_COUNT * 3); // [phase, radial, angle]
  let wSeed = 42019;
  const nextRand = () => {
    wSeed = (wSeed * 1664525 + 1013904223) >>> 0;
    return wSeed / 4294967296;
  };
  for (let i = 0; i < WIND_COUNT; i++) {
    windSeeds[i * 3] = nextRand();
    windSeeds[i * 3 + 1] = 0.25 + nextRand() * 2.5;
    windSeeds[i * 3 + 2] = nextRand() * Math.PI * 2;
  }
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPositions, 3));
  const windSprite = dotSprite(0.42, 32);
  const windMat = new THREE.PointsMaterial({
    color: 0xffd27a,
    size: 4.2,
    map: windSprite,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const windPoints = new THREE.Points(windGeo, windMat);
  windPoints.frustumCulled = false;
  magnetosphere.add(windPoints);

  // P1-04 太阳耀斑 / CME 日冕物质抛射高能等离子体波前（沿 +Z → -Z 撞击磁层顶）
  const cmeWaveMat = new THREE.MeshBasicMaterial({
    color: 0xff8c3a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const cmeWave = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 2.55, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.42),
    cmeWaveMat,
  );
  cmeWave.rotation.x = Math.PI / 2;
  cmeWave.visible = false;
  magnetosphere.add(cmeWave);
  let cmeStorm: { startMs: number; intensity: number } | null = null;
  root.add(magnetosphere);

  const observer = new THREE.Group();
  observer.name = 'earth-lab:observer';
  observer.visible = false;
  const observerDot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.042, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x5ad1c0 }),
  );
  observerDot.position.y = radius * 0.17;
  const observerStem = lineFromPoints(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, radius * 0.17, 0)],
    new THREE.LineBasicMaterial({ color: 0x5ad1c0, transparent: true, opacity: 0.92, depthWrite: false }),
  );
  observer.add(observerStem, observerDot);
  earth.mesh.add(observer);

  // 小行星撞击 3D 闪光与全球扩散冲击波环（挂在地球自转网格上，随地表固定位置扩散）
  const impactGroup = new THREE.Group();
  impactGroup.name = 'earth-lab:impact';
  impactGroup.visible = false;
  earth.mesh.add(impactGroup);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flashSphere = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.16, 18, 12), flashMat);
  impactGroup.add(flashSphere);

  const shockRings: Array<{ line: THREE.LineLoop; mat: THREE.LineBasicMaterial; delay: number }> = [];
  for (let w = 0; w < 3; w++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const mat = new THREE.LineBasicMaterial({
      color: w === 0 ? 0xff9b54 : w === 1 ? 0xf2b33d : 0x5ad1c0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat);
    impactGroup.add(line);
    shockRings.push({ line, mat, delay: w * 0.45 });
  }
  let impactState: { startMs: number; normal: THREE.Vector3; severity: number } | null = null;
  const phase2Rig = createEarthPhase2Rig(earth.mesh, radius);
  let lastFrameMs = performance.now();
  let elevatorActive = false;
  let elevatorAltKm = 0;

  let observerLat = 31.23;
  let observerLon = 121.47;
  let continentsOn = true;
  let nightLightsOn = true;
  let auroraOn = true;
  let magnetosphereOn = false;
  let windsOn = false;
  let platesOn = false;
  let currentsOn = false;

  function placeObserver() {
    const normal = latLonToLocal(observerLat, observerLon).normalize();
    observer.position.copy(normal).multiplyScalar(radius * 1.006);
    observer.quaternion.setFromUnitVectors(UP, normal);
  }
  placeObserver();

  return {
    setVisible(on) {
      root.visible = on;
      grid.visible = on;
      observer.visible = on;
      phase2Rig.setVisible(on);
      geoOverlay.setContinentsVisible(on && continentsOn);
      geoOverlay.setBeaconsVisible(on && continentsOn);
      geoOverlay.setNightLightsVisible(on && nightLightsOn);
      geoOverlay.setAuroraVisible(on && auroraOn);
      magnetosphere.visible = on && magnetosphereOn;
      geoOverlay.setWindsVisible(on && windsOn);
      geoOverlay.setPlatesVisible(on && platesOn);
      geoOverlay.setCurrentsVisible(on && currentsOn);
      if (!on) geoOverlay.clearRoute();
      if (!on && obliquityDeg !== REAL_EARTH_OBLIQUITY_DEG) {
        obliquityDeg = REAL_EARTH_OBLIQUITY_DEG;
        earthTiltGroup.quaternion.copy(earthTiltQuaternion(obliquityDeg));
        rebuildSpecialLats(obliquityDeg);
      }
    },
    setObserver(latDeg, lonDeg) {
      observerLat = Math.max(-90, Math.min(90, latDeg));
      observerLon = ((lonDeg + 540) % 360) - 180;
      placeObserver();
      if (elevatorActive) phase2Rig.setElevator(observerLat, observerLon, elevatorAltKm, true);
    },
    setObliquity(nextDeg) {
      obliquityDeg = Math.max(0, Math.min(90, nextDeg));
      earthTiltGroup.quaternion.copy(earthTiltQuaternion(obliquityDeg));
      rebuildSpecialLats(obliquityDeg);
    },
    getObliquity() {
      return obliquityDeg;
    },
    setLayer(layer, on) {
      if (layer === 'continents') {
        continentsOn = on;
        geoOverlay.setContinentsVisible(on && root.visible);
        geoOverlay.setBeaconsVisible(on && root.visible);
      }
      if (layer === 'nightLights') {
        nightLightsOn = on;
        geoOverlay.setNightLightsVisible(on && root.visible);
      }
      if (layer === 'aurora') {
        auroraOn = on;
        geoOverlay.setAuroraVisible(on && root.visible);
      }
      if (layer === 'magnetosphere') {
        magnetosphereOn = on;
        magnetosphere.visible = on && root.visible;
      }
      if (layer === 'winds') {
        windsOn = on;
        geoOverlay.setWindsVisible(on && root.visible);
      }
      if (layer === 'plates') {
        platesOn = on;
        geoOverlay.setPlatesVisible(on && root.visible);
      }
      if (layer === 'currents') {
        currentsOn = on;
        geoOverlay.setCurrentsVisible(on && root.visible);
      }
      if (layer === 'grid') grid.visible = on && root.visible;
      if (layer === 'terminator') terminator.visible = on;
      if (layer === 'subsolar') subsolar.visible = on;
      if (layer === 'observer') observer.visible = on && root.visible;
    },
    setRoute(lat1, lon1, lat2, lon2) {
      geoOverlay.setRoute(lat1, lon1, lat2, lon2);
    },
    clearRoute() {
      geoOverlay.clearRoute();
    },
    triggerImpact(latDeg, lonDeg, severity01) {
      const normal = latLonToLocal(latDeg, lonDeg).normalize();
      impactState = {
        startMs: performance.now(),
        normal,
        severity: Math.max(0.2, Math.min(1, severity01)),
      };
      impactGroup.visible = true;
      impactGroup.quaternion.setFromUnitVectors(UP, normal);
      flashSphere.position.set(0, radius * 1.015, 0);
    },
    triggerCmeStorm(speedKmS) {
      magnetosphereOn = true;
      auroraOn = true;
      magnetosphere.visible = root.visible;
      geoOverlay.setAuroraVisible(root.visible);
      cmeStorm = {
        startMs: performance.now(),
        intensity: Math.max(0.3, Math.min(1, (speedKmS - 400) / 1800)),
      };
      cmeWave.visible = true;
    },
    setDriftAge(ageMa) {
      phase2Rig.setDriftAge(ageMa);
    },
    setSeaLevel(riseMeters) {
      phase2Rig.setSeaLevel(riseMeters);
    },
    setElevator(altitudeKm, active) {
      elevatorActive = active;
      elevatorAltKm = altitudeKm;
      phase2Rig.setElevator(observerLat, observerLon, altitudeKm, active);
    },
    triggerCyclone() {
      phase2Rig.triggerCyclone(observerLat, observerLon);
    },
    update(jd) {
      const sunDirection = earthSunDirectionScene(jd);
      orientDiscToDirection(terminator, sunDirection);
      subsolar.position.copy(sunDirection).multiplyScalar(radius * 1.012);
      orientDiscToDirection(subsolarRing, sunDirection);
      if (magnetosphere.visible) {
        orientDiscToDirection(magnetosphere, sunDirection);
        let windSpeed = 0.00038;
        if (cmeStorm) {
          const el = (performance.now() - cmeStorm.startMs) * 0.001;
          const dur = 5.5;
          if (el < dur) {
            const p = el / dur;
            windSpeed = 0.00038 * (1 + 2.4 * cmeStorm.intensity * Math.sin(p * Math.PI));
            cmeWave.position.z = (4.8 - p * 8.2) * radius;
            cmeWave.scale.setScalar(0.85 + p * 0.75);
            cmeWaveMat.opacity = Math.sin(p * Math.PI) * (0.35 + 0.35 * cmeStorm.intensity);
            bowShockMat.opacity = 0.52 + 0.45 * Math.sin(p * Math.PI);
          } else {
            cmeStorm = null;
            cmeWave.visible = false;
            cmeWaveMat.opacity = 0;
            bowShockMat.opacity = 0.52;
          }
        }
        const t = performance.now() * windSpeed;
        for (let i = 0; i < WIND_COUNT; i++) {
          const prog = (windSeeds[i * 3]! + t) % 1;
          const z = (4.6 - prog * 9.8) * radius;
          const baseR = windSeeds[i * 3 + 1]! * radius;
          const ang = windSeeds[i * 3 + 2]!;
          // 遇到向日面弓激波（z < 2.35R）时向外偏转绕过磁层顶
          const shockR = z < 2.35 * radius ? Math.sqrt(Math.max(0, (2.35 * radius - z) / (0.56 / radius))) : 0;
          const r = Math.max(baseR, shockR * 1.04 + 0.18 * radius);
          windPositions[i * 3] = r * Math.cos(ang);
          windPositions[i * 3 + 1] = r * Math.sin(ang);
          windPositions[i * 3 + 2] = z;
        }
        (windGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      }

      // 将太阳方向变换到地球自转局部坐标系，驱动夜面城市灯光随晨昏线自适应亮暗
      const sunLocal = earthSunInTiltFrame(jd, obliquityDeg)
        .applyAxisAngle(UP, -earthSpinRadians(jd))
        .normalize();
      geoOverlay.updateSunLocal(sunLocal);
      const nowMs = performance.now();
      const dtSec = Math.min(0.064, (nowMs - lastFrameMs) * 0.001);
      lastFrameMs = nowMs;
      geoOverlay.updateTime(nowMs * 0.001);
      phase2Rig.update(dtSec);

      if (impactState && impactGroup.visible) {
        const elapsed = (performance.now() - impactState.startMs) * 0.001;
        const maxAngle = (0.32 + 1.55 * impactState.severity); // 弧度：高能撞击可扩散至半个地球以上
        const flashT = Math.max(0, 1 - elapsed / 1.4);
        flashMat.opacity = flashT * flashT * 0.95;
        flashSphere.scale.setScalar(0.4 + (1 - flashT) * (1.2 + impactState.severity * 1.8));
        let anyAlive = flashT > 0.01;
        for (const ring of shockRings) {
          const rt = (elapsed - ring.delay) / 3.8;
          if (rt > 0 && rt < 1) {
            anyAlive = true;
            const ang = rt * maxAngle;
            const ringR = Math.sin(ang) * radius * 1.014;
            const y = Math.cos(ang) * radius * 1.014;
            ring.line.position.set(0, y, 0);
            ring.line.scale.set(ringR, 1, ringR);
            ring.mat.opacity = (1 - rt) * 0.9;
          } else {
            ring.mat.opacity = 0;
          }
        }
        if (!anyAlive) {
          impactGroup.visible = false;
          impactState = null;
        }
      }

      return observerSolarGeometry(
        observerLat,
        observerLon,
        subsolarLongitudeDeg(jd, obliquityDeg),
        solarDeclinationDeg(jd, obliquityDeg),
        obliquityDeg,
      );
    },
    pickSurface(raycaster) {
      earth.mesh.updateWorldMatrix(true, false);
      const hits = raycaster.intersectObject(earth.mesh, false);
      if (!hits.length) return null;
      const local = earth.mesh.worldToLocal(hits[0]!.point.clone()).normalize();
      const latDeg = Math.asin(Math.max(-1, Math.min(1, local.y))) * RAD_TO_DEG;
      const lonDeg = Math.atan2(local.z, -local.x) * RAD_TO_DEG;
      // 距离地标城市或自然奇观 4.5° 以内时吸附选中
      let nearest: GeoCity | undefined;
      let bestDist = 4.5;
      const allPoints: GeoCity[] = [
        ...GEO_CITIES,
        ...GEO_LANDMARKS.map((lm) => ({
          id: lm.id,
          name: `${lm.name}（${lm.elevation}）`,
          region: lm.region,
          lat: lm.lat,
          lon: lm.lon,
          tzOffsetHours: Math.round(lm.lon / 15),
          note: lm.note,
        })),
      ];
      for (const city of allPoints) {
        const dLat = city.lat - latDeg;
        const dLon = ((city.lon - lonDeg + 540) % 360) - 180;
        const dist = Math.hypot(dLat, dLon * Math.cos(latDeg * Math.PI / 180));
        if (dist < bestDist) {
          bestDist = dist;
          nearest = city;
        }
      }
      return nearest
        ? { latDeg: nearest.lat, lonDeg: nearest.lon, city: nearest }
        : { latDeg, lonDeg };
    },
    observerDirectionScene() {
      earth.mesh.updateWorldMatrix(true, false);
      return observer.getWorldPosition(new THREE.Vector3()).sub(earth.group.position).normalize();
    },
    subsolarDirectionScene(jd) {
      return earthSunDirectionScene(jd);
    },
    dispose() {
      root.removeFromParent();
      grid.removeFromParent();
      observer.removeFromParent();
      phase2Rig.dispose();
      impactGroup.removeFromParent();
      impactGroup.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
      root.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
      windSprite.dispose();
      grid.traverse((object) => {
        if (object instanceof THREE.Line) object.geometry.dispose();
      });
      gridMaterial.dispose();
      primeMeridianMaterial.dispose();
      specialMaterial.dispose();
      observer.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
    },
  };
}
