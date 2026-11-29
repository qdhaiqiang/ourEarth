/**
 * Phase 1 极端天体物理 3D 渲染套件（挂入 /lab/cosmic/）：
 * - P1-01：双黑洞并合 & 动态扭曲 3D 时空网格引力波涟漪
 * - P1-02：脉冲星（中子星）倾斜磁轴双极射电喷流灯塔
 * - P1-03：太阳 100 亿年演化（原恒星 → 主序 → 红巨星吞没内行星 → 行星状星云 → 白矮星）
 */

import * as THREE from 'three';

import { evaluateSunEvolution } from '../science/astrophysics.js';
import { dotSprite } from './textures.js';

export interface MergerRig {
  group: THREE.Group;
  setVisible(on: boolean): void;
  resetMerger(): void;
  update(dtSec: number): { phase: 'inspiral' | 'merger' | 'ringdown'; progress: number };
  dispose(): void;
}

export interface PulsarRig {
  group: THREE.Group;
  setVisible(on: boolean): void;
  setParams(periodMs: number, obliquityDeg: number): void;
  update(dtSec: number): { beamFlash: boolean };
  dispose(): void;
}

export interface EvolutionRig {
  group: THREE.Group;
  setVisible(on: boolean): void;
  setProgress(p: number): void;
  update(dtSec: number): void;
  dispose(): void;
}

// ---------- P1-01：双黑洞并合 & 引力波时空涟漪 ----------

export function createMergerRig(): MergerRig {
  const group = new THREE.Group();
  group.name = 'cosmic:gw-merger';
  group.visible = false;

  // 3D 弯曲时空网格（实时写入四极螺旋引力波涟漪 + 双黑洞引力势阱）
  const GRID_SEG = 56;
  const GRID_SIZE = 136;
  const gridGeo = new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE, GRID_SEG, GRID_SEG);
  gridGeo.rotateX(-Math.PI / 2);
  const posAttr = gridGeo.getAttribute('position') as THREE.BufferAttribute;
  const baseXZ = new Float32Array(posAttr.count * 2);
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    baseXZ[i * 2] = posAttr.getX(i);
    baseXZ[i * 2 + 1] = posAttr.getZ(i);
  }
  gridGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const gridMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    wireframe: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const gridMesh = new THREE.Mesh(gridGeo, gridMat);
  gridMesh.position.y = -4;
  group.add(gridMesh);

  // 两颗黑洞视界 + 发光光子环
  const bhMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const rimMat = new THREE.MeshBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.85,
    side: THREE.BackSide,
  });
  const makeBh = (r: number) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), bhMat));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.18, 24, 18), rimMat));
    return g;
  };
  const bh1 = makeBh(5.2);
  const bh2 = makeBh(4.4);
  group.add(bh1, bh2);

  // 并合瞬间引力波能量闪光环
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xf2b33d,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashRing = new THREE.Mesh(new THREE.RingGeometry(4, 10, 64), flashMat);
  flashRing.rotation.x = -Math.PI / 2;
  group.add(flashRing);

  let cycle = 0;
  let angle = 0;
  const CYCLE_SEC = 11.0;

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    resetMerger() {
      cycle = 0;
      angle = 0;
    },
    update(dtSec) {
      if (!group.visible) return { phase: 'inspiral', progress: 0 };
      cycle = (cycle + dtSec) % CYCLE_SEC;
      const u = cycle / CYCLE_SEC;
      let phase: 'inspiral' | 'merger' | 'ringdown';
      let sep: number;
      let omega: number;
      let waveAmp: number;

      if (u < 0.72) {
        phase = 'inspiral';
        const p = u / 0.72;
        sep = 24 * Math.pow(1 - p * 0.86, 0.55);
        omega = 1.6 + 11.5 * Math.pow(p, 2.2);
        waveAmp = 1.6 + 3.4 * p;
        bh1.visible = true;
        bh2.visible = true;
        bh1.scale.setScalar(1);
        flashMat.opacity = 0;
      } else if (u < 0.82) {
        phase = 'merger';
        const p = (u - 0.72) / 0.1;
        sep = Math.max(0, 3.4 * (1 - p));
        omega = 14;
        waveAmp = 5.4;
        bh1.visible = true;
        bh2.visible = p < 0.6;
        bh1.scale.setScalar(1 + 0.35 * p);
        flashMat.opacity = Math.sin(p * Math.PI) * 0.92;
        flashRing.scale.setScalar(1 + p * 7.5);
      } else {
        phase = 'ringdown';
        const p = (u - 0.82) / 0.18;
        sep = 0;
        omega = 8 * (1 - p);
        waveAmp = 4.5 * Math.exp(-p * 3.8);
        bh1.visible = true;
        bh2.visible = false;
        bh1.scale.setScalar(1.35 + Math.sin(p * 18) * 0.08 * (1 - p));
        flashMat.opacity = Math.max(0, (1 - p * 2.5) * 0.45);
        flashRing.scale.setScalar(8.5 + p * 6);
      }

      angle += omega * dtSec;
      const x1 = Math.cos(angle) * sep;
      const z1 = Math.sin(angle) * sep;
      const x2 = -x1;
      const z2 = -z1;
      bh1.position.set(x1, 0, z1);
      bh2.position.set(x2, 0, z2);

      // 更新 3D 时空网格：四极螺旋波 h ~ cos(2φ - k*r + 2*angle) / sqrt(r) - 双势阱
      const colAttr = gridGeo.getAttribute('color') as THREE.BufferAttribute;
      const k = 0.24 + (phase === 'inspiral' ? (u / 0.72) * 0.16 : 0.16);
      for (let i = 0; i < posAttr.count; i++) {
        const x = baseXZ[i * 2]!;
        const z = baseXZ[i * 2 + 1]!;
        const r = Math.hypot(x, z);
        const phi = Math.atan2(z, x);
        const ripple =
          waveAmp *
          Math.cos(2 * phi - k * r + 2 * angle) *
          Math.min(1, r / 12) *
          (1 / (1 + r * 0.025));
        const d1 = Math.hypot(x - x1, z - z1);
        const d2 = bh2.visible ? Math.hypot(x - x2, z - z2) : 999;
        const well = -14 / (1 + d1 * d1 * 0.045) - (bh2.visible ? 12 / (1 + d2 * d2 * 0.045) : 0);
        const y = ripple + well;
        posAttr.setY(i, y);

        // 波峰泛青金，深势阱偏蓝紫
        const crest = Math.max(0, Math.min(1, (ripple + 3) / 6));
        colors[i * 3] = 0.18 + crest * 0.72;
        colors[i * 3 + 1] = 0.42 + crest * 0.45;
        colors[i * 3 + 2] = 0.78 - crest * 0.28;
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      return { phase, progress: u };
    },
    dispose() {
      group.removeFromParent();
      gridGeo.dispose();
      gridMat.dispose();
      bhMat.dispose();
      rimMat.dispose();
      flashRing.geometry.dispose();
      flashMat.dispose();
    },
  };
}

