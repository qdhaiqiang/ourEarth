/**
 * HUD 与仪器条绑定。所有读数只允许来自真实计算或真实数据；
 * 支持多档倍速/倒放与用户可控画质档位。
 */

import { BODIES } from '../data/bodies.js';
import type { BodyInterior } from '../data/interiors.js';
import type { BrightStar3D } from '../render/starfield.js';
import { BODY_GRAVITY, EARTH_STANDARD_G, evaluateFreeFall } from '../science/gravity.js';
import { stampFromJd } from '../science/time.js';
import type { PickableBody } from '../render/solar.js';
import type { SolarLayers } from '../render/solar.js';
import type { ViewKey } from '../render/scale.js';

const VIEW_LABEL: Record<ViewKey, string> = {
  inner: '内行星',
  full: '全景',
  transneptunian: '海王星外',
  oort: '奥尔特云',
  compare: '大小对比',
};

export interface HudHandlers {
  onTogglePlay(): void;
  onSpeed(daysPerSec: number): void;
  onScrub(jd: number): void;
  onNow(): void;
  onLayer(key: keyof SolarLayers, on: boolean): void;
  onSoundToggle(): void;
  onQualityToggle(): void;
  onView(view: ViewKey): void;
  onFocusFollow(): void;
  onFocusNarrate(): void;
  onFocusCutaway(): void;
  onFocusLightPulse?(): void;
  onFocusSkyStar(hipId: string): void;
  onFocusClose(): void;
}

export interface Hud {
  setDate(jd: number): void;
  setClip(near: number, far: number): void;
  setView(view: ViewKey): void;
  setPlaying(playing: boolean): void;
  setSpeedLabel(text: string): void;
  setSpeedValue(daysPerSec: number): void;
  setSound(on: boolean): void;
  setQuality(quality: 'low' | 'high'): void;
  showFocus(b: PickableBody, jd: number): void;
  showStarFocus(star: BrightStar3D): void;
  hideFocus(): void;
  setFollowOn(on: boolean): void;
  setCutawayState(available: boolean, active: boolean, interior: BodyInterior | null): void;
  /** 选中天体确有讲解单元时才亮出「听这个」 */
  setNarrateAvailable(on: boolean): void;
  /** 讲解指令指向界面元素时，短暂描边而不是弹层遮挡 */
  flashHint(target: string): void;
  syncTimeline(jd: number): void;
}

const JD_MIN = 2415021.5; // 1900-01-01
const JD_MAX = 2469807.5; // 2050-01-01

