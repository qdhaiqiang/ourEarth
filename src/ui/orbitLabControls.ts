import {
  formatOrbitPeriod,
  SATELLITE_PRESETS,
} from '../science/satellites.js';
import type {
  OrbitLabConfig,
  OrbitLabLayer,
  OrbitLabReading,
} from '../render/orbitLab.js';

export interface OrbitLabHandlers {
  onOpen(): void;
  onClose(): void;
  onPreset(presetId: string): void;
  onConfigChange(partial: Partial<OrbitLabConfig>): void;
  onLayer(layer: OrbitLabLayer, on: boolean): void;
  onView(mode: 'global' | 'fpv'): void;
}

export interface OrbitLabControls {
  open(): void;
  close(): void;
  isOpen(): boolean;
  setView(mode: 'global' | 'fpv'): void;
  syncConfig(config: OrbitLabConfig): void;
  update(reading: OrbitLabReading): void;
}

export function createOrbitLabControls(handlers: OrbitLabHandlers): OrbitLabControls {
  const root = document.getElementById('orbit-lab')!;
  const closeButton = document.getElementById('orbit-lab-close') as HTMLButtonElement;
  const presetsWrap = document.getElementById('orbit-presets')!;
  const altRange = document.getElementById('orbit-alt-range') as HTMLInputElement;
  const altVal = document.getElementById('orbit-alt-val')!;
  const incRange = document.getElementById('orbit-inc-range') as HTMLInputElement;
  const incVal = document.getElementById('orbit-inc-val')!;
  const countRange = document.getElementById('orbit-count-range') as HTMLInputElement;
  const countVal = document.getElementById('orbit-count-val')!;
  const regimeEl = document.getElementById('orbit-regime')!;
  const speedEl = document.getElementById('orbit-velocity')!;
  const periodEl = document.getElementById('orbit-period')!;
  const revsEl = document.getElementById('orbit-revs')!;
  const footprintEl = document.getElementById('orbit-footprint')!;
  const subsatEl = document.getElementById('orbit-subsat')!;
  const debrisRiskEl = document.getElementById('orbit-debris-risk');
  const noteEl = document.getElementById('orbit-preset-note')!;
  let open = false;

  // 渲染 6 个真实轨道任务预设
  presetsWrap.replaceChildren();
  for (const preset of SATELLITE_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.orbitPreset = preset.id;
    btn.textContent = preset.name;
    btn.title = preset.note;
    btn.addEventListener('click', () => handlers.onPreset(preset.id));
    presetsWrap.append(btn);
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    root.hidden = !next;
    if (next) handlers.onOpen();
    else handlers.onClose();
  }

  closeButton.addEventListener('click', () => setOpen(false));

  altRange.addEventListener('input', () => {
    const altitudeKm = Math.round(Math.pow(10, Number(altRange.value)));
    altVal.textContent = `${altitudeKm.toLocaleString('zh-CN')} km`;
    handlers.onConfigChange({ presetId: null, altitudeKm });
  });

  incRange.addEventListener('input', () => {
    const inclinationDeg = Number(incRange.value);
    incVal.textContent = `${inclinationDeg.toFixed(1)}°`;
    handlers.onConfigChange({ presetId: null, inclinationDeg });
  });

  countRange.addEventListener('input', () => {
    const count = Number(countRange.value);
    const planes = count <= 3 ? 1 : count <= 12 ? 3 : count <= 48 ? 6 : 12;
    countVal.textContent = `${count} 颗 · ${planes} 轨道面`;
    handlers.onConfigChange({ presetId: null, count, planes });
  });

  for (const speedBtn of root.querySelectorAll<HTMLButtonElement>('[data-orbit-speed]')) {
    speedBtn.addEventListener('click', () => {
      const simSpeed = Number(speedBtn.dataset.orbitSpeed);
      handlers.onConfigChange({ simSpeed });
    });
  }

  for (const viewBtn of root.querySelectorAll<HTMLButtonElement>('[data-orbit-view]')) {
    viewBtn.addEventListener('click', () => {
      handlers.onView(viewBtn.dataset.orbitView as 'global' | 'fpv');
    });
  }

  for (const layerBtn of root.querySelectorAll<HTMLButtonElement>('[data-orbit-layer]')) {
    layerBtn.addEventListener('click', () => {
      const on = !layerBtn.classList.contains('is-on');
      layerBtn.classList.toggle('is-on', on);
      layerBtn.setAttribute('aria-pressed', String(on));
      handlers.onLayer(layerBtn.dataset.orbitLayer as OrbitLabLayer, on);
    });
  }

  function syncConfig(config: OrbitLabConfig) {
    altRange.value = String(Math.log10(Math.max(160, config.altitudeKm)));
    altVal.textContent = `${Math.round(config.altitudeKm).toLocaleString('zh-CN')} km`;
    incRange.value = String(config.inclinationDeg);
    incVal.textContent = `${config.inclinationDeg.toFixed(1)}°`;
    countRange.value = String(config.count);
    countVal.textContent = `${config.count} 颗 · ${config.planes} 轨道面`;

    for (const btn of presetsWrap.querySelectorAll<HTMLButtonElement>('[data-orbit-preset]')) {
      const active = btn.dataset.orbitPreset === config.presetId;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-orbit-speed]')) {
      const active = Number(btn.dataset.orbitSpeed) === config.simSpeed;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const preset = SATELLITE_PRESETS.find((item) => item.id === config.presetId);
    noteEl.textContent = preset
      ? preset.note
      : '自定义二体开普勒圆轨道沙盒：改变高度与倾角，观察速度、周期与地面覆盖锥的实时联动。';
  }

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    setView(mode) {
      for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-orbit-view]')) {
        const active = btn.dataset.orbitView === mode;
        btn.classList.toggle('is-on', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    },
    syncConfig,
    update(reading) {
      const m = reading.metrics;
      regimeEl.textContent = m.regime;
      speedEl.textContent = `${m.velocityKmS.toFixed(2)} km/s`;
      periodEl.textContent = formatOrbitPeriod(m.periodSeconds);
      revsEl.textContent = `${m.revolutionsPerDay.toFixed(2)} 圈/恒星日`;
      footprintEl.textContent = `半径 ${Math.round(m.footprintRadiusKm).toLocaleString('zh-CN')} km`;
      const latNs = reading.primaryLatDeg >= 0 ? 'N' : 'S';
      const lonEw = reading.primaryLonDeg >= 0 ? 'E' : 'W';
      subsatEl.textContent = `${Math.abs(reading.primaryLatDeg).toFixed(1)}°${latNs}, ${Math.abs(reading.primaryLonDeg).toFixed(1)}°${lonEw}`;
      if (debrisRiskEl) {
        const alt = reading.config.altitudeKm;
        debrisRiskEl.textContent =
          alt >= 720 && alt <= 1080
            ? '高危密集带（750–1050 km 碎片峰值）'
            : alt >= 1150 && alt <= 1650
              ? '次高峰碎片带（1200–1600 km）'
              : alt >= 35400 && alt <= 36300
                ? 'GEO 轨道 / 坟墓带邻区'
                : alt >= 350 && alt < 720
                  ? '中等密度（活跃低轨壳层）'
                  : '相对低密度区';
      }
    },
  };
}
