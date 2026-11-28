/**
 * 开场编排：每一行必须对应真实工作，进度来自实际完成量，不得播假动画。
 * 因此这里没有「INTERFACE AUDIO」阶段——音效资源还不存在，等 P0-② 接入时再加。
 */

import { nextFrame } from '../util/frame.js';

export interface BootStep {
  key: string;
  label: string;
}

export interface Boot {
  run<T>(key: string, work: () => Promise<T> | T): Promise<T>;
  setProgress(key: string, frac: number): void;
  fadeOut(): void;
  dispose(): void;
}

export function createBoot(root: HTMLElement, steps: BootStep[]): Boot {
  root.hidden = false;
  const list = root.querySelector<HTMLUListElement>('#boot-steps')!;
  const fill = root.querySelector<HTMLElement>('#boot-fill')!;
  list.innerHTML = '';

  const rows = new Map<string, { li: HTMLLIElement; num: HTMLElement; desc: HTMLElement; state: HTMLElement; started: number; frac: number }>();
  for (const step of steps) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="n"></span><span class="d"></span><span class="s">待办</span>`;
    li.querySelector('.n')!.textContent = step.key;
    li.querySelector('.d')!.textContent = step.label;
    list.appendChild(li);
    rows.set(step.key, {
      li,
      num: li.querySelector('.n')!,
      desc: li.querySelector('.d')!,
      state: li.querySelector('.s')!,
      started: 0,
      frac: 0,
    });
  }

  const total = steps.length;
  const refresh = () => {
    let done = 0;
    for (const r of rows.values()) if (r.li.classList.contains('is-done')) done += 1;
    const partial = done / total;
    fill.style.width = `${Math.min(100, partial * 100)}%`;
  };

  
  return {
    async run(key, work) {
      const row = rows.get(key);
      if (!row) throw new Error(`未登记的开场阶段: ${key}`);
      row.li.classList.add('is-run');
      row.state.textContent = '进行中';
      row.started = performance.now();
      await nextFrame();
      const result = await work();
      row.frac = 1;
      row.li.classList.remove('is-run');
      row.li.classList.add('is-done');
      const ms = performance.now() - row.started;
      row.state.textContent = ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
      refresh();
      await nextFrame();
      return result;
    },
    setProgress(key, frac) {
      const row = rows.get(key);
      if (!row) return;
      row.state.textContent = `${Math.round(Math.min(1, frac) * 100)}%`;
    },
    fadeOut() {
      root.classList.add('is-done');
      window.setTimeout(() => {
        root.hidden = true;
      }, 520);
    },
    dispose() {
      list.innerHTML = '';
    },
  };
}
