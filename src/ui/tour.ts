/**
 * 电影级自动巡航模式（Cinematic Tour / 沉浸大屏展示）。
 * 一键隐藏常规控制面板，在 5 个代表性宇宙与地球机位间自动平滑切换。
 */

export interface TourStop {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  enter(): void;
}

export interface CinematicTour {
  start(): void;
  stop(): void;
  next(): void;
  isActive(): boolean;
}

export function createCinematicTour(
  stops: readonly TourStop[],
  onExit: () => void,
  intervalMs = 11000,
): CinematicTour {
  const bar = document.getElementById('tour-bar')!;
  const kickerEl = document.getElementById('tour-kicker')!;
  const titleEl = document.getElementById('tour-title')!;
  const subEl = document.getElementById('tour-sub')!;
  const nextBtn = document.getElementById('tour-next') as HTMLButtonElement;
  const exitBtn = document.getElementById('tour-exit') as HTMLButtonElement;

  let active = false;
  let index = 0;
  let timer = 0;

  function showStop(i: number) {
    index = ((i % stops.length) + stops.length) % stops.length;
    const stop = stops[index]!;
    kickerEl.textContent = `CINEMATIC TOUR · ${index + 1} / ${stops.length} · ${stop.kicker}`;
    titleEl.textContent = stop.title;
    subEl.textContent = stop.subtitle;
    stop.enter();
  }

  function schedule() {
    window.clearInterval(timer);
    timer = window.setInterval(() => {
      if (active) showStop(index + 1);
    }, intervalMs);
  }

  function start() {
    if (active || stops.length === 0) return;
    active = true;
    document.body.classList.add('tour-mode');
    bar.hidden = false;
    showStop(0);
    schedule();
  }

  function stop() {
    if (!active) return;
    active = false;
    window.clearInterval(timer);
    timer = 0;
    document.body.classList.remove('tour-mode');
    bar.hidden = true;
    onExit();
  }

  nextBtn.addEventListener('click', () => {
    if (!active) return;
    showStop(index + 1);
    schedule();
  });
  exitBtn.addEventListener('click', stop);
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && active) {
      ev.preventDefault();
      stop();
    }
  });

  return {
    start,
    stop,
    next: () => {
      if (active) {
        showStop(index + 1);
        schedule();
      }
    },
    isActive: () => active,
  };
}
