/**
 * 地火霍曼转移轨道 3D 渲染与探测器飞行动画（layer:transfer）。
 */

import * as THREE from 'three';

import { hohmannTransferMetrics } from '../science/transfer.js';
import { auToUnits } from './scale.js';
import { dotSprite } from './textures.js';
import { createDeepSpaceProbeModel } from './spacecraft.js';

export interface TransferLayer {
  group: THREE.Group;
  setActive(on: boolean): void;
  launch(launchJd: number, earthLonRad: number, earthAu: number, marsAu: number): void;
  update(jd: number): { progress: number; daysElapsed: number; totalDays: number } | null;
  dispose(): void;
}

export function createTransferLayer(scene: THREE.Scene): TransferLayer {
  const group = new THREE.Group();
  group.name = 'layer:transfer';
  group.visible = false;
  scene.add(group);

  const metrics = hohmannTransferMetrics();
  const sprite = dotSprite(0.42, 64);

  let ellipseLine: THREE.Line | null = null;
  const shipMat = new THREE.SpriteMaterial({
    map: sprite,
    color: 0xffd166,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: false,
  });
  const shipSprite = new THREE.Sprite(shipMat);
  shipSprite.scale.set(0.036, 0.036, 1);
  shipSprite.visible = false;
  group.add(shipSprite);

  // 精细 3D 火星转移飞船（带抛物面天线、双翼太阳翼与推进器尾焰）
  const probeRig = createDeepSpaceProbeModel(1.55);
  probeRig.group.visible = false;
  group.add(probeRig.group);
  const shipNext = new THREE.Vector3();

  let state: {
    launchJd: number;
    lon0: number;
    r1Au: number;
    r2Au: number;
  } | null = null;

  function pointOnTransfer(thetaRad: number, lon0: number, r1Au: number, r2Au: number): THREE.Vector3 {
    const a = 0.5 * (r1Au + r2Au);
    const e = (r2Au - r1Au) / (r2Au + r1Au);
    const rAu = (a * (1 - e * e)) / (1 + e * Math.cos(thetaRad));
    const rScene = auToUnits(rAu);
    const lon = lon0 + thetaRad;
    return new THREE.Vector3(rScene * Math.cos(lon), 0, -rScene * Math.sin(lon));
  }

  function clearLine() {
    if (ellipseLine) {
      group.remove(ellipseLine);
      ellipseLine.geometry.dispose();
      (ellipseLine.material as THREE.Material).dispose();
      ellipseLine = null;
    }
  }

  return {
    group,
    setActive(on) {
      group.visible = on;
      if (!on) {
        shipSprite.visible = false;
        probeRig.group.visible = false;
      }
    },
    launch(launchJd, earthLonRad, earthAu, marsAu) {
      state = { launchJd, lon0: earthLonRad, r1Au: earthAu, r2Au: marsAu };
      clearLine();
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        pts.push(pointOnTransfer((i / 96) * Math.PI, earthLonRad, earthAu, marsAu));
      }
      ellipseLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.92, depthWrite: false }),
      );
      ellipseLine.name = 'transfer:hohmann-arc';
      group.add(ellipseLine);
      shipSprite.visible = true;
      probeRig.group.visible = true;
      group.visible = true;
    },
    update(jd) {
      if (!group.visible || !state) return null;
      const elapsed = jd - state.launchJd;
      const progress = Math.max(0, Math.min(1, elapsed / metrics.transferDays));
      // 真近点角近似随时间平滑推进（在近日点略快、远日点略慢）
      const M = progress * Math.PI;
      const e = (state.r2Au - state.r1Au) / (state.r2Au + state.r1Au);
      const theta = Math.min(Math.PI, M + 2 * e * Math.sin(M));
      const pos = pointOnTransfer(theta, state.lon0, state.r1Au, state.r2Au);
      shipSprite.position.copy(pos);
      probeRig.group.position.copy(pos);
      shipNext.copy(pointOnTransfer(Math.min(Math.PI + 0.02, theta + 0.04), state.lon0, state.r1Au, state.r2Au));
      probeRig.group.lookAt(shipNext);
      return {
        progress,
        daysElapsed: Math.max(0, Math.min(metrics.transferDays, elapsed)),
        totalDays: metrics.transferDays,
      };
    },
    dispose() {
      clearLine();
      group.removeFromParent();
      probeRig.dispose();
      shipMat.dispose();
      sprite.dispose();
    },
  };
}
