/**
 * 讲解播放器：逐句本地音频 + 居中字幕 + 画面高亮。
 *
 * 时序全部由 WebAudio 的采样时钟驱动（构建期快照已给出每句 startS/durationS），
 * 不用 rAF 猜进度，也不在隐藏标签页里靠计时器累计误差。
 * 高亮指令只通过 NarrationStage 接口下发，本层不接触 three 与天体数据。
 */

import { BODIES, SOURCES } from '../data/bodies.js';
import type { SolarLayers } from '../render/solar.js';
import type { ViewKey } from '../render/scale.js';
import { appAssetUrl } from './router.js';

export interface NarrationHighlight {
  kind: 'view' | 'focus' | 'follow' | 'layer' | 'epoch' | 'speed' | 'play' | 'hint';
  target?: string;
  name?: string;
  on?: boolean;
  jd?: number;
  daysPerSec?: number;
}

export interface NarrationLine {
  i: number;
  file: string;
  text: string;
  emphasis: string | null;
  highlights: NarrationHighlight[];
  startS: number;
  durationS: number;
  endS: number;
  md5: string;
}

export interface NarrationFact {
  key: string;
  displayValue: string;
  src: string;
  method: string;
  note?: string;
}

export interface NarrationBundle {
  schemaVersion: number;
  id: string;
  unitId: string;
  title: string;
  language: string;
  voice: string;
  engine: string;
  voiceSource?: {
    repo?: string;
    modelMd5?: string;
    datasetLicense?: string;
    baseVoice?: string;
    baseLicense?: string;
    verifiedAt?: string;
  };
  sampleRate: number;
  gapS: number;
  totalDurationS: number;
  facts: NarrationFact[];
  lines: NarrationLine[];
}

/** 宿主页面提供的能力：解说只能通过这些动作改变画面 */
export interface NarrationStage {
  setView(view: ViewKey): void;
  focus(id: string | null): void;
  setFollow(on: boolean): void;
  setLayer(key: keyof SolarLayers, on: boolean): void;
  setEpoch(jd: number): void;
  setSpeed(daysPerSec: number): void;
  setPlaying(on: boolean): void;
  hint(target: string): void;
}

export type NarrationState = 'idle' | 'loading' | 'playing' | 'paused' | 'ended';

/** 结束原因记录：验收脚本据此判断「自然播完」还是「被交还控制权」，不用于界面展示 */
export const narrationLog: { at: number; reason: string }[] = [];

export interface Narration {
  state(): NarrationState;
  elapsed(): number;
  /** 该天体是否有已构建的讲解单元 */
  has(bodyId: string): boolean;
  /** probe() 之后：真的有音频的单元及其快照标题/时长（检索面板只列这些） */
  units(): { key: string; bodyId: string; title: string; durationS: number }[];
  /**
   * 开场探测：只有音频快照真的取到，才认为该单元可用。
   * 「听这个」按钮不能凭代码里的一条映射就亮出来。
   */
  probe(): Promise<string[]>;
  start(bodyId: string): Promise<void>;
  pause(): void;
  resume(): void;
  stop(reason?: string): void;
  dispose(): void;
}

/** 讲解 ID / bodyId → 构建快照路径；文件由 scripts/build-narration.mjs 生成 */
const UNITS: Record<string, string> = {
  earth: appAssetUrl('/assets/narration/earth-seasons/earth-seasons.build.json'),
  'narr.earth-seasons': appAssetUrl('/assets/narration/earth-seasons/earth-seasons.build.json'),
  pluto: appAssetUrl('/assets/narration/pluto-dwarf/pluto-dwarf.build.json'),
  'narr.pluto-dwarf': appAssetUrl('/assets/narration/pluto-dwarf/pluto-dwarf.build.json'),
  moon: appAssetUrl('/assets/narration/moon-eclipses/moon-eclipses.build.json'),
  'narr.moon-eclipses': appAssetUrl('/assets/narration/moon-eclipses/moon-eclipses.build.json'),
  'narr.satellite-orbits': appAssetUrl('/assets/narration/satellite-orbits/satellite-orbits.build.json'),
  sun: appAssetUrl('/assets/narration/cosmic-scales/cosmic-scales.build.json'),
  'narr.cosmic-scales': appAssetUrl('/assets/narration/cosmic-scales/cosmic-scales.build.json'),
};

