export interface Ambience {
  readonly enabled: boolean;
  setEnabled(on: boolean): void;
  dispose(): void;
}

const STORAGE_KEY = 'atlas.ambience';

export function createAmbience(): Ambience {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let active = false;
  let enabled = (() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  })();

  function build() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const droneBus = ctx.createGain();
    droneBus.gain.value = 0.16;
    droneBus.connect(master);

    for (const [frequency, detune, gainValue] of [[55, -4, 0.5], [82.41, 3, 0.26], [110, -2, 0.12]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      osc.detune.value = detune;
      gain.gain.value = gainValue;
      osc.connect(gain).connect(droneBus);
      osc.start();
    }

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.055;
    lfoGain.gain.value = 0.045;
    lfo.connect(lfoGain).connect(droneBus.gain);
    lfo.start();

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const channel = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < channel.length; i++) {
      last = (last + (Math.random() * 2 - 1) * 0.02) / 1.02;
      channel[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.09;
    noise.connect(filter).connect(noiseGain).connect(master);
    noise.start();
    return ctx;
  }

  async function start() {
    const audio = build();
    if (!audio || !master || active) return;
    await audio.resume();
    active = true;
    const now = audio.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0.24, now + 1.8);
  }

  function stop() {
    if (!ctx || !master || !active) return;
    active = false;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + 0.7);
  }

  const unlock = () => {
    if (enabled) void start();
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = on;
      try {
        window.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
      } catch {
        /* 隐私模式下写不了 localStorage：本次会话内仍然生效 */
      }
      if (on) void start();
      else stop();
    },
    dispose() {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      stop();
      void ctx?.close();
      ctx = null;
      master = null;
    },
  };
}
