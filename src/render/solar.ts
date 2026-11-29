/**
 * 太阳系场景装配。
 *
 * 图层一律以 `layer:*` 命名、天体一律以 `body:<id>` 命名，并要求真正 add 进
 * 当前 scene：验收时用 scene.traverse 核对，而不是凭「代码里创建了」判定
 * （见 docs/space-atlas-design/05 §8.1 与 16 §8.2）。
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { BODIES, STANDISH, type Body } from '../data/bodies.js';
import {
  ellipseToEcliptic,
  heliocentricLongitudeAU,
  standishElements,
  type OrbitalElements,
} from '../science/orbits.js';
import type { OrbitLines } from './orbitLines.js';
import { DEG_TO_RAD } from '../science/time.js';
import {
  auToUnits,
  clipForDistance,
  displayRadius,
  DEFAULT_VIEW,
  type ViewKey,
  viewportSize,
} from './scale.js';
import type { BeltSystem } from './belts.js';
import { nextFrame } from '../util/frame.js';
import { buildStarfield, type BrightStar3D, type Starfield } from './starfield.js';
import { earthSpinRadians, earthSunDirectionScene } from './earthFrame.js';
import { createGeoOverlay } from './geoVectors.js';
import { createEarthLab, type EarthLab, type EarthSurfacePick } from './earthLab.js';
import { createMoonLab, earthMoonOffsetScene, type MoonLab } from './lunarLab.js';
import { createOrbitLab, type OrbitLab, type OrbitLabReading } from './orbitLab.js';
import { createCosmicLab, type CosmicLab } from './cosmicLab.js';
import { createProbeLayer } from './probes.js';
import { createInteriorCutaway } from './interiors.js';
import { createHalleyComet } from './comet.js';
import { createTransferLayer } from './transfer.js';
import { createMajorMoonSystem } from './moons.js';
import { createLagrangeLayer } from './lagrange.js';
import { createSolarEffects, type LightPulseState } from './solarEffects.js';
import { createFlightController, type FlightTelemetry } from './flightMode.js';
import { createScienceWorkerClient } from '../science/workerClient.js';
import type { LightPulseMetrics } from '../science/phenomena.js';
import type { BodyInterior } from '../data/interiors.js';
import type { ObserverSolarGeometry } from '../science/solarGeometry.js';
import type { MoonSunGeometry } from '../science/lunar.js';
import {
  bandedTexture,
  cloudTexture,
  earthSurfaceTextures,
  glowSprite,
  ringTexture,
  rockyTexture,
  type RGB,
} from './textures.js';

export interface PickableBody {
  body: Body;
  group: THREE.Group;
  mesh: THREE.Mesh;
  pick: THREE.Mesh;
  radiusUnits: number;
  positionAU: THREE.Vector3;
  helioLonDeg: number;
  distanceAU: number;
}

export interface SolarLayers {
  orbits: boolean;
  belts: boolean;
  kuiper: boolean;
  oort: boolean;
  labels: boolean;
  galaxy: boolean;
  /** 地轴图层：只在地球上绘制，方向按真实几何摆放 */
  axis: boolean;
  /** 真实 XHIP 星表层（惰性加载 5,044 颗 ≤6 等恒星） */
  realStars: boolean;
  /** 人类深空探测器（旅行者 1/2、新视野、韦伯 L2、帕克） */
  probes: boolean;
  /** 哈雷彗星轨道与动态双彗尾 */
  comet: boolean;
  /** 89 组国际星座 3D 连线 */
  constellations: boolean;
  /** 日地拉格朗日点（L1–L5）与稳定等边三角 */
  lagrange: boolean;
}

export interface Atlas {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  bodies: PickableBody[];
  layers: SolarLayers;
  view: ViewKey;
  earthLab: EarthLab;
  earthLabReading(): ObserverSolarGeometry | null;
  moonLab: MoonLab;
  moonLabReading(): MoonSunGeometry | null;
  orbitLab: OrbitLab;
  orbitLabReading(): OrbitLabReading | null;
  cosmicLab: CosmicLab;
  setGeoVisible(on: boolean): void;
  setCosmicMode(on: boolean): void;
  /** 计算某天体位置并写入场景，返回耗时毫秒 */
  solve(jd: number): void;
  /** 装入调用方构建好的小天体系统：图层名固定为 layer:belts / layer:kuiper / layer:oort */
  installBelts(system: BeltSystem): void;
  update(dtSec: number, jd: number): void;
  render(): void;
  pick(ndc: THREE.Vector2): PickableBody | null;
  pickEarthSurface(ndc: THREE.Vector2): EarthSurfacePick | null;
  pickStar(ndc: THREE.Vector2): BrightStar3D | null;
  highlight(id: string | null): void;
  focusOn(id: string | null, follow: boolean): void;
  focusEarthLabTarget(target: 'observer' | 'subsolar'): void;
  focusMoonLab(view: 'space' | 'earth'): void;
  focusOrbitLab(): void;
  setOrbitCameraMode(mode: 'global' | 'fpv'): void;
  setCutaway(bodyId: string | null): BodyInterior | null;
  cutawayBodyId(): string | null;
  setTransferVisible(on: boolean): void;
  launchMarsTransfer(launchJd: number): void;
  transferProgress(): { progress: number; daysElapsed: number; totalDays: number } | null;
  fireLightPulse(bodyId: string): LightPulseMetrics | null;
  clearLightPulse(): void;
  lightPulseState(): LightPulseState | null;
  setSlingshotVisible(on: boolean): void;
  launchSlingshot(vInfKmS: number, periapsisRj: number): void;
  setFlightMode(on: boolean): void;
  warpFlightTo(bodyId: string): void;
  flightTelemetry(): FlightTelemetry | null;
  setNBodyMode(on: boolean): void;
  setNBodySunMass(scale: number): void;
  injectNBodyRogue(): void;
  resetNBody(): void;
  nBodyStats(): { elapsedDays: number; escapedCount: number; sunMassScale: number } | null;
  setTelescopeFov(fovDeg: number): void;
  captureFrame(): string;
  setLayer(key: keyof SolarLayers, on: boolean): void;
  setView(view: ViewKey): void;
  quality(): 'low' | 'high';
  setQuality(q: 'low' | 'high'): void;
  dispose(): void;
  stats(): { drawCalls: number; triangles: number; layers: string[]; beltTotal: number };
}

const ORBIT_COLOR = 0x5f7590;
const HILITE_COLOR = 0xf2b33d;

