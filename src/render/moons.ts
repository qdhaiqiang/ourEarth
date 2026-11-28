/**
 * 木星伽利略卫星与土星主要卫星 3D 子系统（layer:major-moons）。
 * 直接挂载在宿主行星的 tiltGroup 上，沿宿主赤道面按真实轨道周期（jd 驱动）公转。
 */

import * as THREE from 'three';

import { MAJOR_MOONS, type MajorMoon } from '../data/moons.js';
import { DEG_TO_RAD } from '../science/time.js';

const J2000_JD = 2451545.0;

export interface MajorMoonSystem {
  setVisible(on: boolean): void;
  update(jd: number, cameraWorldPos: THREE.Vector3): void;
  dispose(): void;
}

interface MoonInstance {
  spec: MajorMoon;
  mesh: THREE.Mesh;
  orbitRadius: number;
  label: THREE.Sprite;
  hostGroup: THREE.Group;
}

function tinyLabelTexture(text: string): { tex: THREE.CanvasTexture; aspect: number } {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const fs = 22;
  const pad = 8;
  ctx.font = `500 ${fs}px -apple-system, "PingFang SC", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = fs + pad * 2;
  cv.width = w;
  cv.height = h;
  const c2 = cv.getContext('2d')!;
  c2.font = `500 ${fs}px -apple-system, "PingFang SC", sans-serif`;
  c2.textBaseline = 'middle';
  c2.shadowColor = 'rgba(0,0,0,0.9)';
  c2.shadowBlur = 6;
  c2.fillStyle = '#c9d8eb';
  c2.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / h };
}

export function createMajorMoonSystem(
  hosts: Record<'jupiter' | 'saturn', { tiltGroup: THREE.Group; radiusUnits: number } | undefined>,
): MajorMoonSystem {
  const containers: THREE.Group[] = [];
  const instances: MoonInstance[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const orbitMat = new THREE.LineBasicMaterial({
    color: 0x7ea2c9,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  disposables.push(orbitMat);

  for (const hostId of ['jupiter', 'saturn'] as const) {
    const host = hosts[hostId];
    if (!host) continue;
    const container = new THREE.Group();
    container.name = `layer:major-moons:${hostId}`;
    host.tiltGroup.add(container);
    containers.push(container);

    const list = MAJOR_MOONS.filter((m) => m.hostId === hostId);
    for (const spec of list) {
      const orbitR = host.radiusUnits * spec.orbitHostRadii;
      const moonR = Math.max(0.22, host.radiusUnits * spec.sizeHostRadii);

      // 赤道面细轨道环
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * orbitR, 0, -Math.sin(a) * orbitR));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      disposables.push(lineGeo);
      container.add(new THREE.LineLoop(lineGeo, orbitMat));

      const geo = new THREE.SphereGeometry(moonR, 20, 14);
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.color),
        roughness: 0.88,
        metalness: 0.02,
      });
      disposables.push(geo, mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `moon:${spec.id}`;
      container.add(mesh);

      const { tex, aspect } = tinyLabelTexture(spec.zh.split(' · ')[0]!);
      disposables.push(tex);
      const lMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        sizeAttenuation: false,
      });
      disposables.push(lMat);
      const label = new THREE.Sprite(lMat);
      label.scale.set(aspect * 0.022, 0.022, 1);
      label.center.set(0.5, -0.7);
      label.visible = false;
      mesh.add(label);

      instances.push({ spec, mesh, orbitRadius: orbitR, label, hostGroup: host.tiltGroup });
    }
  }

  const hostWorld = new THREE.Vector3();

  return {
    setVisible(on) {
      for (const c of containers) c.visible = on;
    },
    update(jd, cameraWorldPos) {
      for (const inst of instances) {
        if (!inst.mesh.parent?.visible) continue;
        const angle = ((jd - J2000_JD) / inst.spec.periodDays) * Math.PI * 2 + inst.spec.phase0Deg * DEG_TO_RAD;
        inst.mesh.position.set(
          Math.cos(angle) * inst.orbitRadius,
          0,
          -Math.sin(angle) * inst.orbitRadius,
        );
        inst.mesh.rotation.y = angle;
        // 仅在相机靠近木星或土星时显示卫星标签，避免太阳系全景画面杂乱
        inst.hostGroup.getWorldPosition(hostWorld);
        inst.label.visible = cameraWorldPos.distanceTo(hostWorld) < 95;
      }
    },
    dispose() {
      for (const c of containers) c.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
