import * as THREE from 'three';

import { createAtlas, type Atlas } from './render/solar.js';
import { buildOrbitLines } from './render/orbitLines.js';
import { buildBelts } from './render/belts.js';
import { nextFrame } from './util/frame.js';
import { viewportSize, VIEWS, type ViewKey } from './render/scale.js';
import { dateFromJd, jdFromDate, jdNow, stampFromJd } from './science/time.js';
import { findSolarEvent } from './science/solarGeometry.js';
import { findMoonPhase } from './science/lunar.js';
import { GEO_CITIES } from './data/geography.js';
import { BODY_INTERIORS } from './data/interiors.js';
import { CELESTIAL_EVENTS, type CelestialEvent } from './data/events.js';
import { earthMarsPhaseAngleDeg, findNextMarsWindow, hohmannTransferMetrics } from './science/transfer.js';
import { gravityAssistMetrics } from './science/phenomena.js';
import { rayleighArcsec, TELESCOPE_SPECS, type TelescopeId } from './science/optics.js';
import { REAL_EARTH_OBLIQUITY_DEG } from './render/earthFrame.js';
import { createBoot } from './ui/boot.js';
import { createHud } from './ui/hud.js';
import { createNarration, narrationLog } from './ui/narration.js';
import { createPalette } from './ui/palette.js';
import { createSfx } from './ui/sfx.js';
import { createAmbience } from './ui/ambience.js';
import { createEarthLabControls } from './ui/earthLabControls.js';
import { createMoonLabControls } from './ui/moonLabControls.js';
import { createOrbitLabControls } from './ui/orbitLabControls.js';
import { createCosmicLabControls } from './ui/cosmicLabControls.js';
import { createKnowledgeAtlas } from './ui/knowledgeAtlas.js';
import { createLocalDataDrawer } from './ui/localDataDrawer.js';
import { createSettingsPanel, applyAppearance } from './ui/settings.js';
import { createCinematicTour } from './ui/tour.js';
import { createLocalStore, type FontScaleId, type ThemeId } from './data/localStore.js';
import { appAssetUrl, createRouter, parseRoute, replaceQuery, type Route } from './ui/router.js';
import type { SolarLayers } from './render/solar.js';
import type { MoonLabLayer } from './render/lunarLab.js';
import type { OrbitLabLayer } from './render/orbitLab.js';

const DEFAULT_DAYS_PER_SEC = 1;

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const bootEl = document.getElementById('boot')!;
const webglFallback = document.getElementById('webgl-fallback')!;
const webglFallbackReason = document.getElementById('webgl-fallback-reason')!;
const roFrame = document.getElementById('ro-frame')!;

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const boot = createBoot(bootEl, [
  { key: 'EPHEMERIS', label: '求解行星实时位置' },
  { key: 'SURFACE MAPS', label: '生成天体表面与地理矢量' },
  { key: 'PARTICLES', label: '布设小行星带与外海王星群' },
  { key: 'GPU WARM-UP', label: '编译材质并渲染首帧' },
]);

function pickDefaultQuality(): 'low' | 'high' {
  const cores = navigator.hardwareConcurrency ?? 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 8;
  const { width, height } = viewportSize();
  const small = Math.min(width, height) < 700;
  return cores >= 6 && mem >= 4 && !small ? 'high' : 'low';
}

const localStore = createLocalStore();
let quality: 'low' | 'high' = localStore.data.settings.quality ?? pickDefaultQuality();
let theme: ThemeId = localStore.data.settings.theme ?? 'void';
let fontScale: FontScaleId = localStore.data.settings.fontScale ?? 'md';
applyAppearance(theme, fontScale);

const sfx = createSfx();
const ambience = createAmbience();
sfx.setEnabled(localStore.data.settings.sound);
ambience.setEnabled(localStore.data.settings.ambience);

let jd = jdNow();
let playing = !reduced;
let daysPerSec = DEFAULT_DAYS_PER_SEC;
let atlas: Atlas | null = null;
let follow = false;
let selectedId: string | null = null;
let earthLabReturn: { view: ViewKey; speed: number; playing: boolean; axis: boolean } | null = null;
let moonLabReturn: { view: ViewKey; speed: number; playing: boolean } | null = null;
let orbitLabReturn: { view: ViewKey; speed: number; playing: boolean } | null = null;
let cosmicLabReturn: { view: ViewKey; playing: boolean } | null = null;
let labUiTick = 0;
let pendingCityId: string | null = null;

const router = createRouter();
let activeRoute = parseRoute(location.pathname);
const routeNotice = document.getElementById('route-notice')!;
const mainNav = document.getElementById('main-nav')!;
const navToggle = document.getElementById('nav-toggle') as HTMLButtonElement;
const skyPage = document.getElementById('sky-page')!;
let skyController: (() => void) | null = null;
let skyLoad: Promise<void> | null = null;
let skyRouteToken = 0;
let bootstrapStarted = false;
let webglFailed = false;

function formatSpeedText(next: number): string {
  if (Math.abs(next) >= 360) return `${next > 0 ? '' : '−'}1 年 / 秒`;
  const rounded = Number(next.toFixed(2));
  return `${rounded} 天 / 秒`;
}

function applySpeed(next: number) {
  daysPerSec = next;
  hud.setSpeedLabel(formatSpeedText(next));
  hud.setSpeedValue(next);
  replaceQuery({ speed: String(Number(next.toFixed(6))) });
}

function applyEpoch(next: number) {
  jd = next;
  hud.setDate(jd);
  hud.syncTimeline(jd);
  replaceQuery({ date: dateFromJd(next).toISOString() });
}

function applyQuality(next: 'low' | 'high') {
  quality = next;
  atlas?.setQuality(next);
  hud.setQuality(next);
  localStore.updateSettings({ quality: next });
}

const narration = createNarration({
  setView(view) {
    atlas?.setView(view);
    hud.setView(view);
  },
  focus(id) {
    selectedId = id;
    atlas?.focusOn(id, follow);
    const entry = id ? atlas?.bodies.find((b) => b.body.id === id) : undefined;
    if (entry) {
      hud.showFocus(entry, jd);
      hud.setNarrateAvailable(narration.has(entry.body.id));
    } else {
      hud.hideFocus();
    }
  },
  setFollow(on) {
    follow = on;
    atlas?.focusOn(selectedId, on);
    hud.setFollowOn(on);
  },
  setLayer(key, on) {
    atlas?.setLayer(key, on);
    syncLayerButton(key, on);
  },
  setEpoch(next) {
    applyEpoch(next);
  },
  setSpeed(next) {
    applySpeed(next);
  },
  setPlaying(on) {
    playing = on;
    hud.setPlaying(on);
  },
  hint(target) {
    hud.flashHint(target);
  },
});

function yieldToUser() {
  if (narration.state() === 'playing' || narration.state() === 'paused') narration.stop('yield-to-user');
}

