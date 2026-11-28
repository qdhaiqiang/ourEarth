/**
 * 日地拉格朗日点（L1–L5）3D 图层。
 *
 * 实时跟随地球日心位置绘制：
 * - L1（日地连线内侧 ~150 万 km：SOHO / 夸父一号）
 * - L2（背日面 ~150 万 km：韦伯 JWST / 盖亚 Gaia）
 * - L3（太阳正对面）
 * - L4 / L5（地球轨道前后 ±60° 稳定三角平衡点，与日地构成等边三角形）
 * 注：为避免 L1/L2 与示意放大后的地球球体重叠，画面径向间距按可读性放大。
 */

import * as THREE from 'three';

export interface LagrangeLayer {
  group: THREE.Group;
  setVisible(on: boolean): void;
  update(earthPosition: THREE.Vector3): void;
  dispose(): void;
}

const POINTS = [
  { id: 'L1', label: 'L1 · 太阳监测', color: 0xf2b33d },
  { id: 'L2', label: 'L2 · 韦伯 JWST', color: 0x5ad1c0 },
  { id: 'L3', label: 'L3 · 对日点', color: 0x7c8ca0 },
  { id: 'L4', label: 'L4 · +60° 稳定点', color: 0x7ef2e2 },
  { id: 'L5', label: 'L5 · −60° 稳定点', color: 0x7ef2e2 },
] as const;

function makeLabelSprite(text: string, hex: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(7, 11, 20, 0.72)';
  ctx.fillRect(14, 10, 228, 44);
  ctx.strokeStyle = `#${hex.toString(16).padStart(6, '0')}`;
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 10, 228, 44);
  ctx.fillStyle = '#e8edf5';
  ctx.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.9, 0.72, 1);
  return sprite;
}

export function createLagrangeLayer(scene: THREE.Scene): LagrangeLayer {
  const group = new THREE.Group();
  group.name = 'layer:lagrange';
  group.visible = false;
  scene.add(group);

  const markerGeo = new THREE.OctahedronGeometry(0.24, 0);
  const markers: Array<{ node: THREE.Group; mat: THREE.MeshBasicMaterial; sprite: THREE.Sprite }> = [];

  for (const p of POINTS) {
    const node = new THREE.Group();
    node.name = `lagrange:${p.id}`;
    const mat = new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(markerGeo, mat);
    const sprite = makeLabelSprite(p.label, p.color);
    sprite.position.set(0, 0.75, 0);
    node.add(mesh, sprite);
    group.add(node);
    markers.push({ node, mat, sprite });
  }

  // 日地-L4-L5 稳定等边三角连线 + L3-Sun-L1-Earth-L2 共线虚线
  const linePositions = new Float32Array(12 * 3); // 6 segments
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  group.add(lines);

  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const p4 = new THREE.Vector3();
  const p5 = new THREE.Vector3();
  const COS60 = 0.5;
  const SIN60 = Math.sqrt(3) / 2;

  function setSeg(idx: number, a: THREE.Vector3, b: THREE.Vector3) {
    const o = idx * 6;
    linePositions[o] = a.x;
    linePositions[o + 1] = a.y;
    linePositions[o + 2] = a.z;
    linePositions[o + 3] = b.x;
    linePositions[o + 4] = b.y;
    linePositions[o + 5] = b.z;
  }

  const origin = new THREE.Vector3(0, 0, 0);

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    update(earthPos) {
      if (!group.visible) return;
      const r = earthPos.length();
      if (r < 0.001) return;
      u.copy(earthPos).divideScalar(r);
      // 场景黄道面：逆时针公转切向为 (u.z, 0, -u.x)
      v.set(u.z, 0, -u.x).normalize();

      const offset = Math.max(1.25, r * 0.16);
      p1.copy(u).multiplyScalar(Math.max(1.5, r - offset));
      p2.copy(u).multiplyScalar(r + offset);
      p3.copy(u).multiplyScalar(-r);
      p4.copy(u).multiplyScalar(r * COS60).addScaledVector(v, r * SIN60);
      p5.copy(u).multiplyScalar(r * COS60).addScaledVector(v, -r * SIN60);

      const targets = [p1, p2, p3, p4, p5];
      for (let i = 0; i < 5; i++) {
        markers[i]!.node.position.copy(targets[i]!);
      }

      setSeg(0, p3, p2);         // L3 - Sun - L1 - Earth - L2 共线轴
      setSeg(1, origin, p4);     // Sun - L4
      setSeg(2, earthPos, p4);   // Earth - L4
      setSeg(3, origin, p5);     // Sun - L5
      setSeg(4, earthPos, p5);   // Earth - L5
      setSeg(5, p4, p5);         // L4 - L5 连线
      (lineGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      markerGeo.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      for (const m of markers) {
        m.mat.dispose();
        (m.sprite.material as THREE.SpriteMaterial).map?.dispose();
        (m.sprite.material as THREE.SpriteMaterial).dispose();
      }
    },
  };
}
