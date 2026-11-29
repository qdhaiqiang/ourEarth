interface StarFeature {
  type: 'Feature';
  id: number | string;
  properties: { mag: number; bv?: string; spect?: string };
  geometry: { type: 'Point'; coordinates: [number, number] };
}

interface StarCollection {
  type: 'FeatureCollection';
  features: StarFeature[];
}

interface StarName {
  name?: string;
  originalName?: string;
  desig?: string;
  bayer?: string;
}

interface Observation {
  date: string;
  timezone: number;
  lat: number;
  lon: number;
}

interface Layers {
  stars: boolean;
  names: boolean;
  constellations: boolean;
  grid: boolean;
  milkyway: boolean;
  horizon: boolean;
}

interface CelestialApi {
  display(config: Record<string, unknown>): void;
  apply(config: Record<string, unknown>): void;
  skyview(config: { date: Date; location: [number, number]; timezone: number }): unknown;
  rotate(config: { center: [number, number] }): void;
  zoomBy(factor: number): void;
  redraw(): void;
  mapProjection: {
    invert(point: [number, number]): [number, number] | null;
    (point: [number, number]): [number, number] | null;
  };
}

interface D3Like {
  select(element: Element | Window | D3Like | string): D3Like;
  on(event: string, listener: (() => void) | null): D3Like;
  json?(url: string, callback: (error: unknown, data?: unknown) => void): unknown;
  __spaceAtlasJsonWrapped?: boolean;
}

interface SkyWindow extends Window {
  d3?: D3Like;
  Celestial?: CelestialApi;
}

export interface SkyOptions {
  initialDateIso?: string;
  onDateChange?: (iso: string) => void;
}

const win = window as unknown as SkyWindow;
const DEFAULT_OBSERVATION: Observation = {
  date: new Date().toISOString(),
  timezone: 480,
  lat: 31.2,
  lon: 121.5,
};
const CITIES: Record<string, { lat: number; lon: number; timezone: number; label: string }> = {
  shanghai: { lat: 31.2, lon: 121.5, timezone: 480, label: '上海' },
  beijing: { lat: 39.9, lon: 116.4, timezone: 480, label: '北京' },
  newyork: { lat: 40.71, lon: -74.01, timezone: -300, label: '纽约' },
  sydney: { lat: -33.87, lon: 151.21, timezone: 600, label: '悉尼' },
};

let resolvedDataPathCache: string | null = null;

/**
 * 兼容开发态（src/data/sky/）、生产打包态（assets/data/sky/）与子路径托管：
 * 逐一探测真实可解析 JSON 的目录，避免 d3-celestial 拿到 404/HTML 回退后触发原生 window.alert。
 */
async function resolveSkyDataPath(): Promise<string> {
  if (resolvedDataPathCache) return resolvedDataPathCache;
  const candidates = [
    import.meta.url.includes('/src/ui/')
      ? new URL(/* @vite-ignore */ '../data/sky/', import.meta.url).href
      : new URL(/* @vite-ignore */ './data/sky/', import.meta.url).href,
    new URL(/* @vite-ignore */ './data/sky/', import.meta.url).href,
    new URL(/* @vite-ignore */ '../data/sky/', import.meta.url).href,
    new URL('/assets/data/sky/', location.origin).href,
  ];
  const unique = [...new Set(candidates)];
  for (const base of unique) {
    try {
      const res = await fetch(new URL('mw.json', base));
      if (!res.ok) continue;
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        JSON.parse(text);
        resolvedDataPathCache = base.endsWith('/') ? base : `${base}/`;
        return resolvedDataPathCache;
      }
    } catch {
      // 尝试下一个候选目录
    }
  }
  throw new Error('星图数据文件（mw.json）未能从静态目录加载');
}

function input<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`星图控件缺失: ${selector}`);
  return element;
}

