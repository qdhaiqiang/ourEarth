/**
 * 人类深空探测器三维图层（layer:probes）。
 * 展示旅行者 1/2 号、新视野号、韦伯望远镜（日地 L2）与帕克太阳探测器的方位、距离与航迹。
 */

import * as THREE from 'three';

import { DEEP_SPACE_PROBES } from '../data/probes.js';
import { DEG_TO_RAD } from '../science/time.js';
import { auToUnits } from './scale.js';
import { dotSprite } from './textures.js';

export interface ProbeLayer {
  group: THREE.Group;
  setVisible(on: boolean): void;
  update(jd: number, earthScenePos: THREE.Vector3): void;
  dispose(): void;
}

function probeLabelTexture(title: string, sub: string, accent: string): { tex: THREE.CanvasTexture; aspect: number } {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const padX = 12;
  const padY = 8;
  ctx.font = '600 26px -apple-system, "PingFang SC", sans-serif';
  const w1 = ctx.measureText(title).width;
  ctx.font = '500 20px ui-monospace, Menlo, monospace';
  const w2 = ctx.measureText(sub).width;
  const w = Math.ceil(Math.max(w1, w2)) + padX * 2;
  const h = 64 + padY * 2;
  cv.width = w;
  cv.height = h;
  const c2 = cv.getContext('2d')!;
  c2.fillStyle = 'rgba(7, 11, 20, 0.78)';
  c2.strokeStyle = accent;
  c2.lineWidth = 2;
  c2.beginPath();
  c2.roundRect(2, 2, w - 4, h - 4, 8);
  c2.fill();
  c2.stroke();
  c2.font = '600 26px -apple-system, "PingFang SC", sans-serif';
  c2.fillStyle = '#edf2f7';
  c2.fillText(title, padX, 34);
  c2.font = '500 20px ui-monospace, Menlo, monospace';
  c2.fillStyle = accent;
  c2.fillText(sub, padX, 60);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / h };
}

function eclipticToScene(au: number, lonDeg: number, latDeg: number): THREE.Vector3 {
  const lon = lonDeg * DEG_TO_RAD;
  const lat = latDeg * DEG_TO_RAD;
  const r = auToUnits(au);
  const x = r * Math.cos(lat) * Math.cos(lon);
  const yEc = r * Math.cos(lat) * Math.sin(lon);
  const zEc = r * Math.sin(lat);
  return new THREE.Vector3(x, zEc, -yEc);
}

export function createProbeLayer(scene: THREE.Scene): ProbeLayer {
  const group = new THREE.Group();
  group.name = 'layer:probes';
  group.visible = false;
  scene.add(group);

  const spriteTex = dotSprite(0.42, 64);
  const disposables: Array<{ dispose(): void }> = [spriteTex];

  let jwstNode: THREE.Group | null = null;
  let jwstLine: THREE.Line | null = null;
  let parkerNode: THREE.Group | null = null;

  for (const probe of DEEP_SPACE_PROBES) {
    const color = new THREE.Color(probe.color);
    const holder = new THREE.Group();
    holder.name = `probe:${probe.id}`;

    const markerMat = new THREE.SpriteMaterial({
      map: spriteTex,
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: false,
    });
    disposables.push(markerMat);
    const marker = new THREE.Sprite(markerMat);
    marker.scale.set(0.024, 0.024, 1);
    holder.add(marker);

    const distLabel = probe.mode === 'earth-l2'
      ? 'L2 · 150万km'
      : `${probe.distanceAu.toFixed(probe.distanceAu >= 10 ? 0 : 2)} AU`;
    const { tex, aspect } = probeLabelTexture(probe.zh, distLabel, probe.color);
    disposables.push(tex);
    const labelMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
      opacity: 0.92,
    });
    disposables.push(labelMat);
    const label = new THREE.Sprite(labelMat);
    label.scale.set(aspect * 0.044, 0.044, 1);
    label.center.set(0.5, -0.45);
    holder.add(label);

    if (probe.mode === 'radial') {
      const pos = eclipticToScene(probe.distanceAu, probe.eclipticLonDeg, probe.eclipticLatDeg);
      holder.position.copy(pos);
      const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), pos]);
      const rayMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      disposables.push(rayGeo, rayMat);
      const ray = new THREE.Line(rayGeo, rayMat);
      group.add(ray);
    } else if (probe.mode === 'earth-l2') {
      jwstNode = holder;
      const l2Geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const l2Mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65, depthWrite: false });
      disposables.push(l2Geo, l2Mat);
      jwstLine = new THREE.Line(l2Geo, l2Mat);
      group.add(jwstLine);
    } else if (probe.mode === 'inner-orbit') {
      parkerNode = holder;
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        ringPts.push(eclipticToScene(probe.distanceAu, (i / 72) * 360, probe.eclipticLatDeg * Math.sin((i / 72) * Math.PI * 2)));
      }
      const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      const ringMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false });
      disposables.push(ringGeo, ringMat);
      group.add(new THREE.Line(ringGeo, ringMat));
    }

    group.add(holder);
  }

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    update(jd, earthScenePos) {
      if (!group.visible) return;
      if (jwstNode && earthScenePos.lengthSq() > 1e-4) {
        const dir = earthScenePos.clone().normalize();
        const l2Pos = earthScenePos.clone().add(dir.multiplyScalar(7.5));
        jwstNode.position.copy(l2Pos);
        if (jwstLine) {
          const attr = jwstLine.geometry.getAttribute('position') as THREE.BufferAttribute;
          attr.setXYZ(0, earthScenePos.x, earthScenePos.y, earthScenePos.z);
          attr.setXYZ(1, l2Pos.x, l2Pos.y, l2Pos.z);
          attr.needsUpdate = true;
        }
      }
      if (parkerNode) {
        const angleDeg = ((jd - 2451545) / 88) * 360;
        parkerNode.position.copy(eclipticToScene(0.14, angleDeg, 3.4 * Math.sin(angleDeg * DEG_TO_RAD)));
      }
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