const hud = createHud({
  onTogglePlay() {
    yieldToUser();
    playing = !playing;
    hud.setPlaying(playing);
    sfx.play('toggle');
  },
  onSpeed(next) {
    yieldToUser();
    applySpeed(next);
    if (!playing) {
      playing = true;
      hud.setPlaying(true);
    }
    sfx.play('toggle');
  },
  onScrub(next) {
    yieldToUser();
    applyEpoch(next);
    sfx.play('click');
  },
  onNow() {
    yieldToUser();
    applyEpoch(jdNow());
    sfx.play('click');
  },
  onLayer(key: keyof SolarLayers, on: boolean) {
    yieldToUser();
    atlas?.setLayer(key, on);
    if (key === 'constellations' && on) syncLayerButton('realStars', true);
    sfx.play('toggle');
  },
  onSoundToggle() {
    const next = !sfx.enabled;
    sfx.setEnabled(next);
    localStore.updateSettings({ sound: next });
    hud.setSound(next);
    if (next) sfx.play('click');
  },
  onQualityToggle() {
    const next = quality === 'high' ? 'low' : 'high';
    applyQuality(next);
    sfx.play('toggle');
  },
  onView(view: ViewKey) {
    yieldToUser();
    if (activeRoute.name === 'cosmic-lab') router.navigate('/', { replace: true });
    atlas?.setView(view);
    hud.setView(view);
    sfx.play('view');
  },
  onFocusFollow() {
    follow = !follow;
    atlas?.focusOn(selectedId, follow);
    hud.setFollowOn(follow);
    sfx.play('toggle');
  },
  onFocusNarrate() {
    if (!selectedId) return;
    startNarration(selectedId);
  },
  onFocusCutaway() {
    if (!selectedId || !atlas) return;
    const isOn = atlas.cutawayBodyId() === selectedId;
    if (isOn) {
      atlas.setCutaway(null);
      hud.setCutawayState(Boolean(BODY_INTERIORS[selectedId]), false, null);
    } else {
      const spec = atlas.setCutaway(selectedId);
      hud.setCutawayState(Boolean(spec), Boolean(spec), spec);
    }
    sfx.play('toggle');
  },
  onFocusLightPulse() {
    if (!selectedId || !atlas || selectedId === 'earth') return;
    const m = atlas.fireLightPulse(selectedId);
    const box = document.getElementById('focus-light-pulse-box');
    if (m && box) {
      box.hidden = false;
      box.textContent = `光速脉冲已发射：实时距地球 ${Math.round(m.distanceKm).toLocaleString('zh-CN')} km · 单程光行时 ${m.oneWayLabel} · 双向遥控延迟 ${m.roundTripLabel}`;
    }
    sfx.play('view');
  },
  onFocusSkyStar(hipId) {
    router.navigate(`/sky/?star=${encodeURIComponent(hipId)}`);
    sfx.play('view');
  },
  onFocusClose() {
    yieldToUser();
    clearSelection();
    sfx.play('click');
  },
});

const earthLab = createEarthLabControls({
  onOpen() {
    openEarthLab();
  },
  onClose() {
    closeEarthLab();
  },
  onSeason(targetLongitudeDeg) {
    if (!atlas) return;
    yieldToUser();
    const year = stampFromJd(jd).year;
    applyEpoch(findSolarEvent(year, targetLongitudeDeg));
    sfx.play('view');
  },
  onCity(latDeg, lonDeg, name) {
    setEarthLabObserver(latDeg, lonDeg, name);
    atlas?.focusEarthLabTarget('observer');
    sfx.play('click');
  },
  onObserver(latDeg, lonDeg) {
    setEarthLabObserver(latDeg, lonDeg);
  },
  onTime(localSolarTimeHours) {
    const reading = atlas?.earthLabReading();
    if (!reading) return;
    const deltaHours = localSolarTimeHours - reading.localSolarTimeHours;
    applyEpoch(jd + deltaHours / 24);
  },
  onObliquity(obliquityDeg) {
    atlas?.earthLab.setObliquity(obliquityDeg);
    earthLab.setObliquity(obliquityDeg);
  },
  onSpeed(next) {
    applySpeed(next);
    earthLab.setSpeed(next);
    sfx.play('toggle');
  },
  onLayer(layer, on) {
    atlas?.earthLab.setLayer(layer, on);
    sfx.play('toggle');
  },
  onFocusObserver() {
    atlas?.focusEarthLabTarget('observer');
    sfx.play('view');
  },
  onFocusSubsolar() {
    atlas?.focusEarthLabTarget('subsolar');
    sfx.play('view');
  },
  onRoute(fromLat, fromLon, toLat, toLon) {
    atlas?.earthLab.setRoute(fromLat, fromLon, toLat, toLon);
    sfx.play('click');
  },
  onRouteClear() {
    atlas?.earthLab.clearRoute();
    sfx.play('click');
  },
  onImpact(latDeg, lonDeg, severity01) {
    atlas?.earthLab.triggerImpact(latDeg, lonDeg, severity01);
    atlas?.focusEarthLabTarget('observer');
    sfx.play('view');
  },
  onCmeStorm(speedKmS) {
    atlas?.earthLab.triggerCmeStorm(speedKmS);
    sfx.play('view');
  },
  onDriftAge(ageMa) {
    atlas?.earthLab.setDriftAge(ageMa);
  },
  onSeaLevel(riseMeters) {
    atlas?.earthLab.setSeaLevel(riseMeters);
  },
  onElevator(altitudeKm, active) {
    atlas?.earthLab.setElevator(altitudeKm, active);
  },
  onCyclone() {
    atlas?.earthLab.triggerCyclone();
    atlas?.focusEarthLabTarget('observer');
    sfx.play('view');
  },
});

const moonLab = createMoonLabControls({
  onOpen() {
    openMoonLab();
  },
  onClose() {
    closeMoonLab();
  },
  onPhase(targetElongationDeg) {
    if (!atlas) return;
    applyEpoch(findMoonPhase(jd, targetElongationDeg));
    sfx.play('view');
  },
  onEvent(event) {
    jumpToCelestialEvent(event);
  },
  onView(view) {
    atlas?.focusMoonLab(view);
    moonLab.setView(view);
    sfx.play('view');
  },
  onSpeed(next) {
    applySpeed(next);
    moonLab.setSpeed(next);
    sfx.play('toggle');
  },
  onLayer(layer: MoonLabLayer, on: boolean) {
    atlas?.moonLab.setLayer(layer, on);
    sfx.play('toggle');
  },
});

const orbitLab = createOrbitLabControls({
  onOpen() {
    openOrbitLab();
  },
  onClose() {
    closeOrbitLab();
  },
  onPreset(presetId) {
    if (!atlas) return;
    const applied = atlas.orbitLab.applyPreset(presetId);
    if (applied) {
      orbitLab.syncConfig(applied);
      atlas.focusOrbitLab();
      orbitLab.setView('global');
      sfx.play('view');
    }
  },
  onConfigChange(partial) {
    if (!atlas) return;
    atlas.orbitLab.setConfig(partial);
    const reading = atlas.orbitLabReading();
    if (reading) orbitLab.syncConfig(reading.config);
    if (partial.altitudeKm !== undefined) {
      atlas.focusOrbitLab();
      orbitLab.setView('global');
    }
  },
  onLayer(layer: OrbitLabLayer, on: boolean) {
    atlas?.orbitLab.setLayer(layer, on);
    sfx.play('toggle');
  },
  onView(mode) {
    if (!atlas) return;
    atlas.setOrbitCameraMode(mode);
    orbitLab.setView(mode);
    sfx.play('view');
  },
});

const cosmicLab = createCosmicLabControls({
  onOpen() {
    openCosmicLab();
  },
  onClose() {
    closeCosmicLab();
  },
  onSelectStop(index) {
    if (!atlas) return;
    const stop = atlas.cosmicLab.setStop(index);
    cosmicLab.syncStop(stop);
    sfx.play('view');
  },
  onToggleExpansion(on) {
    atlas?.cosmicLab.setExpansion(on);
    sfx.play('toggle');
  },
  onToggleCmb(on) {
    atlas?.cosmicLab.setCmbVisible(on);
    sfx.play('toggle');
  },
  onToggleBlackHole(on) {
    atlas?.cosmicLab.setBlackHoleMode(on);
    if (atlas && on) {
      atlas.camera.position.set(0, 26, 98);
      atlas.controls.target.set(0, 0, 0);
      atlas.controls.update();
    }
    sfx.play('view');
  },
  onShowcaseMode(mode) {
    if (!atlas) return;
    atlas.cosmicLab.setShowcaseMode(mode);
    if (mode === 'merger') {
      atlas.cosmicLab.resetMerger();
      atlas.camera.position.set(0, 62, 112);
    } else if (mode === 'pulsar') {
      atlas.camera.position.set(0, 32, 118);
    } else if (mode === 'evolution') {
      atlas.camera.position.set(0, 48, 108);
    }
    atlas.controls.target.set(0, 0, 0);
    atlas.controls.update();
    sfx.play('view');
  },
  onPulsarParams(periodMs, obliquityDeg) {
    atlas?.cosmicLab.setPulsarParams(periodMs, obliquityDeg);
  },
  onEvolutionProgress(progress) {
    atlas?.cosmicLab.setEvolutionProgress(progress);
  },
});

