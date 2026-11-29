import { GEO_CITIES, GEO_LANDMARKS } from '../data/geography.js';
import { stampFromJd } from '../science/time.js';
import { greatCircleRoute } from '../science/geography.js';
import { asteroidImpactMetrics, IMPACT_PRESETS } from '../science/phenomena.js';
import { evaluateCmeStorm } from '../science/astrophysics.js';
import {
  formatHour,
  type ObserverSolarGeometry,
} from '../science/solarGeometry.js';
import { REAL_EARTH_OBLIQUITY_DEG } from '../render/earthFrame.js';
import type { EarthLabLayer } from '../render/earthLab.js';

export interface EarthLabHandlers {
  onOpen(): void;
  onClose(): void;
  onSeason(targetLongitudeDeg: number): void;
  onCity(latDeg: number, lonDeg: number, name: string): void;
  onObserver(latDeg: number, lonDeg: number): void;
  onTime(localSolarTimeHours: number): void;
  onObliquity(obliquityDeg: number): void;
  onSpeed(daysPerSec: number): void;
  onLayer(layer: EarthLabLayer, on: boolean): void;
  onFocusObserver(): void;
  onFocusSubsolar(): void;
  onRoute(fromLat: number, fromLon: number, toLat: number, toLon: number): void;
  onRouteClear(): void;
  onImpact?(latDeg: number, lonDeg: number, severity01: number): void;
  onCmeStorm?(speedKmS: number): void;
}

export interface EarthLabControls {
  open(): void;
  close(): void;
  isOpen(): boolean;
  isRouteMode(): boolean;
  setObserver(latDeg: number, lonDeg: number, name?: string): void;
  setRouteTarget(latDeg: number, lonDeg: number, name?: string): void;
  clearRoute(): void;
  setObliquity(obliquityDeg: number): void;
  setSpeed(daysPerSec: number): void;
  update(reading: ObserverSolarGeometry, jd: number): void;
}

function compassLabel(azimuthDeg: number): string {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(azimuthDeg / 45) % 8]!;
}

