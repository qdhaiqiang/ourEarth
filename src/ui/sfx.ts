/**
 * 界面音效：用 WebAudio 现场合成，零音频素材、零许可风险、零首屏体积。
 * 默认关闭（不得自动起播），首次用户手势时才创建 AudioContext；
 * 讲解音频走构建期静态文件，与本层音量互相独立（11 章 §5.4）。
 */

export type SfxName = 'click' | 'toggle' | 'focus' | 'view';

export interface Sfx {
  readonly enabled: boolean;
  play(name: SfxName): void;
  setEnabled(on: boolean): void;
  dispose(): void;
}

const RECIPE: Record<SfxName, { freq: number; to: number; dur: number; type: OscillatorType; gain: number }> = {
  click: { freq: 620, to: 880, dur: 0.07, type: 'triangle', gain: 0.05 },
  toggle: { freq: 420, to: 300, dur: 0.09, type: 'sine', gain: 0.045 },
  focus: { freq: 300, to: 640, dur: 0.16, type: 'sine', gain: 0.06 },
  view: { freq: 180, to: 420, dur: 0.22, type: 'sine', gain: 0.05 },
};

export function createSfx(): Sfx {
  let ctx: AudioContext | null = null;
  let bus: GainNode | null = null;
  // 偏好本地保留，但默认始终为关：刷新不得自动起播（16 章 §6.3）
  let enabled = (() => {
    try {
      return window.localStorage.getItem('atlas.sound') === '1';
    } catch {
      return false;
    }
  })();

  const ensure = () => {
    if (ctx) return ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    bus = ctx.createGain();
    bus.gain.value = 0.9;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highpass';
    shelf.frequency.value = 120;
    bus.connect(shelf).connect(ctx.destination);
    return ctx;
  };

  return {
    get enabled() {
      return enabled;
    },
    play(name) {
      if (!enabled) return;
      const audio = ensure();
      if (!audio || !bus) return;
      if (audio.state === 'suspended') void audio.resume();
      const r = RECIPE[name];
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = r.type;
      osc.frequency.setValueAtTime(r.freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, r.to), now + r.dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(r.gain, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + r.dur);
      osc.connect(g).connect(bus);
      osc.start(now);
      osc.stop(now + r.dur + 0.02);
    },
    setEnabled(on) {
      enabled = on;
      try {
        window.localStorage.setItem('atlas.sound', on ? '1' : '0');
      } catch {
        /* 隐私模式下写不了 localStorage：本次会话内仍然生效 */
      }
      if (on) {
        const audio = ensure();
        if (audio?.state === 'suspended') void audio.resume();
      }
    },
    dispose() {
      void ctx?.close();
      ctx = null;
      bus = null;
    },
  };
}
