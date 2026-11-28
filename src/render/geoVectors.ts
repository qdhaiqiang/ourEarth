/**
 * 地球表面发光地理矢量层：
 * - 细化大洲与岛屿轮廓
 * - 全球地标城市信标
 * - 昼夜自适应夜面城市灯光（GLSL Shader）
 * - 全球板块边界与火山地震带
 * - 全球表层洋流（暖流/寒流）
 * - 两点球面大圆航线弧（3D 悬浮发光路径）
 */

import * as THREE from 'three';

import {
  CONTINENT_OUTLINES,
  GEO_CITIES,
  GEO_LANDMARKS,
  NIGHT_CITY_LIGHTS,
  OCEAN_CURRENTS,
  TECTONIC_PLATES,
} from '../data/geography.js';
import { sampleGreatCirclePoints } from '../science/geography.js';
import { latLonToLocal } from './earthFrame.js';

export interface GeoOverlay {
  group: THREE.Group;
  setContinentsVisible(on: boolean): void;
  setBeaconsVisible(on: boolean): void;
  setNightLightsVisible(on: boolean): void;
  setPlatesVisible(on: boolean): void;
  setCurrentsVisible(on: boolean): void;
  setAuroraVisible(on: boolean): void;
  setWindsVisible(on: boolean): void;
  setRoute(lat1: number, lon1: number, lat2: number, lon2: number): void;
  clearRoute(): void;
  updateSunLocal(sunDirLocal: THREE.Vector3): void;
  updateTime(timeSec: number): void;
  dispose(): void;
}