function setNavOpen(next: boolean) {
  mainNav.classList.toggle('is-open', next);
  navToggle.setAttribute('aria-expanded', String(next));
}

function closeAllLabsExcept(keep?: 'earth' | 'moon' | 'orbit' | 'cosmic') {
  if (keep !== 'earth' && earthLab.isOpen()) earthLab.close();
  if (keep !== 'moon' && moonLab.isOpen()) moonLab.close();
  if (keep !== 'orbit' && orbitLab.isOpen()) orbitLab.close();
  if (keep !== 'cosmic' && cosmicLab.isOpen()) cosmicLab.close();
}

function syncSky(route: Route): void {
  const token = ++skyRouteToken;
  if (route.name !== 'sky') {
    skyController?.();
    skyController = null;
    document.body.classList.remove('sky-route');
    skyPage.hidden = true;
    return;
  }
  bootEl.hidden = true;
  document.body.classList.add('sky-route');
  skyPage.hidden = false;
  if (skyController) return;
  if (!skyLoad) {
    skyLoad = import('./ui/sky.js')
      .then(({ createSky }) =>
        createSky(skyPage, {
          initialDateIso: dateFromJd(jd).toISOString(),
          onDateChange(iso) {
            const ms = Date.parse(iso);
            if (!Number.isFinite(ms)) return;
            jd = jdFromDate(new Date(ms));
            hud.setDate(jd);
            hud.syncTimeline(jd);
          },
        }),
      )
      .then((destroy) => {
        if (token !== skyRouteToken) destroy();
        else skyController = destroy;
      })
      .catch((error: Error) => {
        const status = document.getElementById('sky-status');
        if (status) status.textContent = `星图未能启动：${error.message}。你仍可回到探索页。`;
        console.error('[sky] 启动失败', error);
      })
      .finally(() => { skyLoad = null; });
  }
}

