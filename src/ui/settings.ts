import type { FontScaleId, ThemeId } from '../data/localStore.js';

export interface SettingsHandlers {
  onTheme(theme: ThemeId): void;
  onFontScale(scale: FontScaleId): void;
  onQuality(quality: 'low' | 'high'): void;
  onAmbience(on: boolean): void;
  onSound(on: boolean): void;
  onPerf(on: boolean): void;
  onSnapshot(): void;
  onTour(): void;
}

export interface SettingsState {
  theme: ThemeId;
  fontScale: FontScaleId;
  quality: 'low' | 'high';
  ambience: boolean;
  sound: boolean;
  perf?: boolean;
}

export interface SettingsPanel {
  open(): void;
  close(): void;
  isOpen(): boolean;
  sync(state: SettingsState): void;
  setSnapshotStatus(msg: string): void;
}

export function applyAppearance(theme: ThemeId, fontScale: FontScaleId): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.font = fontScale;
}

export function createSettingsPanel(handlers: SettingsHandlers): SettingsPanel {
  const trigger = document.getElementById('settings-btn') as HTMLButtonElement;
  const panel = document.getElementById('settings-popover')!;
  const closeBtn = document.getElementById('settings-close') as HTMLButtonElement;
  const qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement;
  const ambienceBtn = document.getElementById('ambience-btn') as HTMLButtonElement;
  const soundBtn = document.getElementById('sound-btn') as HTMLButtonElement;
  const perfBtn = document.getElementById('perf-btn') as HTMLButtonElement | null;
  const snapBtn = document.getElementById('snapshot-btn') as HTMLButtonElement;
  const tourBtn = document.getElementById('tour-start-btn') as HTMLButtonElement | null;
  const snapStatus = document.getElementById('snapshot-status')!;

  let open = false;
  let current: SettingsState = {
    theme: 'void',
    fontScale: 'md',
    quality: 'high',
    ambience: false,
    sound: false,
  };

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    panel.hidden = !next;
    trigger.setAttribute('aria-expanded', String(next));
    if (next) snapStatus.textContent = '';
  }

  trigger.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpen(!open);
  });
  closeBtn.addEventListener('click', () => setOpen(false));

  document.addEventListener('click', (ev) => {
    if (!open) return;
    const t = ev.target as Node;
    if (!panel.contains(t) && !trigger.contains(t)) setOpen(false);
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && open) setOpen(false);
  });

  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-theme-opt]')) {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.themeOpt as ThemeId;
      handlers.onTheme(theme);
    });
  }
  for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-font-opt]')) {
    btn.addEventListener('click', () => {
      const scale = btn.dataset.fontOpt as FontScaleId;
      handlers.onFontScale(scale);
    });
  }

  qualityBtn.addEventListener('click', () => {
    handlers.onQuality(current.quality === 'high' ? 'low' : 'high');
  });
  ambienceBtn.addEventListener('click', () => {
    handlers.onAmbience(!current.ambience);
  });
  soundBtn.addEventListener('click', () => {
    handlers.onSound(!current.sound);
  });
  perfBtn?.addEventListener('click', () => {
    handlers.onPerf(!current.perf);
  });
  snapBtn.addEventListener('click', () => {
    handlers.onSnapshot();
  });
  tourBtn?.addEventListener('click', () => {
    setOpen(false);
    handlers.onTour();
  });

  function sync(state: SettingsState) {
    current = { ...state };
    applyAppearance(state.theme, state.fontScale);
    for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-theme-opt]')) {
      const active = btn.dataset.themeOpt === state.theme;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of panel.querySelectorAll<HTMLButtonElement>('[data-font-opt]')) {
      const active = btn.dataset.fontOpt === state.fontScale;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    qualityBtn.setAttribute('aria-pressed', String(state.quality === 'high'));
    qualityBtn.textContent = state.quality === 'high' ? '画质：高' : '画质：低';
    ambienceBtn.setAttribute('aria-pressed', String(state.ambience));
    ambienceBtn.textContent = state.ambience ? '氛围音：开' : '氛围音：关';
    soundBtn.setAttribute('aria-pressed', String(state.sound));
    soundBtn.textContent = state.sound ? '音效：开' : '音效：关';
    if (perfBtn) {
      perfBtn.setAttribute('aria-pressed', String(Boolean(state.perf)));
      perfBtn.textContent = state.perf ? '性能监视：开' : '性能监视：关';
    }
  }

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    sync,
    setSnapshotStatus(msg: string) {
      snapStatus.textContent = msg;
    },
  };
}