/**
 * 自转轴在场景空间中的单位方向。
 * 黄道系 → 场景系沿用轨道的同一映射：(x, y, z)_黄道 → (x, z, −y)_场景。
 * azimuthDeg 是倾角方位在天球上的黄经：地球取 90°，即「北极倾向夏至方向的太阳」，
 * 这样六月二十二日北半球被照亮、十二月二十二日沉入极夜，与解说口径一致。
 * 其余天体只保留倾角大小，方位为示意（表面贴图本身也是程序化生成，不宣称地理正确）。
 */
function poleDirectionScene(obliquityDeg: number, azimuthDeg = 0): THREE.Vector3 {
  const e = obliquityDeg * DEG_TO_RAD;
  const a = azimuthDeg * DEG_TO_RAD;
  return new THREE.Vector3(Math.sin(e) * Math.cos(a), Math.cos(e), -Math.sin(e) * Math.sin(a));
}

/** 地球自转轴倾角的方位黄经（夏至点方向） */
const EARTH_POLE_AZIMUTH_DEG = 90;
const UP = new THREE.Vector3(0, 1, 0);
const J2000_JD = 2451545.0;

/** 菲涅尔大气壳：边缘发光，让行星有体积感而不是贴圆盘 */
function atmosphereMaterial(color: THREE.Color, strength: number, power: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color },
      uStrength: { value: strength },
      uPower: { value: power },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uPower;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - max(dot(vNormal, vView), 0.0), uPower);
        gl_FragColor = vec4(uColor, rim * uStrength);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

function labelTexture(text: string): { tex: THREE.CanvasTexture; aspect: number } {
  const pad = 10;
  const fs = 34;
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
  c2.shadowColor = 'rgba(0,0,0,0.85)';
  c2.shadowBlur = 8;
  c2.fillStyle = '#dbe3ee';
  c2.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: w / h };
}

