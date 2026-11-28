/**
 * 哈雷彗星（1P/Halley）三维轨道与动态双彗尾（离子尾 + 尘埃尾）。
 * 轨道根数取 JPL Small-Body Database 经典值（a=17.834 AU, e=0.96714, i=162.26° 逆行，
 * 近日点 1986-02-09 / 周期 75.32 年），靠近太阳时离子尾严格背离太阳并动态伸长。
 */

import * as THREE from 'three';

import { ellipseToEcliptic, type OrbitalElements } from '../science/orbits.js';
import { DEG_TO_RAD } from '../science/time.js';
import { auToUnits } from './scale.js';
import { dotSprite } from './textures.js';

const HALLEY_T_PERI_JD = 2446470.95; // 1986-02-09.45 UTC
const HALLEY_PERIOD_DAYS = 75.32 * 365.25;

function solveHalleyAU(jd: number): [number, number, number] {
  const M = ((jd - HALLEY_T_PERI_JD) / HALLEY_PERIOD_DAYS) * Math.PI * 2;
  const el: OrbitalElements = {
    a: 17.834144,
    e: 0.9671429,
    i: 162.26269 * DEG_TO_RAD,
    O: 58.42 * DEG_TO_RAD,
    w: 111.33 * DEG_TO_RAD,
    M,
  };
  return ellipseToEcliptic(el, [0, 0, 0]);
}

function auVecToScene(au: [number, number, number]): THREE.Vector3 {
  const r = Math.hypot(au[0], au[1], au[2]) || 1e-6;
  const k = auToUnits(r) / r;
  return new THREE.Vector3(au[0] * k, au[2] * k, -au[1] * k);
}

export interface CometLayer {
  group: THREE.Group;
  setVisible(on: boolean): void;
  update(jd: number): void;
  dispose(): void;
}

export function createHalleyComet(scene: THREE.Scene): CometLayer {
  const group = new THREE.Group();
  group.name = 'layer:comet';
  group.visible = false;
  scene.add(group);

  // 采样 75.3 年完整大偏心率椭圆轨道（近日点加密采样）
  const orbitPts: THREE.Vector3[] = [];
  const N = 260;
  for (let k = 0; k <= N; k++) {
    const t = (k / N) * HALLEY_PERIOD_DAYS;
    orbitPts.push(auVecToScene(solveHalleyAU(HALLEY_T_PERI_JD + t)));
  }
  const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
  const orbitMat = new THREE.LineBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
  orbitLine.name = 'comet:halley:orbit';
  group.add(orbitLine);

  const sprite = dotSprite(0.38, 64);

  // 彗核 + 彗发
  const head = new THREE.Group();
  head.name = 'comet:halley:head';
  const comaMat = new THREE.SpriteMaterial({
    map: sprite,
    color: 0xcbeeff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coma = new THREE.Sprite(comaMat);
  coma.scale.setScalar(5.4);
  head.add(coma);
  group.add(head);

  // 蓝色离子尾（严格背离太阳） + 暖白尘埃尾（略微滞后于轨道切线）
  const TAIL_PTS = 140;
  const ionPos = new Float32Array(TAIL_PTS * 3);
  const ionCol = new Float32Array(TAIL_PTS * 3);
  const dustPos = new Float32Array(TAIL_PTS * 3);
  const dustCol = new Float32Array(TAIL_PTS * 3);
  for (let i = 0; i < TAIL_PTS; i++) {
    const f = i / TAIL_PTS;
    const fade = Math.pow(1 - f, 1.5);
    ionCol[i * 3] = 0.35 * fade;
    ionCol[i * 3 + 1] = 0.78 * fade;
    ionCol[i * 3 + 2] = 1.0 * fade;
    dustCol[i * 3] = 1.0 * fade;
    dustCol[i * 3 + 1] = 0.90 * fade;
    dustCol[i * 3 + 2] = 0.70 * fade;
  }
  const ionGeo = new THREE.BufferGeometry();
  ionGeo.setAttribute('position', new THREE.BufferAttribute(ionPos, 3));
  ionGeo.setAttribute('color', new THREE.BufferAttribute(ionCol, 3));
  const ionMat = new THREE.PointsMaterial({
    size: 4.0,
    map: sprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    sizeAttenuation: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ionTail = new THREE.Points(ionGeo, ionMat);
  ionTail.frustumCulled = false;
  group.add(ionTail);

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 4.8,
    map: sprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
    sizeAttenuation: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustTail = new THREE.Points(dustGeo, dustMat);
  dustTail.frustumCulled = false;
  group.add(dustTail);

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    update(jd) {
      if (!group.visible) return;
      const auNow = solveHalleyAU(jd);
      const auPrev = solveHalleyAU(jd - 4);
      const posNow = auVecToScene(auNow);
      const posPrev = auVecToScene(auPrev);
      head.position.copy(posNow);

      const distAu = Math.hypot(auNow[0], auNow[1], auNow[2]);
      // 太阳风反方向单位向量
      const antiSun = posNow.clone().normalize();
      const trailDir = posPrev.sub(posNow).normalize();
      // 越靠近太阳，彗尾越长越亮（近日点最长可达 ~60 场景单位，远日点收缩成微弱星晕）
      const tailLen = Math.max(8, Math.min(68, 42 / Math.pow(Math.max(distAu, 0.5), 0.55)));
      const side = new THREE.Vector3().crossVectors(antiSun, new THREE.Vector3(0, 1, 0)).normalize();

      for (let i = 0; i < TAIL_PTS; i++) {
        const f = i / (TAIL_PTS - 1);
        const spread = f * 1.9;
        const j1 = Math.sin(i * 12.9898) * spread;
        const j2 = Math.cos(i * 78.233) * spread;

        // 离子尾：笔直背离太阳
        const pIon = posNow.clone()
          .addScaledVector(antiSun, f * tailLen)
          .addScaledVector(side, j1 * 0.6);
        pIon.y += j2 * 0.6;
        ionPos[i * 3] = pIon.x;
        ionPos[i * 3 + 1] = pIon.y;
        ionPos[i * 3 + 2] = pIon.z;

        // 尘埃尾：受辐射压与轨道惯性共同影响，向轨道后方略微弯曲
        const curveDir = antiSun.clone().lerp(trailDir, f * 0.42).normalize();
        const pDust = posNow.clone()
          .addScaledVector(curveDir, f * tailLen * 0.78)
          .addScaledVector(side, j1 * 1.15);
        pDust.y += j2 * 1.15;
        dustPos[i * 3] = pDust.x;
        dustPos[i * 3 + 1] = pDust.y;
        dustPos[i * 3 + 2] = pDust.z;
      }
      (ionGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (dustGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      orbitGeo.dispose();
      orbitMat.dispose();
      comaMat.dispose();
      ionGeo.dispose();
      ionMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      sprite.dispose();
    },
  };
}