function handleRoute(route: Route) {
  activeRoute = route;
  document.title = route.title;
  routeNotice.hidden = route.name !== 'not-found';
  webglFallback.hidden = !webglFailed || route.name === 'sky' || route.name === 'atlas';
  syncSky(route);
  if (!atlas && !webglFailed && route.name !== 'sky') void bootstrap();
  setNavOpen(false);

  for (const link of mainNav.querySelectorAll<HTMLAnchorElement>('[data-route-name]')) {
    if (link.dataset.routeName === route.name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  if (route.name === 'atlas') {
    closeAllLabsExcept();
    palette.close();
    knowledgeAtlas.open();
    return;
  }
  knowledgeAtlas.close();

  if (!atlas) return;
  if (route.name === 'earth-lab') {
    closeAllLabsExcept('earth');
    if (!earthLab.isOpen()) earthLab.open();
    if (pendingCityId) {
      const city = GEO_CITIES.find((c) => c.id === pendingCityId);
      pendingCityId = null;
      if (city) {
        setEarthLabObserver(city.lat, city.lon, city.name);
        atlas.focusEarthLabTarget('observer');
      }
    }
  } else if (route.name === 'moon-lab') {
    closeAllLabsExcept('moon');
    if (!moonLab.isOpen()) moonLab.open();
  } else if (route.name === 'orbit-lab') {
    closeAllLabsExcept('orbit');
    if (!orbitLab.isOpen()) orbitLab.open();
  } else if (route.name === 'cosmic-lab') {
    closeAllLabsExcept('cosmic');
    if (!cosmicLab.isOpen()) cosmicLab.open();
  } else {
    closeAllLabsExcept();
    if (route.name === 'search') palette.open();
    else palette.close();
  }
}

navToggle.addEventListener('click', () => setNavOpen(!mainNav.classList.contains('is-open')));
mainNav.addEventListener('click', (event) => {
  if ((event.target as Element | null)?.closest('a')) setNavOpen(false);
});
document.addEventListener('click', (event) => {
  if (!mainNav.classList.contains('is-open')) return;
  const target = event.target as Node;
  if (!mainNav.contains(target) && !navToggle.contains(target)) setNavOpen(false);
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setNavOpen(false);
});

function selectBody(id: string) {
  const a = atlas;
  if (!a) return;
  const entry = a.bodies.find((b) => b.body.id === id);
  if (!entry) return;
  if (a.cutawayBodyId() && a.cutawayBodyId() !== id) a.setCutaway(null);
  selectedId = id;
  a.focusOn(id, follow);
  hud.showFocus(entry, jd);
  hud.setNarrateAvailable(narration.has(id));
  hud.setCutawayState(Boolean(BODY_INTERIORS[id]), a.cutawayBodyId() === id, BODY_INTERIORS[id] ?? null);
  sfx.play('focus');
}

function clearSelection() {
  selectedId = null;
  follow = false;
  atlas?.setCutaway(null);
  atlas?.focusOn(null, false);
  atlas?.highlight(null);
  hud.hideFocus();
  hud.setFollowOn(false);
  hud.setNarrateAvailable(false);
  hud.setCutawayState(false, false, null);
}

function syncLayerButton(key: keyof SolarLayers, on: boolean) {
  const button = document.querySelector<HTMLButtonElement>(`[data-layer="${key}"]`);
  if (!button) return;
  button.classList.toggle('is-on', on);
  button.setAttribute('aria-pressed', String(on));
}

function openEarthLab() {
  const a = atlas;
  if (!a) return;
  if (activeRoute.name !== 'earth-lab') {
    router.navigate('/lab/earth/', { replace: true });
    return;
  }
  closeAllLabsExcept('earth');
  yieldToUser();
  earthLabReturn = { view: a.view, speed: daysPerSec, playing, axis: a.layers.axis };
  selectedId = 'earth';
  follow = false;
  a.focusOn('earth', false);
  hud.hideFocus();
  a.setLayer('axis', true);
  syncLayerButton('axis', true);
  a.earthLab.setVisible(true);
  a.earthLab.setLayer('continents', true);
  a.earthLab.setLayer('nightLights', true);
  a.earthLab.setLayer('aurora', true);
  a.earthLab.setLayer('grid', true);
  a.earthLab.setLayer('terminator', true);
  a.earthLab.setLayer('subsolar', true);
  a.earthLab.setLayer('observer', true);
  a.earthLab.setObliquity(REAL_EARTH_OBLIQUITY_DEG);
  earthLab.setObliquity(REAL_EARTH_OBLIQUITY_DEG);
  setEarthLabObserver(31.23, 121.47, '上海');
  applySpeed(1 / 24);
  playing = true;
  hud.setPlaying(true);
  earthLab.setSpeed(daysPerSec);
  roFrame.textContent = '地心赤道 · 地理球面';
  sfx.play('view');
}

function closeEarthLab() {
  const a = atlas;
  if (!a) return;
  a.earthLab.setVisible(false);
  roFrame.textContent = '日心黄道 · J2000';
  const previous = earthLabReturn;
  earthLabReturn = null;
  if (previous) {
    applySpeed(previous.speed);
    playing = previous.playing;
    hud.setPlaying(playing);
    a.setView(previous.view);
    hud.setView(previous.view);
    a.setLayer('axis', previous.axis);
    syncLayerButton('axis', previous.axis);
  }
  clearSelection();
  if (activeRoute.name === 'earth-lab') router.navigate('/', { replace: true });
}

function openMoonLab() {
  const a = atlas;
  if (!a) return;
  if (activeRoute.name !== 'moon-lab') {
    router.navigate('/lab/moon/', { replace: true });
    return;
  }
  closeAllLabsExcept('moon');
  yieldToUser();
  moonLabReturn = { view: a.view, speed: daysPerSec, playing };
  a.moonLab.setVisible(true);
  a.moonLab.setLayer('orbit', true);
  a.moonLab.setLayer('nodes', true);
  a.moonLab.setLayer('shadow', true);
  a.moonLab.setLayer('sunlight', true);
  a.focusMoonLab('space');
  hud.hideFocus();
  applySpeed(0.25);
  playing = true;
  hud.setPlaying(true);
  moonLab.setSpeed(daysPerSec);
  moonLab.setView('space');
  roFrame.textContent = '地月黄道 · Meeus';
  sfx.play('view');
}

function closeMoonLab() {
  const a = atlas;
  if (!a) return;
  a.moonLab.setVisible(false);
  roFrame.textContent = '日心黄道 · J2000';
  const previous = moonLabReturn;
  moonLabReturn = null;
  if (previous) {
    applySpeed(previous.speed);
    playing = previous.playing;
    hud.setPlaying(playing);
    a.setView(previous.view);
    hud.setView(previous.view);
  }
  clearSelection();
  if (activeRoute.name === 'moon-lab') router.navigate('/', { replace: true });
}

function openOrbitLab() {
  const a = atlas;
  if (!a) return;
  if (activeRoute.name !== 'orbit-lab') {
    router.navigate('/lab/orbits/', { replace: true });
    return;
  }
  closeAllLabsExcept('orbit');
  yieldToUser();
  orbitLabReturn = { view: a.view, speed: daysPerSec, playing };
  a.setGeoVisible(true);
  a.orbitLab.setVisible(true);
  const presetCfg = a.orbitLab.applyPreset('starlink');
  if (presetCfg) orbitLab.syncConfig(presetCfg);
  a.focusOrbitLab();
  orbitLab.setView('global');
  hud.hideFocus();
  // 让地球自转以相对柔和速率匹配卫星演示（约 1 分钟/秒 ≈ 1/1440 天/秒 × 2 = 2 分钟/秒）
  applySpeed(120 / 86400);
  playing = true;
  hud.setPlaying(true);
  roFrame.textContent = '地心赤道 · 开普勒轨道';
  sfx.play('view');
}

function closeOrbitLab() {
  const a = atlas;
  if (!a) return;
  a.setOrbitCameraMode('global');
  orbitLab.setView('global');
  a.orbitLab.setVisible(false);
  a.setGeoVisible(false);
  roFrame.textContent = '日心黄道 · J2000';
  const previous = orbitLabReturn;
  orbitLabReturn = null;
  if (previous) {
    applySpeed(previous.speed);
    playing = previous.playing;
    hud.setPlaying(playing);
    a.setView(previous.view);
    hud.setView(previous.view);
  }
  clearSelection();
  if (activeRoute.name === 'orbit-lab') router.navigate('/', { replace: true });
}

function openCosmicLab() {
  const a = atlas;
  if (!a) return;
  if (activeRoute.name !== 'cosmic-lab') {
    router.navigate('/lab/cosmic/', { replace: true });
    return;
  }
  closeAllLabsExcept('cosmic');
  yieldToUser();
  cosmicLabReturn = { view: a.view, playing };
  document.body.classList.add('cosmic-route');
  a.setCosmicMode(true);
  const stop = a.cosmicLab.currentStop();
  cosmicLab.syncStop(stop);
  hud.hideFocus();
  roFrame.textContent = '对数尺度阶梯 · M0/M1';
  sfx.play('view');
}

function closeCosmicLab() {
  const a = atlas;
  if (!a) return;
  document.body.classList.remove('cosmic-route');
  a.cosmicLab.setExpansion(false);
  a.setCosmicMode(false);
  roFrame.textContent = '日心黄道 · J2000';
  const previous = cosmicLabReturn;
  cosmicLabReturn = null;
  if (previous) {
    playing = previous.playing;
    hud.setPlaying(playing);
    a.setView(previous.view);
    hud.setView(previous.view);
  }
  if (activeRoute.name === 'cosmic-lab') router.navigate('/', { replace: true });
}

function setEarthLabObserver(latDeg: number, lonDeg: number, name?: string) {
  const lat = Math.max(-90, Math.min(90, latDeg));
  const lon = ((lonDeg + 540) % 360) - 180;
  atlas?.earthLab.setObserver(lat, lon);
  earthLab.setObserver(lat, lon, name);
}

function jumpToCelestialEvent(ev: CelestialEvent) {
  yieldToUser();
  const approxJd = jdFromDate(new Date(ev.dateIso));
  const syzygyJd = findMoonPhase(approxJd - 0.8, ev.kind === 'solar-eclipse' ? 0 : 180);
  const targetJd = Math.abs(syzygyJd - approxJd) < 1.5 ? syzygyJd : approxJd;
  if (activeRoute.name !== 'moon-lab') {
    router.navigate('/lab/moon/');
  }
  applyEpoch(targetJd);
  applySpeed(1 / 24);
  playing = false;
  hud.setPlaying(false);
  moonLab.setSpeed(1 / 24);
  atlas?.focusMoonLab('space');
  moonLab.setView('space');
  sfx.play('view');
}

function exportSnapshot() {
  try {
    let sourceDataUrl: string | null = null;
    if (activeRoute.name === 'sky') {
      const skyCanvas = skyPage.querySelector<HTMLCanvasElement>('#celestial-map canvas');
      if (skyCanvas) sourceDataUrl = skyCanvas.toDataURL('image/png');
    } else if (atlas) {
      sourceDataUrl = atlas.captureFrame();
    }
    if (!sourceDataUrl) {
      settingsPanel.setSnapshotStatus('当前页面暂无可导出的星图画布。');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 1280;
      const h = img.naturalHeight || 720;
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const barH = Math.max(44, Math.round(h * 0.055));
      const grad = ctx.createLinearGradient(0, h - barH * 1.4, 0, h);
      grad.addColorStop(0, 'rgba(5, 8, 14, 0)');
      grad.addColorStop(1, 'rgba(5, 8, 14, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h - barH * 1.4, w, barH * 1.4);
      const stamp = stampFromJd(jd);
      const pad = Math.round(w * 0.02);
      ctx.fillStyle = '#e8edf5';
      ctx.font = `600 ${Math.max(14, Math.round(barH * 0.36))}px -apple-system, "PingFang SC", sans-serif`;
      ctx.fillText(`我们的地球 · COSMIC ATLAS`, pad, h - Math.round(barH * 0.36));
      ctx.fillStyle = '#f2b33d';
      ctx.font = `500 ${Math.max(12, Math.round(barH * 0.3))}px ui-monospace, Menlo, monospace`;
      const meta = `${stamp.iso} · JD ${jd.toFixed(2)} · ${roFrame.textContent ?? ''}`;
      const mw = ctx.measureText(meta).width;
      ctx.fillText(meta, Math.max(pad, w - pad - mw), h - Math.round(barH * 0.36));
      const link = document.createElement('a');
      link.href = out.toDataURL('image/png');
      link.download = `our-earth-${stamp.iso}.png`;
      link.click();
      settingsPanel.setSnapshotStatus(`已导出 ${w}×${h} 高清观测截图（PNG）。`);
      sfx.play('click');
    };
    img.src = sourceDataUrl;
  } catch (err) {
    settingsPanel.setSnapshotStatus(`截图导出失败：${(err as Error).message}`);
  }
}

const perfHud = document.getElementById('perf-hud')!;
let perfEnabled = new URLSearchParams(location.search).has('debug');
perfHud.hidden = !perfEnabled;

const settingsPanel = createSettingsPanel({
  onTheme(next) {
    theme = next;
    localStore.updateSettings({ theme: next });
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    sfx.play('toggle');
  },
  onFontScale(next) {
    fontScale = next;
    localStore.updateSettings({ fontScale: next });
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    sfx.play('toggle');
  },
  onQuality(next) {
    applyQuality(next);
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    sfx.play('toggle');
  },
  onAmbience(next) {
    ambience.setEnabled(next);
    localStore.updateSettings({ ambience: next });
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    if (next) sfx.play('click');
  },
  onSound(next) {
    sfx.setEnabled(next);
    localStore.updateSettings({ sound: next });
    hud.setSound(next);
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    if (next) sfx.play('click');
  },
  onPerf(next) {
    perfEnabled = next;
    perfHud.hidden = !next;
    settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });
    sfx.play('toggle');
  },
  onSnapshot() {
    exportSnapshot();
  },
  onTour() {
    tour.start();
  },
});
settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled, perf: perfEnabled });