export function createEarthLabControls(handlers: EarthLabHandlers): EarthLabControls {
  const root = document.getElementById('earth-lab')!;
  const closeButton = document.getElementById('earth-lab-close') as HTMLButtonElement;
  const dateEl = document.getElementById('lab-date')!;
  const cityEl = document.getElementById('lab-city')!;
  const citiesWrap = document.getElementById('lab-cities')!;
  const landmarksWrap = document.getElementById('lab-landmarks');
  const latInput = document.getElementById('lab-lat') as HTMLInputElement;
  const lonInput = document.getElementById('lab-lon') as HTMLInputElement;
  const timeRange = document.getElementById('lab-time-range') as HTMLInputElement;
  const timeEl = document.getElementById('lab-time')!;
  const tiltRange = document.getElementById('lab-tilt-range') as HTMLInputElement;
  const tiltEl = document.getElementById('lab-tilt-val')!;
  const altitudeEl = document.getElementById('lab-altitude')!;
  const azimuthEl = document.getElementById('lab-azimuth')!;
  const phaseEl = document.getElementById('lab-phase')!;
  const zoneEl = document.getElementById('lab-climate-zone')!;
  const tzEl = document.getElementById('lab-timezone')!;
  const sunriseEl = document.getElementById('lab-sunrise')!;
  const sunsetEl = document.getElementById('lab-sunset')!;
  const dayLengthEl = document.getElementById('lab-day-length')!;
  const declinationEl = document.getElementById('lab-declination')!;
  const subsolarEl = document.getElementById('lab-subsolar')!;

  const routeToggle = document.getElementById('lab-route-toggle') as HTMLButtonElement;
  const routeClear = document.getElementById('lab-route-clear') as HTMLButtonElement;
  const routeCard = document.getElementById('lab-route-card')!;
  const routeTitle = document.getElementById('lab-route-title')!;
  const routeDist = document.getElementById('lab-route-dist')!;
  const routeFlight = document.getElementById('lab-route-flight')!;
  const routeBearing = document.getElementById('lab-route-bearing')!;
  const routeTz = document.getElementById('lab-route-tz')!;

  let open = false;
  let routeMode = false;
  let obsLat = 31.23;
  let obsLon = 121.47;
  let obsName = '上海';
  let routeTarget: { lat: number; lon: number; name: string } | null = null;

  function renderRoute() {
    if (!routeTarget) {
      routeCard.hidden = true;
      routeClear.hidden = true;
      return;
    }
    const m = greatCircleRoute(obsLat, obsLon, routeTarget.lat, routeTarget.lon);
    routeTitle.textContent = `${obsName} → ${routeTarget.name}`;
    routeDist.textContent = `${Math.round(m.distanceKm).toLocaleString('zh-CN')} km`;
    const totalMin = Math.round(m.flightHours * 60);
    routeFlight.textContent = `约 ${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, '0')}m`;
    routeBearing.textContent = `${Math.round(m.initialBearingDeg)}°（${m.compassDirection}）`;
    routeTz.textContent = m.timezoneDeltaHours === 0
      ? '同区时'
      : `${m.timezoneDeltaHours > 0 ? '+' : ''}${m.timezoneDeltaHours} 小时`;
    routeCard.hidden = false;
    routeClear.hidden = false;
    handlers.onRoute(obsLat, obsLon, routeTarget.lat, routeTarget.lon);
  }

  function clearRouteState() {
    routeTarget = null;
    routeMode = false;
    routeToggle.classList.remove('is-on');
    routeToggle.setAttribute('aria-pressed', 'false');
    routeToggle.textContent = '两点测距：关';
    routeCard.hidden = true;
    routeClear.hidden = true;
    handlers.onRouteClear();
  }

  // 渲染 13 个全球地理地标城市按钮
  citiesWrap.replaceChildren();
  for (const city of GEO_CITIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.city = city.id;
    btn.textContent = city.name;
    btn.title = `${city.region}：${city.note}`;
    btn.addEventListener('click', () => {
      if (routeMode) {
        setRouteTarget(city.lat, city.lon, city.name);
      } else {
        handlers.onCity(city.lat, city.lon, city.name);
      }
    });
    citiesWrap.append(btn);
  }

  // 渲染 8 个全球自然地貌极值点位
  if (landmarksWrap) {
    landmarksWrap.replaceChildren();
    for (const lm of GEO_LANDMARKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.landmark = lm.id;
      btn.textContent = `${lm.name}`;
      btn.title = `${lm.region}（${lm.elevation}）：${lm.note}`;
      btn.addEventListener('click', () => {
        const label = `${lm.name}（${lm.elevation}）`;
        if (routeMode) setRouteTarget(lm.lat, lm.lon, label);
        else handlers.onCity(lm.lat, lm.lon, label);
      });
      landmarksWrap.append(btn);
    }
  }

  function setRouteTarget(latDeg: number, lonDeg: number, name?: string) {
    const matched = GEO_CITIES.find((c) => Math.abs(c.lat - latDeg) < 0.08 && Math.abs(c.lon - lonDeg) < 0.08);
    routeTarget = {
      lat: Math.max(-90, Math.min(90, latDeg)),
      lon: ((lonDeg + 540) % 360) - 180,
      name: name ?? matched?.name ?? `${Math.abs(latDeg).toFixed(1)}°${latDeg >= 0 ? 'N' : 'S'}, ${Math.abs(lonDeg).toFixed(1)}°${lonDeg >= 0 ? 'E' : 'W'}`,
    };
    renderRoute();
  }

  routeToggle.addEventListener('click', () => {
    routeMode = !routeMode;
    routeToggle.classList.toggle('is-on', routeMode);
    routeToggle.setAttribute('aria-pressed', String(routeMode));
    routeToggle.textContent = routeMode ? '点击地球/城市设终点' : '两点测距：关';
  });

  routeClear.addEventListener('click', clearRouteState);

  for (const presetBtn of root.querySelectorAll<HTMLButtonElement>('[data-route-preset]')) {
    presetBtn.addEventListener('click', () => {
      const [fromId, toId] = (presetBtn.dataset.routePreset ?? '').split(':');
      const a = GEO_CITIES.find((c) => c.id === fromId);
      const b = GEO_CITIES.find((c) => c.id === toId);
      if (!a || !b) return;
      handlers.onCity(a.lat, a.lon, a.name);
      setRouteTarget(b.lat, b.lon, b.name);
    });
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    root.hidden = !next;
    if (next) handlers.onOpen();
    else {
      clearRouteState();
      handlers.onClose();
    }
  }

  closeButton.addEventListener('click', () => setOpen(false));

  for (const seasonButton of document.querySelectorAll<HTMLButtonElement>('[data-season]')) {
    seasonButton.addEventListener('click', () => handlers.onSeason(Number(seasonButton.dataset.season)));
  }
  for (const input of [latInput, lonInput]) {
    input.addEventListener('change', () => {
      const lat = Number(latInput.value);
      const lon = Number(lonInput.value);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      handlers.onObserver(lat, lon);
    });
  }
  timeRange.addEventListener('input', () => handlers.onTime(Number(timeRange.value)));
  tiltRange.addEventListener('input', () => handlers.onObliquity(Number(tiltRange.value)));
  for (const tiltBtn of document.querySelectorAll<HTMLButtonElement>('[data-tilt-preset]')) {
    tiltBtn.addEventListener('click', () => handlers.onObliquity(Number(tiltBtn.dataset.tiltPreset)));
  }

  document.getElementById('lab-focus-observer')!.addEventListener('click', handlers.onFocusObserver);
  document.getElementById('lab-focus-subsolar')!.addEventListener('click', handlers.onFocusSubsolar);

  for (const speedButton of document.querySelectorAll<HTMLButtonElement>('[data-lab-speed]')) {
    speedButton.addEventListener('click', () => handlers.onSpeed(Number(speedButton.dataset.labSpeed)));
  }
  for (const layerButton of document.querySelectorAll<HTMLButtonElement>('[data-lab-layer]')) {
    layerButton.addEventListener('click', () => {
      const on = !layerButton.classList.contains('is-on');
      layerButton.classList.toggle('is-on', on);
      layerButton.setAttribute('aria-pressed', String(on));
      handlers.onLayer(layerButton.dataset.labLayer as EarthLabLayer, on);
    });
  }

  // 小行星撞击地球物理模拟器
  const impPresetsWrap = document.getElementById('lab-impact-presets');
  const impDiaRange = document.getElementById('lab-impact-dia') as HTMLInputElement | null;
  const impDiaVal = document.getElementById('lab-impact-dia-val');
  const impSpeedRange = document.getElementById('lab-impact-speed') as HTMLInputElement | null;
  const impSpeedVal = document.getElementById('lab-impact-speed-val');
  const impFireBtn = document.getElementById('lab-impact-fire') as HTMLButtonElement | null;
  const impEnergyEl = document.getElementById('lab-impact-energy');
  const impCraterEl = document.getElementById('lab-impact-crater');
  const impQuakeEl = document.getElementById('lab-impact-quake');
  const impSeverityEl = document.getElementById('lab-impact-severity');
  let impDensity = 3000;

  function currentImpactDiaM() {
    return Math.round(Math.pow(10, Number(impDiaRange?.value ?? 1.7)));
  }
  function updateImpactReadout() {
    if (!impDiaVal || !impSpeedVal || !impEnergyEl || !impCraterEl || !impQuakeEl || !impSeverityEl) return;
    const dia = currentImpactDiaM();
    const spd = Number(impSpeedRange?.value ?? 20);
    const m = asteroidImpactMetrics(dia, spd, impDensity);
    impDiaVal.textContent = dia >= 1000 ? `${(dia / 1000).toFixed(1)} km` : `${dia} m`;
    impSpeedVal.textContent = `${spd} km/s`;
    impEnergyEl.textContent = m.megatonsTnt >= 1000
      ? `${(m.megatonsTnt / 1000).toFixed(1)} Gt TNT`
      : `${m.megatonsTnt < 1 ? m.megatonsTnt.toFixed(2) : Math.round(m.megatonsTnt).toLocaleString('zh-CN')} Mt TNT`;
    impCraterEl.textContent = m.craterDiameterKm >= 1
      ? `${m.craterDiameterKm.toFixed(1)} km`
      : `${Math.round(m.craterDiameterKm * 1000)} m`;
    impQuakeEl.textContent = `Mw ${m.seismicMagnitude.toFixed(1)}`;
    impSeverityEl.textContent = m.severity;
  }

  if (impPresetsWrap && impDiaRange && impSpeedRange) {
    impPresetsWrap.replaceChildren();
    for (const p of IMPACT_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.impactPreset = p.id;
      btn.textContent = p.name;
      btn.title = p.note;
      btn.addEventListener('click', () => {
        impDiaRange.value = String(Math.log10(p.diameterM));
        impSpeedRange.value = String(p.speedKmS);
        impDensity = p.densityKgM3;
        updateImpactReadout();
      });
      impPresetsWrap.append(btn);
    }
    updateImpactReadout();
  }
  impDiaRange?.addEventListener('input', updateImpactReadout);
  impSpeedRange?.addEventListener('input', updateImpactReadout);
  impFireBtn?.addEventListener('click', () => {
    const dia = currentImpactDiaM();
    const spd = Number(impSpeedRange?.value ?? 20);
    const m = asteroidImpactMetrics(dia, spd, impDensity);
    const severity01 = Math.max(0.22, Math.min(1, Math.log10(Math.max(1, m.megatonsTnt + 1)) / 8));
    handlers.onImpact?.(obsLat, obsLon, severity01);
  });

  // P1-04 太阳耀斑 / CME 地磁暴与极光联动
  const cmeSpeedRange = document.getElementById('lab-cme-speed') as HTMLInputElement | null;
  const cmeSpeedVal = document.getElementById('lab-cme-speed-val');
  const cmeTransitEl = document.getElementById('lab-cme-transit');
  const cmeScaleEl = document.getElementById('lab-cme-scale');
  const cmeLatEl = document.getElementById('lab-cme-lat');
  const cmeNoteEl = document.getElementById('lab-cme-note');
  const cmeFireBtn = document.getElementById('lab-cme-fire') as HTMLButtonElement | null;

  function updateCmeReadout() {
    if (!cmeSpeedRange || !cmeSpeedVal || !cmeTransitEl || !cmeScaleEl || !cmeLatEl || !cmeNoteEl) return;
    const spd = Number(cmeSpeedRange.value);
    const m = evaluateCmeStorm(spd);
    cmeSpeedVal.textContent = `${spd} km/s`;
    cmeTransitEl.textContent = `约 ${m.transitHours.toFixed(0)} 小时`;
    cmeScaleEl.textContent = m.noaaScale;
    cmeLatEl.textContent = `南扩至 ±${m.auroraMinLatDeg}°`;
    cmeNoteEl.textContent = m.summary;
  }
  cmeSpeedRange?.addEventListener('input', updateCmeReadout);
  cmeFireBtn?.addEventListener('click', () => {
    const spd = Number(cmeSpeedRange?.value ?? 1800);
    // 同步点亮磁层与极光图层按钮态
    for (const key of ['magnetosphere', 'aurora']) {
      const btn = root.querySelector<HTMLButtonElement>(`[data-lab-layer="${key}"]`);
      if (btn) {
        btn.classList.add('is-on');
        btn.setAttribute('aria-pressed', 'true');
      }
    }
    handlers.onCmeStorm?.(spd);
  });
  updateCmeReadout();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    isRouteMode: () => routeMode,
    setObserver(latDeg, lonDeg, name) {
      obsLat = latDeg;
      obsLon = lonDeg;
      latInput.value = latDeg.toFixed(2);
      lonInput.value = lonDeg.toFixed(2);
      const matched = GEO_CITIES.find((c) => Math.abs(c.lat - latDeg) < 0.08 && Math.abs(c.lon - lonDeg) < 0.08);
      obsName = name ?? matched?.name ?? '自定义坐标';
      cityEl.textContent = obsName;
      for (const cityButton of citiesWrap.querySelectorAll<HTMLButtonElement>('[data-city]')) {
        const active = matched?.id === cityButton.dataset.city;
        cityButton.classList.toggle('is-on', Boolean(active));
        cityButton.setAttribute('aria-pressed', String(Boolean(active)));
      }
      if (routeTarget) renderRoute();
    },
    setRouteTarget,
    clearRoute: clearRouteState,
    setObliquity(obliquityDeg) {
      tiltRange.value = String(obliquityDeg);
      const isReal = Math.abs(obliquityDeg - REAL_EARTH_OBLIQUITY_DEG) < 0.15;
      tiltEl.textContent = isReal ? `${obliquityDeg.toFixed(2)}°（真实）` : `${obliquityDeg.toFixed(1)}°（M0 沙盒模拟）`;
      for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-tilt-preset]')) {
        const active = Math.abs(Number(btn.dataset.tiltPreset) - obliquityDeg) < 0.25;
        btn.classList.toggle('is-on', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    },
    setSpeed(daysPerSec) {
      for (const speedButton of document.querySelectorAll<HTMLButtonElement>('[data-lab-speed]')) {
        const active = Math.abs(Number(speedButton.dataset.labSpeed) - daysPerSec) < 0.0001;
        speedButton.classList.toggle('is-on', active);
        speedButton.setAttribute('aria-pressed', String(active));
      }
    },
    update(reading, jd) {
      dateEl.textContent = stampFromJd(jd).iso;
      timeEl.textContent = formatHour(reading.localSolarTimeHours);
      timeRange.value = String(reading.localSolarTimeHours);
      altitudeEl.textContent = `${reading.altitudeDeg.toFixed(1)}°`;
      azimuthEl.textContent = `${Math.round(reading.azimuthDeg)}°（${compassLabel(reading.azimuthDeg)}）`;
      phaseEl.textContent = reading.phase;
      zoneEl.textContent = reading.climateZone;
      const tz = reading.standardTimezoneOffsetHours;
      tzEl.textContent = `UTC${tz >= 0 ? '+' : ''}${tz}`;
      sunriseEl.textContent = formatHour(reading.sunriseHours);
      sunsetEl.textContent = formatHour(reading.sunsetHours);
      const minutes = Math.round(reading.dayLengthHours * 60);
      dayLengthEl.textContent = `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
      declinationEl.textContent = `${reading.declinationDeg >= 0 ? '+' : ''}${reading.declinationDeg.toFixed(2)}°`;
      const slon = ((reading.subsolarLonDeg + 180) % 360) - 180;
      subsolarEl.textContent = `${Math.abs(reading.subsolarLatDeg).toFixed(1)}°${reading.subsolarLatDeg >= 0 ? 'N' : 'S'}, ${Math.abs(slon).toFixed(1)}°${slon >= 0 ? 'E' : 'W'}`;
    },
  };
}