// ---------- P1-02：脉冲星（中子星）宇宙灯塔 ----------

export function createPulsarRig(): PulsarRig {
  const group = new THREE.Group();
  group.name = 'cosmic:pulsar';
  group.visible = false;

  const spinGroup = new THREE.Group();
  group.add(spinGroup);

  const magGroup = new THREE.Group();
  spinGroup.add(magGroup);

  // 炽热蓝白中子星核心
  const coreGeo = new THREE.SphereGeometry(7.2, 32, 24);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff });
  const core = new THREE.Mesh(coreGeo, coreMat);
  magGroup.add(core);

  const haloSprite = dotSprite(0.45, 64);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloSprite,
      color: 0x63c7ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.setScalar(34);
  magGroup.add(halo);

  // 强偶极磁力线环
  const fieldMat = new THREE.LineBasicMaterial({
    color: 0x8c7aff,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let p = 0; p < 12; p++) {
    const phi = (p / 12) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 40; s++) {
      const lam = -1.2 + (s / 40) * 2.4;
      const cosL = Math.cos(lam);
      const r = 34 * cosL * cosL;
      pts.push(new THREE.Vector3(r * cosL * Math.cos(phi), r * Math.sin(lam), r * cosL * Math.sin(phi)));
    }
    magGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), fieldMat));
  }

  // 双极相对论射电喷流束（沿磁轴 ±Y 发射）
  const beamGeo = new THREE.ConeGeometry(8.5, 92, 24, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const northBeam = new THREE.Mesh(beamGeo, beamMat);
  northBeam.position.y = 52;
  northBeam.rotation.z = Math.PI;
  const southBeam = new THREE.Mesh(beamGeo, beamMat);
  southBeam.position.y = -52;
  magGroup.add(northBeam, southBeam);

  // 自转轴参考虚线
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -48, 0), new THREE.Vector3(0, 48, 0)]),
    new THREE.LineBasicMaterial({ color: 0xf2b33d, transparent: true, opacity: 0.42 }),
  );
  group.add(axisLine);

  let visualOmega = 4.2;
  magGroup.rotation.z = (45 * Math.PI) / 180;

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    setParams(periodMs, obliquityDeg) {
      // 把 1.4 ms .. 1337 ms 映射到视觉清晰且区分度高的旋转角速度
      visualOmega = Math.max(1.4, Math.min(18, 9.5 / Math.pow(Math.max(1, periodMs) / 30, 0.38)));
      magGroup.rotation.z = (obliquityDeg * Math.PI) / 180;
    },
    update(dtSec) {
      if (!group.visible) return { beamFlash: false };
      spinGroup.rotation.y = (spinGroup.rotation.y + visualOmega * dtSec) % (Math.PI * 2);
      // 当喷流扫过 +Z（朝向相机方向）时触发脉冲闪烁信号
      const phase = spinGroup.rotation.y;
      const beamFlash = Math.abs(Math.sin(phase)) < 0.22 && Math.cos(phase) > 0;
      beamMat.opacity = beamFlash ? 0.78 : 0.36;
      return { beamFlash };
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose();
        }
      });
      halo.material.dispose();
      haloSprite.dispose();
    },
  };
}

