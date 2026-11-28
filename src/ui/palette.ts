import { BODIES, type BodyKind } from '../data/bodies.js';
import { CELESTIAL_EVENTS } from '../data/events.js';
import { GEO_CITIES } from '../data/geography.js';
import { KNOWLEDGE_DOMAINS, KNOWLEDGE_NODES } from '../data/knowledge.js';
import { VIEWS, type ViewKey } from '../render/scale.js';

export interface PaletteHandlers {
  selectBody(id: string): void;
  playNarration(idOrKey: string): void;
  setView(view: ViewKey): void;
  openLab(path: string): void;
  openCity(cityId: string): void;
  openEvent(eventId: string): void;
  openKnowledge(nodeId?: string, domainId?: string): void;
  listNarration(): { key: string; bodyId: string; title: string; durationS: number }[];
}

type Group = 'lab' | 'event' | 'narration' | 'body' | 'city' | 'knowledge' | 'domain' | 'view';

interface Entry {
  group: Group;
  target: string;
  title: string;
  sub: string;
  haystack: string;
}

const KIND_ZH: Record<BodyKind, string> = {
  star: '恒星',
  planet: '行星',
  dwarf: '矮行星',
  moon: '卫星',
  small: '小天体',
};

const GROUP_ZH: Record<Group, string> = {
  lab: '实验室',
  event: '天象',
  narration: '讲解',
  body: '天体',
  city: '地理',
  view: '视角',
  knowledge: '星图',
  domain: '领域',
};

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'lab', label: '实验室' },
  { key: 'event', label: '天象' },
  { key: 'narration', label: '讲解' },
  { key: 'body', label: '天体' },
  { key: 'city', label: '地理' },
  { key: 'knowledge', label: '星图' },
  { key: 'view', label: '视角' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

/** 中文同义词扩展，避免输入口语别名查不到结果 */
const SYNONYMS: ReadonlyArray<readonly string[]> = [
  ['空间站', '太空站', '天宫', 'iss', '近地轨道'],
  ['星链', 'starlink', '卫星互联网', '星座', '低轨'],
  ['北斗', 'gps', '导航', 'meo'],
  ['同步轨道', 'geo', '风云', '气象卫星'],
  ['月食', '日食', '食', '本影', '半影', '月相'],
  ['银河', '银河系', '宇宙', '可观测宇宙', '哈勃', '仙女座', '尺度'],
  ['地理', '大洲', '经纬网', '时区', '昼夜', '四季', '回归线', '地轴'],
  ['星空', '星图', '星座', '恒星', '天狼星', '织女星'],
];

const LABS: readonly Entry[] = [
  {
    group: 'lab', target: '/lab/earth/', title: '地球地理与昼夜实验室',
    sub: '大洲轮廓 · 经纬网 · 13 城市 · 节气与地轴倾角沙盒',
    haystack: '地球 地理 大洲 经纬网 时区 昼夜 四季 回归线 地轴 倾角 晨昏线 太阳高度 earth geo',
  },
  {
    group: 'lab', target: '/lab/moon/', title: '月相与食几何实验室',
    sub: '8 档月相 · 交点线 · 影子锥 · 太空/地球双视角',
    haystack: '月球 月相 日食 月食 交点 影子锥 本影 半影 满月 新月 moon eclipse',
  },
  {
    group: 'lab', target: '/lab/orbits/', title: '人造卫星与近地轨道实验室',
    sub: '天宫 · ISS · Starlink · 北斗 · 风云同步 · 自由轨道沙盒',
    haystack: '卫星 轨道 天宫 空间站 太空站 iss starlink 星链 北斗 gps 同步轨道 geo leo meo sso 覆盖锥 星间链路',
  },
  {
    group: 'lab', target: '/lab/cosmic/', title: '宇宙尺度阶梯实验室',
    sub: '地月 → 太阳系 → 邻域恒星 → 银河系 → 本星系群 → 可观测宇宙',
    haystack: '宇宙 尺度 银河 银河系 本星系群 仙女座 m31 可观测宇宙 宇宙网 哈勃 膨胀 光行时 cosmic',
  },
  {
    group: 'lab', target: '/sky/', title: '真实 2D 星空（5,044 颗星）',
    sub: 'XHIP 亮星 · 89 组国际星座 · 观测地与时区调节',
    haystack: '星空 星图 星座 恒星 天狼星 织女星 xhip celestial sky',
  },
];

const MAX_ROWS = 30;

export interface Palette {
  open(): void;
  close(): void;
  isOpen(): boolean;
}

function expandToken(token: string): string[] {
  const out = [token];
  for (const group of SYNONYMS) {
    if (group.some((word) => word.includes(token) || token.includes(word))) {
      for (const word of group) out.push(word);
    }
  }
  return out;
}

export function createPalette(h: PaletteHandlers): Palette {
  const root = document.getElementById('palette')!;
  const input = document.getElementById('palette-input') as HTMLInputElement;
  const list = document.getElementById('palette-list')!;
  const countEl = document.getElementById('palette-count')!;
  const trigger = document.getElementById('palette-btn')!;
  const filterBar = document.getElementById('palette-filters')!;

  let open = false;
  let rows: Entry[] = [];
  let total = 0;
  let active = 0;
  let filter: Filter = 'all';

  function buildIndex(): Entry[] {
    const units = h.listNarration();
    const narrations: Entry[] = units.map((unit) => {
      const body = BODIES.find((b) => b.id === unit.bodyId);
      const bodyLabel = body ? body.zh : unit.bodyId;
      return {
        group: 'narration',
        target: unit.key,
        title: unit.title,
        sub: `讲解 · ${Math.round(unit.durationS)} 秒 · ${bodyLabel}`,
        haystack: `${unit.key} ${unit.title} ${body?.zh ?? ''} ${body?.en ?? ''} ${unit.bodyId} 讲解 音频 听`.toLowerCase(),
      };
    });
    const bodies: Entry[] = BODIES.map((body) => {
      const kindZh = KIND_ZH[body.kind];
      return {
        group: 'body',
        target: body.id,
        title: body.zh,
        sub: `${body.en} · ${kindZh}`,
        haystack: `${body.zh} ${body.en} ${body.id} ${kindZh} ${body.note}`.toLowerCase(),
      };
    });
    const cities: Entry[] = GEO_CITIES.map((city) => ({
      group: 'city',
      target: city.id,
      title: `${city.name}（${city.region}）`,
      sub: `${Math.abs(city.lat).toFixed(1)}°${city.lat >= 0 ? 'N' : 'S'}, ${Math.abs(city.lon).toFixed(1)}°${city.lon >= 0 ? 'E' : 'W'} · 在地球仪定位`,
      haystack: `${city.id} ${city.name} ${city.region} ${city.note} 地理 城市 坐标 经纬度`.toLowerCase(),
    }));
    const knowledge: Entry[] = KNOWLEDGE_NODES.map((node) => {
      const domain = KNOWLEDGE_DOMAINS.find((item) => item.id === node.domainId)!;
      return {
        group: 'knowledge',
        target: node.id,
        title: node.title,
        sub: `${domain.title} · ${node.status === 'ready' ? '已接入' : '规划中'} · ${node.summary}`,
        haystack: `${node.id} ${node.title} ${node.summary} ${node.aliases.join(' ')} ${node.tags.join(' ')} ${domain.title} ${node.kind} 知识 领域`.toLowerCase(),
      };
    });
    const domains: Entry[] = KNOWLEDGE_DOMAINS.map((domain) => ({
      group: 'domain',
      target: domain.id,
      title: domain.title,
      sub: `${domain.id} · ${domain.question}`,
      haystack: `${domain.id} ${domain.title} ${domain.question} ${domain.summary} 领域`.toLowerCase(),
    }));
    const events: Entry[] = CELESTIAL_EVENTS.map((ev) => ({
      group: 'event',
      target: ev.id,
      title: ev.title,
      sub: `${ev.dateIso.slice(0, 10)} · ${ev.region}`,
      haystack: `${ev.id} ${ev.year} ${ev.title} ${ev.region} ${ev.note} 天象 日全食 月全食 食 穿越`.toLowerCase(),
    }));
    const views = Object.values(VIEWS).map((preset) => ({
      group: 'view' as const,
      target: preset.key,
      title: preset.zh,
      sub: '太阳系取景尺度',
      haystack: `${preset.zh} ${preset.key} 视角 尺度 大小 对比`.toLowerCase(),
    }));
    return [...LABS, ...events, ...narrations, ...bodies, ...cities, ...knowledge, ...domains, ...views];
  }

  let index: Entry[] = buildIndex();

  function match(query: string): Entry[] {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return index.filter((entry) => {
      if (filter !== 'all' && entry.group !== filter) return false;
      if (tokens.length === 0) return true;
      return tokens.every((token) => expandToken(token).some((alt) => entry.haystack.includes(alt)));
    });
  }

  function activate(entry: Entry) {
    close();
    if (entry.group === 'lab') h.openLab(entry.target);
    else if (entry.group === 'event') h.openEvent(entry.target);
    else if (entry.group === 'body') h.selectBody(entry.target);
    else if (entry.group === 'city') h.openCity(entry.target);
    else if (entry.group === 'narration') h.playNarration(entry.target);
    else if (entry.group === 'knowledge') h.openKnowledge(entry.target);
    else if (entry.group === 'domain') h.openKnowledge(undefined, entry.target);
    else h.setView(entry.target as ViewKey);
  }

  function refine(query: string) {
    const hits = match(query);
    total = hits.length;
    rows = hits.slice(0, MAX_ROWS);
    active = 0;
    paint();
  }

  function paint() {
    list.innerHTML = '';
    if (rows.length === 0) {
      const li = document.createElement('li');
      li.className = 'palette-empty';
      li.setAttribute('role', 'presentation');
      li.textContent = `未找到“${input.value.trim()}”——试试搜：星链、天宫、银河系、上海、月食、土星`;
      list.append(li);
    }
    rows.forEach((entry, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.dataset.group = entry.group;
      if (i === active) li.classList.add('is-active');

      const tag = document.createElement('span');
      tag.className = 'p-group';
      tag.textContent = GROUP_ZH[entry.group];

      const main = document.createElement('span');
      main.className = 'p-main';
      const title = document.createElement('span');
      title.className = 'p-title';
      title.textContent = entry.title;
      const sub = document.createElement('span');
      sub.className = 'p-sub';
      sub.textContent = entry.sub;
      main.append(title, sub);

      li.append(tag, main);
      li.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        activate(entry);
      });
      list.append(li);
    });
    const shown = rows.length;
    countEl.textContent = shown === 0
      ? '0 条'
      : total > shown ? `${shown} / ${total} 条` : `${shown} 条`;
    if (shown > 0) {
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    }
  }

  function move(delta: number) {
    if (rows.length === 0) return;
    active = (active + delta + rows.length) % rows.length;
    paint();
  }

  function openPalette() {
    if (open) return;
    index = buildIndex();
    open = true;
    root.hidden = false;
    root.classList.add('is-open');
    input.value = '';
    filter = 'all';
    paintFilters();
    refine('');
    input.focus();
    input.select();
  }

  function close() {
    if (!open) return;
    open = false;
    root.hidden = true;
    root.classList.remove('is-open');
    input.blur();
  }

  function paintFilters() {
    for (const button of filterBar.querySelectorAll<HTMLButtonElement>('[data-filter]')) {
      const selected = button.dataset.filter === filter;
      button.classList.toggle('is-on', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  filterBar.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
    if (!button) return;
    filter = button.dataset.filter as Filter;
    paintFilters();
    refine(input.value);
    input.focus();
  });

  input.addEventListener('input', () => {
    refine(input.value);
  });

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      move(1);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      move(-1);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const entry = rows[active];
      if (entry) activate(entry);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
    }
  });

  input.addEventListener('blur', () => {
    window.setTimeout(() => {
      if (open && !root.contains(document.activeElement) && document.activeElement !== trigger) close();
    }, 120);
  });

  root.addEventListener('pointerdown', (ev) => {
    if (ev.target === root) close();
  });

  window.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'k' || ev.key === 'K')) {
      ev.preventDefault();
      if (open) close();
      else openPalette();
    }
  });

  trigger.addEventListener('click', () => {
    if (open) close();
    else openPalette();
  });

  return {
    open: openPalette,
    close,
    isOpen: () => open,
  };
}