// ---- 地火霍曼转移发射窗口控制器 ----
const transferPanel = document.getElementById('transfer-panel')!;
const transferToggle = document.getElementById('transfer-toggle') as HTMLButtonElement;
const transferClose = document.getElementById('transfer-close') as HTMLButtonElement;
const transferPhaseEl = document.getElementById('transfer-phase')!;
const transferStatusEl = document.getElementById('transfer-status')!;
const transferProgressEl = document.getElementById('transfer-progress')!;
const transferJumpBtn = document.getElementById('transfer-jump-btn') as HTMLButtonElement;
const transferLaunchBtn = document.getElementById('transfer-launch-btn') as HTMLButtonElement;
const HOHMANN_IDEAL = hohmannTransferMetrics().idealPhaseAngleDeg;
let transferOpen = false;

function setTransferOpen(next: boolean) {
  transferOpen = next;
  transferPanel.hidden = !next;
  transferToggle.classList.toggle('is-on', next);
  transferToggle.setAttribute('aria-pressed', String(next));
  atlas?.setTransferVisible(next);
  if (next) {
    if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
    atlas?.setView('inner');
    hud.setView('inner');
  }
}

transferToggle.addEventListener('click', () => {
  setTransferOpen(!transferOpen);
  sfx.play('toggle');
});
transferClose.addEventListener('click', () => {
  setTransferOpen(false);
  sfx.play('click');
});
transferJumpBtn.addEventListener('click', () => {
  const winJd = findNextMarsWindow(jd);
  applyEpoch(winJd);
  atlas?.setView('inner');
  hud.setView('inner');
  playing = false;
  hud.setPlaying(false);
  transferProgressEl.textContent = `已对齐发射窗口（${stampFromJd(winJd).iso}），点击「点火发射探测器」即可沿霍曼椭圆起飞！`;
  sfx.play('view');
});
transferLaunchBtn.addEventListener('click', () => {
  if (!atlas) return;
  atlas.launchMarsTransfer(jd);
  applySpeed(12);
  playing = true;
  hud.setPlaying(true);
  sfx.play('focus');
});

// ---- 电影级自动巡航模式 ----
const tour = createCinematicTour(
  [
    {
      id: 'solar-comet',
      kicker: 'SOLAR SYSTEM',
      title: '太阳系全景 · 哈雷彗星与深空探测器',
      subtitle: '实时 Standish 星历驱动八大行星、小行星带、哈雷彗星双彗尾与旅行者号星际航迹',
      enter() {
        closeAllLabsExcept();
        if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
        atlas?.setCutaway(null);
        atlas?.setView('full');
        hud.setView('full');
        atlas?.setLayer('comet', true);
        atlas?.setLayer('probes', true);
        syncLayerButton('comet', true);
        syncLayerButton('probes', true);
        applySpeed(10);
        playing = true;
      },
    },
    {
      id: 'saturn-cutaway',
      kicker: 'INTERIOR CUTAWAY',
      title: '土星光环与 3D 行星内部圈层剖面',
      subtitle: '切开 1/4 气壳露出液态金属氢层与高压岩石冰核',
      enter() {
        closeAllLabsExcept();
        if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
        selectBody('saturn');
        atlas?.setCutaway('saturn');
        applySpeed(1);
        playing = true;
      },
    },
    {
      id: 'earth-aurora',
      kicker: 'EARTH GEOGRAPHY',
      title: '地球晨昏线、夜面城市灯光与两极极光',
      subtitle: '自转与公转严格联动，实时点亮黑夜半球城市光带与南北磁极极光幕帘',
      enter() {
        atlas?.setCutaway(null);
        router.navigate('/lab/earth/');
        atlas?.earthLab.setLayer('aurora', true);
        atlas?.earthLab.setLayer('nightLights', true);
        atlas?.focusEarthLabTarget('observer');
      },
    },
    {
      id: 'station-fpv',
      kicker: 'ORBITAL FPV',
      title: '空间站舱外第一人称视角飞掠地球',
      subtitle: '以 7.67 km/s 贴近 400 km 近地轨道俯瞰地球弧面与发光海岸线',
      enter() {
        router.navigate('/lab/orbits/');
        window.setTimeout(() => {
          atlas?.orbitLab.applyPreset('tiangong');
          atlas?.setOrbitCameraMode('fpv');
          orbitLab.setView('fpv');
        }, 120);
      },
    },
    {
      id: 'cosmic-web',
      kicker: 'COSMIC SCALE LADDER',
      title: '宇宙尺度阶梯 · 从银河系跃迁至可观测宇宙',
      subtitle: '跨越 22 个数量级，俯瞰银河旋臂与百亿光年尺度的宇宙网丝状结构',
      enter() {
        router.navigate('/lab/cosmic/');
        window.setTimeout(() => {
          const stop = atlas?.cosmicLab.setStop(3);
          if (stop) cosmicLab.syncStop(stop);
        }, 120);
      },
    },
  ],
  () => {
    atlas?.setCutaway(null);
    atlas?.setOrbitCameraMode('global');
    closeAllLabsExcept();
    if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
    atlas?.setView('full');
    hud.setView('full');
  },
);

function startNarration(bodyId: string) {
  closeAllLabsExcept();
  if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
  void narration.start(bodyId).catch((err: Error) => {
    console.warn('[narration] 无法开始讲解', err.message);
    narration.stop();
  });
  sfx.play('focus');
}

const palette = createPalette({
  selectBody(id) {
    yieldToUser();
    if (activeRoute.name === 'cosmic-lab' || activeRoute.name === 'sky' || activeRoute.name === 'atlas') {
      router.navigate('/', { replace: true });
    }
    selectBody(id);
  },
  playNarration(bodyId) {
    startNarration(bodyId);
  },
  setView(view) {
    yieldToUser();
    if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
    atlas?.setView(view);
    hud.setView(view);
    sfx.play('view');
  },
  openLab(path) {
    yieldToUser();
    router.navigate(path);
  },
  openCity(cityId) {
    yieldToUser();
    pendingCityId = cityId;
    if (activeRoute.name === 'earth-lab') {
      const city = GEO_CITIES.find((c) => c.id === cityId);
      pendingCityId = null;
      if (city) {
        setEarthLabObserver(city.lat, city.lon, city.name);
        atlas?.focusEarthLabTarget('observer');
      }
    } else {
      router.navigate('/lab/earth/');
    }
  },
  openEvent(eventId) {
    const ev = CELESTIAL_EVENTS.find((item) => item.id === eventId);
    if (ev) jumpToCelestialEvent(ev);
  },
  listNarration() {
    return narration.units();
  },
  openKnowledge(nodeId, domainId) {
    router.navigate('/atlas/');
    if (nodeId) knowledgeAtlas.selectNode(nodeId);
    else if (domainId) knowledgeAtlas.selectDomain(domainId);
  },
});

