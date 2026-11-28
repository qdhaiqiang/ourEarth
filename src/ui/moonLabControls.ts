import { stampFromJd } from '../science/time.js';
import { CELESTIAL_EVENTS, type CelestialEvent } from '../data/events.js';
import type { MoonSunGeometry } from '../science/lunar.js';
import type { MoonLabLayer } from '../render/lunarLab.js';

export interface MoonLabHandlers {
  onOpen(): void;
  onClose(): void;
  onPhase(targetElongationDeg: number): void;
  onEvent(event: CelestialEvent): void;
  onView(view: 'space' | 'earth'): void;
  onSpeed(daysPerSec: number): void;
  onLayer(layer: MoonLabLayer, on: boolean): void;
}

export interface MoonLabControls {
  open(): void;
  close(): void;
  isOpen(): boolean;
  setView(view: 'space' | 'earth'): void;
  setSpeed(daysPerSec: number): void;
  update(reading: MoonSunGeometry, jd: number): void;
}

const PHASES = [
  { elongation: 0, name: '新月' },
  { elongation: 45, name: '娥眉月' },
  { elongation: 90, name: '上弦月' },
  { elongation: 135, name: '盈凸月' },
  { elongation: 180, name: '满月' },
  { elongation: 225, name: '亏凸月' },
  { elongation: 270, name: '下弦月' },
  { elongation: 315, name: '残月' },
];

export function createMoonLabControls(handlers: MoonLabHandlers): MoonLabControls {
  const root = document.getElementById('moon-lab')!;
  const button = document.getElementById('moon-lab-btn') as HTMLButtonElement | null;
  const closeButton = document.getElementById('moon-lab-close') as HTMLButtonElement;
  const dateEl = document.getElementById('moon-lab-date')!;
  const phaseEl = document.getElementById('moon-lab-phase')!;
  const illuminationEl = document.getElementById('moon-lab-illumination')!;
  const elongationEl = document.getElementById('moon-lab-elongation')!;
  const distanceEl = document.getElementById('moon-lab-distance')!;
  const latitudeEl = document.getElementById('moon-lab-latitude')!;
  const eclipseEl = document.getElementById('moon-lab-eclipse')!;
  const tideEl = document.getElementById('moon-lab-tide');
  const eventsWrap = document.getElementById('moon-events');
  let open = false;

  if (eventsWrap) {
    eventsWrap.replaceChildren();
    for (const ev of CELESTIAL_EVENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.moonEvent = ev.id;
      btn.textContent = ev.title;
      btn.title = `${ev.region}：${ev.note}`;
      btn.addEventListener('click', () => handlers.onEvent(ev));
      eventsWrap.append(btn);
    }
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    root.hidden = !next;
    button?.setAttribute('aria-pressed', String(next));
    if (next) handlers.onOpen();
    else handlers.onClose();
  }

  button?.addEventListener('click', () => setOpen(!open));
  closeButton.addEventListener('click', () => setOpen(false));

  for (const phaseButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-phase]')) {
    phaseButton.addEventListener('click', () => handlers.onPhase(Number(phaseButton.dataset.moonPhase)));
  }
  for (const viewButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-view]')) {
    viewButton.addEventListener('click', () => handlers.onView(viewButton.dataset.moonView as 'space' | 'earth'));
  }
  for (const speedButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-speed]')) {
    speedButton.addEventListener('click', () => handlers.onSpeed(Number(speedButton.dataset.moonSpeed)));
  }
  for (const layerButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-layer]')) {
    layerButton.addEventListener('click', () => {
      const on = !layerButton.classList.contains('is-on');
      layerButton.classList.toggle('is-on', on);
      layerButton.setAttribute('aria-pressed', String(on));
      handlers.onLayer(layerButton.dataset.moonLayer as MoonLabLayer, on);
    });
  }

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    setView(view) {
      for (const viewButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-view]')) {
        const active = viewButton.dataset.moonView === view;
        viewButton.classList.toggle('is-on', active);
        viewButton.setAttribute('aria-pressed', String(active));
      }
    },
    setSpeed(daysPerSec) {
      for (const speedButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-speed]')) {
        const active = Math.abs(Number(speedButton.dataset.moonSpeed) - daysPerSec) < 0.0001;
        speedButton.classList.toggle('is-on', active);
        speedButton.setAttribute('aria-pressed', String(active));
      }
    },
    update(reading, jd) {
      dateEl.textContent = stampFromJd(jd).iso;
      phaseEl.textContent = reading.phaseName;
      illuminationEl.textContent = `${(reading.illuminationFraction * 100).toFixed(1)}%`;
      elongationEl.textContent = `${reading.elongationDeg >= 0 ? '+' : ''}${reading.elongationDeg.toFixed(1)}°`;
      distanceEl.textContent = `${Math.round(reading.position.distanceKm).toLocaleString('zh-CN')} km`;
      latitudeEl.textContent = `${reading.position.latitudeDeg >= 0 ? '+' : ''}${reading.position.latitudeDeg.toFixed(2)}°`;
      eclipseEl.textContent = reading.eclipse;
      eclipseEl.classList.toggle('is-event', reading.eclipse !== '无食几何');
      if (tideEl) {
        const twoDelta = (reading.elongationDeg * 2 * Math.PI) / 180;
        const tidalFactor = Math.sqrt(1 + 0.46 * 0.46 + 2 * 0.46 * Math.cos(twoDelta));
        const label = tidalFactor >= 1.28 ? '大潮（朔望叠加）' : tidalFactor <= 0.78 ? '小潮（弦月抵消）' : '过渡平潮';
        tideEl.textContent = `${label} · ${tidalFactor.toFixed(2)}×`;
      }
      const nearest = PHASES.reduce((best, item) => {
        const distance = Math.abs(((reading.elongationDeg - item.elongation + 540) % 360) - 180);
        return distance < best.distance ? { name: item.name, distance } : best;
      }, { name: PHASES[0]!.name, distance: Infinity });
      for (const phaseButton of document.querySelectorAll<HTMLButtonElement>('[data-moon-phase]')) {
        const active = phaseButton.textContent === nearest.name;
        phaseButton.classList.toggle('is-on', active);
        phaseButton.setAttribute('aria-pressed', String(active));
      }
    },
  };
}