function finite(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function readObservation(initialDateIso?: string): Observation {
  const params = new URLSearchParams(location.search);
  const rawDate = params.get('date') ?? initialDateIso ?? '';
  const date = Date.parse(rawDate);
  return {
    date: Number.isFinite(date) && date >= Date.parse('1900-01-01') && date <= Date.parse('2050-01-01')
      ? new Date(date).toISOString()
      : DEFAULT_OBSERVATION.date,
    timezone: finite(params.get('tz'), DEFAULT_OBSERVATION.timezone, -720, 840),
    lat: finite(params.get('lat'), DEFAULT_OBSERVATION.lat, -90, 90),
    lon: finite(params.get('lon'), DEFAULT_OBSERVATION.lon, -180, 180),
  };
}

function readLayers(): Layers {
  const params = new URLSearchParams(location.search);
  const read = (key: string, fallback: boolean) => params.has(key) ? params.get(key) === '1' : fallback;
  return {
    stars: read('stars', true),
    names: read('names', true),
    constellations: read('constellations', true),
    grid: read('grid', true),
    milkyway: read('mw', true),
    horizon: read('horizon', false),
  };
}

function writeObservation(observation: Observation, selected: string | null): void {
  const params = new URLSearchParams(location.search);
  params.set('date', observation.date);
  params.set('tz', String(observation.timezone));
  params.set('lat', observation.lat.toFixed(2));
  params.set('lon', observation.lon.toFixed(2));
  if (selected) params.set('star', selected);
  else params.delete('star');
  history.replaceState({}, '', `${location.pathname}?${params.toString()}${location.hash}`);
}

function loadScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`无法装载星图引擎: ${url}`));
    document.head.append(script);
  });
}

/**
 * 拦截 d3.json：
 * d3-celestial 在任意 JSON 失败时会直接调用原生 window.alert("Data file could not be loaded...")。
 * 改为使用 fetch + 合法 JSON 预检，并确保绝不向页面弹出阻塞型英文 alert 对话框。
 */
function guardD3Json(onFailure: (url: string, reason: string) => void): void {
  const d3 = win.d3;
  if (!d3 || d3.__spaceAtlasJsonWrapped) return;
  d3.__spaceAtlasJsonWrapped = true;
  d3.json = (url: string, callback: (error: unknown, data?: unknown) => void) => {
    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) {
          throw new Error('返回内容不是 JSON');
        }
        return JSON.parse(text) as unknown;
      })
      .then((data) => {
        callback(null, data);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[sky] 星图数据请求失败:', url, msg);
        onFailure(url, msg);
        // 传回空 GeoJSON，避免 d3-celestial 触发原生 window.alert
        if (url.endsWith('starnames.json') || url.endsWith('dsonames.json') || url.endsWith('planets.json')) {
          callback(null, {});
        } else {
          callback(null, { type: 'FeatureCollection', features: [] });
        }
      });
  };
}

async function ensureEngine(onFailure: (url: string, reason: string) => void): Promise<CelestialApi> {
  if (!win.d3) await loadScript(new URL('../vendor/d3-v3.5.17.min.js', import.meta.url).href);
  if (!win.d3) throw new Error('D3 未能初始化');
  guardD3Json(onFailure);
  if (!win.Celestial) {
    await Promise.all([
      loadScript(new URL('../vendor/d3.geo.projection-v0.7.35.min.js', import.meta.url).href),
      loadScript(new URL('../vendor/celestial-v0.7.35.min.js', import.meta.url).href),
    ]);
  }
  if (!win.Celestial) throw new Error('星图引擎未能初始化');
  return win.Celestial;
}

function wallDate(observation: Observation): Date {
  return new Date(Date.parse(observation.date) + observation.timezone * 60_000);
}

function formatInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseInput(value: string, timezone: number): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Date(date.getTime() - timezone * 60_000).toISOString();
}

function displayName(name: StarName): string {
  return name.name || name.originalName || name.desig || name.bayer || '未命名恒星';
}