const knowledgeAtlas = createKnowledgeAtlas({
  openLab(path) {
    router.navigate(path);
  },
  playNarration(bodyId) {
    if (activeRoute.name === 'atlas') router.navigate('/', { replace: true });
    startNarration(bodyId);
  },
  selectBody(bodyId) {
    if (activeRoute.name === 'atlas') router.navigate('/', { replace: true });
    selectBody(bodyId);
  },
  openMilestone(m) {
    const ms = Date.parse(m.dateIso);
    if (Number.isFinite(ms)) applyEpoch(jdFromDate(new Date(ms)));
    router.navigate(m.route);
    if (m.route === '/' && m.bodyId) {
      selectBody(m.bodyId);
    } else if (m.route === '/lab/orbits/' && m.orbitPreset && atlas) {
      const cfg = atlas.orbitLab.applyPreset(m.orbitPreset);
      if (cfg) orbitLab.syncConfig(cfg);
      atlas.focusOrbitLab();
    }
    sfx.play('view');
  },
  isFavorite(id) {
    return localStore.data.favorites.some((item) => item.id === id);
  },
  toggleFavorite(id) {
    localStore.toggleFavorite(id);
  },
  visitKnowledge(id) {
    localStore.visit(id);
  },
  close() {
    if (activeRoute.name === 'atlas') router.navigate('/', { replace: true });
  },
});

createLocalDataDrawer(localStore, {
  savePreset() {
    const a = atlas;
    if (!a) return null;
    const date = dateFromJd(jd).toISOString();
    const viewNames: Record<ViewKey, string> = {
      inner: '内行星',
      full: '全景',
      transneptunian: '海王星外',
      oort: '奥尔特云',
      compare: '大小对比',
    };
    return {
      title: `${viewNames[a.view]} · ${date.slice(0, 10)}`,
      state: { date, speed: daysPerSec, view: a.view, selected: selectedId },
    };
  },
  applyPreset(preset) {
    const a = atlas;
    if (!a) return;
    if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
    applyEpoch(jdFromDate(new Date(preset.state.date)));
    applySpeed(preset.state.speed);
    a.setView(preset.state.view);
    hud.setView(preset.state.view);
    if (preset.state.selected && a.bodies.some((entry) => entry.body.id === preset.state.selected)) selectBody(preset.state.selected);
    else clearSelection();
  },
  openKnowledge(id) {
    router.navigate('/atlas/');
    knowledgeAtlas.selectNode(id);
  },
});

localStore.subscribe(() => {
  sfx.setEnabled(localStore.data.settings.sound);
  ambience.setEnabled(localStore.data.settings.ambience);
  hud.setSound(sfx.enabled);
  if (localStore.data.settings.quality && localStore.data.settings.quality !== quality) {
    quality = localStore.data.settings.quality;
    atlas?.setQuality(quality);
    hud.setQuality(quality);
  }
  if (localStore.data.settings.theme) theme = localStore.data.settings.theme;
  if (localStore.data.settings.fontScale) fontScale = localStore.data.settings.fontScale;
  settingsPanel.sync({ theme, fontScale, quality, ambience: ambience.enabled, sound: sfx.enabled });
});

// 必须在全部 UI 控制器（palette / knowledgeAtlas / localDataDrawer）初始化完毕后再启动路由
router.start(handleRoute);

const pointer = new THREE.Vector2();
let hoverRaf = 0;

function toNdc(ev: PointerEvent): THREE.Vector2 {
  pointer.set((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
  return pointer;
}

function applyUrlState() {
  const a = atlas;
  if (!a) return;
  const params = new URLSearchParams(location.search);
  const date = params.get('date');
  if (date) {
    const ms = Date.parse(date);
    if (Number.isFinite(ms) && ms >= Date.parse('1900-01-01T00:00:00Z') && ms <= Date.parse('2050-01-01T00:00:00Z')) {
      applyEpoch(jdFromDate(new Date(ms)));
    } else {
      replaceQuery({ date: null });
    }
  }
  const speed = Number(params.get('speed'));
  if (params.has('speed')) {
    if (Number.isFinite(speed) && speed !== 0 && Math.abs(speed) <= 365) applySpeed(speed);
    else replaceQuery({ speed: null });
  }
  const view = params.get('view');
  if (view) {
    if (view in VIEWS) {
      a.setView(view as ViewKey);
      hud.setView(view as ViewKey);
    } else {
      replaceQuery({ view: null });
    }
  }
  const selected = params.get('selected');
  if (selected) {
    if (a.bodies.some((entry) => entry.body.id === selected)) selectBody(selected);
    else replaceQuery({ selected: null });
  }
}

async function bootstrap() {
  if (bootstrapStarted) return;
  bootstrapStarted = true;
  if (activeRoute.name === 'sky') {
    boot.fadeOut();
    bootstrapStarted = false;
    return;
  }
  bootEl.hidden = false;
  bootEl.classList.remove('is-done');

  jd = jdNow();
  hud.setDate(jd);
  hud.syncTimeline(jd);
  hud.setQuality(quality);
  const orbitLines = await boot.run('EPHEMERIS', () => buildOrbitLines(jd));

  atlas = await boot.run('SURFACE MAPS', () =>
    createAtlas(canvas, {
      quality,
      jd0: jd,
      orbitLines,
      onProgress(done, total) {
        boot.setProgress('SURFACE MAPS', done / total);
      },
    }),
  );

  const belts = await boot.run('PARTICLES', () =>
    buildBelts(quality, jd, async (done, total) => {
      boot.setProgress('PARTICLES', done / total);
      await nextFrame();
    }),
  );
  atlas.installBelts(belts);

  await boot.run('GPU WARM-UP', async () => {
    const a = atlas!;
    a.setView('full');
    hud.setView('full');
    a.solve(jd);
    a.renderer.compile(a.scene, a.camera);
    a.render();
    await nextFrame();
    const info = a.stats();
    if (info.layers.length < 12) {
      console.warn('[atlas] 图层数量异常，请核对 scene.traverse 结果', info.layers);
    }
    hud.setClip(a.camera.near, a.camera.far);
    return info;
  });

  bindPointer(canvas);
  window.addEventListener('resize', onResize, { passive: true });
  onResize();
  hud.setPlaying(playing);
  hud.setSound(sfx.enabled);
  hud.setQuality(quality);
  applySpeed(daysPerSec);
  hud.setNarrateAvailable(false);
  const units = await narration.probe();
  if (units.length === 0) console.info('[narration] 未找到已构建的讲解音频，运行 npm run narration 生成');
  applyUrlState();
  handleRoute(router.current());
  boot.fadeOut();
  requestAnimationFrame(loop);

  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as { __ATLAS__: Atlas }).__ATLAS__ = atlas!;
    (window as unknown as { __NARR__: { log: typeof narrationLog; state: () => string; elapsed: number } }).__NARR__ = {
      log: narrationLog,
      state: () => narration.state(),
      get elapsed() {
        return narration.elapsed();
      },
    };
  }
}

function onResize() {
  const a = atlas;
  if (!a) return;
  const { width: w, height: h } = viewportSize();
  a.camera.aspect = w / h;
  a.camera.updateProjectionMatrix();
  a.renderer.setSize(w, h, false);
  hud.setClip(a.camera.near, a.camera.far);
}

