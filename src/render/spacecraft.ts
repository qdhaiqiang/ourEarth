/**
 * 程序化精细 3D 航天器模型库：
 * - 模块化空间站（天宫 T 字构型 / ISS：核心舱 + 节点舱 + 双实验舱 + 对接飞船 + 大型柔性太阳翼）
 * - 精密人造卫星（金色多层隔热箔星体 + 对地抛物面高增益天线 + 双翼太阳能帆板）
 * - 深空探测飞船（火星转移飞船：八棱主体 + 抛物面天线 + 双翼太阳翼 + 推进器尾焰）
 *
 * 局部坐标约定：+Z = 轨道飞行前向，+Y = 天顶（背离地心），-Y = 对地（指向地心），±X = 太阳翼展向。
 */

import * as THREE from 'three';

export interface SpacecraftRig {
  group: THREE.Group;
  dispose(): void;
}

function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  // 深蓝光伏硅片底色
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, '#0c2759');
  grad.addColorStop(0.5, '#133a7c');
  grad.addColorStop(1, '#091f47');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  // 电池片细格线
  ctx.strokeStyle = 'rgba(130, 195, 255, 0.38)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 256; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, 128);
    ctx.stroke();
  }
  for (let y = 0; y <= 128; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(256, y + 0.5);
    ctx.stroke();
  }
  // 金色导电汇流条与分段框架
  ctx.strokeStyle = 'rgba(242, 179, 61, 0.72)';
  ctx.lineWidth = 2;
  for (const x of [0, 64, 128, 192, 256]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  ctx.strokeRect(1, 1, 254, 126);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function disposeGroup(root: THREE.Group, extraTextures: THREE.Texture[] = []) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) materials.add(m);
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of extraTextures) t.dispose();
}

/** 模块化 T 字空间站（天宫 / ISS） */
export function createSpaceStationModel(scale: number): SpacecraftRig {
  const group = new THREE.Group();
  group.name = 'spacecraft:station';
  const s = scale;

  const panelTex = createSolarPanelTexture();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xe4ebf5,
    metalness: 0.45,
    roughness: 0.35,
    emissive: 0x1a2638,
    emissiveIntensity: 0.45,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x4e5c70,
    metalness: 0.65,
    roughness: 0.4,
    emissive: 0x0d1522,
    emissiveIntensity: 0.35,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xe3b14b,
    metalness: 0.75,
    roughness: 0.28,
    emissive: 0x3b2809,
    emissiveIntensity: 0.35,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    color: 0xffffff,
    metalness: 0.55,
    roughness: 0.24,
    emissive: 0x0e2a5c,
    emissiveIntensity: 0.5,
    side: THREE.DoubleSide,
  });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0x8ef7ea });
  const thrusterMat = new THREE.MeshBasicMaterial({ color: 0x63c7ff, transparent: true, opacity: 0.85 });

  // 1. 天和核心舱主轴（沿 Z 轴）
  const coreMain = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.14 * s, 0.95 * s, 16), hullMat);
  coreMain.rotation.x = Math.PI / 2;
  group.add(coreMain);

  // 核心舱金色热控箔环与分段结构环
  for (const zOff of [-0.28, 0.16]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.148 * s, 0.148 * s, 0.08 * s, 16), goldFoilMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = zOff * s;
    group.add(ring);
  }

  // 2. 前端球形节点舱（+Z）
  const nodeHub = new THREE.Mesh(new THREE.SphereGeometry(0.165 * s, 16, 12), hullMat);
  nodeHub.position.z = 0.54 * s;
  group.add(nodeHub);

  // 对地观察舷窗（亮青微光）
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * s, 0.075 * s, 0.06 * s, 12), windowMat);
  cupola.position.set(0, -0.14 * s, 0.54 * s);
  group.add(cupola);

  // 3. 问天 + 梦天左右实验舱（沿 ±X 形成 T 字构型）
  const labGeo = new THREE.CylinderGeometry(0.125 * s, 0.125 * s, 0.72 * s, 16);
  for (const sign of [-1, 1]) {
    const lab = new THREE.Mesh(labGeo, hullMat);
    lab.rotation.z = Math.PI / 2;
    lab.position.set(sign * 0.48 * s, 0, 0.54 * s);
    group.add(lab);

    const endcap = new THREE.Mesh(new THREE.CylinderGeometry(0.085 * s, 0.125 * s, 0.1 * s, 14), darkMetalMat);
    endcap.rotation.z = sign * (Math.PI / 2);
    endcap.position.set(sign * 0.88 * s, 0, 0.54 * s);
    group.add(endcap);

    // 末端双翼大型柔性太阳能帆板
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.025 * s, 0.025 * s), darkMetalMat);
    mast.position.set(sign * 0.98 * s, 0, 0.54 * s);
    group.add(mast);

    const wingGeo = new THREE.BoxGeometry(0.95 * s, 0.014 * s, 0.32 * s);
    for (const zWing of [-0.21, 0.21]) {
      const wing = new THREE.Mesh(wingGeo, solarMat);
      wing.position.set(sign * 1.48 * s, 0, (0.54 + zWing) * s);
      wing.rotation.x = 0.22; // 微微迎向太阳倾角
      group.add(wing);
    }

    // 翼尖导航微灯（左红右青）
    const navLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.026 * s, 8, 6),
      new THREE.MeshBasicMaterial({ color: sign < 0 ? 0xff6b57 : 0x5ad1c0 }),
    );
    navLed.position.set(sign * 1.98 * s, 0.03 * s, 0.54 * s);
    group.add(navLed);
  }

  // 4. 后端对接天舟货运飞船 + 推进微光（-Z）
  const cargo = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * s, 0.105 * s, 0.44 * s, 14), darkMetalMat);
  cargo.rotation.x = Math.PI / 2;
  cargo.position.z = -0.68 * s;
  group.add(cargo);

  const engineGlow = new THREE.Mesh(new THREE.SphereGeometry(0.045 * s, 10, 8), thrusterMat);
  engineGlow.position.z = -0.92 * s;
  group.add(engineGlow);

  // 核心舱中段对称辅助太阳能翼
  const midWingGeo = new THREE.BoxGeometry(0.56 * s, 0.012 * s, 0.18 * s);
  for (const sign of [-1, 1]) {
    const midWing = new THREE.Mesh(midWingGeo, solarMat);
    midWing.position.set(sign * 0.44 * s, 0, -0.22 * s);
    midWing.rotation.x = -0.18;
    group.add(midWing);
  }

  // 5. 前向对接神舟载人飞船（+Z 前端）
  const crewPod = new THREE.Mesh(new THREE.ConeGeometry(0.105 * s, 0.26 * s, 14), goldFoilMat);
  crewPod.rotation.x = Math.PI / 2;
  crewPod.position.z = 0.82 * s;
  group.add(crewPod);

  return {
    group,
    dispose: () => disposeGroup(group, [panelTex]),
  };
}