function formatCoordinate(lon: number, lat: number): string {
  const raHours = ((lon + 360) % 360) / 15;
  const h = Math.floor(raHours);
  const m = Math.floor((raHours - h) * 60);
  const sign = lat < 0 ? '−' : '+';
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m / ${sign}${Math.abs(lat).toFixed(2)}°`;
}

export async function createSky(root: HTMLElement, options: SkyOptions = {}): Promise<() => void> {
  const status = input<HTMLDivElement>('#sky-status');
  status.hidden = false;
  status.textContent = '正在装载星图与星表…';

  const onJsonFailure = (url: string, reason: string) => {
    status.hidden = false;
    status.textContent = `部分星图数据暂不可用（${url.split('/').pop() ?? ''}：${reason}），可刷新重试。`;
  };

  const [celestial, dataPath] = await Promise.all([
    ensureEngine(onJsonFailure),
    resolveSkyDataPath(),
  ]);

  let observation = readObservation(options.initialDateIso);
  let layers = readLayers();
  let selectedId = new URLSearchParams(location.search).get('star');
  let stars: StarCollection = { type: 'FeatureCollection', features: [] };
  let names: Record<string, StarName> = {};
  let destroyed = false;
  let dragOrigin: { x: number; y: number; moved: boolean } | null = null;

  const dateInput = input<HTMLInputElement>('#sky-date');
  const timezoneInput = input<HTMLSelectElement>('#sky-timezone');
  const latInput = input<HTMLInputElement>('#sky-lat');
  const lonInput = input<HTMLInputElement>('#sky-lon');
  const selection = input<HTMLElement>('#sky-selection');
  const catalog = input<HTMLDivElement>('#sky-catalog-list');
  const catalogCount = input<HTMLSpanElement>('#sky-catalog-count');

  const config: Record<string, unknown> = {
    container: 'celestial-map',
    datapath: dataPath,
    projection: 'aitoff',
    transform: 'equatorial',
    center: [180, 0],
    geopos: [observation.lat, observation.lon],
    follow: 'zenith',
    orientationfixed: true,
    location: true,
    settimezone: false,
    form: false,
    formFields: { location: false, general: false, stars: false, dsos: false, constellations: false, lines: false, other: false, download: false },
    controls: false,
    interactive: true,
    disableAnimations: true,
    background: { fill: '#020409', opacity: 0.95, stroke: '#020409', width: 0 },
    stars: {
      show: layers.stars,
      limit: 6,
      colors: true,
      size: 8,
      exponent: -0.3,
      designation: layers.names,
      designationType: 'desig',
      designationLimit: 3.5,
      propername: layers.names,
      propernameType: 'name',
      propernameLimit: 3.5,
      propernameStyle: { fill: '#e8edf5', font: "11px 'PingFang SC', sans-serif", align: 'right', baseline: 'bottom' },
      designationStyle: { fill: '#7c8ca0', font: "9px 'PingFang SC', sans-serif", align: 'left', baseline: 'top' },
    },
    dsos: { show: false, names: false, data: 'dsos.bright.json' },
    constellations: {
      show: layers.constellations,
      names: layers.constellations,
      namesType: 'desig',
      lines: layers.constellations,
      bounds: false,
      lineStyle: { stroke: '#5c718d', width: 1, opacity: 0.55 },
      nameStyle: { fill: '#52627a', font: "10px 'PingFang SC', sans-serif", align: 'center', baseline: 'middle', opacity: 0.9 },
    },
    mw: { show: layers.milkyway, style: { fill: '#89a7d8', opacity: 0.055 } },
    lines: {
      graticule: {
        show: layers.grid,
        stroke: '#334155',
        width: 0.55,
        opacity: 0.42,
        lon: { pos: [], fill: '#52627a', font: "8px sans-serif" },
        lat: { pos: [], fill: '#52627a', font: "8px sans-serif" },
      },
      equatorial: { show: false },
      ecliptic: { show: false },
      galactic: { show: false },
      supergalactic: { show: false },
    },
    horizon: { show: layers.horizon, stroke: '#f2b33d', width: 1, fill: '#020409', opacity: 0.35 },
    daylight: { show: false },
    planets: { show: false, data: 'planets.json' },
  };

  celestial.display(config);
  status.textContent = '星图已就绪';
  status.hidden = true;

  function syncInputs(): void {
    const wall = wallDate(observation);
    dateInput.value = formatInput(wall);
    timezoneInput.value = String(observation.timezone);
    latInput.value = observation.lat.toFixed(2);
    lonInput.value = observation.lon.toFixed(2);
  }

  function applyLayers(): void {
    celestial.apply({
      stars: { show: layers.stars, designation: layers.names, propername: layers.names },
      constellations: { show: layers.constellations, names: layers.constellations, lines: layers.constellations },
      mw: { show: layers.milkyway },
      lines: { graticule: { show: layers.grid } },
      horizon: { show: layers.horizon },
    });
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-sky-layer]')) {
      const on = layers[button.dataset.skyLayer as keyof Layers];
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  function applyObservation(): void {
    const wall = wallDate(observation);
    celestial.skyview({ date: wall, location: [observation.lat, observation.lon], timezone: observation.timezone });
    syncInputs();
    writeObservation(observation, selectedId);
    options.onDateChange?.(observation.date);
  }

  function setSelection(id: string | null, center = false): void {
    selectedId = id;
    selection.hidden = !id;
    if (!id) {
      writeObservation(observation, null);
      for (const button of catalog.querySelectorAll('button')) button.setAttribute('aria-pressed', 'false');
      return;
    }
    const star = stars.features.find((item) => String(item.id) === id);
    if (!star) return;
    const name = names[id] ?? {};
    const [lon, lat] = star.geometry.coordinates;
    input<HTMLSpanElement>('#sky-selection-id').textContent = `HIP ${id}`;
    input<HTMLHeadingElement>('#sky-selection-name').textContent = displayName(name);
    input<HTMLElement>('#sky-selection-mag').textContent = star.properties.mag.toFixed(2);
    input<HTMLElement>('#sky-selection-coord').textContent = formatCoordinate(lon, lat);
    input<HTMLElement>('#sky-selection-spectral').textContent = star.properties.spect || star.properties.bv || '—';
    for (const button of catalog.querySelectorAll<HTMLButtonElement>('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.star === id));
    }
    if (center) {
      celestial.rotate({ center: [lon, lat] });
      celestial.zoomBy(1.4);
    }
    writeObservation(observation, id);
  }

  function buildCatalog(): void {
    const brightest = [...stars.features].sort((a, b) => a.properties.mag - b.properties.mag).slice(0, 36);
    catalog.replaceChildren();
    for (const star of brightest) {
      const id = String(star.id);
      const name = names[id] ?? {};
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.star = id;
      button.setAttribute('aria-pressed', String(id === selectedId));
      button.textContent = displayName(name);
      button.title = `${displayName(name)} · 视星等 ${star.properties.mag.toFixed(2)}`;
      button.addEventListener('click', () => setSelection(id, true));
      catalog.append(button);
    }
    catalogCount.textContent = String(brightest.length);
  }

  async function loadCatalog(): Promise<void> {
    const [starResponse, nameResponse] = await Promise.all([
      fetch(new URL('stars.6.json', dataPath)),
      fetch(new URL('starnames.json', dataPath)),
    ]);
    if (!starResponse.ok || !nameResponse.ok) throw new Error('星表下载失败');
    stars = await starResponse.json() as StarCollection;
    names = await nameResponse.json() as Record<string, StarName>;
    if (destroyed) return;
    buildCatalog();
    if (selectedId) setSelection(selectedId);
  }

  const onNow = () => {
    observation.date = new Date().toISOString();
    applyObservation();
  };
  const onDate = () => {
    const date = parseInput(dateInput.value, observation.timezone);
    if (date) {
      observation.date = date;
      applyObservation();
    }
  };
  const onTimezone = () => {
    const timezone = finite(timezoneInput.value, observation.timezone, -720, 840);
    const wall = wallDate(observation);
    observation.timezone = timezone;
    observation.date = new Date(wall.getTime() - timezone * 60_000).toISOString();
    applyObservation();
  };
  const onLatLon = () => {
    observation.lat = finite(latInput.value, observation.lat, -90, 90);
    observation.lon = finite(lonInput.value, observation.lon, -180, 180);
    applyObservation();
  };
  const onCity = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-sky-city]');
    const city = button?.dataset.skyCity ? CITIES[button.dataset.skyCity] : undefined;
    if (!city) return;
    observation = { ...observation, lat: city.lat, lon: city.lon, timezone: city.timezone };
    applyObservation();
    for (const item of root.querySelectorAll<HTMLButtonElement>('[data-sky-city]')) {
      item.classList.toggle('is-on', item === button);
    }
  };
  const onLayer = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-sky-layer]');
    const key = button?.dataset.skyLayer as keyof Layers | undefined;
    if (!key) return;
    layers[key] = !layers[key];
    applyLayers();
    const params = new URLSearchParams(location.search);
    params.set(key === 'milkyway' ? 'mw' : key, layers[key] ? '1' : '0');
    history.replaceState({}, '', `${location.pathname}?${params.toString()}${location.hash}`);
  };
  const onCloseSelection = () => setSelection(null);
  const onKey = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'SUMMARY'].includes(event.target.tagName)) return;
    if (event.key === '+' || event.key === '=') celestial.zoomBy(1.25);
    else if (event.key === '-') celestial.zoomBy(0.8);
    else if (event.key === 'Escape') setSelection(null);
    else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      const rect = canvas?.getBoundingClientRect();
      const center = rect ? celestial.mapProjection.invert([rect.width / 2, rect.height / 2]) : null;
      if (!center) return;
      const lon = center[0] * 180 / Math.PI;
      const lat = center[1] * 180 / Math.PI;
      const delta = event.shiftKey ? 15 : 5;
      if (event.key === 'ArrowLeft') celestial.rotate({ center: [lon - delta, lat] });
      else if (event.key === 'ArrowRight') celestial.rotate({ center: [lon + delta, lat] });
      else if (event.key === 'ArrowUp') celestial.rotate({ center: [lon, Math.min(89, lat + delta)] });
      else celestial.rotate({ center: [lon, Math.max(-89, lat - delta)] });
    }
  };

  const map = input<HTMLDivElement>('#celestial-map');
  const canvas = map.querySelector('canvas');

  // K07 多波段电磁波谱观测滤镜（可见光 / 红外 JWST / 射电 FAST / X 射线 Chandra）
  const BAND_INFO: Record<string, string> = {
    optical: '可见光（380–750 nm · 肉眼 / 哈勃）：按真实黑体色温呈现 5,044 颗恒星与星座。',
    infrared: '红外波段（0.7–30 μm · 韦伯 JWST）：穿透星际尘埃，突出低温红巨星与银盘尘埃热辐射（滤镜示意）。',
    radio: '射电波段（21 cm 中性氢 · FAST 中国天眼 / ALMA）：凸显银河盘面射电背景与脉冲星天区（滤镜示意）。',
    xray: 'X 射线波段（0.01–10 nm · 钱德拉 Chandra）：高对比蓝紫谱系模拟高能吸积盘与超新星遗迹视角（滤镜示意）。',
  };
  const bandNoteEl = root.querySelector<HTMLElement>('#sky-band-note');
  const onBand = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-sky-band]');
    const band = button?.dataset.skyBand;
    if (!band || !BAND_INFO[band]) return;
    map.dataset.band = band;
    for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-sky-band]')) {
      const active = btn.dataset.skyBand === band;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (bandNoteEl) bandNoteEl.textContent = BAND_INFO[band]!;
  };

  // 四季标志性夜空一键巡游（当地 21:00 最佳仰望时刻）
  const SEASON_PRESETS: Record<string, { month: number; day: number; note: string }> = {
    spring: { month: 4, day: 20, note: '春季夜空 21:00：北斗七星高悬，沿斗柄延伸可寻大角星与角宿一（春季大曲线）。' },
    summer: { month: 8, day: 10, note: '夏季夜空 21:00：织女星、牛郎星、天津四组成夏季大三角，银河横贯天顶。' },
    autumn: { month: 10, day: 20, note: '秋季夜空 21:00：飞马座秋季四边形居中，东北方向可见仙女座星系天区。' },
    winter: { month: 1, day: 20, note: '冬季夜空 21:00：天狼星、参宿七、毕宿五、五车二、北河三、南河三构成冬季大钻石。' },
  };
  const onSeason = (event: Event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-sky-season]');
    const key = button?.dataset.skySeason;
    const preset = key ? SEASON_PRESETS[key] : undefined;
    if (!preset) return;
    const year = wallDate(observation).getFullYear();
    const pad = (v: number) => String(v).padStart(2, '0');
    const parsed = parseInput(`${year}-${pad(preset.month)}-${pad(preset.day)}T21:00`, observation.timezone);
    if (!parsed) return;
    observation.date = parsed;
    syncInputs();
    applyObservation();
    for (const btn of root.querySelectorAll<HTMLButtonElement>('[data-sky-season]')) {
      const active = btn.dataset.skySeason === key;
      btn.classList.toggle('is-on', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (bandNoteEl) bandNoteEl.textContent = preset.note;
  };

  // P3-04 双波段分屏对照（左侧可见光 vs 右侧红外/X 射线实时拖动分隔条）
  const splitToggle = root.querySelector<HTMLButtonElement>('#sky-split-toggle');
  const splitOverlay = root.querySelector<HTMLElement>('#sky-split-overlay');
  const splitRange = root.querySelector<HTMLInputElement>('#sky-split-range');
  let splitOn = false;
  const syncSplit = () => {
    if (!splitOverlay || !splitRange) return;
    const pct = Number(splitRange.value);
    splitOverlay.style.setProperty('--split-pct', `${pct}%`);
  };
  const onSplitToggle = () => {
    splitOn = !splitOn;
    if (splitToggle) {
      splitToggle.classList.toggle('is-on', splitOn);
      splitToggle.setAttribute('aria-pressed', String(splitOn));
      splitToggle.textContent = splitOn ? '分屏对照：开（可见光｜红外）' : '双波段分屏对照';
    }
    if (splitOverlay) splitOverlay.hidden = !splitOn;
    if (splitRange) splitRange.hidden = !splitOn;
    syncSplit();
  };
  splitToggle?.addEventListener('click', onSplitToggle);
  splitRange?.addEventListener('input', syncSplit);
  const getCanvasPoint = (event: PointerEvent): [number, number] | null => {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  const onPointerDown = (event: PointerEvent) => {
    dragOrigin = { x: event.clientX, y: event.clientY, moved: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragOrigin || Math.hypot(event.clientX - dragOrigin.x, event.clientY - dragOrigin.y) > 5) {
      if (dragOrigin) dragOrigin.moved = true;
    }
  };
  const onPointerUp = (event: PointerEvent) => {
    const wasDrag = dragOrigin?.moved;
    dragOrigin = null;
    if (wasDrag) return;
    const point = getCanvasPoint(event);
    if (!point) return;
    let nearest: StarFeature | null = null;
    let nearestDistance = 18;
    for (const star of stars.features) {
      const projected = celestial.mapProjection([star.geometry.coordinates[0] * Math.PI / 180, star.geometry.coordinates[1] * Math.PI / 180]);
      if (!projected) continue;
      const distance = Math.hypot(projected[0] - point[0], projected[1] - point[1]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = star;
      }
    }
    if (nearest) setSelection(String(nearest.id));
    else setSelection(null);
  };

  syncInputs();
  applyLayers();
  applyObservation();
  root.querySelector('#sky-now')?.addEventListener('click', onNow);
  dateInput.addEventListener('change', onDate);
  timezoneInput.addEventListener('change', onTimezone);
  latInput.addEventListener('change', onLatLon);
  lonInput.addEventListener('change', onLatLon);
  root.querySelector('.sky-cities')?.addEventListener('click', onCity);
  root.querySelector('.sky-layers')?.addEventListener('click', onLayer);
  root.querySelector('.sky-bands')?.addEventListener('click', onBand);
  root.querySelector('.sky-seasons')?.addEventListener('click', onSeason);
  root.querySelector('#sky-selection-close')?.addEventListener('click', onCloseSelection);
  window.addEventListener('keydown', onKey);
  canvas?.addEventListener('pointerdown', onPointerDown);
  canvas?.addEventListener('pointermove', onPointerMove);
  canvas?.addEventListener('pointerup', onPointerUp);

  void loadCatalog().catch((error: Error) => {
    if (destroyed) return;
    status.hidden = false;
    status.textContent = `${error.message}。星图仍可缩放；亮星目录暂不可用。`;
    console.warn('[sky]', error.message);
  });

  return () => {
    destroyed = true;
    root.querySelector('#sky-now')?.removeEventListener('click', onNow);
    dateInput.removeEventListener('change', onDate);
    timezoneInput.removeEventListener('change', onTimezone);
    latInput.removeEventListener('change', onLatLon);
    lonInput.removeEventListener('change', onLatLon);
    root.querySelector('.sky-cities')?.removeEventListener('click', onCity);
    root.querySelector('.sky-layers')?.removeEventListener('click', onLayer);
    root.querySelector('.sky-bands')?.removeEventListener('click', onBand);
    root.querySelector('.sky-seasons')?.removeEventListener('click', onSeason);
    splitToggle?.removeEventListener('click', onSplitToggle);
    splitRange?.removeEventListener('input', syncSplit);
    if (splitOverlay) splitOverlay.hidden = true;
    if (splitRange) splitRange.hidden = true;
    root.querySelector('#sky-selection-close')?.removeEventListener('click', onCloseSelection);
    window.removeEventListener('keydown', onKey);
    canvas?.removeEventListener('pointerdown', onPointerDown);
    canvas?.removeEventListener('pointermove', onPointerMove);
    canvas?.removeEventListener('pointerup', onPointerUp);
    win.d3?.select(window).on('resize', null);
    map.replaceChildren();
    status.hidden = true;
  };
}
