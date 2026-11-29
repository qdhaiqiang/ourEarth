/**
 * 宇宙尺度阶梯 3D 实验室（/lab/cosmic）。
 *
 * 在同一 WebGL 上下文内，以 6 级对数尺度阶梯呈现从地月系到可观测宇宙的空间结构：
 * 0. 地月系（38.4 万 km）
 * 1. 太阳系（80 AU）
 * 2. 太阳邻域（100 光年，含 8 颗真实距离邻近亮星）
 * 3. 银河系（10.5 万光年，四条对数旋臂 + 银核棒 + 太阳位置信标）
 * 4. 本星系群（1,000 万光年，银河/M31/M33/大小麦哲伦云 + 引力束缚球）
 * 5. 可观测宇宙（930 亿光年，宇宙网丝状结构点云 + 哈勃膨胀示意）
 */

import * as THREE from 'three';

import {
  COSMIC_STOPS,
  LOCAL_GROUP_GALAXIES,
  NEARBY_STARS,
  type CosmicStop,
  type CosmicStopId,
} from '../science/cosmic.js';
import { dotSprite, mulberry32 } from './textures.js';
import { createBlackHoleRig } from './blackHole.js';
import { createEvolutionRig, createMergerRig, createPulsarRig } from './extremeAstro.js';

export type CosmicShowcaseMode = 'ladder' | 'blackhole' | 'merger' | 'pulsar' | 'evolution';

export interface CosmicLabState {
  stopIndex: number;
  expansionOn: boolean;
  probeDistanceMly: number;
}

export interface CosmicLab {
  group: THREE.Group;
  setVisible(on: boolean): void;
  setStop(idOrIndex: CosmicStopId | number): CosmicStop;
  setExpansion(on: boolean): void;
  setCmbVisible(on: boolean): void;
  setBlackHoleMode(on: boolean): void;
  setShowcaseMode(mode: CosmicShowcaseMode): void;
  resetMerger(): void;
  setPulsarParams(periodMs: number, obliquityDeg: number): void;
  setEvolutionProgress(p: number): void;
  currentStop(): CosmicStop;
  update(dtSec: number, camera?: THREE.Camera): void;
  dispose(): void;
}