function bindPointer(el: HTMLElement) {
  el.addEventListener('pointermove', (ev) => {
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const a = atlas;
      if (!a || ev.pointerType === 'touch' || activeRoute.name === 'cosmic-lab') return;
      const hit = a.pick(toNdc(ev));
      a.highlight(hit ? hit.body.id : null);
      el.style.cursor = hit ? 'pointer' : 'grab';
    });
  });

  let downX = 0;
  let downY = 0;
  el.addEventListener('pointerdown', (ev) => {
    downX = ev.clientX;
    downY = ev.clientY;
    el.style.cursor = 'grabbing';
  });
  el.addEventListener('pointerup', (ev) => {
    el.style.cursor = 'grab';
    const a = atlas;
    if (!a || activeRoute.name === 'cosmic-lab') return;
    if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
    if (activeRoute.name === 'earth-lab') {
      const surface = a.pickEarthSurface(toNdc(ev));
      if (surface) {
        if (earthLab.isRouteMode()) {
          earthLab.setRouteTarget(surface.latDeg, surface.lonDeg, surface.city?.name);
        } else {
          setEarthLabObserver(surface.latDeg, surface.lonDeg, surface.city?.name);
        }
        sfx.play('click');
      }
      return;
    }
    yieldToUser();
    const hit = a.pick(toNdc(ev));
    if (hit) {
      selectBody(hit.body.id);
      return;
    }
    const star = a.pickStar(toNdc(ev));
    if (star) {
      selectedId = null;
      follow = false;
      atlas?.setCutaway(null);
      hud.showStarFocus(star);
      sfx.play('click');
      return;
    }
    if (selectedId || !document.getElementById('hud-focus')!.hidden) clearSelection();
  });

  // 实验室面板折叠按钮（移动端可一键收起至底栏，完整露出 3D 画布）
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.lab-collapse')) {
    btn.addEventListener('click', () => {
      const panel = btn.closest('aside');
      if (!panel) return;
      const collapsed = panel.classList.toggle('is-collapsed');
      btn.setAttribute('aria-expanded', String(!collapsed));
      btn.textContent = collapsed ? '展开' : '收起';
      sfx.play('click');
    });
  }

  // 木星引力弹弓（重力助推）面板绑定
  const slingToggle = document.getElementById('slingshot-toggle') as HTMLButtonElement | null;
  const slingPanel = document.getElementById('slingshot-panel');
  const slingClose = document.getElementById('slingshot-close') as HTMLButtonElement | null;
  const slingVinf = document.getElementById('sling-vinf') as HTMLInputElement | null;
  const slingVinfVal = document.getElementById('sling-vinf-val');
  const slingRp = document.getElementById('sling-rp') as HTMLInputElement | null;
  const slingRpVal = document.getElementById('sling-rp-val');
  const slingTurnEl = document.getElementById('sling-turn');
  const slingDvEl = document.getElementById('sling-dv');
  const slingExitEl = document.getElementById('sling-exit');
  const slingEscapeEl = document.getElementById('sling-escape');
  const slingLaunchBtn = document.getElementById('sling-launch-btn') as HTMLButtonElement | null;

  function syncSlingshotReadout(launch3d = false) {
    if (!slingVinf || !slingRp || !slingVinfVal || !slingRpVal || !slingTurnEl || !slingDvEl || !slingExitEl || !slingEscapeEl) return;
    const vInf = Number(slingVinf.value);
    const rp = Number(slingRp.value);
    const m = gravityAssistMetrics(vInf, rp);
    slingVinfVal.textContent = `${vInf.toFixed(1)} km/s`;
    slingRpVal.textContent = `${rp.toFixed(1)} R_J`;
    slingTurnEl.textContent = `${m.turnAngleDeg.toFixed(1)}°`;
    slingDvEl.textContent = `+${m.deltaVKmS.toFixed(2)} km/s`;
    slingExitEl.textContent = `${m.exitHelioSpeedKmS.toFixed(2)} km/s`;
    slingEscapeEl.textContent = m.escapesSolarSystem
      ? `突破太阳系逃逸（>${m.solarEscapeSpeedKmS.toFixed(1)} km/s）`
      : `仍受太阳引力束缚（<${m.solarEscapeSpeedKmS.toFixed(1)} km/s）`;
    if (launch3d) atlas?.launchSlingshot(vInf, rp);
  }

  function setSlingshotOpen(open: boolean) {
    if (!slingPanel || !slingToggle) return;
    slingPanel.hidden = !open;
    slingToggle.classList.toggle('is-on', open);
    slingToggle.setAttribute('aria-pressed', String(open));
    atlas?.setSlingshotVisible(open);
    if (open) {
      if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
      selectBody('jupiter');
      syncSlingshotReadout(true);
    }
  }

  slingToggle?.addEventListener('click', () => {
    setSlingshotOpen(Boolean(slingPanel?.hidden));
    sfx.play('toggle');
  });
  slingClose?.addEventListener('click', () => {
    setSlingshotOpen(false);
    sfx.play('click');
  });
  slingVinf?.addEventListener('input', () => syncSlingshotReadout(true));
  slingRp?.addEventListener('input', () => syncSlingshotReadout(true));
  slingLaunchBtn?.addEventListener('click', () => {
    selectBody('jupiter');
    syncSlingshotReadout(true);
    sfx.play('view');
  });

  // P3-01 太阳系自由驾驶飞船面板与曲速跳跃
  const flightToggle = document.getElementById('flight-toggle') as HTMLButtonElement | null;
  const flightHud = document.getElementById('flight-hud');
  const flightClose = document.getElementById('flight-close') as HTMLButtonElement | null;
  function setFlightOpen(open: boolean) {
    if (!flightHud || !flightToggle) return;
    flightHud.hidden = !open;
    flightToggle.classList.toggle('is-on', open);
    flightToggle.setAttribute('aria-pressed', String(open));
    if (open && activeRoute.name !== 'home') router.navigate('/', { replace: true });
    atlas?.setFlightMode(open);
  }
  flightToggle?.addEventListener('click', () => {
    setFlightOpen(Boolean(flightHud?.hidden));
    sfx.play('toggle');
  });
  flightClose?.addEventListener('click', () => {
    setFlightOpen(false);
    sfx.play('click');
  });
  for (const warpBtn of document.querySelectorAll<HTMLButtonElement>('[data-flight-warp]')) {
    warpBtn.addEventListener('click', () => {
      const id = warpBtn.dataset.flightWarp;
      if (id) atlas?.warpFlightTo(id);
      sfx.play('view');
    });
  }

  // P3-02 引力 N 体沙盒（上帝模式）
  const nbodyToggle = document.getElementById('nbody-toggle') as HTMLButtonElement | null;
  const nbodyPanel = document.getElementById('nbody-panel');
  const nbodyClose = document.getElementById('nbody-close') as HTMLButtonElement | null;
  const nbodyMassRange = document.getElementById('nbody-mass-range') as HTMLInputElement | null;
  const nbodyMassVal = document.getElementById('nbody-mass-val');
  const nbodyRogueBtn = document.getElementById('nbody-rogue-btn') as HTMLButtonElement | null;
  const nbodyResetBtn = document.getElementById('nbody-reset-btn') as HTMLButtonElement | null;
  function setNBodyOpen(open: boolean) {
    if (!nbodyPanel || !nbodyToggle) return;
    nbodyPanel.hidden = !open;
    nbodyToggle.classList.toggle('is-on', open);
    nbodyToggle.setAttribute('aria-pressed', String(open));
    if (open) {
      if (activeRoute.name !== 'home') router.navigate('/', { replace: true });
      atlas?.setView('inner');
      hud.setView('inner');
    }
    atlas?.setNBodyMode(open);
    if (open && nbodyMassRange) {
      nbodyMassRange.value = '1';
      if (nbodyMassVal) nbodyMassVal.textContent = '1.0× M☉';
    }
  }
  nbodyToggle?.addEventListener('click', () => {
    setNBodyOpen(Boolean(nbodyPanel?.hidden));
    sfx.play('toggle');
  });
  nbodyClose?.addEventListener('click', () => {
    setNBodyOpen(false);
    sfx.play('click');
  });
  nbodyMassRange?.addEventListener('input', () => {
    const scale = Number(nbodyMassRange.value);
    if (nbodyMassVal) nbodyMassVal.textContent = `${scale.toFixed(1)}× M☉`;
    atlas?.setNBodySunMass(scale);
  });
  nbodyRogueBtn?.addEventListener('click', () => {
    atlas?.injectNBodyRogue();
    sfx.play('view');
  });
  nbodyResetBtn?.addEventListener('click', () => {
    if (nbodyMassRange) nbodyMassRange.value = '1';
    if (nbodyMassVal) nbodyMassVal.textContent = '1.0× M☉';
    atlas?.resetNBody();
    sfx.play('click');
  });

  // P3-03 虚拟望远镜目镜模式
  const scopeToggle = document.getElementById('scope-toggle') as HTMLButtonElement | null;
  const scopePanel = document.getElementById('scope-panel');
  const scopeClose = document.getElementById('scope-close') as HTMLButtonElement | null;
  const scopeOverlay = document.getElementById('eyepiece-overlay');
  const scopeMetaEl = document.getElementById('scope-meta');
  const scopeNoteEl = document.getElementById('scope-note');

  function applyTelescope(id: TelescopeId) {
    const spec = TELESCOPE_SPECS.find((s) => s.id === id) ?? TELESCOPE_SPECS[0]!;
    atlas?.setTelescopeFov(spec.fovDeg);
    if (scopeOverlay) {
      scopeOverlay.hidden = spec.id === 'off';
      scopeOverlay.dataset.scope = spec.id;
    }
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-scope-id]')) {
      const on = btn.dataset.scopeId === spec.id;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    if (scopeMetaEl) {
      scopeMetaEl.textContent = spec.id === 'off'
        ? '标准全视口 46°'
        : `口径 ${spec.apertureM >= 1 ? `${spec.apertureM.toFixed(1)} m` : `${Math.round(spec.apertureM * 1000)} mm`} · 分辨率 ${rayleighArcsec(spec).toFixed(3)}″ · 极限 ${spec.limitingMag} 等`;
    }
    if (scopeNoteEl) scopeNoteEl.textContent = spec.note;
  }

  function setScopeOpen(open: boolean) {
    if (!scopePanel || !scopeToggle) return;
    scopePanel.hidden = !open;
    scopeToggle.classList.toggle('is-on', open);
    scopeToggle.setAttribute('aria-pressed', String(open));
    if (!open) applyTelescope('off');
  }
  scopeToggle?.addEventListener('click', () => {
    setScopeOpen(Boolean(scopePanel?.hidden));
    sfx.play('toggle');
  });
  scopeClose?.addEventListener('click', () => {
    setScopeOpen(false);
    sfx.play('click');
  });
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-scope-id]')) {
    btn.addEventListener('click', () => {
      applyTelescope(btn.dataset.scopeId as TelescopeId);
      sfx.play('view');
    });
  }

  window.addEventListener('keydown', (ev) => {
    if (ev.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
    if (ev.code === 'Space') {
      ev.preventDefault();
      playing = !playing;
      hud.setPlaying(playing);
      sfx.play('toggle');
    }
    if (ev.key === 'Escape') {
      if (flightHud && !flightHud.hidden) {
        setFlightOpen(false);
        return;
      }
      if (selectedId && !palette.isOpen()) {
        yieldToUser();
        clearSelection();
      }
    }
    if (ev.key === 'n' || ev.key === 'N') {
      applyEpoch(jdNow());
    }
  });
}