export function createGeoOverlay(earthMesh: THREE.Mesh, radius: number): GeoOverlay {
  const group = new THREE.Group();
  group.name = 'layer:earth-geography';
  earthMesh.add(group);

  // ---- 1. 发光大洲与岛屿轮廓 ----
  const continents = new THREE.Group();
  continents.name = 'earth-geo:continents';
  continents.visible = false;
  group.add(continents);

  const lineMat = new THREE.LineBasicMaterial({
    color: 0x6ce5d5,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  for (const poly of CONTINENT_OUTLINES) {
    const pts = poly.points.map(([lat, lon]) => latLonToLocal(lat, lon, radius * 1.005));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = poly.closed ? new THREE.LineLoop(geo, lineMat) : new THREE.Line(geo, lineMat);
    line.name = `earth-geo:${poly.name}`;
    continents.add(line);
  }

  // ---- 2. 全球地标城市信标 ----
  const beacons = new THREE.Group();
  beacons.name = 'earth-geo:cities';
  beacons.visible = false;
  group.add(beacons);

  const dotGeo = new THREE.SphereGeometry(radius * 0.019, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xf2b33d });

  for (const city of GEO_CITIES) {
    const mesh = new THREE.Mesh(dotGeo, dotMat);
    mesh.position.copy(latLonToLocal(city.lat, city.lon, radius * 1.009));
    mesh.name = `earth-geo:city:${city.id}`;
    beacons.add(mesh);
  }

  const landmarkGeo = new THREE.OctahedronGeometry(radius * 0.022, 0);
  const landmarkMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  for (const lm of GEO_LANDMARKS) {
    const mesh = new THREE.Mesh(landmarkGeo, landmarkMat);
    mesh.position.copy(latLonToLocal(lm.lat, lm.lon, radius * 1.012));
    mesh.name = `earth-geo:landmark:${lm.id}`;
    beacons.add(mesh);
  }

  // ---- 3. 昼夜自适应夜面城市灯光（GLSL Shader） ----
  const lightPositions = new Float32Array(NIGHT_CITY_LIGHTS.length * 3);
  const lightNormals = new Float32Array(NIGHT_CITY_LIGHTS.length * 3);
  const lightWeights = new Float32Array(NIGHT_CITY_LIGHTS.length);

  NIGHT_CITY_LIGHTS.forEach(([lat, lon, weight], idx) => {
    const n = latLonToLocal(lat, lon, 1).normalize();
    lightNormals[idx * 3] = n.x;
    lightNormals[idx * 3 + 1] = n.y;
    lightNormals[idx * 3 + 2] = n.z;
    lightPositions[idx * 3] = n.x * radius * 1.006;
    lightPositions[idx * 3 + 1] = n.y * radius * 1.006;
    lightPositions[idx * 3 + 2] = n.z * radius * 1.006;
    lightWeights[idx] = weight;
  });

  const nightGeo = new THREE.BufferGeometry();
  nightGeo.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
  nightGeo.setAttribute('aNormal', new THREE.BufferAttribute(lightNormals, 3));
  nightGeo.setAttribute('aWeight', new THREE.BufferAttribute(lightWeights, 1));

  const sunLocalUniform = new THREE.Vector3(1, 0, 0);
  const nightMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunLocal: { value: sunLocalUniform },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aNormal;
      attribute float aWeight;
      uniform vec3 uSunLocal;
      uniform float uPixelRatio;
      varying float vNight;
      varying float vWeight;
      void main() {
        float sunDot = dot(normalize(aNormal), normalize(uSunLocal));
        vNight = smoothstep(0.08, -0.18, sunDot);
        vWeight = aWeight;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (4.8 + aWeight * 5.2) * uPixelRatio;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vNight;
      varying float vWeight;
      void main() {
        if (vNight < 0.01) discard;
        vec2 d = gl_PointCoord - vec2(0.5);
        float r2 = dot(d, d);
        if (r2 > 0.25) discard;
        float glow = exp(-r2 * 14.0);
        vec3 warm = mix(vec3(1.0, 0.64, 0.24), vec3(1.0, 0.88, 0.56), glow);
        gl_FragColor = vec4(warm, glow * vNight * (0.45 + vWeight * 0.55));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const nightLights = new THREE.Points(nightGeo, nightMat);
  nightLights.name = 'earth-geo:night-lights';
  nightLights.visible = false;
  nightLights.renderOrder = 5;
  group.add(nightLights);

  // ---- 4. 全球板块边界与环太平洋火山带 ----
  const platesGroup = new THREE.Group();
  platesGroup.name = 'earth-geo:plates';
  platesGroup.visible = false;
  group.add(platesGroup);

  const plateMat = new THREE.LineBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  for (const curve of TECTONIC_PLATES) {
    const pts = curve.points.map(([lat, lon]) => latLonToLocal(lat, lon, radius * 1.012));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), plateMat);
    line.name = `earth-geo:plate:${curve.id}`;
    platesGroup.add(line);
  }

  // ---- 5. 全球主要表层洋流（暖流珊瑚橙 / 寒流冰青蓝） ----
  const currentsGroup = new THREE.Group();
  currentsGroup.name = 'earth-geo:currents';
  currentsGroup.visible = false;
  group.add(currentsGroup);

  const warmMat = new THREE.LineBasicMaterial({
    color: 0xfb7185,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const coldMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });

  for (const curve of OCEAN_CURRENTS) {
    const rawPts = curve.points.map(([lat, lon]) => latLonToLocal(lat, lon, radius * 1.011));
    const smooth = new THREE.CatmullRomCurve3(rawPts).getPoints(36).map((p) => p.normalize().multiplyScalar(radius * 1.011));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(smooth),
      curve.kind === 'warm' ? warmMat : coldMat,
    );
    line.name = `earth-geo:current:${curve.id}`;
    currentsGroup.add(line);
  }

  // ---- 6. 两极 3D 动态极光幕帘（GLSL Aurora Oval） ----
  const auroraGroup = new THREE.Group();
  auroraGroup.name = 'earth-geo:aurora';
  auroraGroup.visible = false;
  group.add(auroraGroup);

  const auroraTime = { value: 0 };
  const auroraMat = new THREE.ShaderMaterial({
    uniforms: { uTime: auroraTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float wave = 0.55 + 0.45 * sin(vUv.x * 37.699 + uTime * 1.8 + sin(vUv.x * 12.566 - uTime * 1.1) * 2.2);
        float ribbon = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        vec3 col = mix(vec3(0.15, 0.94, 0.58), vec3(0.68, 0.34, 0.96), pow(vUv.y, 1.35));
        float alpha = ribbon * wave * 0.78;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  function buildAuroraCurtain(latDeg: number): THREE.Mesh {
    const segs = 96;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const rLow = radius * 1.022;
    const rHigh = radius * 1.11;
    for (let i = 0; i <= segs; i++) {
      const lon = (i / segs) * 360 - 180;
      const wobble = Math.sin((i / segs) * Math.PI * 2 * 2) * 2.4;
      const p0 = latLonToLocal(latDeg + wobble, lon, rLow);
      const p1 = latLonToLocal(latDeg + wobble, lon, rHigh);
      positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      uvs.push(i / segs, 0, i / segs, 1);
      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return new THREE.Mesh(geo, auroraMat);
  }
  auroraGroup.add(buildAuroraCurtain(69), buildAuroraCurtain(-69));

  // ---- 7. 全球三圈大气环流风带（信风 / 盛行西风 / 极地东风） ----
  const windsGroup = new THREE.Group();
  windsGroup.name = 'earth-geo:winds';
  windsGroup.visible = false;
  group.add(windsGroup);

  const tradeMat = new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.56, depthWrite: false });
  const westMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.56, depthWrite: false });
  const polarMat = new THREE.LineBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.52, depthWrite: false });

  const windBands: Array<{ latStart: number; latEnd: number; dLon: number; mat: THREE.LineBasicMaterial }> = [
    { latStart: 26, latEnd: 8, dLon: -28, mat: tradeMat },     // 北半球东北信风
    { latStart: -26, latEnd: -8, dLon: -28, mat: tradeMat },   // 南半球东南信风
    { latStart: 36, latEnd: 54, dLon: 34, mat: westMat },      // 北半球盛行西风
    { latStart: -36, latEnd: -54, dLon: 34, mat: westMat },    // 南半球盛行西风
    { latStart: 78, latEnd: 64, dLon: -32, mat: polarMat },    // 北极极地东风
    { latStart: -78, latEnd: -64, dLon: -32, mat: polarMat },  // 南极极地东风
  ];
  for (const band of windBands) {
    for (let lon0 = -180; lon0 < 180; lon0 += 30) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const lat = band.latStart + (band.latEnd - band.latStart) * t;
        const lon = lon0 + band.dLon * t;
        pts.push(latLonToLocal(lat, lon, radius * 1.02));
      }
      windsGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), band.mat));
    }
  }

  // ---- 8. 两点球面大圆航线弧 ----
  const routeGroup = new THREE.Group();
  routeGroup.name = 'earth-geo:route';
  routeGroup.visible = false;
  group.add(routeGroup);

  const routeMat = new THREE.LineBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const routeTargetMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
  const routeTargetDot = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.036, 12, 10), routeTargetMat);
  let routeLine: THREE.Line | null = null;

  function clearRoute() {
    if (routeLine) {
      routeGroup.remove(routeLine);
      routeLine.geometry.dispose();
      routeLine = null;
    }
    routeGroup.remove(routeTargetDot);
    routeGroup.visible = false;
  }

  return {
    group,
    setContinentsVisible(on) {
      continents.visible = on;
    },
    setBeaconsVisible(on) {
      beacons.visible = on;
    },
    setNightLightsVisible(on) {
      nightLights.visible = on;
    },
    setPlatesVisible(on) {
      platesGroup.visible = on;
    },
    setCurrentsVisible(on) {
      currentsGroup.visible = on;
    },
    setAuroraVisible(on) {
      auroraGroup.visible = on;
    },
    setWindsVisible(on) {
      windsGroup.visible = on;
    },
    setRoute(lat1, lon1, lat2, lon2) {
      clearRoute();
      const samples = sampleGreatCirclePoints(lat1, lon1, lat2, lon2, 72);
      const pts = samples.map(([lat, lon, lift]) => latLonToLocal(lat, lon, radius * (1.01 + lift)));
      routeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), routeMat);
      routeLine.name = 'earth-geo:route-arc';
      routeGroup.add(routeLine);
      routeTargetDot.position.copy(latLonToLocal(lat2, lon2, radius * 1.016));
      routeGroup.add(routeTargetDot);
      routeGroup.visible = true;
    },
    clearRoute,
    updateSunLocal(sunDirLocal) {
      sunLocalUniform.copy(sunDirLocal);
    },
    updateTime(timeSec) {
      auroraTime.value = timeSec;
    },
    dispose() {
      clearRoute();
      group.removeFromParent();
      for (const container of [continents, platesGroup, currentsGroup, windsGroup]) {
        container.traverse((obj) => {
          if (obj instanceof THREE.Line) obj.geometry.dispose();
        });
      }
      auroraGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      auroraMat.dispose();
      tradeMat.dispose();
      westMat.dispose();
      polarMat.dispose();
      lineMat.dispose();
      plateMat.dispose();
      warmMat.dispose();
      coldMat.dispose();
      routeMat.dispose();
      routeTargetDot.geometry.dispose();
      routeTargetMat.dispose();
      dotGeo.dispose();
      dotMat.dispose();
      landmarkGeo.dispose();
      landmarkMat.dispose();
      nightGeo.dispose();
      nightMat.dispose();
    },
  };
}