function makeLabelSprite(text: string, color = '#dbe3ee'): THREE.Sprite {
  const pad = 10;
  const fs = 30;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  ctx.font = `500 ${fs}px -apple-system, "PingFang SC", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = fs + pad * 2;
  cv.width = w;
  cv.height = h;
  const c2 = cv.getContext('2d')!;
  c2.font = `500 ${fs}px -apple-system, "PingFang SC", sans-serif`;
  c2.textBaseline = 'middle';
  c2.shadowColor = 'rgba(0,0,0,0.9)';
  c2.shadowBlur = 8;
  c2.fillStyle = color;
  c2.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
      opacity: 0.92,
    }),
  );
  sprite.scale.set((w / h) * 0.028, 0.028, 1);
  return sprite;
}

function makeRing(radius: number, color: number, opacity: number, segments = 128): THREE.LineLoop {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
}

export function createCosmicLab(scene: THREE.Scene, quality: 'low' | 'high'): CosmicLab {
  const group = new THREE.Group();
  group.name = 'layer:cosmic-lab';
  group.visible = false;
  scene.add(group);

  const sprite = dotSprite(0.42, 64);
  const stageGroups: THREE.Group[] = [];

  // ---- 0: 地月系 ----
  const gEarthMoon = new THREE.Group();
  gEarthMoon.name = 'cosmic:earth-moon';
  {
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 36, 24),
      new THREE.MeshBasicMaterial({ color: 0x3b86d1 }),
    );
    const moonOrbitR = 32;
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xcbd5e1 }),
    );
    moon.position.set(moonOrbitR, 2.2, 0);
    const orbit = makeRing(moonOrbitR, 0x5ad1c0, 0.52);
    const lightRing = makeRing(25, 0xf2b33d, 0.3);
    const eLabel = makeLabelSprite('地球');
    eLabel.position.set(0, 4.6, 0);
    const mLabel = makeLabelSprite('月球 · 38.4 万 km (光行时 1.28 秒)', '#f2b33d');
    mLabel.position.set(moonOrbitR, 5.2, 0);
    gEarthMoon.add(earth, moon, orbit, lightRing, eLabel, mLabel);
  }
  stageGroups.push(gEarthMoon);

  // ---- 1: 太阳系 ----
  const gSolar = new THREE.Group();
  gSolar.name = 'cosmic:solar-system';
  {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(2.4, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0 }),
    );
    const radii: Array<[string, number, number]> = [
      ['地球 1 AU (8.3 光分)', 10, 0x5ad1c0],
      ['木星 5.2 AU', 20, 0xd4a373],
      ['土星 9.5 AU', 29, 0xe8c98a],
      ['海王星 30 AU (4.16 光时)', 42, 0x6ea0ff],
      ['柯伊伯带外缘 ~50 AU', 54, 0x7c8ca0],
    ];
    gSolar.add(sun);
    for (const [label, r, color] of radii) {
      gSolar.add(makeRing(r, color, 0.45));
      const sp = makeLabelSprite(label, `#${color.toString(16).padStart(6, '0')}`);
      sp.position.set(r, 1.8, 0);
      gSolar.add(sp);
    }
  }
  stageGroups.push(gSolar);

  // ---- 2: 太阳邻域 (100 光年) ----
  const gNeigh = new THREE.Group();
  gNeigh.name = 'cosmic:solar-neighborhood';
  {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xf2b33d }),
    );
    const sunLbl = makeLabelSprite('太阳系', '#f2b33d');
    sunLbl.position.set(0, 3.2, 0);
    gNeigh.add(sun, sunLbl);
    for (const ly of [10, 25, 50]) {
      gNeigh.add(makeRing(ly * 1.1, 0x5ad1c0, ly === 50 ? 0.35 : 0.18));
    }
    const stemMat = new THREE.LineBasicMaterial({ color: 0x5ad1c0, transparent: true, opacity: 0.35 });
    for (const s of NEARBY_STARS) {
      const p = new THREE.Vector3(s.dir[0], s.dir[1], s.dir[2]).normalize().multiplyScalar(s.distanceLy * 1.1);
      const starMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color) }),
      );
      starMesh.position.copy(p);
      const stem = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p.x, 0, p.z), p]),
        stemMat,
      );
      const lbl = makeLabelSprite(`${s.name} · ${s.distanceLy} ly`, s.color);
      lbl.position.copy(p).add(new THREE.Vector3(0, 2.4, 0));
      gNeigh.add(starMesh, stem, lbl);
    }
  }
  stageGroups.push(gNeigh);

  // ---- 3: 银河系（棒旋点云）----
  const gMilkyWay = new THREE.Group();
  gMilkyWay.name = 'cosmic:milky-way';
  {
    const count = quality === 'high' ? 22000 : 10000;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const rand = mulberry32(42071);
    const arms = 4;
    const maxR = 56;
    const coreColor = new THREE.Color('#ffda9e');
    const armColor = new THREE.Color('#9ecbff');
    const outerColor = new THREE.Color('#6b83b5');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = rand();
      let x = 0, y = 0, z = 0;
      let radialFrac = 0;
      if (u < 0.22) {
        // 银核与棒状核球
        const r = Math.pow(rand(), 1.6) * 14;
        const a = rand() * Math.PI * 2;
        x = Math.cos(a) * r * 1.35;
        z = Math.sin(a) * r * 0.72;
        y = (rand() - 0.5) * 4.5 * Math.exp(-r / 9);
        radialFrac = r / maxR;
      } else {
        const arm = i % arms;
        const r = 4 + Math.pow(rand(), 0.78) * (maxR - 4);
        radialFrac = r / maxR;
        const twist = Math.log(r * 0.35 + 1) * 2.9;
        const spread = (rand() - 0.5) * (0.42 + radialFrac * 0.55);
        const angle = (arm / arms) * Math.PI * 2 + twist + spread;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r;
        y = (rand() - 0.5) * (2.6 * Math.exp(-radialFrac * 1.6) + 0.6);
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      tmp.copy(coreColor).lerp(armColor, Math.min(1, radialFrac * 1.3)).lerp(outerColor, Math.max(0, radialFrac - 0.45));
      const b = 0.65 + rand() * 0.55;
      col[i * 3] = tmp.r * b;
      col[i * 3 + 1] = tmp.g * b;
      col[i * 3 + 2] = tmp.b * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 2.1,
        map: sprite,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        sizeAttenuation: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    pts.name = 'cosmic:milky-way:stars';
    gMilkyWay.add(pts);

    // 太阳位置标示（距银心 ~2.6 万光年 ≈ 半径 50%）
    const sunR = maxR * 0.5;
    const sunOrbit = makeRing(sunR, 0x5ad1c0, 0.38);
    const sunPin = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x5ad1c0 }),
    );
    sunPin.position.set(sunR, 0, 0);
    const sunLbl = makeLabelSprite('太阳系 · 距银心 2.6 万光年', '#5ad1c0');
    sunLbl.position.set(sunR, 4.2, 0);
    const coreLbl = makeLabelSprite('银心 Sgr A* 方向', '#f2b33d');
    coreLbl.position.set(0, 5.2, 0);
    gMilkyWay.add(sunOrbit, sunPin, sunLbl, coreLbl);
  }
  stageGroups.push(gMilkyWay);

  // ---- 4: 本星系群 (1,000 万光年) ----
  const gLocalGroup = new THREE.Group();
  gLocalGroup.name = 'cosmic:local-group';
  {
    const scale = 15;
    const boundShell = new THREE.Mesh(
      new THREE.SphereGeometry(54, 32, 20),
      new THREE.MeshBasicMaterial({
        color: 0x5ad1c0,
        transparent: true,
        opacity: 0.06,
        wireframe: true,
        depthWrite: false,
      }),
    );
    gLocalGroup.add(boundShell, makeRing(54, 0x5ad1c0, 0.25));

    const linkMat = new THREE.LineBasicMaterial({ color: 0x7c8ca0, transparent: true, opacity: 0.35 });
    for (const gal of LOCAL_GROUP_GALAXIES) {
      const p = new THREE.Vector3(gal.pos[0] * scale, gal.pos[1] * scale, gal.pos[2] * scale);
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(1.2, gal.radiusMly * 48), Math.max(1.2, gal.radiusMly * 48), 0.35, 28),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(gal.color), transparent: true, opacity: 0.85 }),
      );
      disc.position.copy(p);
      disc.rotation.x = 0.4;
      disc.rotation.z = 0.25;
      if (gal.distanceMly > 0) {
        gLocalGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), p]), linkMat));
      }
      const lbl = makeLabelSprite(
        gal.distanceMly === 0 ? `${gal.name}（当前）` : `${gal.name} · ${gal.distanceMly} Mly`,
        gal.color,
      );
      lbl.position.copy(p).add(new THREE.Vector3(0, 4.2, 0));
      gLocalGroup.add(disc, lbl);
    }
  }
  stageGroups.push(gLocalGroup);

  // ---- 5: 可观测宇宙（宇宙网点云 + 哈勃膨胀示意）----
  const gUniverse = new THREE.Group();
  gUniverse.name = 'cosmic:observable-universe';
  let webPoints: THREE.Points | null = null;
  let webBasePos: Float32Array | null = null;
  {
    const nodes = 26;
    const rand = mulberry32(93011);
    const hubs: THREE.Vector3[] = [];
    for (let i = 0; i < nodes; i++) {
      const u = rand() * 2 - 1;
      const th = rand() * Math.PI * 2;
      const r = 10 + Math.pow(rand(), 0.65) * 44;
      const s = Math.sqrt(1 - u * u);
      hubs.push(new THREE.Vector3(r * s * Math.cos(th), r * u, r * s * Math.sin(th)));
    }
    const count = quality === 'high' ? 18000 : 8000;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const nodeColor = new THREE.Color('#f2c16b');
    const filColor = new THREE.Color('#8e7dff');
    const voidColor = new THREE.Color('#4a6fa5');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const a = hubs[i % nodes]!;
      const b = hubs[(i * 7 + 3) % nodes]!;
      const t = rand();
      const scatter = (i % 5 === 0 ? 6.5 : 2.6) * (0.4 + Math.sin(t * Math.PI));
      const x = a.x + (b.x - a.x) * t + (rand() - 0.5) * scatter;
      const y = a.y + (b.y - a.y) * t + (rand() - 0.5) * scatter;
      const z = a.z + (b.z - a.z) * t + (rand() - 0.5) * scatter;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const edgeDist = Math.min(t, 1 - t);
      tmp.copy(nodeColor).lerp(filColor, Math.min(1, edgeDist * 2.5)).lerp(voidColor, rand() * 0.35);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    webBasePos = new Float32Array(pos);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    webPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 1.9,
        map: sprite,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        sizeAttenuation: false,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    webPoints.name = 'cosmic:web:filaments';

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(62, 36, 24),
      new THREE.MeshBasicMaterial({
        color: 0xb49cff,
        transparent: true,
        opacity: 0.08,
        wireframe: true,
        depthWrite: false,
      }),
    );
    const lbl = makeLabelSprite('可观测宇宙视界 · 直径约 930 亿光年（M0 快照示意）', '#b49cff');
    lbl.position.set(0, 65, 0);
    gUniverse.add(webPoints, horizon, lbl);
  }
  stageGroups.push(gUniverse);

  for (const g of stageGroups) {
    g.visible = false;
    group.add(g);
  }

  let currentIndex = 3; // 默认进入银河系，第一眼最具冲击力
  let expansionOn = false;
  let expansionPhase = 0;

  function applyStop(index: number): CosmicStop {
    currentIndex = Math.max(0, Math.min(COSMIC_STOPS.length - 1, index));
    stageGroups.forEach((g, idx) => {
      g.visible = idx === currentIndex;
    });
    return COSMIC_STOPS[currentIndex]!;
  }

  applyStop(currentIndex);

  const blackHoleRig = createBlackHoleRig();
  const mergerRig = createMergerRig();
  const pulsarRig = createPulsarRig();
  const evolutionRig = createEvolutionRig();
  group.add(blackHoleRig.group, mergerRig.group, pulsarRig.group, evolutionRig.group);

  // P4-03：宇宙微波背景（CMB 2.725 K ΔT/T ~ 10⁻⁵ 全天声学涨落球壳，M0 程序化示意）
  const cmbCanvas = document.createElement('canvas');
  cmbCanvas.width = 512;
  cmbCanvas.height = 256;
  const cctx = cmbCanvas.getContext('2d')!;
  const img = cctx.createImageData(512, 256);
  for (let y = 0; y < 256; y++) {
    const theta = (y / 256) * Math.PI;
    for (let x = 0; x < 512; x++) {
      const phi = (x / 512) * Math.PI * 2;
      // 多阶球谐波叠加模拟 CMB 1° 声学峰温度涨落斑块
      const sx = Math.sin(theta) * Math.cos(phi);
      const sy = Math.cos(theta);
      const sz = Math.sin(theta) * Math.sin(phi);
      const v =
        Math.sin(sx * 9.5 + sy * 6.2) * Math.cos(sz * 8.4 - sx * 4.1) * 0.45 +
        Math.sin(sx * 21.0 - sz * 17.5) * Math.cos(sy * 19.0 + sx * 12.0) * 0.32 +
        Math.cos(sy * 35.0 + sz * 29.0) * Math.sin(sx * 31.0) * 0.23;
      const t = Math.max(0, Math.min(1, 0.5 + v * 0.65));
      // 经典 Planck 伪彩色谱：深蓝（偏冷 -200 μK）→ 青绿 → 暖黄 → 橙红（偏热 +200 μK）
      const r = t < 0.5 ? Math.round(14 + t * 140) : Math.round(84 + (t - 0.5) * 340);
      const g = t < 0.5 ? Math.round(45 + t * 320) : Math.round(205 - (t - 0.5) * 190);
      const b = t < 0.5 ? Math.round(145 + t * 150) : Math.round(220 - (t - 0.5) * 390);
      const idx = (y * 512 + x) * 4;
      img.data[idx] = Math.min(255, Math.max(0, r));
      img.data[idx + 1] = Math.min(255, Math.max(0, g));
      img.data[idx + 2] = Math.min(255, Math.max(0, b));
      img.data[idx + 3] = 255;
    }
  }
  cctx.putImageData(img, 0, 0);
  const cmbTex = new THREE.CanvasTexture(cmbCanvas);
  cmbTex.colorSpace = THREE.SRGBColorSpace;
  const cmbMesh = new THREE.Mesh(
    new THREE.SphereGeometry(210, 48, 32),
    new THREE.MeshBasicMaterial({
      map: cmbTex,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  cmbMesh.name = 'cosmic:cmb-shell';
  cmbMesh.visible = false;
  group.add(cmbMesh);
  let showcaseMode: CosmicShowcaseMode = 'ladder';

  function applyShowcaseMode(mode: CosmicShowcaseMode) {
    showcaseMode = mode;
    blackHoleRig.setVisible(mode === 'blackhole');
    mergerRig.setVisible(mode === 'merger');
    pulsarRig.setVisible(mode === 'pulsar');
    evolutionRig.setVisible(mode === 'evolution');
    stageGroups.forEach((g, i) => {
      g.visible = mode === 'ladder' && i === currentIndex;
    });
  }

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    setStop(idOrIndex) {
      if (showcaseMode !== 'ladder') applyShowcaseMode('ladder');
      const idx = typeof idOrIndex === 'number'
        ? idOrIndex
        : COSMIC_STOPS.findIndex((s) => s.id === idOrIndex);
      return applyStop(idx >= 0 ? idx : 0);
    },
    setBlackHoleMode(on) {
      applyShowcaseMode(on ? 'blackhole' : 'ladder');
    },
    setShowcaseMode(mode) {
      applyShowcaseMode(mode);
    },
    resetMerger() {
      mergerRig.resetMerger();
    },
    setPulsarParams(periodMs, obliquityDeg) {
      pulsarRig.setParams(periodMs, obliquityDeg);
    },
    setEvolutionProgress(p) {
      evolutionRig.setProgress(p);
    },
    setExpansion(on) {
      expansionOn = on;
      if (!on && webPoints && webBasePos) {
        const attr = webPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        (attr.array as Float32Array).set(webBasePos);
        attr.needsUpdate = true;
        expansionPhase = 0;
      }
    },
    setCmbVisible(on) {
      cmbMesh.visible = on;
    },
    currentStop() {
      return COSMIC_STOPS[currentIndex]!;
    },
    update(dtSec, camera) {
      if (!group.visible) return;
      if (showcaseMode === 'blackhole') {
        if (camera) blackHoleRig.update(dtSec, camera);
        return;
      }
      if (showcaseMode === 'merger') {
        mergerRig.update(dtSec);
        return;
      }
      if (showcaseMode === 'pulsar') {
        pulsarRig.update(dtSec);
        return;
      }
      if (showcaseMode === 'evolution') {
        evolutionRig.update(dtSec);
        return;
      }
      const active = stageGroups[currentIndex];
      if (active) active.rotation.y += dtSec * (currentIndex === 3 ? 0.045 : 0.025);

      if (currentIndex === 5 && expansionOn && webPoints && webBasePos) {
        expansionPhase = (expansionPhase + dtSec * 0.16) % 1;
        const factor = 1 + expansionPhase * 0.28;
        const attr = webPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < arr.length; i++) {
          arr[i] = webBasePos[i]! * factor;
        }
        attr.needsUpdate = true;
      }
    },
    dispose() {
      blackHoleRig.dispose();
      mergerRig.dispose();
      pulsarRig.dispose();
      evolutionRig.dispose();
      cmbTex.dispose();
      group.removeFromParent();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.dispose();
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      sprite.dispose();
    },
  };
}
