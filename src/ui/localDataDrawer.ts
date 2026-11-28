import { KNOWLEDGE_NODES } from '../data/knowledge.js';
import type { LocalStore, ScenePreset } from '../data/localStore.js';

export interface LocalDataHandlers {
  savePreset(): { title: string; state: ScenePreset['state'] } | null;
  applyPreset(preset: ScenePreset): void;
  openKnowledge(id: string): void;
}

export interface LocalDataDrawer {
  open(): void;
  close(): void;
  refresh(): void;
}

const nodeTitles = new Map(KNOWLEDGE_NODES.map((node) => [node.id, node.title]));

export function createLocalDataDrawer(store: LocalStore, handlers: LocalDataHandlers): LocalDataDrawer {
  const root = document.getElementById('local-drawer')!;
  const content = document.getElementById('local-data-content')!;
  const status = document.getElementById('local-data-status')!;
  const fileInput = document.getElementById('local-import-file') as HTMLInputElement;
  const trigger = document.getElementById('local-btn')!;
  const closeButton = document.getElementById('local-data-close')!;
  let open = false;

  function section(title: string, count: number): HTMLElement {
    const element = document.createElement('section');
    element.className = 'local-section';
    const heading = document.createElement('h3');
    heading.textContent = `${title} · ${count}`;
    element.append(heading);
    return element;
  }

  function empty(message: string): HTMLParagraphElement {
    const element = document.createElement('p');
    element.className = 'local-empty';
    element.textContent = message;
    return element;
  }

  function knowledgeButton(id: string, time: string): HTMLButtonElement {
    const button = document.createElement('button');
    const title = document.createElement('b');
    title.textContent = nodeTitles.get(id) ?? id;
    const stamp = document.createElement('small');
    stamp.textContent = new Date(time).toLocaleString('zh-CN', { hour12: false });
    button.append(title, stamp);
    button.addEventListener('click', () => handlers.openKnowledge(id));
    return button;
  }

  function render() {
    content.replaceChildren();
    const data = store.data;
    const favorites = section('收藏', data.favorites.length);
    if (data.favorites.length === 0) favorites.append(empty('在知识详情中点击“收藏”，内容会留在这台设备。'));
    else for (const item of data.favorites) favorites.append(knowledgeButton(item.id, item.savedAt));

    const recent = section('最近阅读', data.recent.length);
    if (data.recent.length === 0) recent.append(empty('打开知识节点后，这里会记录最近阅读顺序。'));
    else for (const item of data.recent) recent.append(knowledgeButton(item.id, item.visitedAt));

    const presets = section('视角预设', data.presets.length);
    if (data.presets.length === 0) presets.append(empty('保存当前日期、倍速、尺度和选中天体，随时回到这个观测位置。'));
    else for (const preset of data.presets) {
      const row = document.createElement('div');
      row.className = 'local-preset';
      const apply = document.createElement('button');
      const title = document.createElement('b');
      title.textContent = preset.title;
      const meta = document.createElement('small');
      meta.textContent = `${new Date(preset.state.date).toLocaleDateString('zh-CN')} · ${preset.state.speed} 天/秒`;
      apply.append(title, meta);
      apply.addEventListener('click', () => {
        handlers.applyPreset(preset);
        close();
      });
      const remove = document.createElement('button');
      remove.className = 'local-remove';
      remove.textContent = '删除';
      remove.setAttribute('aria-label', `删除预设 ${preset.title}`);
      remove.addEventListener('click', () => store.deletePreset(preset.id));
      row.append(apply, remove);
      presets.append(row);
    }
    content.append(favorites, recent, presets);
    status.textContent = store.persistent
      ? '仅保存在当前浏览器，不上传、不同步。清理浏览器数据会丢失记录。'
      : '浏览器阻止了本地存储：本次会话仍可操作，但刷新后会丢失，请及时导出。';
  }

  function show() {
    if (open) return;
    open = true;
    render();
    root.hidden = false;
    root.classList.add('is-open');
    closeButton.focus();
  }

  function close() {
    if (!open) return;
    open = false;
    root.hidden = true;
    root.classList.remove('is-open');
    trigger.focus();
  }

  document.getElementById('local-save-preset')!.addEventListener('click', () => {
    const preset = handlers.savePreset();
    if (preset) store.savePreset(preset.title, preset.state);
  });
  document.getElementById('local-export')!.addEventListener('click', () => {
    const blob = new Blob([store.export()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `our-earth-save-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById('local-import')!.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      store.import(await file.text());
      status.textContent = `已合并 ${file.name}；本机较新的记录会保留。`;
    } catch (error) {
      status.textContent = `导入失败，原存档未改变：${(error as Error).message}`;
    } finally {
      fileInput.value = '';
    }
  });
  document.getElementById('local-clear')!.addEventListener('click', () => {
    if (!window.confirm('清空收藏、最近阅读、视角预设和本地设置？此操作无法撤销。')) return;
    store.clear();
    status.textContent = '本地数据已清空。';
  });
  closeButton.addEventListener('click', close);
  trigger.addEventListener('click', () => open ? close() : show());
  root.addEventListener('click', (event) => {
    if (event.target === root) close();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  });
  const unsubscribe = store.subscribe(render);
  window.addEventListener('pagehide', unsubscribe, { once: true });

  return { open: show, close, refresh: render };
}