function bodyTexture(body: Body, seed: number): THREE.CanvasTexture | null {
  const t = body.tint as RGB;
  switch (body.id) {
    case 'sun':
    case 'earth':
      return null;
    case 'mercury':
      return rockyTexture(t, seed, { craters: 190, contrast: 0.4 });
    case 'moon':
      return rockyTexture(t, seed, { craters: 240, contrast: 0.5, size: [512, 256] });
    case 'mars':
      return rockyTexture(t, seed, { craters: 70, contrast: 0.42, polar: [0.95, 0.96, 0.98] });
    case 'venus':
      return bandedTexture([mixRgb(t, [1, 0.95, 0.8], 0.1), t, [0.78, 0.63, 0.4]], seed, {
        turbulence: 0.05,
      });
    case 'jupiter':
      return bandedTexture(
        [[0.87, 0.78, 0.66], [0.62, 0.44, 0.32], [0.93, 0.88, 0.8], [0.72, 0.55, 0.42], [0.85, 0.72, 0.55]],
        seed,
        { turbulence: 0.032, storm: { u: 0.62, v: 0.6, rx: 0.055, ry: 0.026, color: 'rgba(190,92,66,0.85)' } },
      );
    case 'saturn':
      return bandedTexture(
        [[0.93, 0.86, 0.68], [0.8, 0.69, 0.5], [0.97, 0.93, 0.8], [0.85, 0.75, 0.56]],
        seed,
        { turbulence: 0.018 },
      );
    case 'uranus':
      return bandedTexture([[0.62, 0.85, 0.87], [0.5, 0.76, 0.8], [0.72, 0.9, 0.9]], seed, { turbulence: 0.01 });
    case 'neptune':
      return bandedTexture([[0.28, 0.42, 0.76], [0.2, 0.33, 0.66], [0.42, 0.56, 0.84]], seed, {
        turbulence: 0.016,
        storm: { u: 0.34, v: 0.62, rx: 0.04, ry: 0.024, color: 'rgba(14,26,54,0.8)' },
      });
    case 'pluto':
      return rockyTexture(t, seed, { craters: 60, contrast: 0.36, polar: [0.9, 0.88, 0.84] });
    default:
      return rockyTexture(t, seed, { craters: 24, contrast: 0.3 });
  }
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export async function createAtlas(
  canvas: HTMLCanvasElement,
  opts: {
    quality: 'low' | 'high';
    jd0: number;
    orbitLines: OrbitLines;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<Atlas> {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: opts.quality === 'high',
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.quality === 'high' ? 2 : 1.5));
  const vp = viewportSize();
  renderer.setSize(vp.width, vp.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x050505, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050505);

  const camera = new THREE.PerspectiveCamera(42, vp.width / vp.height, 0.2, 40000);
  camera.position.set(0, 250, 430);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.42;
  controls.zoomSpeed = 0.85;
  controls.minDistance = 3;
  controls.maxDistance = 26000;
  controls.enablePan = false;

  // 太阳点光源：decay=0 让外行星仍受光照，明暗界线由真实相对位置决定
  const sunLight = new THREE.PointLight(0xfff2dc, 3.1, 0, 0);
  sunLight.name = 'light:sun';
  scene.add(sunLight);
  const fill = new THREE.AmbientLight(0x1b2740, 0.36);
  fill.name = 'light:fill';
  scene.add(fill);

  const starfield: Starfield = buildStarfield(opts.quality);
  scene.add(starfield.group);
  starfield.fit(camera.far);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // ---- 太阳 ----
  const sunGroup = new THREE.Group();
  sunGroup.name = 'body:sun';
  const sunRadius = displayRadius(695700, 'star');
  const sunTex = track(glowSprite('rgba(255,247,225,1)', 'rgba(255,206,120,0.55)', 256));
  const sunCore = new THREE.Mesh(
    track(new THREE.SphereGeometry(sunRadius, 48, 32)),
    new THREE.MeshBasicMaterial({ color: 0xfff6e2 }),
  );
  sunCore.name = 'body:sun:core';
  sunGroup.add(sunCore);
  const corona = new THREE.Sprite(
    track(new THREE.SpriteMaterial({
      map: sunTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })),
  );
  corona.name = 'body:sun:corona';
  corona.scale.setScalar(sunRadius * 9);
  sunGroup.add(corona);
  const coronaFar = new THREE.Sprite(corona.material.clone());
  coronaFar.name = 'body:sun:halo';
  (coronaFar.material as THREE.SpriteMaterial).opacity = 0.4;
  coronaFar.scale.setScalar(sunRadius * 26);
  sunGroup.add(coronaFar);
  scene.add(sunGroup);

  const sunPick = new THREE.Mesh(
    track(new THREE.SphereGeometry(sunRadius, 16, 12)),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  sunPick.name = 'body:sun:pick';
  sunGroup.add(sunPick);

  const bodies: PickableBody[] = [];
  const orbitGroup = new THREE.Group();
  orbitGroup.name = 'layer:orbits';
  scene.add(orbitGroup);
  const labelGroup = new THREE.Group();
  labelGroup.name = 'layer:labels';
  scene.add(labelGroup);

  const lineMat = track(new THREE.LineBasicMaterial({
    color: ORBIT_COLOR,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  }));
  const hilineMat = track(new THREE.LineBasicMaterial({
    color: HILITE_COLOR,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  }));

  let seedCounter = 1000;
  let earthTiltGroup: THREE.Group | null = null;
  const tiltGroups = new Map<string, THREE.Group>([['sun', sunGroup]]);
  const textured = BODIES.filter((b) => b.id !== 'sun');
  for (let bi = 0; bi < textured.length; bi++) {
    const body = textured[bi]!;
    const group = new THREE.Group();
    group.name = `body:${body.id}`;

    const radius = displayRadius(body.radiusKm, body.kind);
    let tex: THREE.CanvasTexture;
    let roughMap: THREE.CanvasTexture | undefined;
    if (body.id === 'earth') {
      const earthSurf = earthSurfaceTextures((seedCounter += 7));
      tex = track(earthSurf.map);
      roughMap = track(earthSurf.roughnessMap);
    } else {
      tex = track(bodyTexture(body, (seedCounter += 7))!);
    }
    opts.onProgress?.(bi + 1, textured.length);
    await nextFrame();
    const geo = track(new THREE.SphereGeometry(radius, body.kind === 'moon' ? 24 : 40, body.kind === 'moon' ? 16 : 28));
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      ...(roughMap ? { roughnessMap: roughMap, roughness: 1, metalness: 0.08 } : { roughness: body.kind === 'planet' ? 0.86 : 0.95, metalness: 0 }),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `body:${body.id}:surface`;
    const tiltGroup = new THREE.Group();
    tiltGroup.name = `body:${body.id}:tilt`;
    tiltGroups.set(body.id, tiltGroup);
    if (body.id === 'earth') earthTiltGroup = tiltGroup;
    if (body.obliquityDeg) {
      tiltGroup.quaternion.setFromUnitVectors(
        UP,
        poleDirectionScene(body.obliquityDeg, body.id === 'earth' ? EARTH_POLE_AZIMUTH_DEG : 0),
      );
    }
    tiltGroup.add(mesh);
    group.add(tiltGroup);

    // 大气壳：只在有实质的天体上加，避免全部发光变塑料
    if (['earth', 'venus', 'neptune', 'uranus', 'mars'].includes(body.id)) {
      const atmo = new THREE.Mesh(
        track(new THREE.SphereGeometry(radius * 1.055, 32, 24)),
        atmosphereMaterial(
          new THREE.Color(body.id === 'earth' ? 0x6fb6ff : body.id === 'mars' ? 0xffb08a : 0x86b8ff),
          body.id === 'earth' ? 0.85 : 0.5,
          2.6,
        ),
      );
      atmo.name = `body:${body.id}:atmosphere`;
      group.add(atmo);
    }
    if (body.id === 'earth') {
      const clouds = new THREE.Mesh(
        track(new THREE.SphereGeometry(radius * 1.018, 40, 28)),
        new THREE.MeshStandardMaterial({
          map: track(cloudTexture(seedCounter, 0.5)),
          transparent: true,
          roughness: 1,
          depthWrite: false,
        }),
      );
      clouds.name = `body:earth:clouds`;
      tiltGroup.add(clouds);
    }

    if (body.ring) {
      const [innerR, outerR, opacity] = body.ring;
      const ringGeo = track(new THREE.RingGeometry(radius * innerR, radius * outerR, 168, 1));
      // 让 UV.x 按半径线性分布，环贴图才能沿径向展开
      const pos = ringGeo.getAttribute('position');
      const uv = ringGeo.getAttribute('uv');
      const r0 = radius * innerR, r1 = radius * outerR;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v), py = pos.getY(v);
        const rr = Math.sqrt(px * px + py * py);
        uv.setXY(v, (rr - r0) / (r1 - r0), 0.5);
      }
      uv.needsUpdate = true;
      const ringColor: RGB = body.id === 'saturn' ? [0.9, 0.84, 0.7] : [0.55, 0.62, 0.72];
      const rtex = track(ringTexture({
        color: ringColor,
        bands: body.id === 'saturn' ? 26 : 8,
        gapAt: body.id === 'saturn' ? (1.985 - innerR) / (outerR - innerR) : 0.62,
        gapWidth: body.id === 'saturn' ? 0.055 : 0.02,
        innerFade: 0.12,
        outerFade: 0.16,
        seed: seedCounter,
      }));
      const ringMat = new THREE.MeshBasicMaterial({
        map: rtex,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.name = `body:${body.id}:ring`;
      ring.rotation.x = Math.PI / 2;
      tiltGroup.add(ring);
    }

    const pickRadius = Math.max(radius * 2.1, 2.4);
    const pick = new THREE.Mesh(
      track(new THREE.SphereGeometry(pickRadius, 12, 10)),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    pick.name = `body:${body.id}:pick`;
    group.add(pick);

    const { tex: lTex, aspect } = labelTexture(body.zh);
    track(lTex);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({
      map: lTex,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
      opacity: 0.92,
    }));
    label.name = `label:${body.id}`;
    label.scale.set(aspect * 0.032, 0.032, 1);
    label.position.set(0, 0, 0);
    label.center.set(0.5, -0.9);
    labelGroup.add(label);
    group.userData.label = label;

    scene.add(group);

    let orbit: THREE.Line | null = null;
    const mapped = opts.orbitLines[body.id];
    if (mapped) {
      const ogeo = track(new THREE.BufferGeometry());
      ogeo.setAttribute('position', new THREE.BufferAttribute(mapped, 3));
      orbit = new THREE.Line(ogeo, body.id === 'earth' ? hilineMat : lineMat);
      orbit.name = `orbit:${body.id}`;
      orbitGroup.add(orbit);
    }
    group.userData.orbit = orbit;

    bodies.push({
      body,
      group,
      mesh,
      pick,
      radiusUnits: radius,
      positionAU: new THREE.Vector3(),
      helioLonDeg: 0,
      distanceAU: 0,
    });
  }

  // 地轴图层：把「倾角 + 指向不变」变成看得见的几何，而不是贴图上的暗示。
  // 挂在地球 group 下跟随平移，自身在世界系中方位固定。
  const axisGroup = new THREE.Group();
  axisGroup.name = 'layer:axis';
  axisGroup.visible = false;
  {
    const earthEntry = bodies.find((b) => b.body.id === 'earth')!;
    const r = earthEntry.radiusUnits;
    const pole = poleDirectionScene(earthEntry.body.obliquityDeg ?? 23.44, EARTH_POLE_AZIMUTH_DEG);

    const axisMat = track(new THREE.LineBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0.92, depthWrite: false }));
    const axisLine = new THREE.Line(
      track(new THREE.BufferGeometry().setFromPoints([
        pole.clone().multiplyScalar(-r * 2.2),
        pole.clone().multiplyScalar(r * 3.1),
      ])),
      axisMat,
    );
    axisLine.name = 'axis:earth:line';
    axisGroup.add(axisLine);

    const north = new THREE.Mesh(
      track(new THREE.ConeGeometry(r * 0.17, r * 0.55, 14)),
      track(new THREE.MeshBasicMaterial({ color: HILITE_COLOR, transparent: true, opacity: 0.95, depthWrite: false })),
    );
    north.name = 'axis:earth:north';
    north.position.copy(pole.clone().multiplyScalar(r * 3.1 + r * 0.3));
    north.quaternion.setFromUnitVectors(UP, pole);
    axisGroup.add(north);

    const refMat = track(new THREE.LineBasicMaterial({ color: 0x6b7f9c, transparent: true, opacity: 0.4, depthWrite: false }));
    const reference = new THREE.Line(
      track(new THREE.BufferGeometry().setFromPoints([UP.clone().multiplyScalar(-r * 2.6), UP.clone().multiplyScalar(r * 2.6)])),
      refMat,
    );
    reference.name = 'axis:earth:eclipticNormal';
    axisGroup.add(reference);

    // 倾角张开的弧线：两条线之间的夹角就是 23.44°
    const arcPts: THREE.Vector3[] = [];
    const arcR = r * 1.9;
    for (let s = 0; s <= 28; s++) {
      const t = s / 28;
      arcPts.push(UP.clone().lerp(pole, t).normalize().multiplyScalar(arcR));
    }
    const arc = new THREE.Line(track(new THREE.BufferGeometry().setFromPoints(arcPts)), refMat);
    arc.name = 'axis:earth:obliquityArc';
    axisGroup.add(arc);

    // 赤道圈：垂直于地轴的大圆，直射点南北移动以它为基准
    const eqU = new THREE.Vector3().crossVectors(pole, UP).normalize();
    const eqV = new THREE.Vector3().crossVectors(pole, eqU).normalize();
    const eqPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 72; s++) {
      const th = (s / 72) * Math.PI * 2;
      eqPts.push(
        eqU.clone().multiplyScalar(Math.cos(th) * r * 1.03).add(eqV.clone().multiplyScalar(Math.sin(th) * r * 1.03)),
      );
    }
    const equator = new THREE.Line(
      track(new THREE.BufferGeometry().setFromPoints(eqPts)),
      track(new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.55, depthWrite: false })),
    );
    equator.name = 'axis:earth:equator';
    axisGroup.add(equator);

    earthEntry.group.add(axisGroup);
  }

  // 小行星带/柯伊伯带/奥尔特云由调用方构建后装入，这样开场编排的 PARTICLES 阶段
  // 对应真实的采样+求解耗时，而不是读一个已经算好的统计值。
  let belts: BeltSystem | null = null;

  const sunEntry: PickableBody = {
    body: BODIES[0]!,
    group: sunGroup,
    mesh: sunCore,
    pick: sunPick,
    radiusUnits: sunRadius,
    positionAU: new THREE.Vector3(),
    helioLonDeg: 0,
    distanceAU: 0,
  };
  bodies.unshift(sunEntry);

  // 高亮环
  const hiGeo = track(new THREE.RingGeometry(1.25, 1.34, 72));
  const hiMat = new THREE.MeshBasicMaterial({
    color: HILITE_COLOR,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
  });
  const highlight = new THREE.Mesh(hiGeo, hiMat);
  highlight.name = 'ui:highlight';
  highlight.visible = false;
  highlight.renderOrder = 900;
  scene.add(highlight);

  const raycaster = new THREE.Raycaster();
  let hovered: PickableBody | null = null;
  let selected: PickableBody | null = null;
  let follow = false;
  let view: ViewKey = DEFAULT_VIEW;
  let quality: 'low' | 'high' = opts.quality;
  let lastSolveJd = 0;

  /**
   * 聚焦飞行目标：offset 相对天体保存，天体在动，落点也必须跟着动。
   * 视点取「向日 + 略偏北」，这样点选行星看到的是被照亮的那一面，
   * 而不是恰好背对太阳的夜面（讲解里要读极昼极夜，必须是亮面）。
   */
  let camGoal: { entry: PickableBody; offset: THREE.Vector3 } | null = null;

  function approachVector(entry: PickableBody): THREE.Vector3 {
    const p = entry.group.position;
    const r = entry.radiusUnits;
    const dist = Math.max(r * 8.5, 3.4);
    if (p.lengthSq() < 1e-6) {
      return new THREE.Vector3(0.72, 0.5, 0.48).normalize().multiplyScalar(dist);
    }
    const sunward = p.clone().negate().normalize();
    const side = new THREE.Vector3().crossVectors(UP, sunward).normalize();
    return sunward
      .multiplyScalar(0.6)
      .add(UP.clone().multiplyScalar(0.42))
      .add(side.multiplyScalar(0.58))
      .normalize()
      .multiplyScalar(dist);
  }

  const layers: SolarLayers = {
    orbits: true, belts: true, kuiper: true, oort: true, labels: true, galaxy: true, axis: false, realStars: false, probes: false, comet: false, constellations: false, lagrange: false,
  };
  const earth = bodies.find((b) => b.body.id === 'earth')!;
  const moon = bodies.find((b) => b.body.id === 'moon')!;
  const geoOverlay = createGeoOverlay(earth.mesh, earth.radiusUnits);
  const earthLab = createEarthLab(earth, earthTiltGroup!, geoOverlay);
  let earthLabReading: ObserverSolarGeometry | null = null;
  const MOON_UNITS = earth.radiusUnits * 4.4;
  const moonLab = createMoonLab(earth, moon, MOON_UNITS);
  let moonLabReading: MoonSunGeometry | null = null;
  const orbitLab = createOrbitLab(earthTiltGroup!, earth.mesh, earth.radiusUnits);
  let orbitLabReading: OrbitLabReading | null = null;
  let orbitCameraMode: 'global' | 'fpv' = 'global';
  const probeLayer = createProbeLayer(scene);
  const cometLayer = createHalleyComet(scene);
  const lagrangeLayer = createLagrangeLayer(scene);
  const transferLayer = createTransferLayer(scene);
  const solarEffects = createSolarEffects(scene);
  const flight = createFlightController(scene);
  let lastFlightTelemetry: FlightTelemetry | null = null;
  const scienceWorker = createScienceWorkerClient();
  let nbodyActive = false;
  const rogueMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xff6b57 }),
  );
  rogueMesh.name = 'nbody:rogue-star';
  rogueMesh.visible = false;
  scene.add(rogueMesh);
  let activePulseTargetId: string | null = null;
  let lastLightPulseState: LightPulseState | null = null;
  const jupEntry = bodies.find((b) => b.body.id === 'jupiter');
  const satEntry = bodies.find((b) => b.body.id === 'saturn');
  const majorMoons = createMajorMoonSystem({
    jupiter: jupEntry && tiltGroups.get('jupiter') ? { tiltGroup: tiltGroups.get('jupiter')!, radiusUnits: jupEntry.radiusUnits } : undefined,
    saturn: satEntry && tiltGroups.get('saturn') ? { tiltGroup: tiltGroups.get('saturn')!, radiusUnits: satEntry.radiusUnits } : undefined,
  });
  let lastTransferProgress: { progress: number; daysElapsed: number; totalDays: number } | null = null;
  const cutaway = createInteriorCutaway();
  const cosmicLab = createCosmicLab(scene, opts.quality);
  let cosmicMode = false;

  /** 标签是屏幕空间尺寸（sizeAttenuation:false），只需跟随天体，不需要缩放 */
  function placeLabels() {
    for (const b of bodies) {
      const label = b.group.userData.label as THREE.Sprite | undefined;
      if (!label) continue;
      const effR = b.radiusUnits * b.group.scale.y;
      label.position.set(
        b.group.position.x,
        b.group.position.y + effR * (view === 'compare' ? 1.38 : 1.7) + (view === 'compare' ? 1.2 : 0),
        b.group.position.z,
      );
    }
  }

  /** 真实相对半径对比排列（以地球半径 = 1.6 场景单位，严格按 radiusKm 线性缩放） */
  const COMPARE_ORDER = ['mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'] as const;
  const EARTH_COMPARE_RADIUS = 1.6;

  function applyCompareLayout() {
    const items: Array<{ entry: PickableBody; trueR: number; halfW: number }> = [];
    for (const id of COMPARE_ORDER) {
      const entry = bodies.find((b) => b.body.id === id);
      if (!entry) continue;
      const trueR = (entry.body.radiusKm / 6371) * EARTH_COMPARE_RADIUS;
      const ringFactor = entry.body.ring ? entry.body.ring[1] * 0.92 : 1;
      const halfW = trueR * ringFactor + Math.max(1.8, trueR * 0.25);
      items.push({ entry, trueR, halfW });
    }
    const totalW = items.reduce((sum, item) => sum + item.halfW * 2, 0);
    let cursorX = -totalW / 2;
    for (const b of bodies) {
      if (b.body.id === 'sun') {
        b.group.visible = true;
        b.group.scale.setScalar(2.2);
        b.group.position.set(-totalW * 0.58 - 32, 0, -45);
        continue;
      }
      const found = items.find((item) => item.entry === b);
      if (!found) {
        b.group.visible = false;
        continue;
      }
      b.group.visible = true;
      b.group.scale.setScalar(found.trueR / b.radiusUnits);
      b.group.position.set(cursorX + found.halfW, 0, 0);
      cursorX += found.halfW * 2;
    }
    sunLight.position.set(-40, 55, 165);
    orbitGroup.visible = false;
    probeLayer.setVisible(false);
    cometLayer.setVisible(false);
    transferLayer.setActive(false);
    majorMoons.setVisible(false);
    if (belts) {
      belts.setLayer('belts', false);
      belts.setLayer('kuiper', false);
      belts.setLayer('oort', false);
    }
    controls.enablePan = true;
    placeLabels();
  }

  function restoreSolarLayout() {
    for (const b of bodies) {
      b.group.scale.setScalar(1);
      b.group.visible = b.body.id !== 'ceres';
    }
    sunLight.position.set(0, 0, 0);
    controls.enablePan = false;
    orbitGroup.visible = !cosmicMode && layers.orbits;
    probeLayer.setVisible(!cosmicMode && layers.probes);
    cometLayer.setVisible(!cosmicMode && layers.comet);
    majorMoons.setVisible(!cosmicMode);
    if (belts) {
      belts.setLayer('belts', !cosmicMode && layers.belts);
      belts.setLayer('kuiper', !cosmicMode && layers.kuiper);
      belts.setLayer('oort', !cosmicMode && layers.oort);
    }
  }

  function solvePositions(jd: number) {
    if (view === 'compare') {
      for (const b of bodies) {
        if (b.body.id === 'earth') b.mesh.rotation.y = earthSpinRadians(jd);
        else if (b.body.rotationHours) {
          b.mesh.rotation.y = ((jd - J2000_JD) * 24 / b.body.rotationHours) * Math.PI * 2;
        }
      }
      placeLabels();
      return;
    }
    for (const b of bodies) {
        const { body } = b;
        if (body.id === 'sun') {
          b.group.position.set(0, 0, 0);
          b.positionAU.set(0, 0, 0);
          b.distanceAU = 0;
          b.helioLonDeg = 0;
          continue;
        }
        if (body.id === 'earth') {
          // 与观察者/晨昏圈共用同一自转相位，地方太阳时才能和画面严格对上
          b.mesh.rotation.y = earthSpinRadians(jd);
        } else if (body.rotationHours) {
          // 自转相位只由 jd 决定：把时间轴拖回同一天，姿态必然相同
          b.mesh.rotation.y = ((jd - J2000_JD) * 24 / body.rotationHours) * Math.PI * 2;
        }
        if (body.kind === 'moon') {
          // 月球在地月系内的距离被放大，但相位、纬度与交点来自同一份实算根数
          moon.group.position.copy(earth.group.position).add(earthMoonOffsetScene(jd, MOON_UNITS));
          b.positionAU.copy(earth.positionAU);
          b.helioLonDeg = earth.helioLonDeg;
          b.distanceAU = earth.distanceAU;
          continue;
        }
        if (!body.standishKey) {
          b.group.visible = false;
          continue;
        }
        const el = standishElements(STANDISH[body.standishKey], jd);
        const [x, y, z] = bodyPositionAU(el);
        b.positionAU.set(x, y, z);
        b.distanceAU = Math.sqrt(x * x + y * y + z * z);
        b.helioLonDeg = heliocentricLongitudeAU(x, y);
        const rAu = b.distanceAU || 1e-9;
        const k = auToUnits(rAu) / rAu;
        b.group.position.set(x * k, z * k, -y * k);
        const label = b.group.userData.label as THREE.Sprite | undefined;
        if (label) label.position.set(x * k, z * k + b.radiusUnits * 1.7, -y * k);
      }
    belts?.update(jd, (name) => {
      const b = bodies.find((x) => x.body.en === name);
      return b ? Math.atan2(-b.group.position.z, b.group.position.x) : undefined;
    });
  }

  function focusOrbitLabInternal() {
    orbitCameraMode = 'global';
    camera.up.set(0, 1, 0);
    selected = earth;
    follow = true;
    const dist = Math.max(earth.radiusUnits * 4.8, orbitLab.orbitDisplayRadius() * 2.95);
    const sunward = earthSunDirectionScene(lastSolveJd || opts.jd0);
    const side = new THREE.Vector3().crossVectors(UP, sunward).normalize();
    camGoal = {
      entry: earth,
      offset: sunward.multiplyScalar(dist * 0.55)
        .add(side.multiplyScalar(dist * 0.65))
        .add(UP.clone().multiplyScalar(dist * 0.48)),
    };
    controls.target.copy(earth.group.position);
    controls.update();
  }

  return {
    scene,
    camera,
    renderer,
    controls,
    bodies,
    layers,
    view,
    earthLab,
    earthLabReading: () => earthLabReading,
    moonLab,
    moonLabReading: () => moonLabReading,
    orbitLab,
    orbitLabReading: () => orbitLabReading,
    cosmicLab,
    setGeoVisible(on) {
      geoOverlay.setContinentsVisible(on);
      geoOverlay.setBeaconsVisible(on);
      geoOverlay.setNightLightsVisible(on);
    },
    setCosmicMode(on) {
      cosmicMode = on;
      cosmicLab.setVisible(on);
      for (const b of bodies) {
        if (b.body.id === 'ceres') b.group.visible = false;
        else b.group.visible = !on;
      }
      orbitGroup.visible = !on && layers.orbits && view !== 'compare';
      labelGroup.visible = !on && layers.labels;
      probeLayer.setVisible(!on && layers.probes && view !== 'compare');
      cometLayer.setVisible(!on && layers.comet && view !== 'compare');
      lagrangeLayer.setVisible(!on && layers.lagrange && view !== 'compare');
      majorMoons.setVisible(!on && view !== 'compare');
      if (on) {
        transferLayer.setActive(false);
        solarEffects.clearLightPulse();
        solarEffects.setSlingshotVisible(false);
      }
      if (belts) {
        belts.setLayer('belts', !on && layers.belts && view !== 'compare');
        belts.setLayer('kuiper', !on && layers.kuiper && view !== 'compare');
        belts.setLayer('oort', !on && layers.oort && view !== 'compare');
      }
      if (on) {
        selected = null;
        follow = false;
        camGoal = null;
        highlight.visible = false;
        camera.position.set(0, 56, 138);
        controls.target.set(0, 0, 0);
        controls.update();
      } else {
        controls.target.set(0, 0, 0);
        camera.position.setLength(PRESET_DIST[view]);
        controls.update();
      }
    },
    solve: solvePositions,
    installBelts(system) {
      belts = system;
      scene.add(system.groups.belts);
      scene.add(system.groups.kuiper);
      scene.add(system.groups.oort);
      if (cosmicMode) {
        system.setLayer('belts', false);
        system.setLayer('kuiper', false);
        system.setLayer('oort', false);
      }
      solvePositions(lastSolveJd || opts.jd0);
    },

    update(dtSec, jd) {
      controls.update();
      if (cosmicMode) {
        cosmicLab.update(dtSec, camera);
        starfield.fit(camera.far);
        return;
      }
      if (nbodyActive) {
        scienceWorker.stepNBody(Math.max(0.5, dtSec * 36));
        const snap = scienceWorker.latestSnapshot();
        if (snap) {
          for (let i = 0; i < snap.ids.length; i++) {
            const id = snap.ids[i]!;
            const px = snap.positions[i * 3]!;
            const py = snap.positions[i * 3 + 1]!;
            const pz = snap.positions[i * 3 + 2]!;
            const rAu = Math.hypot(px, py, pz);
            const scale = rAu > 1e-4 ? auToUnits(rAu) / rAu : 0;
            const sx = px * scale;
            const sy = pz * scale;
            const sz = -py * scale;
            if (id === 'rogue') {
              rogueMesh.visible = true;
              rogueMesh.position.set(sx, sy, sz);
            } else {
              const entry = bodies.find((b) => b.body.id === id);
              if (entry) {
                entry.group.position.set(sx, sy, sz);
                entry.positionAU.set(px, py, pz);
              }
            }
          }
        }
      } else if (Math.abs(jd - lastSolveJd) > 1e-5) {
        solvePositions(jd);
        lastSolveJd = jd;
      }
      earthLabReading = earthLab.update(jd);
      moonLabReading = moonLab.update(jd);
      orbitLabReading = orbitLab.update(dtSec, jd);
      probeLayer.update(jd, earth.group.position);
      cometLayer.update(jd);
      lagrangeLayer.update(earth.group.position);
      majorMoons.update(jd, camera.position);
      lastTransferProgress = transferLayer.update(jd);
      const pulseTarget = activePulseTargetId ? bodies.find((b) => b.body.id === activePulseTargetId) : null;
      const jup = bodies.find((b) => b.body.id === 'jupiter')!;
      lastLightPulseState = solarEffects.update(dtSec, earth.group.position, pulseTarget ? pulseTarget.group.position : null, jup.group.position);
      starfield.fit(camera.far);
      const { near, far } = clipForDistance(camera.position.length());
      if (Math.abs(camera.near - near) / near > 0.4 || Math.abs(camera.far - far) / far > 0.4) {
        camera.near = near;
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      if (flight.isActive()) {
        lastFlightTelemetry = flight.update(
          dtSec,
          camera,
          bodies.filter((b) => b.group.visible).map((b) => ({ name: b.body.zh, pos: b.group.position })),
        );
      } else if (orbitCameraMode === 'fpv') {
        const pose = orbitLab.primaryWorldPose();
        const eye = pose.position.clone()
          .addScaledVector(pose.forward, -earth.radiusUnits * 0.54)
          .addScaledVector(pose.up, earth.radiusUnits * 0.24);
        const lookAt = pose.position.clone()
          .addScaledVector(pose.forward, earth.radiusUnits * 0.85)
          .addScaledVector(pose.up, -earth.radiusUnits * 0.30);
        camera.position.lerp(eye, 0.22);
        camera.up.lerp(pose.up, 0.14).normalize();
        controls.target.lerp(lookAt, 0.22);
        camera.lookAt(controls.target);
      } else if (camGoal) {
        const anchor = camGoal.entry.group.position;
        const want = anchor.clone().add(camGoal.offset);
        camera.position.lerp(want, 0.14);
        controls.target.lerp(anchor, follow ? 0.25 : 0.18);
        if (!follow && camera.position.distanceTo(want) < Math.max(0.02, camGoal.entry.radiusUnits * 0.05)) {
          camGoal = null;
        }
      } else if (follow && selected) {
        controls.target.lerp(selected.group.position, 0.12);
      }
      const active = selected ?? hovered;
      if (active) {
        highlight.visible = true;
        highlight.position.copy(active.group.position);
        highlight.quaternion.copy(camera.quaternion);
        highlight.scale.setScalar(Math.max(active.radiusUnits * 1.9, camera.position.distanceTo(active.group.position) * 0.012));
        hiMat.opacity = selected ? 0.95 : 0.55;
      } else {
        highlight.visible = false;
      }
      placeLabels();
    },

    render() {
      renderer.render(scene, camera);
    },

    pick(ndc) {
      raycaster.setFromCamera(ndc, camera);
      const targets = bodies.filter((b) => b.group.visible !== false).map((b) => b.pick);
      const hits = raycaster.intersectObjects(targets, false);
      if (!hits.length) return null;
      const name = hits[0]!.object.name;
      const id = name.replace('body:', '').replace(':pick', '');
      return bodies.find((b) => b.body.id === id) ?? null;
    },

    pickEarthSurface(ndc) {
      raycaster.setFromCamera(ndc, camera);
      return earthLab.pickSurface(raycaster);
    },

    pickStar(ndc) {
      raycaster.setFromCamera(ndc, camera);
      return starfield.pickBrightStar(raycaster.ray.direction);
    },

    highlight(id) {
      hovered = id ? bodies.find((b) => b.body.id === id) ?? null : null;
    },

    focusOn(id, on) {
      selected = id ? bodies.find((b) => b.body.id === id) ?? null : null;
      follow = id !== null && on;
      camGoal = selected ? { entry: selected, offset: approachVector(selected) } : null;
      if (selected && !follow) controls.target.lerp(selected.group.position, 0.5);
    },

    focusEarthLabTarget(target) {
      selected = earth;
      follow = false;
      const direction = target === 'observer'
        ? earthLab.observerDirectionScene()
        : earthLab.subsolarDirectionScene(lastSolveJd || opts.jd0);
      const side = new THREE.Vector3().crossVectors(UP, direction);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      else side.normalize();
      const distance = Math.max(earth.radiusUnits * 5.2, 3.4);
      camGoal = {
        entry: earth,
        offset: direction.clone().multiplyScalar(distance * 0.72)
          .add(side.multiplyScalar(distance * 0.55))
          .add(UP.clone().multiplyScalar(distance * 0.28)),
      };
      controls.target.copy(earth.group.position);
    },

    focusMoonLab(view) {
      selected = earth;
      follow = false;
      const jd = lastSolveJd || opts.jd0;
      const moonDirection = moonLab.moonDirectionScene(jd);
      const moonOffset = earthMoonOffsetScene(jd, MOON_UNITS);
      if (view === 'earth') {
        camGoal = null;
        camera.position.copy(earth.group.position).add(moonDirection.clone().multiplyScalar(earth.radiusUnits * 1.14));
        controls.target.copy(earth.group.position).add(moonOffset);
      } else {
        const sunDirection = earthSunDirectionScene(jd);
        const normal = new THREE.Vector3().crossVectors(moonDirection, sunDirection);
        if (normal.lengthSq() < 1e-6) normal.crossVectors(moonDirection, UP);
        normal.normalize();
        camGoal = {
          entry: earth,
          offset: normal.multiplyScalar(MOON_UNITS * 2.15)
            .add(moonDirection.clone().multiplyScalar(MOON_UNITS * 0.18)),
        };
        controls.target.copy(earth.group.position).add(moonDirection.clone().multiplyScalar(MOON_UNITS * 0.38));
      }
      controls.update();
    },

    focusOrbitLab: focusOrbitLabInternal,

    setOrbitCameraMode(mode) {
      orbitCameraMode = mode;
      if (mode === 'fpv') {
        camGoal = null;
        highlight.visible = false;
        const pose = orbitLab.primaryWorldPose();
        camera.position.copy(pose.position)
          .addScaledVector(pose.forward, -earth.radiusUnits * 0.34)
          .addScaledVector(pose.up, earth.radiusUnits * 0.22);
        camera.up.copy(pose.up);
        controls.target.copy(pose.position)
          .addScaledVector(pose.forward, earth.radiusUnits * 0.92)
          .addScaledVector(pose.up, -earth.radiusUnits * 0.34);
        camera.lookAt(controls.target);
      } else {
        focusOrbitLabInternal();
      }
    },

    setCutaway(bodyId) {
      if (!bodyId) {
        cutaway.hide();
        return null;
      }
      const entry = bodies.find((b) => b.body.id === bodyId);
      const parent = tiltGroups.get(bodyId);
      if (!entry || !parent) {
        cutaway.hide();
        return null;
      }
      return cutaway.show(bodyId, parent, entry.mesh, entry.radiusUnits);
    },

    cutawayBodyId() {
      return cutaway.activeBodyId();
    },

    setTransferVisible(on) {
      transferLayer.setActive(on && !cosmicMode && view !== 'compare');
    },

    launchMarsTransfer(launchJd) {
      solvePositions(launchJd);
      lastSolveJd = launchJd;
      const mars = bodies.find((b) => b.body.id === 'mars')!;
      const earthLonRad = (earth.helioLonDeg * Math.PI) / 180;
      transferLayer.launch(launchJd, earthLonRad, earth.distanceAU || 1.0, mars.distanceAU || 1.52368);
    },

    transferProgress() {
      return lastTransferProgress;
    },

    fireLightPulse(bodyId) {
      const target = bodies.find((b) => b.body.id === bodyId);
      if (!target || bodyId === 'earth') return null;
      activePulseTargetId = bodyId;
      // 真实地心距（AU）：月球 0.00257 AU，其余天体取实时 3D 日心矢量差
      const distAu = bodyId === 'moon'
        ? 0.0025695
        : earth.positionAU.distanceTo(target.positionAU);
      return solarEffects.fireLightPulse(bodyId, target.body.zh, Math.max(0.0025, distAu));
    },

    clearLightPulse() {
      activePulseTargetId = null;
      lastLightPulseState = null;
      solarEffects.clearLightPulse();
    },

    lightPulseState() {
      return lastLightPulseState;
    },

    setSlingshotVisible(on) {
      solarEffects.setSlingshotVisible(on && !cosmicMode && view !== 'compare');
    },

    launchSlingshot(vInfKmS, periapsisRj) {
      solarEffects.launchSlingshot(vInfKmS, periapsisRj);
    },

    setFlightMode(on) {
      controls.enabled = !on;
      if (on) {
        camGoal = null;
        follow = false;
        const spawn = earth.group.position.clone().add(new THREE.Vector3(6, 3, 10));
        flight.setActive(true, spawn, earth.group.position);
      } else {
        flight.setActive(false);
        lastFlightTelemetry = null;
      }
    },

    warpFlightTo(bodyId) {
      const target = bodies.find((b) => b.body.id === bodyId);
      if (target) flight.warpTo(target.group.position, target.radiusUnits);
    },

    flightTelemetry() {
      return lastFlightTelemetry;
    },

    setNBodyMode(on) {
      nbodyActive = on;
      if (on) {
        const seeds = bodies
          .filter((b) => b.body.id !== 'moon' && b.body.id !== 'ceres')
          .map((b) => ({ id: b.body.id, name: b.body.zh, x: b.positionAU.x, y: b.positionAU.y, z: b.positionAU.z }));
        scienceWorker.initNBody(seeds);
        rogueMesh.visible = false;
      } else {
        scienceWorker.stop();
        rogueMesh.visible = false;
        solvePositions(lastSolveJd || opts.jd0);
      }
    },

    setNBodySunMass(scale) {
      if (nbodyActive) scienceWorker.setSunMass(scale);
    },

    injectNBodyRogue() {
      if (nbodyActive) scienceWorker.injectRogue(1.5);
    },

    resetNBody() {
      if (!nbodyActive) return;
      solvePositions(lastSolveJd || opts.jd0);
      const seeds = bodies
        .filter((b) => b.body.id !== 'moon' && b.body.id !== 'ceres')
        .map((b) => ({ id: b.body.id, name: b.body.zh, x: b.positionAU.x, y: b.positionAU.y, z: b.positionAU.z }));
      scienceWorker.initNBody(seeds);
      rogueMesh.visible = false;
    },

    nBodyStats() {
      if (!nbodyActive) return null;
      const snap = scienceWorker.latestSnapshot();
      return {
        elapsedDays: snap?.elapsedDays ?? 0,
        escapedCount: snap?.escapedCount ?? 0,
        sunMassScale: snap?.sunMassScale ?? 1,
      };
    },

    setTelescopeFov(fovDeg) {
      camera.fov = Math.max(6, Math.min(55, fovDeg));
      camera.updateProjectionMatrix();
    },

    captureFrame() {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },

    setLayer(key, on) {
      layers[key] = on;
      if (key === 'orbits') orbitGroup.visible = on && view !== 'compare' && !cosmicMode;
      if (key === 'labels') labelGroup.visible = on && !cosmicMode;
      if (key === 'galaxy' && starfield.galaxy) starfield.galaxy.visible = on;
      if (key === 'axis') axisGroup.visible = on;
      if (key === 'belts') belts?.setLayer('belts', on && view !== 'compare' && !cosmicMode);
      if (key === 'kuiper') belts?.setLayer('kuiper', on && view !== 'compare' && !cosmicMode);
      if (key === 'oort') belts?.setLayer('oort', on && view !== 'compare' && !cosmicMode);
      if (key === 'realStars') void starfield.setRealStars(on);
      if (key === 'constellations') {
        void starfield.setConstellations(on);
        if (on && !layers.realStars) {
          layers.realStars = true;
          void starfield.setRealStars(true);
        }
      }
      if (key === 'probes') probeLayer.setVisible(on && view !== 'compare' && !cosmicMode);
      if (key === 'comet') cometLayer.setVisible(on && view !== 'compare' && !cosmicMode);
      if (key === 'lagrange') {
        lagrangeLayer.setVisible(on && view !== 'compare' && !cosmicMode);
        if (on) lagrangeLayer.update(earth.group.position);
      }
    },

    setView(next) {
      const prev = view;
      view = next;
      camGoal = null;
      if (next === 'compare') {
        selected = null;
        follow = false;
        highlight.visible = false;
        applyCompareLayout();
        camera.position.set(0, 18, PRESET_DIST.compare);
        controls.target.set(0, 0, 0);
        controls.update();
        return;
      }
      if (prev === 'compare') {
        restoreSolarLayout();
        solvePositions(lastSolveJd || opts.jd0);
      }
      const preset = PRESET_DIST[next];
      camera.position.setLength(preset);
      // 视角预设都是绕太阳取景：注视点若还停在上一颗选中的天体上，
      // 从海王星外切到内行星会把整个内太阳系留在相机背后。
      if (!follow) controls.target.set(0, 0, 0);
      controls.update();
    },

    quality() {
      return quality;
    },

    setQuality(next) {
      quality = next;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, next === 'high' ? 2 : 1.25));
      const size = viewportSize();
      renderer.setSize(size.width, size.height, false);
    },

    stats() {
      const layers: string[] = [];
      scene.traverse((o: THREE.Object3D) => {
        if (/^(layer:|body:|ui:)/.test(o.name)) layers.push(o.name);
      });
      return {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        layers,
        beltTotal: belts?.stats().total ?? 0,
      };
    },

    dispose() {
      controls.dispose();
      starfield.dispose();
      belts?.dispose();
      earthLab.dispose();
      moonLab.dispose();
      orbitLab.dispose();
      probeLayer.dispose();
      cometLayer.dispose();
      majorMoons.dispose();
      transferLayer.dispose();
      lagrangeLayer.dispose();
      solarEffects.dispose();
      flight.dispose();
      scienceWorker.dispose();
      rogueMesh.removeFromParent();
      rogueMesh.geometry.dispose();
      (rogueMesh.material as THREE.Material).dispose();
      cutaway.dispose();
      cosmicLab.dispose();
      geoOverlay.dispose();
      labelGroup.traverse((o: THREE.Object3D) => {
        const sp = o as THREE.Sprite;
        if (!sp.isSprite) return;
        sp.material.map?.dispose();
        sp.material.dispose();
      });
      highlight.geometry.dispose();
      hiMat.dispose();
      for (const d of disposables) d.dispose();
      for (const b of bodies) {
        const mat = b.mesh.material as THREE.Material;
        mat.dispose();
      }
      renderer.dispose();
    },
  };
}

const PRESET_DIST: Record<ViewKey, number> = {
  inner: 130,
  full: 430,
  transneptunian: 940,
  oort: 3400,
  compare: 158,
};

/**
 * 逐日位置求解：直接用 science/orbits 的开普勒解。
 * 这里刻意不复用 sampleOrbitPath 的中间点——每帧算 320 个采样点是纯浪费。
 */
const posScratch: [number, number, number] = [0, 0, 0];
function bodyPositionAU(el: OrbitalElements, out: [number, number, number] = posScratch): [number, number, number] {
  return ellipseToEcliptic(el, out);
}
