import * as THREE from 'three';

import type { PickableBody } from './solar.js';
import type { GeoOverlay } from './geoVectors.js';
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

  let observerLat = 31.23;
  let observerLon = 121.47;
  let continentsOn = true;
  let nightLightsOn = true;
  let auroraOn = true;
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
      geoOverlay.setContinentsVisible(on && continentsOn);
      geoOverlay.setBeaconsVisible(on && continentsOn);
      geoOverlay.setNightLightsVisible(on && nightLightsOn);
      geoOverlay.setAuroraVisible(on && auroraOn);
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
    update(jd) {
      const sunDirection = earthSunDirectionScene(jd);
      orientDiscToDirection(terminator, sunDirection);
      subsolar.position.copy(sunDirection).multiplyScalar(radius * 1.012);
      orientDiscToDirection(subsolarRing, sunDirection);

      // 将太阳方向变换到地球自转局部坐标系，驱动夜面城市灯光随晨昏线自适应亮暗
      const sunLocal = earthSunInTiltFrame(jd, obliquityDeg)
        .applyAxisAngle(UP, -earthSpinRadians(jd))
        .normalize();
      geoOverlay.updateSunLocal(sunLocal);
      geoOverlay.updateTime(performance.now() * 0.001);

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
      root.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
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
