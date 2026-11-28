import { KNOWLEDGE_NODES } from '../data/knowledge.js';
import { BODIES } from './bodies.js';
import type { ViewKey } from '../render/scale.js';

const STORAGE_KEY = 'space-atlas.local-save.v1';
const MAX_IMPORT_BYTES = 1024 * 1024;
const MAX_PRESETS = 12;
const validIds = new Set(KNOWLEDGE_NODES.map((node) => node.id));
const validBodyIds = new Set(BODIES.map((body) => body.id));
const validViews = new Set<ViewKey>(['inner', 'full', 'transneptunian', 'oort', 'compare']);

export interface FavoriteRecord {
  id: string;
  savedAt: string;
}

export interface RecentRecord {
  id: string;
  visitedAt: string;
}

export interface ScenePreset {
  id: string;
  title: string;
  createdAt: string;
  state: {
    date: string;
    speed: number;
    view: ViewKey;
    selected: string | null;
  };
}

export type ThemeId = 'void' | 'red' | 'cyber' | 'daylight';
export type FontScaleId = 'sm' | 'md' | 'lg' | 'xl';

const validThemes = new Set<ThemeId>(['void', 'red', 'cyber', 'daylight']);
const validFontScales = new Set<FontScaleId>(['sm', 'md', 'lg', 'xl']);

export interface LocalSettings {
  sound: boolean;
  ambience: boolean;
  quality?: 'low' | 'high';
  theme?: ThemeId;
  fontScale?: FontScaleId;
}

export interface LocalData {
  schemaVersion: 1;
  updatedAt: string;
  settings: LocalSettings;
  favorites: FavoriteRecord[];
  recent: RecentRecord[];
  presets: ScenePreset[];
}

export interface LocalStore {
  data: LocalData;
  persistent: boolean;
  toggleFavorite(id: string): boolean;
  visit(id: string): void;
  updateSettings(settings: Partial<LocalSettings>): void;
  savePreset(title: string, state: ScenePreset['state']): void;
  deletePreset(id: string): void;
  export(): string;
  import(json: string): void;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

function now(): string {
  return new Date().toISOString();
}

function emptyData(): LocalData {
  return {
    schemaVersion: 1,
    updatedAt: now(),
    settings: { sound: false, ambience: false },
    favorites: [],
    recent: [],
    presets: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isKnowledgeId(value: unknown): value is string {
  return typeof value === 'string' && validIds.has(value);
}

function parsePreset(value: unknown): ScenePreset | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.title !== 'string' || !isTime(value.createdAt) || !isRecord(value.state)) return null;
  const state = value.state;
  if (typeof state.date !== 'string' || !Number.isFinite(Date.parse(state.date))) return null;
  const date = new Date(state.date);
  if (date < new Date('1900-01-01T00:00:00Z') || date > new Date('2050-01-01T00:00:00Z')) return null;
  if (typeof state.speed !== 'number' || !Number.isFinite(state.speed) || state.speed === 0 || Math.abs(state.speed) > 365) return null;
  if (typeof state.view !== 'string' || !validViews.has(state.view as ViewKey)) return null;
  if (state.selected !== null && (typeof state.selected !== 'string' || !validBodyIds.has(state.selected))) return null;
  return {
    id: value.id.slice(0, 80),
    title: value.title.slice(0, 80),
    createdAt: value.createdAt,
    state: {
      date: date.toISOString(),
      speed: state.speed,
      view: state.view as ViewKey,
      selected: state.selected as string | null,
    },
  };
}

function parseData(value: unknown): LocalData {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isTime(value.updatedAt)) throw new Error('存档版本或更新时间无效');
  if (!isRecord(value.settings) || typeof value.settings.sound !== 'boolean' || typeof value.settings.ambience !== 'boolean') throw new Error('设置字段无效');
  const q = value.settings.quality;
  if (q !== undefined && q !== 'low' && q !== 'high') throw new Error('画质设置无效');
  const th = value.settings.theme;
  if (th !== undefined && (typeof th !== 'string' || !validThemes.has(th as ThemeId))) throw new Error('主题设置无效');
  const fs = value.settings.fontScale;
  if (fs !== undefined && (typeof fs !== 'string' || !validFontScales.has(fs as FontScaleId))) throw new Error('字号设置无效');
  if (!Array.isArray(value.favorites) || !Array.isArray(value.recent) || !Array.isArray(value.presets)) throw new Error('收藏、最近阅读或预设字段无效');
  if (value.favorites.length > 100 || value.recent.length > 100 || value.presets.length > 100) throw new Error('存档记录数量超出限制');
  const favorites = value.favorites.map((item) => {
    if (!isRecord(item) || !isKnowledgeId(item.id) || !isTime(item.savedAt)) throw new Error('收藏记录包含无效知识 ID 或时间');
    return { id: item.id, savedAt: item.savedAt };
  });
  const recent = value.recent.map((item) => {
    if (!isRecord(item) || !isKnowledgeId(item.id) || !isTime(item.visitedAt)) throw new Error('最近阅读包含无效知识 ID 或时间');
    return { id: item.id, visitedAt: item.visitedAt };
  });
  const presets = value.presets.map(parsePreset);
  if (presets.some((preset) => preset === null)) throw new Error('场景预设字段无效');
  return {
    schemaVersion: 1,
    updatedAt: value.updatedAt,
    settings: {
      sound: value.settings.sound,
      ambience: value.settings.ambience,
      ...(q ? { quality: q } : {}),
      ...(th ? { theme: th as ThemeId } : {}),
      ...(fs ? { fontScale: fs as FontScaleId } : {}),
    },
    favorites,
    recent,
    presets: presets as ScenePreset[],
  };
}

