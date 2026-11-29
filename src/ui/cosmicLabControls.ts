import {
  COSMIC_STOPS,
  formatLightTime,
  hubbleRecession,
  type CosmicStop,
} from '../science/cosmic.js';
import { HR_STARS, type HrStar } from '../data/hrDiagram.js';
import { EXO_SYSTEMS, type ExoSystem } from '../data/exoplanets.js';
import { BLACK_HOLE_PRESETS, blackHoleMetrics } from '../science/phenomena.js';
import {
  evaluateSunEvolution,
  MERGER_PRESETS,
  mergerMetrics,
  PULSAR_PRESETS,
  pulsarMetrics,
} from '../science/astrophysics.js';
import type { CosmicShowcaseMode } from '../render/cosmicLab.js';

export interface CosmicLabHandlers {
  onOpen(): void;
  onClose(): void;
  onSelectStop(index: number): void;
  onToggleExpansion(on: boolean): void;
  onToggleCmb?(on: boolean): void;
  onToggleBlackHole?(on: boolean): void;
  onShowcaseMode?(mode: CosmicShowcaseMode): void;
  onPulsarParams?(periodMs: number, obliquityDeg: number): void;
  onEvolutionProgress?(progress: number): void;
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
  const hrSvg = document.getElementById('cosmic-hr-svg') as SVGSVGElement | null;
  const hrInfoEl = document.getElementById('cosmic-hr-info');

  let open = false;
  let currentStop: CosmicStop = COSMIC_STOPS[3]!;
  let expansionOn = false;