let last = performance.now();
let clipTick = 0;
let perfFrames = 0;
let perfAccum = 0;

function loop(now: number) {
  const rawDt = now - last;
  const dt = Math.min(64, rawDt) / 1000;
  last = now;
  const a = atlas;
  if (!a || activeRoute.name === 'sky') {
    requestAnimationFrame(loop);
    return;
  }
  if (playing && activeRoute.name !== 'cosmic-lab') {
    jd += daysPerSec * dt;
    hud.setDate(jd);
    hud.syncTimeline(jd);
  }
  a.update(dt, jd);
  labUiTick += dt;
  if (labUiTick >= 0.1) {
    labUiTick = 0;
    if (earthLab.isOpen()) {
      const reading = a.earthLabReading();
      if (reading) earthLab.update(reading, jd);
    }
    if (moonLab.isOpen()) {
      const reading = a.moonLabReading();
      if (reading) moonLab.update(reading, jd);
    }
    const ft = a.flightTelemetry();
    if (ft) {
      const spdEl = document.getElementById('flight-speed');
      const nearEl = document.getElementById('flight-nearest');
      if (spdEl) spdEl.textContent = `${Math.round(ft.speedKmS).toLocaleString('zh-CN')} km/s (${(ft.speedFractionC * 100).toFixed(1)}% c)`;
      if (nearEl) nearEl.textContent = `${ft.nearestName} · ${ft.nearestDistUnits.toFixed(1)} u`;
    }
    const nb = a.nBodyStats();
    if (nb) {
      const daysEl = document.getElementById('nbody-days');
      const escEl = document.getElementById('nbody-escaped');
      if (daysEl) daysEl.textContent = `已积分 ${Math.round(nb.elapsedDays)} 天`;
      if (escEl) escEl.textContent = nb.escapedCount > 0 ? `${nb.escapedCount} 颗行星已达逃逸速度` : '全部行星受引力束缚';
    }
    if (orbitLab.isOpen()) {
      const reading = a.orbitLabReading();
      if (reading) orbitLab.update(reading);
    }
    if (transferOpen) {
      const phase = earthMarsPhaseAngleDeg(jd);
      const err = Math.abs(phase - HOHMANN_IDEAL);
      transferPhaseEl.textContent = `${phase >= 0 ? '+' : ''}${phase.toFixed(1)}°`;
      transferStatusEl.textContent = err < 6 ? '窗口已开启' : err < 20 ? '接近窗口' : '等待窗口';
      const prog = a.transferProgress();
      if (prog) {
        transferProgressEl.textContent = prog.progress >= 1
          ? `探测器已抵达火星轨道（耗时 ${prog.totalDays.toFixed(0)} 天）！`
          : `飞行中：第 ${prog.daysElapsed.toFixed(0)} / ${prog.totalDays.toFixed(0)} 天（${Math.round(prog.progress * 100)}%）`;
      }
    }
  }
  a.render();
  if (perfEnabled) {
    perfFrames++;
    perfAccum += rawDt;
    if (perfAccum >= 400) {
      const avgMs = perfAccum / perfFrames;
      const fps = Math.round(1000 / Math.max(1, avgMs));
      const st = a.stats();
      const tris = st.triangles >= 1000 ? `${(st.triangles / 1000).toFixed(1)}k` : String(st.triangles);
      perfHud.textContent = `FPS ${fps} · ${avgMs.toFixed(1)} ms · ${st.drawCalls} draws · ${tris} tris`;
      perfFrames = 0;
      perfAccum = 0;
    }
  }
  clipTick += dt;
  if (clipTick > 0.5) {
    clipTick = 0;
    hud.setClip(a.camera.near, a.camera.far);
  }
  requestAnimationFrame(loop);
}

void bootstrap().catch((err) => {
  console.error('[atlas] 装配失败', err);
  webglFailed = true;
  boot.fadeOut();
  webglFallbackReason.textContent = `三维画布未能启动（${(err as Error).message}）。你仍可继续使用 2D 真实星空与知识星图。`;
  webglFallback.hidden = activeRoute.name === 'sky' || activeRoute.name === 'atlas';
});

// 注册离线 PWA Service Worker（生产与本地 HTTP 预览均可静默缓存静态资源）
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(appAssetUrl('/sw.js')).catch(() => undefined);
  });
}
