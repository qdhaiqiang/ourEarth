/**
 * 3D 相对论黑洞与引力透镜吸积盘渲染器（GLSL 着色器）。
 *
 * 视觉物理要素：
 * 1. 中心绝对漆黑事件视界阴影（r < r_s）与光子球青金色爱因斯坦环（1.5 r_s）
 * 2. 赤道面旋转吸积盘：GLSL 螺旋等离子体流 + 相对论多普勒增亮（左侧靠近更亮偏蓝白，右侧远离偏暗橙红）
 * 3. 引力透镜折弯光晕：始终朝向相机，将吸积盘背面光线折弯到黑洞阴影上方与下方（Gargantua 经典光学奇观）
 */

import * as THREE from 'three';

export interface BlackHoleRig {
  group: THREE.Group;
  setVisible(on: boolean): void;
  update(dtSec: number, camera: THREE.Camera): void;
  dispose(): void;
}

const DISK_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocal;
  void main() {
    vUv = uv;
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DISK_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vLocal;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float r = length(vLocal.xz);
    // 归一化半径：内缘 16，外缘 58
    float t = clamp((r - 16.0) / 42.0, 0.0, 1.0);
    float angle = atan(vLocal.z, vLocal.x);
    // 开普勒差动旋转（周期性极坐标采样，彻底消除 ±π 接缝）
    float swirl = angle + uTime * (1.8 / (0.35 + t)) + 3.8 * (1.0 - t);
    float n1 = noise(vec2(cos(swirl) * 2.4 + r * 0.08, sin(swirl) * 2.4 + r * 0.08));
    float n2 = noise(vec2(cos(swirl * 2.0) * 3.2 - uTime * 0.25, sin(swirl * 2.0) * 3.2 + r * 0.12));
    float streaks = 0.56 + 0.44 * sin(r * 0.65 + n1 * 4.2) * (0.6 + 0.4 * n2);

    // 相对论多普勒增亮：-X 侧朝向观察者更亮偏白金，+X 侧远离偏暗红
    float doppler = clamp(1.0 - 0.42 * (vLocal.x / max(16.0, r)), 0.48, 1.55);

    vec3 innerCol = vec3(1.0, 0.94, 0.82);
    vec3 midCol = vec3(0.98, 0.64, 0.22);
    vec3 outerCol = vec3(0.72, 0.22, 0.08);
    vec3 col = mix(innerCol, midCol, smoothstep(0.0, 0.42, t));
    col = mix(col, outerCol, smoothstep(0.38, 1.0, t));
    col *= streaks * doppler;

    float innerFade = smoothstep(0.0, 0.07, t);
    float outerFade = 1.0 - smoothstep(0.72, 1.0, t);
    float alpha = innerFade * outerFade * 0.92;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const LENS_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LENS_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0; // -1..1
    float r = length(p);
    // 爱因斯坦光子环（紧贴黑洞阴影边缘 r ≈ 0.34）
    float photonRing = exp(-pow((r - 0.345) / 0.022, 2.0)) * 1.45;
    // 上下引力透镜折弯吸积盘背面拱弧（r ≈ 0.35..0.68，上下最强）
    float vertWeight = pow(abs(p.y) / max(0.001, r), 1.35);
    float bendArc = exp(-pow((r - 0.44) / 0.12, 2.0)) * vertWeight * 0.95;
    // 细微旋转流动调制
    float ang = atan(p.y, p.x);
    float shimmer = 0.85 + 0.15 * sin(ang * 6.0 - uTime * 2.2);
    // 左侧多普勒增亮
    float doppler = clamp(1.0 - 0.35 * p.x, 0.6, 1.4);

    vec3 ringCol = vec3(1.0, 0.9, 0.68) * photonRing;
    vec3 arcCol = mix(vec3(0.98, 0.68, 0.25), vec3(0.85, 0.32, 0.12), smoothstep(0.36, 0.62, r)) * bendArc * shimmer;
    vec3 total = (ringCol + arcCol) * doppler;

    // 阴影内部（r < 0.325）保持绝对深黑
    float shadowCut = smoothstep(0.315, 0.335, r);
    float alpha = clamp((photonRing + bendArc) * shadowCut * 0.9, 0.0, 0.95);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(total, alpha);
  }
`;

export function createBlackHoleRig(): BlackHoleRig {
  const group = new THREE.Group();
  group.name = 'cosmic:black-hole';
  group.visible = false;

  // 1. 绝对漆黑事件视界球体
  const horizonGeo = new THREE.SphereGeometry(13.6, 48, 36);
  const horizonMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const horizon = new THREE.Mesh(horizonGeo, horizonMat);
  group.add(horizon);

  // 2. 赤道倾斜吸积盘（双面渲染 + GLSL 多普勒增亮）
  const diskGeo = new THREE.RingGeometry(15.5, 58, 128, 12);
  diskGeo.rotateX(-Math.PI / 2);
  const diskMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: DISK_VERT,
    fragmentShader: DISK_FRAG,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const disk = new THREE.Mesh(diskGeo, diskMat);
  disk.rotation.z = 0.18;
  disk.rotation.x = 0.14;
  group.add(disk);

  // 3. 始终朝向相机的引力透镜光晕 + 光子球爱因斯坦环
  const lensGeo = new THREE.PlaneGeometry(86, 86);
  const lensMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: LENS_VERT,
    fragmentShader: LENS_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lensPlane = new THREE.Mesh(lensGeo, lensMat);
  group.add(lensPlane);

  // 4. 相对论喷流（南北两极微弱青紫高能粒子束，M87* 标志特征）
  const jetGeo = new THREE.ConeGeometry(2.2, 54, 16, 1, true);
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0x7aa7ff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const jetNorth = new THREE.Mesh(jetGeo, jetMat);
  jetNorth.position.y = 40;
  jetNorth.rotation.z = Math.PI;
  const jetSouth = new THREE.Mesh(jetGeo, jetMat);
  jetSouth.position.y = -40;
  const jetGroup = new THREE.Group();
  jetGroup.rotation.z = 0.18;
  jetGroup.rotation.x = 0.14;
  jetGroup.add(jetNorth, jetSouth);
  group.add(jetGroup);

  let elapsed = 0;

  return {
    group,
    setVisible(on) {
      group.visible = on;
    },
    update(dtSec, camera) {
      if (!group.visible) return;
      elapsed += dtSec;
      diskMat.uniforms.uTime!.value = elapsed;
      lensMat.uniforms.uTime!.value = elapsed;
      lensPlane.quaternion.copy(camera.quaternion);
    },
    dispose() {
      group.removeFromParent();
      horizonGeo.dispose();
      horizonMat.dispose();
      diskGeo.dispose();
      diskMat.dispose();
      lensGeo.dispose();
      lensMat.dispose();
      jetGeo.dispose();
      jetMat.dispose();
    },
  };
}
