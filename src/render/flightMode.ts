/**
 * P3-01：太阳系自由驾驶飞船控制器（WASD / 方向键漫游 + Shift 加速 + 一键曲速跳跃）。
 */

import * as THREE from 'three';

import { createDeepSpaceProbeModel } from './spacecraft.js';

export interface FlightTelemetry {
  speedKmS: number;
  speedFractionC: number;
  nearestName: string;
  nearestDistUnits: number;
  boosting: boolean;
}

export interface FlightController {
  setActive(on: boolean, spawnPos?: THREE.Vector3, lookTarget?: THREE.Vector3): void;
  isActive(): boolean;
  warpTo(targetPos: THREE.Vector3, targetRadius: number): void;
  update(
    dtSec: number,
    camera: THREE.PerspectiveCamera,
    bodies: ReadonlyArray<{ name: string; pos: THREE.Vector3 }>,
  ): FlightTelemetry | null;
  dispose(): void;
}

export function createFlightController(scene: THREE.Scene): FlightController {
  const shipRig = createDeepSpaceProbeModel(1.4);
  shipRig.group.name = 'flight:starship';
  shipRig.group.visible = false;
  scene.add(shipRig.group);

  let active = false;
  let speedUnits = 0;
  const keys = new Set<string>();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const forward = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const camOffset = new THREE.Vector3();
  const lookAhead = new THREE.Vector3();

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active) return;
    if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    setActive(on, spawnPos, lookTarget) {
      active = on;
      shipRig.group.visible = on;
      keys.clear();
      speedUnits = 0;
      if (on && spawnPos) {
        shipRig.group.position.copy(spawnPos);
        if (lookTarget) {
          shipRig.group.lookAt(lookTarget);
          euler.setFromQuaternion(shipRig.group.quaternion, 'YXZ');
        }
      }
    },
    isActive() {
      return active;
    },
    warpTo(targetPos, targetRadius) {
      if (!active) return;
      const offsetDist = Math.max(8, targetRadius * 4.2);
      const dir = shipRig.group.position.clone().sub(targetPos);
      if (dir.lengthSq() < 0.01) dir.set(0.6, 0.25, 0.8);
      dir.normalize();
      shipRig.group.position.copy(targetPos).addScaledVector(dir, offsetDist);
      shipRig.group.lookAt(targetPos);
      euler.setFromQuaternion(shipRig.group.quaternion, 'YXZ');
      speedUnits = 12;
    },
    update(dtSec, camera, bodies) {
      if (!active) return null;
      const yawRate = 1.45;
      const pitchRate = 1.1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) euler.y += yawRate * dtSec;
      if (keys.has('KeyD') || keys.has('ArrowRight')) euler.y -= yawRate * dtSec;
      if (keys.has('KeyQ')) euler.x = Math.min(1.2, euler.x + pitchRate * dtSec);
      if (keys.has('KeyE')) euler.x = Math.max(-1.2, euler.x - pitchRate * dtSec);

      shipRig.group.quaternion.setFromEuler(euler);
      forward.set(0, 0, 1).applyQuaternion(shipRig.group.quaternion).normalize();

      const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const maxSpeed = boosting ? 120 : 34;
      const accel = boosting ? 85 : 28;
      if (keys.has('KeyW') || keys.has('ArrowUp')) {
        speedUnits = Math.min(maxSpeed, speedUnits + accel * dtSec);
      } else if (keys.has('KeyS') || keys.has('ArrowDown')) {
        speedUnits = Math.max(-24, speedUnits - accel * dtSec);
      } else {
        // 太空轻阻尼巡航（保留顺滑惯性）
        speedUnits *= Math.pow(0.28, dtSec);
        if (Math.abs(speedUnits) < 0.05) speedUnits = 0;
      }

      shipRig.group.position.addScaledVector(forward, speedUnits * dtSec);

      // 第三人称追尾镜头
      camOffset.copy(forward).multiplyScalar(-8.5).addScaledVector(up, 3.2);
      const desiredCam = shipRig.group.position.clone().add(camOffset);
      camera.position.lerp(desiredCam, 0.16);
      lookAhead.copy(shipRig.group.position).addScaledVector(forward, 14);
      camera.lookAt(lookAhead);

      // 寻找最近天体
      let nearestName = '深空';
      let nearestDistUnits = Infinity;
      for (const b of bodies) {
        const d = shipRig.group.position.distanceTo(b.pos);
        if (d < nearestDistUnits) {
          nearestDistUnits = d;
          nearestName = b.name;
        }
      }
      // 场景速度换算为科普级星舰速度读数（1 场景单位/秒 ≈ 12,000 km/s 示意曲速巡航）
      const speedKmS = Math.abs(speedUnits) * 12000;
      return {
        speedKmS,
        speedFractionC: speedKmS / 299792.458,
        nearestName,
        nearestDistUnits,
        boosting,
      };
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      shipRig.dispose();
      shipRig.group.removeFromParent();
    },
  };
}