/** 精密人造卫星（用于导航/通信/遥感/气象主星） */
export function createOrbitalSatelliteModel(scale: number): SpacecraftRig {
  const group = new THREE.Group();
  group.name = 'spacecraft:satellite';
  const s = scale;

  const panelTex = createSolarPanelTexture();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe5b54c,
    metalness: 0.78,
    roughness: 0.28,
    emissive: 0x3b2908,
    emissiveIntensity: 0.4,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    metalness: 0.35,
    roughness: 0.35,
    emissive: 0x1a2638,
    emissiveIntensity: 0.4,
    side: THREE.DoubleSide,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    metalness: 0.55,
    roughness: 0.25,
    emissive: 0x0e2a5c,
    emissiveIntensity: 0.5,
    side: THREE.DoubleSide,
  });
  const strutMat = new THREE.MeshStandardMaterial({ color: 0x5d6c82, metalness: 0.6, roughness: 0.4 });

  // 八棱柱金色星体
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * s, 0.17 * s, 0.34 * s, 8), goldMat);
  group.add(bus);

  // 对地（-Y）抛物面高增益天线
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.18 * s, 0.08 * s, 18, 1, true), dishMat);
  dish.position.y = -0.22 * s;
  group.add(dish);

  // 双翼大型太阳能帆板（±X）
  const wingGeo = new THREE.BoxGeometry(0.88 * s, 0.014 * s, 0.28 * s);
  const boomGeo = new THREE.BoxGeometry(0.24 * s, 0.02 * s, 0.02 * s);
  for (const sign of [-1, 1]) {
    const boom = new THREE.Mesh(boomGeo, strutMat);
    boom.position.set(sign * 0.24 * s, 0, 0);
    group.add(boom);

    const wing = new THREE.Mesh(wingGeo, solarMat);
    wing.position.set(sign * 0.78 * s, 0, 0);
    wing.rotation.x = 0.28;
    group.add(wing);
  }

  // 天顶通信信标灯
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.032 * s, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x5ad1c0 }),
  );
  beacon.position.y = 0.21 * s;
  group.add(beacon);

  return {
    group,
    dispose: () => disposeGroup(group, [panelTex]),
  };
}

/** 深空探测飞船（用于地火霍曼转移发射） */
export function createDeepSpaceProbeModel(scale: number): SpacecraftRig {
  const group = new THREE.Group();
  group.name = 'spacecraft:deep-probe';
  const s = scale;

  const panelTex = createSolarPanelTexture();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2b33d,
    metalness: 0.72,
    roughness: 0.28,
    emissive: 0x523609,
    emissiveIntensity: 0.55,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xf0f4fa,
    metalness: 0.35,
    roughness: 0.3,
    emissive: 0x26354a,
    emissiveIntensity: 0.45,
    side: THREE.DoubleSide,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    metalness: 0.5,
    roughness: 0.25,
    emissive: 0x163d7a,
    emissiveIntensity: 0.65,
    side: THREE.DoubleSide,
  });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x5ad1c0,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // 金色主体
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.22 * s, 0.38 * s, 8), goldMat);
  bus.rotation.x = Math.PI / 2;
  group.add(bus);

  // 前向高增益抛物面天线碟
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.28 * s, 0.1 * s, 20, 1, true), dishMat);
  dish.rotation.x = -Math.PI / 2;
  dish.position.z = 0.26 * s;
  group.add(dish);

  // 双翼太阳翼
  const wingGeo = new THREE.BoxGeometry(0.92 * s, 0.018 * s, 0.28 * s);
  for (const sign of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, solarMat);
    wing.position.set(sign * 0.66 * s, 0, 0);
    group.add(wing);
  }

  // 离子推进器尾焰（-Z）
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.45 * s, 12, 1, true), plumeMat);
  plume.rotation.x = -Math.PI / 2;
  plume.position.z = -0.42 * s;
  group.add(plume);

  return {
    group,
    dispose: () => disposeGroup(group, [panelTex]),
  };
}