const PROBE_ENTRIES: ReadonlyArray<{ key: string; bodyId: string; path: string }> = [
  { key: 'narr.earth-seasons', bodyId: 'earth', path: appAssetUrl('/assets/narration/earth-seasons/earth-seasons.build.json') },
  { key: 'narr.pluto-dwarf', bodyId: 'pluto', path: appAssetUrl('/assets/narration/pluto-dwarf/pluto-dwarf.build.json') },
  { key: 'narr.moon-eclipses', bodyId: 'moon', path: appAssetUrl('/assets/narration/moon-eclipses/moon-eclipses.build.json') },
  { key: 'narr.satellite-orbits', bodyId: 'earth', path: appAssetUrl('/assets/narration/satellite-orbits/satellite-orbits.build.json') },
  { key: 'narr.cosmic-scales', bodyId: 'sun', path: appAssetUrl('/assets/narration/cosmic-scales/cosmic-scales.build.json') },
];

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function createNarration(stage: NarrationStage): Narration {
  const root = document.getElementById('narration')!;
  const titleEl = document.getElementById('narr-title')!;
  const voiceEl = document.getElementById('narr-voice')!;
  const timeEl = document.getElementById('narr-time')!;
  const captionEl = document.getElementById('narr-caption')!;
  const pauseBtn = document.getElementById('narr-pause') as HTMLButtonElement;
  const stopBtn = document.getElementById('narr-stop') as HTMLButtonElement;
  const sourcesBtn = document.getElementById('narr-sources') as HTMLButtonElement;
  const sourcesList = document.getElementById('narr-sources-list')!;

  let ctx: AudioContext | null = null;
  let bundle: NarrationBundle | null = null;
  /** 缓存键：只有同一条讲解才复用，否则第二个单元会播成第一个的内容 */
  let bundlePath: string | null = null;
  let buffers: (AudioBuffer | null)[] = [];
  let sources: AudioBufferSourceNode[] = [];
  let current: NarrationState = 'idle';
  /** 起播时的 ctx.currentTime，用于把「已播秒数」换算成调度时间 */
  let originAt = 0;
  let pausedAt = 0;
  let lineCursor = -1;
  let tick = 0;
  const available = new Set<string>();
  /** 探测时读到的快照原文，起播时不再抓第二次（静态文件，几 KB，抓两遍纯属浪费） */
  const specCache = new Map<string, NarrationBundle>();
  /** 讲解 key → 快照里的真实标题与时长，检索面板念的就是讲解自己报的名字 */
  const unitTitles = new Map<string, { key: string; bodyId: string; title: string; durationS: number }>();

  function ensureCtx(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    return ctx;
  }

  async function load(bodyId: string): Promise<NarrationBundle | null> {
    const path = UNITS[bodyId];
    if (!path) return null;
    if (bundle && bundlePath === path) return bundle;
    let data = specCache.get(path);
    if (!data) {
      const res = await fetch(path);
      if (!res.ok) throw new Error(`讲解快照读取失败：${path} (${res.status})`);
      data = (await res.json()) as NarrationBundle;
      specCache.set(path, data);
    }
    const dir = path.slice(0, path.lastIndexOf('/') + 1);
    buffers = new Array(data.lines.length).fill(null);
    await Promise.all(data.lines.map(async (line, idx) => {
      const audio = await fetch(dir + line.file);
      if (!audio.ok) throw new Error(`旁白音频读取失败：${line.file} (${audio.status})`);
      const c = ensureCtx();
      if (!c) throw new Error('当前浏览器不支持 WebAudio，无法播放讲解');
      buffers[idx] = await c.decodeAudioData(await audio.arrayBuffer());
    }));
    bundle = data;
    bundlePath = path;
    return data;
  }

  function applyHighlights(line: NarrationLine) {
    for (const h of line.highlights) {
      switch (h.kind) {
        case 'view':
          if (h.target) stage.setView(h.target as ViewKey);
          break;
        case 'focus':
          stage.focus(h.target ?? null);
          break;
        case 'follow':
          stage.setFollow(Boolean(h.on));
          break;
        case 'layer':
          if (h.name) stage.setLayer(h.name as keyof SolarLayers, Boolean(h.on));
          break;
        case 'epoch':
          if (typeof h.jd === 'number') stage.setEpoch(h.jd);
          break;
        case 'speed':
          if (typeof h.daysPerSec === 'number') stage.setSpeed(h.daysPerSec);
          break;
        case 'play':
          stage.setPlaying(Boolean(h.on));
          break;
        case 'hint':
          if (h.target) stage.hint(h.target);
          break;
      }
    }
  }

  /**
   * 落后时逐句补齐：隐藏标签页会把刷新节流到分钟级，若只应用「当前这一句」，
   * 中间被跳过的指令（收尾的停止推进、速度复位、提示）就永远不会生效。
   */
  function showLine(idx: number) {
    if (!bundle) return;
    const line = bundle.lines[idx];
    if (!line) return;
    for (let k = Math.max(lineCursor + 1, 0); k <= idx; k++) {
      const pending = bundle.lines[k];
      if (!pending) continue;
      if (k === idx) {
        captionEl.textContent = pending.text;
        captionEl.classList.toggle('is-doubt', pending.emphasis === 'misconception');
      }
      applyHighlights(pending);
    }
    if (idx < lineCursor) {
      captionEl.textContent = line.text;
      captionEl.classList.toggle('is-doubt', line.emphasis === 'misconception');
    }
    lineCursor = idx;
  }

  function clearSources() {
    for (const s of sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* 已结束的 source 重复 stop 会抛错，忽略 */
      }
      s.disconnect();
    }
    sources = [];
  }

  /** 从 fromS 起把剩余句子一次性排到 WebAudio 时钟上 */
  function schedule(fromS: number) {
    const ac = ctx;
    if (!bundle || !ac) return;
    const end = bundle.totalDurationS;
    bundle.lines.forEach((line, idx) => {
      if (line.endS <= fromS) return;
      const buf = buffers[idx];
      if (!buf) return;
      const src = ac.createBufferSource();
      src.buffer = buf;
      const lead = Math.max(0, line.startS - fromS);
      const offset = Math.max(0, fromS - line.startS);
      src.start(ac.currentTime + lead, offset);
      if (idx === bundle!.lines.length - 1) {
        src.onended = () => {
          if (current === 'playing' && elapsed() >= end - 0.08) finish('audio-ended');
        };
      }
      sources.push(src);
    });
  }

  function elapsed(): number {
    if (!ctx) return 0;
    return current === 'paused' ? pausedAt : ctx.currentTime - originAt;
  }

  function paint() {
    if (!bundle) return;
    const t = elapsed();
    timeEl.textContent = `${fmtTime(t)} / ${fmtTime(bundle.totalDurationS)}`;
    const idx = bundle.lines.findIndex((l) => t < l.endS);
    const target = idx === -1 ? bundle.lines.length - 1 : idx;
    if (target !== lineCursor) showLine(target);
  }

  function startTick() {
    window.clearInterval(tick);
    tick = window.setInterval(paint, 90);
  }

  function finish(reason: string) {
    // 收尾必须补齐最后一句：定时器被节流时 paint 可能来不及跑完，
    // 否则「停止推进 / 速度复位 / 提示拖时间轴」这三条指令会整段丢失。
    if (bundle) showLine(bundle.lines.length - 1);
    narrationLog.push({ at: Number(elapsed().toFixed(2)), reason });
    clearSources();
    window.clearInterval(tick);
    tick = 0;
    current = 'ended';
    captionEl.textContent = '';
    root.hidden = true;
  }

  pauseBtn.addEventListener('click', () => {
    if (current === 'playing') {
      pausedAt = elapsed();
      clearSources();
      window.clearInterval(tick);
      tick = 0;
      current = 'paused';
      pauseBtn.textContent = '继续';
    } else if (current === 'paused' && ctx) {
      void ctx.resume().then(() => {
        originAt = ctx!.currentTime - pausedAt;
        schedule(pausedAt);
        current = 'playing';
        pauseBtn.textContent = '暂停';
        startTick();
      });
    }
  });

  stopBtn.addEventListener('click', () => finish('user-stop-button'));

  sourcesBtn.addEventListener('click', () => {
    const open = sourcesList.hidden;
    sourcesList.hidden = !open;
    sourcesBtn.setAttribute('aria-pressed', String(open));
  });

  function renderFacts(b: NarrationBundle) {
    sourcesList.textContent = '';
    for (const f of b.facts ?? []) {
      const li = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = f.displayValue;
      const key = document.createElement('span');
      key.className = 'fact-key';
      key.textContent = f.key;
      const src = document.createElement('em');
      const source = SOURCES[f.src];
      src.textContent = `${source ? `${source.publisher}｜${source.title}` : f.src} · ${f.method === 'computed' ? '本引擎实算' : '引用发布值'}`;
      li.append(name, key, src);
      if (f.note) {
        const note = document.createElement('span');
        note.className = 'fact-note';
        note.textContent = f.note;
        li.append(note);
      }
      sourcesList.append(li);
    }
    const vs = b.voiceSource;
    if (vs) {
      const li = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = b.voice;
      const src = document.createElement('em');
      src.textContent = `音色数据集 ${vs.datasetLicense ?? '未核验'} · 基座 ${vs.baseVoice ?? '—'} ${vs.baseLicense ?? ''}`;
      const note = document.createElement('span');
      note.className = 'fact-note';
      note.textContent = `构建期本机合成，运行时不请求任何模型服务；md5 ${vs.modelMd5 ?? '—'}`;
      li.append(name, src, note);
      sourcesList.append(li);
    }
  }

  return {
    state: () => current,
    elapsed,
    has(bodyId) {
      return available.has(bodyId);
    },
    /** 讲解标题与时长，取自快照原文；probe() 之前为空 */
    units(): { key: string; bodyId: string; title: string; durationS: number }[] {
      return [...unitTitles.values()];
    },
    async probe() {
      await Promise.all(
        PROBE_ENTRIES.map(async ({ key, bodyId, path }) => {
          if (!BODIES.some((b) => b.id === bodyId)) return;
          try {
            const res = await fetch(path);
            if (!res.ok) return;
            const data = (await res.json()) as NarrationBundle;
            specCache.set(path, data);
            unitTitles.set(key, { key, bodyId, title: data.title, durationS: data.totalDurationS });
            available.add(key);
            available.add(bodyId);
          } catch {
            /* 未构建音频：按钮与检索条目都不出现即可，不需要打扰控制台 */
          }
        }),
      );
      return [...available];
    },
    async start(bodyId) {
      // 先静默上一条：走 finish() 会把上一条的收尾指令再下发一次，
      // 切换单元时那些「停止推进 / 速度复位」属于错误画面指令。
      window.clearInterval(tick);
      tick = 0;
      clearSources();
      current = 'loading';
      const b = await load(bodyId);
      if (!b) throw new Error(`${bodyId} 暂无讲解单元`);
      const c = ensureCtx();
      if (!c) throw new Error('当前浏览器不支持 WebAudio，无法播放讲解');
      if (c.state === 'suspended') await c.resume();
      clearSources();
      narrationLog.length = 0;
      bundle = b;
      renderFacts(b);
      root.hidden = false;
      titleEl.textContent = b.title;
      voiceEl.textContent = `${b.voice} · ${b.engine}`;
      captionEl.textContent = '';
      lineCursor = -1;
      pausedAt = 0;
      originAt = c.currentTime;
      current = 'playing';
      pauseBtn.textContent = '暂停';
      schedule(0);
      startTick();
      paint();
    },
    pause() {
      if (current === 'playing') pauseBtn.click();
    },
    resume() {
      if (current === 'paused') pauseBtn.click();
    },
    stop(reason = 'host-stop') {
      if (current === 'playing' || current === 'paused') finish(reason);
    },
    dispose() {
      clearSources();
      window.clearInterval(tick);
      void ctx?.close();
      ctx = null;
      bundle = null;
      bundlePath = null;
    },
  };
}
