import {
  COSMIC_STOPS,
  formatLightTime,
  hubbleRecession,
  type CosmicStop,
} from '../science/cosmic.js';

export interface CosmicLabHandlers {
  onOpen(): void;
  onClose(): void;
  onSelectStop(index: number): void;
  onToggleExpansion(on: boolean): void;
}

export interface CosmicLabControls {
  open(): void;
  close(): void;
  isOpen(): boolean;
  syncStop(stop: CosmicStop): void;
}

export function createCosmicLabControls(handlers: CosmicLabHandlers): CosmicLabControls {
  const root = document.getElementById('cosmic-lab')!;
  const closeBtn = document.getElementById('cosmic-lab-close') as HTMLButtonElement;
  const stopsWrap = document.getElementById('cosmic-stops')!;
  const scaleRange = document.getElementById('cosmic-scale-range') as HTMLInputElement;
  const titleEl = document.getElementById('cosmic-stop-title')!;
  const spanEl = document.getElementById('cosmic-span')!;
  const lightEl = document.getElementById('cosmic-light-time')!;
  const breakEl = document.getElementById('cosmic-breakpoint')!;
  const boundEl = document.getElementById('cosmic-bound')!;
  const summaryEl = document.getElementById('cosmic-summary')!;
  const modelNoteEl = document.getElementById('cosmic-model-note')!;
  const expandBtn = document.getElementById('cosmic-expand-btn') as HTMLButtonElement;
  const hubbleRange = document.getElementById('cosmic-hubble-range') as HTMLInputElement;
  const hubbleDistEl = document.getElementById('cosmic-hubble-dist')!;
  const hubbleVelEl = document.getElementById('cosmic-hubble-vel')!;
  const hubbleZEl = document.getElementById('cosmic-hubble-z')!;
  const hubbleNoteEl = document.getElementById('cosmic-hubble-note')!;

  let open = false;
  let currentStop: CosmicStop = COSMIC_STOPS[3]!;
  let expansionOn = false;

  stopsWrap.replaceChildren();
  for (const stop of COSMIC_STOPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.cosmicStop = String(stop.index);
    btn.textContent = stop.name;
    btn.addEventListener('click', () => handlers.onSelectStop(stop.index));
    stopsWrap.append(btn);
  }

  function updateHubbleReadout() {
    const distMly = Number(hubbleRange.value);
    const est = hubbleRecession(distMly, currentStop.gravitationallyBound);
    hubbleDistEl.textContent = `${distMly.toLocaleString('zh-CN')} 百万光年`;
    hubbleVelEl.textContent = est.gravitationallyBound
      ? '0 km/s（引力束缚）'
      : `${Math.round(est.velocityKmS).toLocaleString('zh-CN')} km/s`;
    hubbleZEl.textContent = est.gravitationallyBound ? '不适用' : `z ≈ ${est.redshiftApprox.toFixed(3)}`;
    hubbleNoteEl.textContent = est.note;
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    root.hidden = !next;
    if (next) handlers.onOpen();
    else handlers.onClose();
  }

  closeBtn.addEventListener('click', () => setOpen(false));
  scaleRange.addEventListener('input', () => {
    handlers.onSelectStop(Number(scaleRange.value));
  });
  expandBtn.addEventListener('click', () => {
    expansionOn = !expansionOn;
    expandBtn.setAttribute('aria-pressed', String(expansionOn));
    expandBtn.classList.toggle('is-on', expansionOn);
    expandBtn.textContent = expansionOn ? '宇宙膨胀示意：开' : '宇宙膨胀示意：关';
    handlers.onToggleExpansion(expansionOn);
  });
  hubbleRange.addEventListener('input', updateHubbleReadout);

  function syncStop(stop: CosmicStop) {
    currentStop = stop;
    scaleRange.value = String(stop.index);
    titleEl.textContent = `${stop.name} · ${stop.en}`;
    spanEl.textContent = stop.spanLabel;
    lightEl.textContent = formatLightTime(stop.spanLy);
    breakEl.textContent = stop.scaleBreakpoint;
    boundEl.textContent = stop.gravitationallyBound ? '引力束缚（内部不膨胀）' : '宇宙学大尺度（哈勃流）';
    summaryEl.textContent = stop.summary;
    modelNoteEl.textContent = stop.modelNote;

    for (const btn of stopsWrap.querySelectorAll<HTMLButtonElement>('[data-cosmic-stop]')) {
      const active = Number(btn.dataset.cosmicStop) === stop.index;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    expandBtn.disabled = stop.id !== 'observable-universe';
    if (stop.id !== 'observable-universe' && expansionOn) {
      expansionOn = false;
      expandBtn.setAttribute('aria-pressed', 'false');
      expandBtn.classList.remove('is-on');
      expandBtn.textContent = '宇宙膨胀示意：关';
      handlers.onToggleExpansion(false);
    }
    updateHubbleReadout();
  }

  syncStop(currentStop);

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    syncStop,
  };
}
