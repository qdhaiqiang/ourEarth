import * as THREE from 'three';

import type { PickableBody } from './solar.js';
import { earthSunDirectionScene } from './earthFrame.js';
import {
  moonNodeLongitudeDeg,
  moonOffsetEclipticAU,
  moonOrbitUnitVector,
  moonSunGeometry,
  type MoonSunGeometry,
} from '../science/lunar.js';

export type MoonLabLayer = 'orbit' | 'nodes' | 'shadow' | 'sunlight';

export interface MoonLab {
  setVisible(on: boolean): void;
  setLayer(layer: MoonLabLayer, on: boolean): void;
  update(jd: number): MoonSunGeometry;
  moonDirectionScene(jd: number): THREE.Vector3;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function eclipticToScene(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, z, -y);
}

function lineFromPoints(points: THREE.Vector3[], material: THREE.LineBasicMaterial): THREE.Line {
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
}

export function createMoonLab(earth: PickableBody, moon: PickableBody, orbitRadius: number): MoonLab {
  const root = new THREE.Group();
  root.name = 'layer:moon-lab';
  root.visible = false;
  earth.group.parent?.add(root);

  const orbit = new THREE.Group();
  orbit.name = 'moon-lab:orbit';
  const orbitPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 256; i++) {
    orbitPoints.push(eclipticToScene(...moonOrbitUnitVector(2451545, i / 256 * 360)).multiplyScalar(orbitRadius));
  }
  const orbitLine = lineFromPoints(
    orbitPoints,
    new THREE.LineBasicMaterial({ color: 0x7c8ca0, transparent: true, opacity: 0.38, depthWrite: false }),
  );
  orbit.add(orbitLine);

  const nodes = new THREE.Group();
  nodes.name = 'moon-lab:nodes';
  const nodeLon = moonNodeLongitudeDeg(2451545);
  const nodeDirection = eclipticToScene(Math.cos(nodeLon * Math.PI / 180), Math.sin(nodeLon * Math.PI / 180), 0);
  const nodeLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      nodeDirection.clone().multiplyScalar(-orbitRadius * 1.12),
      nodeDirection.clone().multiplyScalar(orbitRadius * 1.12),
    ]),
    new THREE.LineDashedMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.7, dashSize: 0.18, gapSize: 0.12 }),
  );
  nodeLine.computeLineDistances();
  nodes.add(nodeLine);

  const sunlight = new THREE.Group();
  sunlight.name = 'moon-lab:sunlight';
  const sunArrow = new THREE.ArrowHelper(
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(),
    orbitRadius * 1.32,
    0xf2b33d,
    orbitRadius * 0.09,
    orbitRadius * 0.045,
  );
  sunArrow.line.material = new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.78 });
  sunlight.add(sunArrow);

  const shadow = new THREE.Group();
  shadow.name = 'moon-lab:shadow';
  const shadowLength = orbitRadius * 1.45;
  const umbra = new THREE.Mesh(
    new THREE.CylinderGeometry(0, earth.radiusUnits * 0.78, shadowLength, 40, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x28364b,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  umbra.position.y = shadowLength / 2;
  const penumbra = new THREE.Mesh(
    new THREE.CylinderGeometry(earth.radiusUnits * 1.35, earth.radiusUnits, shadowLength, 40, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x5f7590,
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
      wireframe: true,
    }),
  );
  penumbra.position.y = shadowLength / 2;
  shadow.add(umbra, penumbra);

  const earthMoonLine = lineFromPoints(
    [new THREE.Vector3(), new THREE.Vector3(orbitRadius, 0, 0)],
    new THREE.LineDashedMaterial({ color: 0x5ad1c0, transparent: true, opacity: 0.72, dashSize: 0.16, gapSize: 0.1 }),
  );
  earthMoonLine.computeLineDistances();

  const moonShadow = new THREE.Mesh(
    new THREE.CylinderGeometry(0, moon.radiusUnits * 0.82, orbitRadius * 1.1, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x202b3d,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      wireframe: true,
    }),
  );
  moonShadow.position.y = orbitRadius * 0.55;
  const moonShadowGroup = new THREE.Group();
  moonShadowGroup.add(moonShadow);

  root.add(orbit, nodes, sunlight, shadow, earthMoonLine, moonShadowGroup);

  function orientAwayFromSun(object: THREE.Object3D, sunDirection: THREE.Vector3): void {
    object.quaternion.setFromUnitVectors(UP, sunDirection.clone().negate());
  }

  return {
    setVisible(on) {
      root.visible = on;
    },
    setLayer(layer, on) {
      if (layer === 'orbit') orbit.visible = on;
      if (layer === 'nodes') nodes.visible = on;
      if (layer === 'shadow') {
        shadow.visible = on;
        moonShadowGroup.visible = on;
      }
      if (layer === 'sunlight') sunlight.visible = on;
    },
    update(jd) {
      const reading = moonSunGeometry(jd);
      const moonOffset = earthMoonOffsetScene(jd, orbitRadius);
      root.position.copy(earth.group.position);
      sunArrow.setDirection(earthSunDirectionScene(jd));
      orientAwayFromSun(shadow, earthSunDirectionScene(jd));
      earthMoonLine.geometry.setFromPoints([new THREE.Vector3(), moonOffset]);
      earthMoonLine.computeLineDistances();
      moonShadowGroup.position.copy(moonOffset);
      orientAwayFromSun(moonShadowGroup, earthSunDirectionScene(jd));
      orbit.rotation.y = (moonNodeLongitudeDeg(jd) - nodeLon) * Math.PI / 180;
      nodes.rotation.y = orbit.rotation.y;
      return reading;
    },
    moonDirectionScene(jd) {
      return earthMoonOffsetScene(jd, orbitRadius).normalize();
    },
    dispose() {
      root.removeFromParent();
      root.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
    },
  };
}

export function earthMoonOffsetScene(jd: number, orbitRadius: number): THREE.Vector3 {
  const position = moonEclipticPositionForScene(jd);
  return position.normalize().multiplyScalar(orbitRadius);
}

function moonEclipticPositionForScene(jd: number): THREE.Vector3 {
  return eclipticToScene(...moonOffsetEclipticAU(jd));
}