// ---------- P1-03：太阳 100 亿年演化 ----------

export function createEvolutionRig(): EvolutionRig {
  const group = new THREE.Group();
  group.name = 'cosmic:sun-evolution';
  group.visible = false;

  // 内行星参照轨道环（水星 0.39 AU / 金星 0.72 AU / 地球 1.00 AU / 火星 1.52 AU）
  const ORBITS = [
    { name: '水星', r: 16, col: 0x8b95a5 },
    { name: '金星', r: 25, col: 0xd9b37c },
    { name: '地球 1 AU', r: 34, col: 0x5ad1c0 },
    { name: '火星', r: 48, col: 0xe07a5f },
  ];
  for (const o of ORBITS) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * o.r, 0, Math.sin(a) * o.r));
    }
    group.add(
      new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: o.col, transparent: true, opacity: 0.45, depthWrite: false }),
      ),
    );
  }

  // 演化中的太阳球体
  const starGeo = new THREE.SphereGeometry(1, 40, 28);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  const starMesh = new THREE.Mesh(starGeo, starMat);
  group.add(starMesh);

  const glowTex = dotSprite(0.42, 64);
  const starGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffc66e,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(starGlow);

  // 行星状星云双层发光壳（红巨星末期抛射）
  const nebulaMat = new THREE.MeshBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nebulaShell = new THREE.Mesh(new THREE.IcosahedronGeometry(42, 3), nebulaMat);
  const nebulaInnerMat = new THREE.MeshBasicMaterial({
    color: 0xb49cff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nebulaInner = new THREE.Mesh(new THREE.SphereGeometry(32, 24, 18), nebulaInnerMat);
  group.add(nebulaShell, nebulaInner);

  function applyStage(p: number) {
    const st = evaluateSunEvolution(p);
    // 将 0.01 R☉ .. 180 R☉ 映射到 1.8 .. 32.5 场景单位（红巨星阶段正好吞没水星 16、金星 25 并逼近地球 34！）
    const visualR =
      st.radiusSolar >= 1
        ? 5.5 + Math.log10(st.radiusSolar) * 12.2
        : Math.max(1.6, 5.5 * Math.pow(st.radiusSolar, 0.25));
    starMesh.scale.setScalar(visualR);
    starMat.color.setHex(st.colorHex);
    starGlow.scale.setScalar(visualR * 3.4);
    (starGlow.material as THREE.SpriteMaterial).color.setHex(st.colorHex);

    nebulaMat.opacity = st.nebulaOpacity * 0.45;
    nebulaInnerMat.opacity = st.nebulaOpacity * 0.22;
    const nebScale = 0.75 + p * 0.55;
    nebulaShell.scale.setScalar(nebScale);
    nebulaInner.scale.setScalar(nebScale * 0.88);
  }

  applyStage(0.25);

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    setProgress(p) {
      applyStage(p);
    },
    update(dtSec) {
      if (!group.visible) return;
      starMesh.rotation.y += dtSec * 0.18;
      nebulaShell.rotation.y -= dtSec * 0.08;
      nebulaShell.rotation.x += dtSec * 0.03;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose();
        }
      });
      starGlow.material.dispose();
      glowTex.dispose();
    },
  };
}
