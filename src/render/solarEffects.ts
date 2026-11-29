/**
 * 太阳系特效扩展层：
 * 1. 光速激光脉冲（地球 → 任意选中天体，按真实光行时倒计时与动态光子团飞行）
 * 2. 木星引力弹弓（重力助推）3D 双曲线轨道与加速飞船演示
 */

import * as THREE from 'three';

import { createDeepSpaceProbeModel } from './spacecraft.js';
import { dotSprite } from './textures.js';
import { gravityAssistMetrics, lightPulseMetrics, type LightPulseMetrics } from '../science/phenomena.js';

export interface LightPulseState {
  targetId: string;
  targetName: string;
  metrics: LightPulseMetrics;
  progress: number;
  done: boolean;
}

export interface SolarEffects {
  fireLightPulse(targetId: string, targetName: string, distanceAu: number): LightPulseMetrics;
  clearLightPulse(): void;
  setSlingshotVisible(on: boolean): void;
  launchSlingshot(vInfKmS: number, periapsisRj: number): void;
  update(
    dtSec: number,
    earthPos: THREE.Vector3,
    targetPos: THREE.Vector3 | null,
    jupiterPos: THREE.Vector3,
  ): LightPulseState | null;
  dispose(): void;
}

export function createSolarEffects(scene: THREE.Scene): SolarEffects {
  const root = new THREE.Group();
  root.name = 'layer:solar-effects';
  scene.add(root);

  // ---------- 1. 光速激光脉冲 ----------
  const pulseGroup = new THREE.Group();
  pulseGroup.name = 'effects:light-pulse';
  pulseGroup.visible = false;
  root.add(pulseGroup);

  const beamPos = new Float32Array(6);
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3));
  const beamMat = new THREE.LineBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamLine = new THREE.Line(beamGeo, beamMat);
  beamLine.frustumCulled = false;
  pulseGroup.add(beamLine);

  const sprite = dotSprite(0.45, 64);
  const photonMat = new THREE.SpriteMaterial({
    map: sprite,
    color: 0x8ef7ea,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const photon = new THREE.Sprite(photonMat);
  photon.scale.set(0.048, 0.048, 1);
  pulseGroup.add(photon);

  let pulse: {
    targetId: string;
    targetName: string;
    metrics: LightPulseMetrics;
    elapsedSec: number;
    visualDurationSec: number;
  } | null = null;

  // ---------- 2. 木星引力弹弓 ----------
  const slingGroup = new THREE.Group();
  slingGroup.name = 'effects:gravity-assist';
  slingGroup.visible = false;
  root.add(slingGroup);

  let slingArcIn: THREE.Line | null = null;
  let slingArcOut: THREE.Line | null = null;
  const slingProbe = createDeepSpaceProbeModel(1.9);
  slingProbe.group.visible = false;
  slingGroup.add(slingProbe.group);

  let slingCurve: THREE.Vector3[] = [];
  let slingProgress = 0;
  let slingRunning = false;

  function clearSlingLines() {
    for (const line of [slingArcIn, slingArcOut]) {
      if (!line) continue;
      slingGroup.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    slingArcIn = null;
    slingArcOut = null;
  }

  function buildSlingshotCurve(vInfKmS: number, periapsisRj: number) {
    clearSlingLines();
    const m = gravityAssistMetrics(vInfKmS, periapsisRj);
    const turnRad = (m.turnAngleDeg * Math.PI) / 180;
    // 在木星局部系构造双曲线拐弯轨迹：从内太阳系方向入轨，绕过木星背侧受引力偏转并高速甩出
    const rpScene = 2.6 + (periapsisRj / 25) * 6.5;
    const halfSpan = 26;
    const pts: THREE.Vector3[] = [];
    const steps = 96;
    const p0 = new THREE.Vector3(-halfSpan, 0, rpScene * 1.4);
    const pMid = new THREE.Vector3(0, 0, -rpScene);
    const outAngle = -turnRad * 0.85;
    const p2 = new THREE.Vector3(
      Math.cos(outAngle) * halfSpan * 1.35,
      0,
      Math.sin(outAngle) * halfSpan * 1.35,
    );
    const curve = new THREE.QuadraticBezierCurve3(p0, pMid, p2);
    for (let i = 0; i <= steps; i++) {
      pts.push(curve.getPoint(i / steps));
    }
    slingCurve = pts;
    const midIdx = Math.floor(steps / 2);
    slingArcIn = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts.slice(0, midIdx + 1)),
      new THREE.LineBasicMaterial({ color: 0x63c7ff, transparent: true, opacity: 0.82, depthWrite: false }),
    );
    slingArcOut = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts.slice(midIdx)),
      new THREE.LineBasicMaterial({
        color: m.escapesSolarSystem ? 0xf2b33d : 0x5ad1c0,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      }),
    );
    slingGroup.add(slingArcIn, slingArcOut);
    slingProbe.group.visible = true;
    slingProgress = 0;
    slingRunning = true;
  }

  return {
    fireLightPulse(targetId, targetName, distanceAu) {
      const metrics = lightPulseMetrics(distanceAu);
      // 地月（1.28s）等短距离用 1:1 真实时间；行星际长距离平滑映射至 4–12 秒便于观赏，同时面板显示真实光行时
      const visualDurationSec = metrics.oneWaySec <= 12
        ? Math.max(1.2, metrics.oneWaySec)
        : Math.min(12, 3.2 + Math.log10(metrics.oneWaySec) * 2.4);
      pulse = {
        targetId,
        targetName,
        metrics,
        elapsedSec: 0,
        visualDurationSec,
      };
      pulseGroup.visible = true;
      return metrics;
    },
    clearLightPulse() {
      pulse = null;
      pulseGroup.visible = false;
    },
    setSlingshotVisible(on) {
      slingGroup.visible = on;
      if (!on) slingRunning = false;
    },
    launchSlingshot(vInfKmS, periapsisRj) {
      slingGroup.visible = true;
      buildSlingshotCurve(vInfKmS, periapsisRj);
    },
    update(dtSec, earthPos, targetPos, jupiterPos) {
      // 更新木星引力弹弓位置（锚定木星日心位置并对齐公转切向）
      if (slingGroup.visible && jupiterPos.lengthSq() > 0.01) {
        slingGroup.position.copy(jupiterPos);
        const angle = Math.atan2(-jupiterPos.z, jupiterPos.x);
        slingGroup.rotation.y = angle;
        if (slingRunning && slingCurve.length > 2) {
          // 经过近木点后明显加速（体现引力弹弓动能增益！）
          const speedMult = slingProgress > 0.48 ? 0.36 : 0.16;
          slingProgress = Math.min(1, slingProgress + dtSec * speedMult);
          const fIdx = slingProgress * (slingCurve.length - 1);
          const i0 = Math.min(slingCurve.length - 2, Math.floor(fIdx));
          const frac = fIdx - i0;
          const pos = slingCurve[i0]!.clone().lerp(slingCurve[i0 + 1]!, frac);
          const next = slingCurve[Math.min(slingCurve.length - 1, i0 + 1)]!;
          slingProbe.group.position.copy(pos);
          slingProbe.group.lookAt(slingGroup.localToWorld(next.clone()));
          if (slingProgress >= 1) slingProgress = 0; // 循环演示助推加速
        }
      }

      if (!pulse || !targetPos) return null;
      pulse.elapsedSec += dtSec;
      const progress = Math.min(1, pulse.elapsedSec / pulse.visualDurationSec);
      beamPos[0] = earthPos.x;
      beamPos[1] = earthPos.y;
      beamPos[2] = earthPos.z;
      beamPos[3] = targetPos.x;
      beamPos[4] = targetPos.y;
      beamPos[5] = targetPos.z;
      (beamGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      photon.position.lerpVectors(earthPos, targetPos, progress);
      return {
        targetId: pulse.targetId,
        targetName: pulse.targetName,
        metrics: pulse.metrics,
        progress,
        done: progress >= 1,
      };
    },
    dispose() {
      clearSlingLines();
      slingProbe.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      photonMat.dispose();
      sprite.dispose();
      root.removeFromParent();
    },
  };
}