function latestById<T extends { id: string }>(local: T[], incoming: T[], time: (item: T) => string): T[] {
  const merged = new Map(local.map((item) => [item.id, item]));
  for (const item of incoming) {
    const current = merged.get(item.id);
    if (!current || Date.parse(time(item)) > Date.parse(time(current))) merged.set(item.id, item);
  }
  return [...merged.values()];
}

export function createLocalStore(): LocalStore {
  let persistent = true;
  let data = emptyData();
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) data = parseData(JSON.parse(stored));
    else {
      data.settings.sound = localStorage.getItem('atlas.sound') === '1';
      data.settings.ambience = localStorage.getItem('atlas.ambience') === '1';
    }
  } catch {
    persistent = false;
  }
  const listeners = new Set<() => void>();

  function emit() {
    data.updatedAt = now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      persistent = false;
    }
    for (const listener of listeners) listener();
  }

  return {
    get data() { return data; },
    get persistent() { return persistent; },
    toggleFavorite(id) {
      if (!validIds.has(id)) return false;
      const existing = data.favorites.some((item) => item.id === id);
      data.favorites = existing
        ? data.favorites.filter((item) => item.id !== id)
        : [{ id, savedAt: now() }, ...data.favorites].slice(0, 100);
      emit();
      return !existing;
    },
    visit(id) {
      if (!validIds.has(id)) return;
      data.recent = [{ id, visitedAt: now() }, ...data.recent.filter((item) => item.id !== id)].slice(0, 30);
      emit();
    },
    updateSettings(settings) {
      data.settings = { ...data.settings, ...settings };
      emit();
    },
    savePreset(title, state) {
      const cleanTitle = title.trim().slice(0, 80) || '未命名视角';
      const preset = parsePreset({ id: crypto.randomUUID(), title: cleanTitle, createdAt: now(), state });
      if (!preset) throw new Error('当前视角无法保存');
      data.presets = [preset, ...data.presets].slice(0, MAX_PRESETS);
      emit();
    },
    deletePreset(id) {
      data.presets = data.presets.filter((preset) => preset.id !== id);
      emit();
    },
    export() {
      return JSON.stringify({
        format: 'space-atlas-local-save',
        schemaVersion: 1,
        exportedAt: now(),
        siteVersion: '2026-11-27.1',
        data,
      }, null, 2);
    },
    import(json) {
      if (new TextEncoder().encode(json).byteLength > MAX_IMPORT_BYTES) throw new Error('文件超过 1 MB 限制');
      const envelope: unknown = JSON.parse(json);
      if (!isRecord(envelope) || envelope.format !== 'space-atlas-local-save' || envelope.schemaVersion !== 1 || !isRecord(envelope.data)) throw new Error('不是有效的宇宙图集存档');
      const incoming = parseData(envelope.data);
      data.settings = Date.parse(incoming.updatedAt) > Date.parse(data.updatedAt) ? incoming.settings : data.settings;
      data.favorites = latestById(data.favorites, incoming.favorites, (item) => item.savedAt);
      data.recent = latestById(data.recent, incoming.recent, (item) => item.visitedAt);
      data.presets = latestById(data.presets, incoming.presets, (item) => item.createdAt).slice(0, MAX_PRESETS);
      emit();
    },
    clear() {
      data = emptyData();
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