  // 渲染交互式赫罗图（H-R Diagram）：横轴对数温度 30,000K → 2,500K，纵轴对数光度 10^-4 → 10^6 L☉
  if (hrSvg && hrInfoEl) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const W = 280;
    const H = 168;
    const padL = 28;
    const padR = 10;
    const padT = 14;
    const padB = 22;
    const mapX = (tempK: number) => {
      const logT = Math.log10(Math.max(2500, Math.min(30000, tempK)));
      const t = (Math.log10(30000) - logT) / (Math.log10(30000) - Math.log10(2500));
      return padL + t * (W - padL - padR);
    };
    const mapY = (lum: number) => {
      const logL = Math.log10(Math.max(1e-4, Math.min(1e6, lum)));
      const t = (6 - logL) / 10;
      return padT + t * (H - padT - padB);
    };
    const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) => {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };

    hrSvg.replaceChildren();
    // 背景网格与光谱型标注（O B A F G K M）
    const bands: Array<[string, number]> = [
      ['O', 28000], ['B', 16000], ['A', 9500], ['F', 6800], ['G', 5600], ['K', 4400], ['M', 3100],
    ];
    for (const [label, temp] of bands) {
      const x = mapX(temp);
      hrSvg.append(el('line', { x1: x, y1: padT, x2: x, y2: H - padB, stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1 }));
      const txt = el('text', { x, y: H - 7, fill: '#7c8ca0', 'font-size': 9, 'text-anchor': 'middle' });
      txt.textContent = label;
      hrSvg.append(txt);
    }
    for (const exp of [-2, 0, 2, 4]) {
      const y = mapY(Math.pow(10, exp));
      hrSvg.append(el('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'rgba(255,255,255,0.06)', 'stroke-width': 1 }));
      const txt = el('text', { x: padL - 4, y: y + 3, fill: '#7c8ca0', 'font-size': 8, 'text-anchor': 'end' });
      txt.textContent = exp === 0 ? '1' : `10^${exp}`;
      hrSvg.append(txt);
    }
    // 演化分支示意轮廓（主序带 / 巨星 / 超巨星 / 白矮星）
    hrSvg.append(
      el('path', {
        d: `M ${mapX(24000)} ${mapY(8e4)} Q ${mapX(8000)} ${mapY(12)} ${mapX(3000)} ${mapY(1.2e-3)}`,
        fill: 'none',
        stroke: 'rgba(90,209,192,0.22)',
        'stroke-width': 10,
        'stroke-linecap': 'round',
      }),
    );
    const branchLabels: Array<[string, number, number]> = [
      ['超巨星', 6500, 1.5e5],
      ['红巨星', 4200, 220],
      ['主序带', 9200, 8],
      ['白矮星', 18000, 0.015],
    ];
    for (const [label, temp, lum] of branchLabels) {
      const t = el('text', { x: mapX(temp), y: mapY(lum), fill: 'rgba(232,237,245,0.34)', 'font-size': 8.5, 'text-anchor': 'middle' });
      t.textContent = label;
      hrSvg.append(t);
    }

    let selectedId = 'sun';
    const dotNodes = new Map<string, SVGCircleElement>();

    const selectStar = (star: HrStar) => {
      selectedId = star.id;
      for (const [id, circle] of dotNodes) {
        const active = id === selectedId;
        circle.setAttribute('r', active ? '5.2' : '3.4');
        circle.setAttribute('stroke', active ? '#f2b33d' : 'rgba(5,5,5,0.65)');
        circle.setAttribute('stroke-width', active ? '1.8' : '0.8');
      }
      const distLabel = star.distanceLy < 0.01 ? '1 AU（8.3 光分）' : `${star.distanceLy.toLocaleString('zh-CN')} 光年`;
      hrInfoEl.textContent = `${star.name}（${star.spectral} · ${star.branch}）｜${star.tempK.toLocaleString('zh-CN')} K · ${star.luminositySolar.toLocaleString('zh-CN')} L☉ · ${star.radiusSolar} R☉ · 距 ${distLabel}。${star.note}`;
    };

    for (const star of HR_STARS) {
      const cx = mapX(star.tempK);
      const cy = mapY(star.luminositySolar);
      const circle = el('circle', {
        cx,
        cy,
        r: star.id === selectedId ? 5.2 : 3.4,
        fill: star.color,
        stroke: star.id === selectedId ? '#f2b33d' : 'rgba(5,5,5,0.65)',
        'stroke-width': star.id === selectedId ? 1.8 : 0.8,
        cursor: 'pointer',
        tabindex: 0,
        role: 'button',
        'aria-label': `${star.name} ${star.spectral} ${star.branch}`,
      });
      circle.addEventListener('click', () => selectStar(star));
      circle.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectStar(star);
        }
      });
      hrSvg.append(circle);
      dotNodes.set(star.id, circle);
    }
    selectStar(HR_STARS[0]!);
  }

  // 渲染系外行星宜居带对比器（K06）
  const exoChips = document.getElementById('cosmic-exo-chips');
  const exoSvg = document.getElementById('cosmic-exo-svg') as SVGSVGElement | null;
  const exoInfoEl = document.getElementById('cosmic-exo-info');
  if (exoChips && exoSvg && exoInfoEl) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) => {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };

    const renderExo = (sys: ExoSystem) => {
      for (const btn of exoChips.querySelectorAll<HTMLButtonElement>('[data-exo-sys]')) {
        const active = btn.dataset.exoSys === sys.id;
        btn.classList.toggle('is-on', active);
        btn.setAttribute('aria-pressed', String(active));
      }
      const W = 280;
      const H = 84;
      const starX = 18;
      const maxX = W - 14;
      const midY = 44;
      const mapAU = (au: number) => starX + 14 + (Math.min(au, sys.maxDisplayAU) / sys.maxDisplayAU) * (maxX - starX - 14);

      exoSvg.replaceChildren();
      // 液态水宜居带（Goldilocks 绿青带）
      const hz1 = mapAU(sys.hzInnerAU);
      const hz2 = mapAU(sys.hzOuterAU);
      exoSvg.append(el('rect', { x: hz1, y: 10, width: Math.max(4, hz2 - hz1), height: H - 24, fill: 'rgba(90, 209, 192, 0.2)', stroke: 'rgba(90, 209, 192, 0.5)', 'stroke-width': 0.8 }));
      const hzLabel = el('text', { x: (hz1 + hz2) / 2, y: 20, fill: '#5ad1c0', 'font-size': 8.5, 'text-anchor': 'middle' });
      hzLabel.textContent = '液态水宜居带';
      exoSvg.append(hzLabel);

      // 轨道轴线
      exoSvg.append(el('line', { x1: starX, y1: midY, x2: maxX, y2: midY, stroke: 'rgba(255,255,255,0.16)', 'stroke-width': 1 }));
      // 宿主恒星
      exoSvg.append(el('circle', { cx: starX, cy: midY, r: 9.5, fill: sys.starColor, opacity: 0.95 }));
      // 行星点位
      for (const p of sys.planets) {
        const px = mapAU(p.orbitAU);
        const r = Math.max(2.6, Math.min(6.2, 2.2 + p.radiusEarth * 2.1));
        exoSvg.append(el('circle', {
          cx: px,
          cy: midY,
          r,
          fill: p.color,
          stroke: p.inHabitableZone ? '#f2b33d' : 'rgba(5,5,5,0.6)',
          'stroke-width': p.inHabitableZone ? 1.4 : 0.7,
        }));
        const lbl = el('text', { x: px, y: midY + 18, fill: p.inHabitableZone ? '#f2b33d' : '#9aa8ba', 'font-size': 8.5, 'text-anchor': 'middle' });
        lbl.textContent = p.name;
        exoSvg.append(lbl);
      }
      const scaleText = el('text', { x: maxX, y: H - 4, fill: '#7c8ca0', 'font-size': 8, 'text-anchor': 'end' });
      scaleText.textContent = `轨道跨度 0–${sys.maxDisplayAU} AU`;
      exoSvg.append(scaleText);

      const distStr = sys.distanceLy === 0 ? '本星系' : `距地球 ${sys.distanceLy.toLocaleString('zh-CN')} 光年`;
      const hzPlanets = sys.planets.filter((p) => p.inHabitableZone).map((p) => p.name).join(' / ') || '无';
      exoInfoEl.textContent = `${sys.name}（${sys.starType} · ${sys.starTempK} K · ${distStr}）｜宜居带 ${sys.hzInnerAU}–${sys.hzOuterAU} AU，带内行星：${hzPlanets}。${sys.note}`;
    };

    exoChips.replaceChildren();
    for (const sys of EXO_SYSTEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.exoSys = sys.id;
      btn.textContent = sys.name.replace('（参照）', '');
      btn.addEventListener('click', () => renderExo(sys));
      exoChips.append(btn);
    }
    renderExo(EXO_SYSTEMS[1]!); // 默认展示 TRAPPIST-1 七星系
  }

  // 黑洞引力透镜与时间膨胀模拟器
  const bhToggle = document.getElementById('cosmic-bh-toggle') as HTMLButtonElement | null;
  const bhPresetsWrap = document.getElementById('cosmic-bh-presets');
  const bhDistRange = document.getElementById('cosmic-bh-dist') as HTMLInputElement | null;
  const bhDistVal = document.getElementById('cosmic-bh-dist-val');
  const bhRsEl = document.getElementById('cosmic-bh-rs');
  const bhTimeEl = document.getElementById('cosmic-bh-time');
  const bhNoteEl = document.getElementById('cosmic-bh-note');
  let bhActive = false;
  let bhPreset = BLACK_HOLE_PRESETS[1]!;

  function updateBlackHoleReadout() {
    if (!bhDistRange || !bhDistVal || !bhRsEl || !bhTimeEl || !bhNoteEl) return;
    const distRs = Number(bhDistRange.value);
    const m = blackHoleMetrics(bhPreset.massSolar, distRs);
    bhDistVal.textContent = `${distRs.toFixed(2)} r_s`;
    bhRsEl.textContent = m.schwarzschildAu >= 0.05
      ? `${m.schwarzschildAu.toFixed(1)} AU`
      : `${Math.round(m.schwarzschildKm).toLocaleString('zh-CN')} km`;
    bhTimeEl.textContent = `飞船 1h = 地球 ${m.timeDilationFactor.toFixed(2)}h`;
    bhNoteEl.textContent = `${bhPreset.note}（光子球 1.5 r_s，越靠近视界时间流逝越慢）`;
  }

  if (bhPresetsWrap) {
    bhPresetsWrap.replaceChildren();
    for (const preset of BLACK_HOLE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${preset.id === bhPreset.id ? ' is-on' : ''}`;
      btn.dataset.bhPreset = preset.id;
      btn.setAttribute('aria-pressed', String(preset.id === bhPreset.id));
      btn.textContent = preset.name.split('（')[0]!;
      btn.addEventListener('click', () => {
        bhPreset = preset;
        for (const b of bhPresetsWrap.querySelectorAll<HTMLButtonElement>('[data-bh-preset]')) {
          const on = b.dataset.bhPreset === preset.id;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', String(on));
        }
        updateBlackHoleReadout();
      });
      bhPresetsWrap.append(btn);
    }
    updateBlackHoleReadout();
  }
  bhDistRange?.addEventListener('input', updateBlackHoleReadout);
  bhToggle?.addEventListener('click', () => {
    bhActive = !bhActive;
    bhToggle.classList.toggle('is-on', bhActive);
    bhToggle.setAttribute('aria-pressed', String(bhActive));
    bhToggle.textContent = bhActive ? '退出黑洞引力透镜视图' : '进入 3D 黑洞引力透镜视图';
    handlers.onToggleBlackHole?.(bhActive);
  });

  // P1-01 双黑洞并合 & 引力波 + WebAudio 啁啾声化
  const gwPresetsWrap = document.getElementById('cosmic-gw-presets');
  const gwChirpEl = document.getElementById('cosmic-gw-chirp');
  const gwRadEl = document.getElementById('cosmic-gw-rad');
  const gwFreqEl = document.getElementById('cosmic-gw-freq');
  const gwNoteEl = document.getElementById('cosmic-gw-note');
  const gwViewBtn = document.getElementById('cosmic-gw-view') as HTMLButtonElement | null;
  const gwSoundBtn = document.getElementById('cosmic-gw-sound') as HTMLButtonElement | null;
  let gwPreset = MERGER_PRESETS[0]!;

  function updateGwReadout() {
    if (!gwChirpEl || !gwRadEl || !gwFreqEl || !gwNoteEl) return;
    const m = mergerMetrics(gwPreset.m1Solar, gwPreset.m2Solar);
    gwChirpEl.textContent = `${m.chirpMassSolar.toFixed(1)} M☉`;
    gwRadEl.textContent = `${m.radiatedMassSolar.toFixed(2)} M☉c²`;
    gwFreqEl.textContent = `${Math.round(m.iscoFreqHz)} → ${Math.round(m.peakFreqHz)} Hz`;
    gwNoteEl.textContent = `${gwPreset.note}（距地球约 ${gwPreset.distanceMly.toLocaleString('zh-CN')} 百万光年）`;
  }
  if (gwPresetsWrap) {
    gwPresetsWrap.replaceChildren();
    for (const p of MERGER_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${p.id === gwPreset.id ? ' is-on' : ''}`;
      btn.dataset.gwPreset = p.id;
      btn.textContent = p.name.split('（')[0]!;
      btn.addEventListener('click', () => {
        gwPreset = p;
        for (const b of gwPresetsWrap.querySelectorAll<HTMLButtonElement>('[data-gw-preset]')) {
          b.classList.toggle('is-on', b.dataset.gwPreset === p.id);
        }
        updateGwReadout();
      });
      gwPresetsWrap.append(btn);
    }
    updateGwReadout();
  }
  gwViewBtn?.addEventListener('click', () => {
    bhActive = false;
    handlers.onShowcaseMode?.('merger');
  });
  gwSoundBtn?.addEventListener('click', () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const m = mergerMetrics(gwPreset.m1Solar, gwPreset.m2Solar);
      const now = ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.max(35, Math.min(120, m.iscoFreqHz * 0.7)), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(160, Math.min(680, m.peakFreqHz * 1.4)), now + 0.62);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.24, now + 0.56);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.8);
      osc.onended = () => { void ctx.close(); };
    } catch {
      // 忽略无音频环境异常
    }
  });

  // P1-02 脉冲星灯塔
  const psPresetsWrap = document.getElementById('cosmic-pulsar-presets');
  const psHzEl = document.getElementById('cosmic-pulsar-hz');
  const psSpeedEl = document.getElementById('cosmic-pulsar-speed');
  const psFieldEl = document.getElementById('cosmic-pulsar-field');
  const psNoteEl = document.getElementById('cosmic-pulsar-note');
  const psViewBtn = document.getElementById('cosmic-pulsar-view') as HTMLButtonElement | null;
  let psPreset = PULSAR_PRESETS[0]!;

  function updatePulsarReadout() {
    if (!psHzEl || !psSpeedEl || !psFieldEl || !psNoteEl) return;
    const m = pulsarMetrics(psPreset.periodMs);
    psHzEl.textContent = `${m.spinHz >= 10 ? Math.round(m.spinHz) : m.spinHz.toFixed(2)} 圈/秒`;
    psSpeedEl.textContent = `${(m.speedFractionC * 100).toFixed(1)}% 光速`;
    psFieldEl.textContent = psPreset.bFieldGauss;
    psNoteEl.textContent = psPreset.note;
    handlers.onPulsarParams?.(psPreset.periodMs, psPreset.obliquityDeg);
  }
  if (psPresetsWrap) {
    psPresetsWrap.replaceChildren();
    for (const p of PULSAR_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${p.id === psPreset.id ? ' is-on' : ''}`;
      btn.dataset.pulsarPreset = p.id;
      btn.textContent = p.name.split('（')[0]!;
      btn.addEventListener('click', () => {
        psPreset = p;
        for (const b of psPresetsWrap.querySelectorAll<HTMLButtonElement>('[data-pulsar-preset]')) {
          b.classList.toggle('is-on', b.dataset.pulsarPreset === p.id);
        }
        updatePulsarReadout();
      });
      psPresetsWrap.append(btn);
    }
    updatePulsarReadout();
  }
  psViewBtn?.addEventListener('click', () => {
    bhActive = false;
    updatePulsarReadout();
    handlers.onShowcaseMode?.('pulsar');
  });

  // P1-03 太阳 100 亿年演化时间轴
  const evoRange = document.getElementById('cosmic-evo-range') as HTMLInputElement | null;
  const evoAgeEl = document.getElementById('cosmic-evo-age');
  const evoStageEl = document.getElementById('cosmic-evo-stage');
  const evoRadEl = document.getElementById('cosmic-evo-rad');
  const evoTempEl = document.getElementById('cosmic-evo-temp');
  const evoNoteEl = document.getElementById('cosmic-evo-note');
  const evoViewBtn = document.getElementById('cosmic-evo-view') as HTMLButtonElement | null;

  function updateEvoReadout() {
    if (!evoRange || !evoAgeEl || !evoStageEl || !evoRadEl || !evoTempEl || !evoNoteEl) return;
    const p = Number(evoRange.value);
    const st = evaluateSunEvolution(p);
    evoAgeEl.textContent = `${st.ageGyr.toFixed(2)} 亿年`.replace('亿年', ' 十亿年');
    evoStageEl.textContent = st.name;
    evoRadEl.textContent = st.radiusSolar >= 10
      ? `${Math.round(st.radiusSolar)} R☉`
      : `${st.radiusSolar.toFixed(2)} R☉`;
    evoTempEl.textContent = `${st.tempK.toLocaleString('zh-CN')} K`;
    evoNoteEl.textContent = st.summary;
    handlers.onEvolutionProgress?.(p);
  }
  evoRange?.addEventListener('input', () => {
    updateEvoReadout();
    handlers.onShowcaseMode?.('evolution');
  });
  evoViewBtn?.addEventListener('click', () => {
    bhActive = false;
    updateEvoReadout();
    handlers.onShowcaseMode?.('evolution');
  });
  updateEvoReadout();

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
  const cmbBtn = document.getElementById('cosmic-cmb-btn') as HTMLButtonElement | null;
  let cmbOn = false;
  cmbBtn?.addEventListener('click', () => {
    cmbOn = !cmbOn;
    cmbBtn.setAttribute('aria-pressed', String(cmbOn));
    cmbBtn.classList.toggle('is-on', cmbOn);
    cmbBtn.textContent = cmbOn ? 'CMB 微波背景（2.725K）：开' : 'CMB 微波背景（2.725K）：关';
    handlers.onToggleCmb?.(cmbOn);
  });
  hubbleRange.addEventListener('input', updateHubbleReadout);

  function syncStop(stop: CosmicStop) {
    if (bhActive && bhToggle) {
      bhActive = false;
      bhToggle.classList.remove('is-on');
      bhToggle.setAttribute('aria-pressed', 'false');
      bhToggle.textContent = '进入 3D 黑洞引力透镜视图';
    }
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