export function createHud(h: HudHandlers): Hud {
  const roDate = document.getElementById('ro-date')!;
  const roJd = document.getElementById('ro-jd')!;
  const roBodies = document.getElementById('ro-bodies')!;
  const roView = document.getElementById('ro-view')!;
  const roClip = document.getElementById('ro-clip')!;
  const playBtn = document.getElementById('play-btn') as HTMLButtonElement;
  const nowBtn = document.getElementById('now-btn')!;
  const timeline = document.getElementById('timeline') as HTMLInputElement;
  const speedLabel = document.getElementById('speed-label')!;
  const soundBtn = document.getElementById('sound-btn') as HTMLButtonElement | null;
  const qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement | null;
  const focus = document.getElementById('hud-focus')!;
  const focusName = document.getElementById('focus-name')!;
  const focusMeta = document.getElementById('focus-meta')!;
  const followFocus = document.getElementById('focus-follow') as HTMLButtonElement;
  const narrateFocus = document.getElementById('focus-narrate') as HTMLButtonElement;
  const cutawayFocus = document.getElementById('focus-cutaway') as HTMLButtonElement;
  const gravityFocus = document.getElementById('focus-gravity') as HTMLButtonElement | null;
  const gravityBox = document.getElementById('focus-gravity-box');
  const lightPulseFocus = document.getElementById('focus-light-pulse') as HTMLButtonElement | null;
  const lightPulseBox = document.getElementById('focus-light-pulse-box');
  const skyStarFocus = document.getElementById('focus-sky-star') as HTMLButtonElement | null;
  const interiorLegend = document.getElementById('focus-interior')!;
  const closeFocus = document.getElementById('focus-close')!;
  let activeStarHip: string | null = null;
  let activeBodyId: string | null = null;
  let gravityOpen = false;
  let gravityRaf = 0;

  function stopGravityAnim() {
    if (gravityRaf) {
      cancelAnimationFrame(gravityRaf);
      gravityRaf = 0;
    }
  }

  function runGravityDrop(bodyId: string) {
    if (!gravityBox) return;
    stopGravityAnim();
    const spec = BODY_GRAVITY[bodyId];
    if (!spec) return;
    const DROP_H = 100; // 100 米真空自由落体对比
    const earthDrop = evaluateFreeFall(DROP_H, EARTH_STANDARD_G);
    const targetDrop = evaluateFreeFall(DROP_H, spec.gravityMS2);

    gravityBox.hidden = false;
    gravityBox.innerHTML = `
      <div class="grav-head">
        <span>100 m 真空自由落体对比</span>
        <button class="ghost grav-replay" type="button">重新投放</button>
      </div>
      <div class="grav-tubes">
        <div class="grav-col">
          <div class="grav-tube"><i class="grav-ball is-earth"></i></div>
          <b>地球 1.00g</b>
          <small>${earthDrop.fallTimeSec.toFixed(2)} s</small>
        </div>
        <div class="grav-col">
          <div class="grav-tube"><i class="grav-ball is-target"></i></div>
          <b>${spec.zh} ${targetDrop.relativeG.toFixed(2)}g</b>
          <small>${targetDrop.fallTimeSec.toFixed(2)} s</small>
        </div>
      </div>
      <div class="grav-stats">
        <span>表面重力 <b>${spec.gravityMS2.toFixed(2)} m/s²</b></span>
        <span>逃逸速度 <b>${spec.escapeVelocityKmS.toFixed(2)} km/s</b></span>
        <span>60 kg 宇航员等效体重 <b>${targetDrop.apparentKgOf60Kg.toFixed(1)} kg</b></span>
      </div>
    `;

    const earthBall = gravityBox.querySelector<HTMLElement>('.grav-ball.is-earth')!;
    const targetBall = gravityBox.querySelector<HTMLElement>('.grav-ball.is-target')!;
    const replayBtn = gravityBox.querySelector<HTMLButtonElement>('.grav-replay')!;
    replayBtn.addEventListener('click', () => runGravityDrop(bodyId));

    const start = performance.now();
    const maxTime = Math.max(earthDrop.fallTimeSec, targetDrop.fallTimeSec);
    const step = (now: number) => {
      const t = (now - start) / 1000;
      const yEarth = Math.min(1, (0.5 * EARTH_STANDARD_G * t * t) / DROP_H);
      const yTarget = Math.min(1, (0.5 * spec.gravityMS2 * t * t) / DROP_H);
      earthBall.style.top = `${(yEarth * 82).toFixed(1)}%`;
      targetBall.style.top = `${(yTarget * 82).toFixed(1)}%`;
      if (t < maxTime + 0.2 && gravityOpen) {
        gravityRaf = requestAnimationFrame(step);
      } else {
        gravityRaf = 0;
      }
    };
    gravityRaf = requestAnimationFrame(step);
  }

  function closeGravityBox() {
    gravityOpen = false;
    stopGravityAnim();
    if (gravityBox) {
      gravityBox.hidden = true;
      gravityBox.innerHTML = '';
    }
    if (gravityFocus) {
      gravityFocus.classList.remove('is-on');
      gravityFocus.setAttribute('aria-pressed', 'false');
    }
  }
  const viewBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'));
  const layerBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-layer]'));
  const speedBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-dock-speed]'));

  roBodies.textContent = `${BODIES.length} 天体 · ${BODIES.filter((b) => b.standishKey).length} 条实算轨道`;

  playBtn.addEventListener('click', () => h.onTogglePlay());
  nowBtn.addEventListener('click', () => h.onNow());
  timeline.addEventListener('input', () => {
    const t = Number(timeline.value) / 1000;
    h.onScrub(JD_MIN + (JD_MAX - JD_MIN) * t);
  });
  followFocus.addEventListener('click', () => h.onFocusFollow());
  narrateFocus.addEventListener('click', () => h.onFocusNarrate());
  cutawayFocus.addEventListener('click', () => h.onFocusCutaway());
  gravityFocus?.addEventListener('click', () => {
    if (!activeBodyId || !BODY_GRAVITY[activeBodyId]) return;
    if (gravityOpen) {
      closeGravityBox();
    } else {
      gravityOpen = true;
      gravityFocus.classList.add('is-on');
      gravityFocus.setAttribute('aria-pressed', 'true');
      runGravityDrop(activeBodyId);
    }
  });
  skyStarFocus?.addEventListener('click', () => {
    if (activeStarHip) h.onFocusSkyStar(activeStarHip);
  });
  lightPulseFocus?.addEventListener('click', () => {
    h.onFocusLightPulse?.();
  });
  closeFocus.addEventListener('click', () => h.onFocusClose());

  for (const btn of viewBtns) {
    btn.addEventListener('click', () => h.onView(btn.dataset.view as ViewKey));
  }
  for (const btn of speedBtns) {
    btn.addEventListener('click', () => h.onSpeed(Number(btn.dataset.dockSpeed)));
  }
  for (const btn of layerBtns) {
    btn.addEventListener('click', () => {
      const on = !btn.classList.contains('is-on');
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      h.onLayer(btn.dataset.layer as keyof SolarLayers, on);
    });
  }

  return {
    setDate(jd) {
      const s = stampFromJd(jd);
      roDate.textContent = `${s.year}-${String(s.month).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`;
      roJd.textContent = jd.toFixed(2);
    },
    setClip(near, far) {
      roClip.textContent = `${near < 1 ? near.toFixed(3) : near.toFixed(1)} / ${far >= 10000 ? far.toExponential(1) : far.toFixed(0)}`;
    },
    setView(view) {
      roView.textContent = VIEW_LABEL[view];
      for (const btn of viewBtns) {
        const on = btn.dataset.view === view;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', String(on));
      }
    },
    setPlaying(playing) {
      playBtn.textContent = playing ? '‖' : '▶';
      playBtn.setAttribute('aria-label', playing ? '暂停时间推进' : '继续时间推进');
    },
    setSpeedLabel(text) {
      speedLabel.textContent = text;
    },
    setSpeedValue(daysPerSec) {
      for (const btn of speedBtns) {
        const active = Math.abs(Number(btn.dataset.dockSpeed) - daysPerSec) < 0.0001;
        btn.classList.toggle('is-on', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    },
    setSound(on) {
      if (!soundBtn) return;
      soundBtn.setAttribute('aria-pressed', String(on));
      soundBtn.textContent = on ? '音效：开' : '音效：关';
    },
    setQuality(quality) {
      if (!qualityBtn) return;
      qualityBtn.setAttribute('aria-pressed', String(quality === 'high'));
      qualityBtn.textContent = quality === 'high' ? '画质：高' : '画质：低';
    },
    showFocus(b, jd) {
      activeStarHip = null;
      activeBodyId = b.body.id;
      closeGravityBox();
      if (gravityFocus) gravityFocus.hidden = !BODY_GRAVITY[b.body.id];
      if (lightPulseFocus) lightPulseFocus.hidden = b.body.id === 'earth';
      if (lightPulseBox) lightPulseBox.hidden = true;
      if (skyStarFocus) skyStarFocus.hidden = true;
      followFocus.hidden = false;
      focus.hidden = false;
      focusName.textContent = b.body.zh;
      const rows: string[] = [];
      if (b.body.id !== 'sun') {
        rows.push(`日心距 ${b.distanceAU.toFixed(3)} AU`);
        rows.push(`黄经 ${b.helioLonDeg.toFixed(1)}°`);
      }
      rows.push(`R ${b.body.radiusKm.toLocaleString('en-US')} km`);
      if (b.body.obliquityDeg) rows.push(`转轴倾角 ${b.body.obliquityDeg}°`);
      if (b.body.rotationHours) {
        const rh = b.body.rotationHours;
        rows.push(`自转 ${Math.abs(rh) > 48 ? (Math.abs(rh) / 24).toFixed(2) + ' 天' : rh.toFixed(2) + ' h'}${rh < 0 ? '（逆行）' : ''}`);
      }
      rows.push(`${jd.toFixed(1)} JD`);
      focusMeta.innerHTML = '';
      for (const r of rows) {
        const span = document.createElement('span');
        span.textContent = r;
        focusMeta.appendChild(span);
      }
      if (b.body.est) {
        const est = document.createElement('span');
        est.className = 'est';
        est.textContent = '含估计数';
        focusMeta.appendChild(est);
      }
      const note = document.createElement('div');
      note.className = 'focus-note';
      note.textContent = b.body.note;
      focusMeta.appendChild(note);
    },
    showStarFocus(star) {
      activeStarHip = star.hipId;
      activeBodyId = null;
      closeGravityBox();
      if (gravityFocus) gravityFocus.hidden = true;
      if (lightPulseFocus) lightPulseFocus.hidden = true;
      if (lightPulseBox) lightPulseBox.hidden = true;
      focus.hidden = false;
      focusName.textContent = star.name === star.originalName ? star.name : `${star.name} · ${star.originalName}`;
      focusMeta.innerHTML = '';
      const rows = [
        `HIP ${star.hipId}`,
        `视星等 ${star.mag.toFixed(2)}`,
        `赤经 ${star.raDeg.toFixed(2)}°`,
        `赤纬 ${star.decDeg >= 0 ? '+' : ''}${star.decDeg.toFixed(2)}°`,
        `光谱型 ${star.spect}`,
      ];
      for (const r of rows) {
        const span = document.createElement('span');
        span.textContent = r;
        focusMeta.appendChild(span);
      }
      const note = document.createElement('div');
      note.className = 'focus-note';
      note.textContent = '来自本地 XHIP 真实恒星目录（J2000 天球投影），可一键跳转至 2D 交互星图居中观测。';
      focusMeta.appendChild(note);
      interiorLegend.hidden = true;
      cutawayFocus.hidden = true;
      narrateFocus.hidden = true;
      followFocus.hidden = true;
      if (skyStarFocus) skyStarFocus.hidden = false;
    },
    hideFocus() {
      activeStarHip = null;
      activeBodyId = null;
      closeGravityBox();
      if (gravityFocus) gravityFocus.hidden = true;
      if (lightPulseFocus) lightPulseFocus.hidden = true;
      if (lightPulseBox) lightPulseBox.hidden = true;
      if (skyStarFocus) skyStarFocus.hidden = true;
      focus.hidden = true;
    },
    setFollowOn(on) {
      followFocus.setAttribute('aria-pressed', String(on));
      followFocus.textContent = on ? '停止跟随' : '跟随';
    },
    setCutawayState(available, active, interior) {
      cutawayFocus.hidden = !available;
      cutawayFocus.classList.toggle('is-on', active);
      cutawayFocus.setAttribute('aria-pressed', String(active));
      cutawayFocus.textContent = active ? '还原外观' : '内部剖面';
      if (!active || !interior) {
        interiorLegend.hidden = true;
        interiorLegend.innerHTML = '';
        return;
      }
      interiorLegend.hidden = false;
      interiorLegend.innerHTML = interior.layers.map((layer) =>
        `<div class="interior-row"><i style="background:${layer.color}"></i><b>${layer.name}</b><span>${layer.tempLabel}</span><small>${layer.composition}</small></div>`,
      ).join('');
    },
    setNarrateAvailable(on) {
      narrateFocus.hidden = !on;
    },
    flashHint(target) {
      const el = document.getElementById(target === 'timeline' ? 'timeline' : target);
      if (!(el instanceof HTMLElement)) return;
      el.classList.add('hint-ring');
      window.setTimeout(() => el.classList.remove('hint-ring'), 2600);
    },
    syncTimeline(jd) {
      const t = (jd - JD_MIN) / (JD_MAX - JD_MIN);
      timeline.value = String(Math.round(Math.min(1, Math.max(0, t)) * 1000));
    },
  };
}
