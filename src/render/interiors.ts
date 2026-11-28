/**
 * 行星 3D 1/4 球壳内部剖面渲染器。
 * 切掉 90° 经度扇区，露出分层同心球壳与两个发光经向剖面，挂在目标天体 tiltGroup 上。
 */

import * as THREE from 'three';

import { BODY_INTERIORS, type BodyInterior } from '../data/interiors.js';

export interface InteriorCutaway {
  show(bodyId: string, parent: THREE.Group, surfaceMesh: THREE.Mesh, radius: number): BodyInterior | null;
  hide(): void;
  activeBodyId(): string | null;
  dispose(): void;
}

export function createInteriorCutaway(): InteriorCutaway {
  let activeGroup: THREE.Group | null = null;
  let activeId: string | null = null;
  let hiddenSurface: THREE.Mesh | null = null;

  function clear() {
    if (hiddenSurface) {
      hiddenSurface.visible = true;
      hiddenSurface = null;
    }
    if (activeGroup) {
      activeGroup.removeFromParent();
      activeGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.dispose();
        }
      });
      activeGroup = null;
    }
    activeId = null;
  }

  return {
    show(bodyId, parent, surfaceMesh, radius) {
      const spec = BODY_INTERIORS[bodyId];
      if (!spec) return null;
      if (activeId === bodyId) return spec;
      clear();

      const group = new THREE.Group();
      group.name = `layer:interior:${bodyId}`;

      // 外壳 3/4 球面（复用原星体贴图，切去 90° 开口）
      const surfMatSrc = surfaceMesh.material as THREE.MeshStandardMaterial;
      const outerGeo = new THREE.SphereGeometry(radius, 40, 28, Math.PI * 0.5, Math.PI * 1.5);
      const outerMat = bodyId === 'sun'
        ? new THREE.MeshBasicMaterial({ color: 0xfff0c4, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({
            map: surfMatSrc.map ?? null,
            roughness: 0.85,
            metalness: 0.05,
            side: THREE.DoubleSide,
          });
      group.add(new THREE.Mesh(outerGeo, outerMat));

      // 由外向内渲染分层球壳 + 两个 90° 经向剖面扇片
      const ordered = [...spec.layers].sort((a, b) => a.outerFraction - b.outerFraction);
      let prevFrac = 0;
      for (let i = 0; i < ordered.length; i++) {
        const layer = ordered[i]!;
        const rOut = radius * layer.outerFraction;
        const rIn = radius * prevFrac;
        const isCore = i === 0;
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(layer.color),
          emissive: new THREE.Color(layer.emissive ?? layer.color),
          emissiveIntensity: isCore ? 0.95 : 0.32,
          roughness: isCore ? 0.3 : 0.72,
          side: THREE.DoubleSide,
        });

        if (isCore) {
          // 固态/聚变内核画完整发光球，视觉最有冲击力
          const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(rOut, 28, 20), mat);
          group.add(coreMesh);
        } else {
          // 两个经向半圆环切片（phi = 0 与 phi = 90°）
          const ringGeoA = new THREE.RingGeometry(rIn, rOut, 40, 1, -Math.PI / 2, Math.PI);
          const sliceA = new THREE.Mesh(ringGeoA, mat);
          sliceA.rotation.y = Math.PI;
          group.add(sliceA);

          const ringGeoB = new THREE.RingGeometry(rIn, rOut, 40, 1, -Math.PI / 2, Math.PI);
          const sliceB = new THREE.Mesh(ringGeoB, mat.clone());
          sliceB.rotation.y = Math.PI * 0.5;
          group.add(sliceB);
        }
        prevFrac = layer.outerFraction;
      }

      parent.add(group);
      surfaceMesh.visible = false;
      hiddenSurface = surfaceMesh;
      activeGroup = group;
      activeId = bodyId;
      return spec;
    },
    hide: clear,
    activeBodyId: () => activeId,
    dispose: clear,
  };
}
