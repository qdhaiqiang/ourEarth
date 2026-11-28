import { SOURCES } from '../data/bodies.js';
import { SPACE_MILESTONES, type SpaceMilestone } from '../data/milestones.js';
import {
  KNOWLEDGE_DOMAINS,
  KNOWLEDGE_NODES,
  KNOWLEDGE_RELATIONS,
  type KnowledgeDomain,
  type KnowledgeNode,
} from '../data/knowledge.js';

export interface KnowledgeAtlasHandlers {
  openLab(path: string): void;
  playNarration(idOrKey: string): void;
  selectBody(bodyId: string): void;
  openMilestone?(milestone: SpaceMilestone): void;
  isFavorite(id: string): boolean;
  toggleFavorite(id: string): void;
  visitKnowledge(id: string): void;
  close(): void;
}

export interface KnowledgeAtlas {
  open(): void;
  close(): void;
  selectNode(id: string): void;
  selectDomain(id: string): void;
  isOpen(): boolean;
}

interface Point {
  x: number;
  y: number;
}

const W = 1000;
const H = 700;
const CENTER: Point = { x: W / 2, y: H / 2 };
const DOMAIN_RADIUS = 252;
const KNOWLEDGE_RADIUS = 150;
const readyNodes = KNOWLEDGE_NODES.filter((node) => node.status === 'ready');

function polar(radius: number, angleDeg: number): Point {
  const angle = (angleDeg * Math.PI) / 180;
  return { x: CENTER.x + Math.cos(angle) * radius, y: CENTER.y + Math.sin(angle) * radius };
}

const domainPoints = new Map<string, Point>();
KNOWLEDGE_DOMAINS.forEach((domain, index) => {
  domainPoints.set(domain.id, polar(DOMAIN_RADIUS, -90 + index * (360 / KNOWLEDGE_DOMAINS.length)));
});

const knowledgePoints = new Map<string, Point>();
readyNodes.forEach((node, index) => {
  knowledgePoints.set(node.id, polar(KNOWLEDGE_RADIUS, -90 + index * (360 / readyNodes.length)));
});

function domainById(id: string): KnowledgeDomain {
  return KNOWLEDGE_DOMAINS.find((domain) => domain.id === id)!;
}

function nodeById(id: string): KnowledgeNode {
  return KNOWLEDGE_NODES.find((node) => node.id === id)!;
}

export function createKnowledgeAtlas(handlers: KnowledgeAtlasHandlers): KnowledgeAtlas {
  const root = document.getElementById('knowledge-atlas')!;
  const mapWrap = root.querySelector<HTMLElement>('.knowledge-map-wrap')!;
  const map = document.getElementById('knowledge-map')!;
  const detail = document.getElementById('knowledge-detail')!;
  const closeButton = document.getElementById('knowledge-close') as HTMLButtonElement;
  const searchInput = document.getElementById('atlas-search') as HTMLInputElement | null;
  const favOnlyBtn = document.getElementById('atlas-fav-only') as HTMLButtonElement | null;
  const filterCountEl = document.getElementById('atlas-filter-count');
  const zoomInBtn = document.getElementById('atlas-zoom-in') as HTMLButtonElement | null;
  const zoomOutBtn = document.getElementById('atlas-zoom-out') as HTMLButtonElement | null;
  const zoomResetBtn = document.getElementById('atlas-zoom-reset') as HTMLButtonElement | null;
  const milestonesWrap = document.getElementById('atlas-milestones');

  if (milestonesWrap) {
    milestonesWrap.replaceChildren();
    for (const m of SPACE_MILESTONES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip milestone-chip';
      btn.dataset.milestone = m.id;
      btn.textContent = `${m.year} ${m.title}`;
      btn.title = `${m.agency}（${m.dateIso.slice(0, 10)}）：${m.summary}`;
      btn.addEventListener('click', () => handlers.openMilestone?.(m));
      milestonesWrap.append(btn);
    }
  }

  let open = false;
  let selectedDomainId = 'K01';
  let selectedNodeId: string | null = null;
  let searchQuery = '';
  let favOnly = false;
  let zoom = 1;
  let panX = 0;
  let panY = 0;

  function applyTransform() {
    map.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${zoom.toFixed(3)})`;
  }

  function setZoom(next: number) {
    zoom = Math.max(0.75, Math.min(2.2, next));
    if (Math.abs(zoom - 1) < 0.02 && Math.hypot(panX, panY) < 4) {
      zoom = 1;
      panX = 0;
      panY = 0;
    }
    applyTransform();
  }

  function resetView() {
    zoom = 1;
    panX = 0;
    panY = 0;
    applyTransform();
  }

  function matchingNodeIds(): Set<string> | null {
    const q = searchQuery.trim().toLowerCase();
    if (!q && !favOnly) return null;
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const hits = new Set<string>();
    for (const node of readyNodes) {
      if (favOnly && !handlers.isFavorite(node.id)) continue;
      if (tokens.length > 0) {
        const domain = domainById(node.domainId);
        const hay = `${node.id} ${node.title} ${node.summary} ${node.tags.join(' ')} ${node.aliases.join(' ')} ${domain.title}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) continue;
      }
      hits.add(node.id);
    }
    return hits;
  }

  function renderMap() {
    const matches = matchingNodeIds();
    if (filterCountEl) {
      const count = matches ? matches.size : readyNodes.length;
      filterCountEl.textContent = `${count} / ${readyNodes.length} 节点`;
    }

    const domainLines = KNOWLEDGE_DOMAINS.map((domain) => {
      const point = domainPoints.get(domain.id)!;
      const active = domain.id === selectedDomainId;
      return `<line x1="${CENTER.x}" y1="${CENTER.y}" x2="${point.x}" y2="${point.y}" class="map-spoke${active ? ' is-active' : ''}" style="--node-accent:${domain.accent}" />`;
    }).join('');

    const membershipLines = readyNodes.map((node) => {
      const from = knowledgePoints.get(node.id)!;
      const to = domainPoints.get(node.domainId)!;
      const active = matches ? matches.has(node.id) : node.domainId === selectedDomainId;
      return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" class="map-membership${active ? ' is-active' : ''}" style="--node-accent:${domainById(node.domainId).accent}" />`;
    }).join('');

    const relationLines = KNOWLEDGE_RELATIONS.filter((relation) => knowledgePoints.has(relation.from) && knowledgePoints.has(relation.to)).map((relation) => {
      const from = knowledgePoints.get(relation.from)!;
      const to = knowledgePoints.get(relation.to)!;
      const active = relation.from === selectedNodeId || relation.to === selectedNodeId;
      return `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" class="map-relation${active ? ' is-active' : ''}" />`;
    }).join('');

    const domainButtons = KNOWLEDGE_DOMAINS.map((domain) => {
      const point = domainPoints.get(domain.id)!;
      const count = KNOWLEDGE_NODES.filter((node) => node.domainId === domain.id && node.status === 'ready').length;
      const active = domain.id === selectedDomainId && !matches;
      const dimmed = Boolean(matches && !readyNodes.some((n) => n.domainId === domain.id && matches.has(n.id)));
      return `<button class="map-node map-domain${active ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}" style="left:${(point.x / W) * 100}%;top:${(point.y / H) * 100}%;--node-accent:${domain.accent}" data-domain="${domain.id}" aria-pressed="${active}" aria-label="${domain.title}，${count} 个已接入知识点">
        <span class="node-orb"><i></i></span>
        <span class="node-label">${domain.title}</span>
        <span class="node-count">${count}</span>
      </button>`;
    }).join('');

    const knowledgeButtons = readyNodes.map((node) => {
      const point = knowledgePoints.get(node.id)!;
      const active = node.id === selectedNodeId;
      const isMatch = Boolean(matches?.has(node.id));
      const dimmed = matches
        ? !isMatch
        : node.domainId !== selectedDomainId && selectedNodeId === null;
      return `<button class="map-node map-knowledge${active ? ' is-active' : ''}${isMatch ? ' is-match' : ''}${dimmed ? ' is-dimmed' : ''}" style="left:${(point.x / W) * 100}%;top:${(point.y / H) * 100}%;--node-accent:${domainById(node.domainId).accent}" data-knowledge="${node.id}" aria-pressed="${active}" aria-label="${node.title}">
        <span class="node-orb"><i></i></span>
        <span class="node-label">${node.title}</span>
      </button>`;
    }).join('');

    map.innerHTML = `
      <svg class="map-lines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        ${domainLines}
        ${membershipLines}
        ${relationLines}
      </svg>
      <div class="map-core" aria-hidden="true"><span></span><b>知识</b><small>ATLAS</small></div>
      ${domainButtons}
      ${knowledgeButtons}
    `;
  }

  function renderDetail() {
    const node = selectedNodeId ? nodeById(selectedNodeId) : null;
    if (node) {
      const domain = domainById(node.domainId);
      const related = KNOWLEDGE_RELATIONS.filter((relation) => relation.from === node.id || relation.to === node.id);
      detail.innerHTML = `
        <div class="detail-kicker" style="--node-accent:${domain.accent}">${domain.id} · ${domain.title}</div>
        <h2>${node.title}</h2>
        <p class="detail-summary">${node.summary}</p>
        <div class="detail-tags">${node.tags.map((tag) => `<span>${tag}</span>`).join('')}</div>
        <div class="detail-meta">
          <span>${node.sourceIds.length} 条来源</span>
          <span>${related.length} 条关系</span>
        </div>
        ${related.length ? `<div class="detail-relations"><h3>知识关系</h3>${related.map((relation) => {
          const otherId = relation.from === node.id ? relation.to : relation.from;
          const other = KNOWLEDGE_NODES.find((item) => item.id === otherId);
          return `<button data-knowledge="${otherId}"><span>${relation.relationType}</span><b>${other?.title ?? otherId}</b></button>`;
        }).join('')}</div>` : ''}
        ${node.sourceIds.length ? `<div class="detail-sources"><h3>数据与来源</h3>${node.sourceIds.map((srcId) => {
          const s = SOURCES[srcId];
          if (!s) return `<span>${srcId}</span>`;
          return `<a href="${s.url}" target="_blank" rel="noopener noreferrer"><b>${s.publisher}</b> · ${s.title}<small>核对 ${s.accessed}</small></a>`;
        }).join('')}</div>` : ''}
        <div class="detail-actions">
          ${node.status === 'ready' ? `<button class="ghost${handlers.isFavorite(node.id) ? ' is-on' : ''}" data-action="favorite" data-target="${node.id}" aria-pressed="${handlers.isFavorite(node.id)}">${handlers.isFavorite(node.id) ? '已收藏' : '收藏'}</button>` : ''}
          ${node.labRoute ? `<button class="cta" data-action="lab" data-target="${node.labRoute}">进入实验</button>` : ''}
          ${node.narrationIds?.length ? `<button class="ghost" data-action="narrate" data-target="${node.narrationIds[0]}">播放讲解</button>` : ''}
          ${node.bodyId ? `<button class="ghost" data-action="body" data-target="${node.bodyId}">定位天体</button>` : ''}
        </div>
      `;
      return;
    }

    const matches = matchingNodeIds();
    if (matches) {
      const matchedNodes = readyNodes.filter((n) => matches.has(n.id));
      detail.innerHTML = `
        <div class="detail-kicker" style="--node-accent:var(--corona)">FILTERED ATLAS</div>
        <h2>${favOnly ? '已收藏知识节点' : `筛选：“${searchQuery.trim()}”`}</h2>
        <div class="detail-meta"><span>命中 ${matchedNodes.length} 个节点</span><span>${favOnly ? '收藏筛选已开启' : '全领域匹配'}</span></div>
        <div class="detail-node-list">
          ${matchedNodes.length === 0
            ? `<p class="detail-summary">${favOnly ? '暂无收藏节点。先点选任意知识点并点击“收藏”即可加入。' : '未找到匹配节点，试试“卫星 / 极光 / 银河 / 日食 / 地球”。'}</p>`
            : matchedNodes.map((item) => `<button data-knowledge="${item.id}">
                <span class="list-status">${item.domainId}</span>
                <b>${item.title}</b>
                <small>${item.summary}</small>
              </button>`).join('')}
        </div>
      `;
      return;
    }

    const domain = domainById(selectedDomainId);
    const nodes = KNOWLEDGE_NODES.filter((node) => node.domainId === domain.id);
    const readyCount = nodes.filter((node) => node.status === 'ready').length;
    detail.innerHTML = `
      <div class="detail-kicker" style="--node-accent:${domain.accent}">${domain.id} · 知识领域</div>
      <h2>${domain.title}</h2>
      <p class="detail-question">${domain.question}</p>
      <p class="detail-summary">${domain.summary}</p>
      <div class="detail-meta"><span>${readyCount} 个已接入</span><span>${nodes.length - readyCount} 个规划中</span></div>
      <div class="detail-node-list">
        ${nodes.map((item) => `<button data-knowledge="${item.id}" class="${item.status === 'planned' ? 'is-planned' : ''}">
          <span class="list-status">${item.status === 'ready' ? '已接入' : '规划中'}</span>
          <b>${item.title}</b>
          <small>${item.summary}</small>
        </button>`).join('')}
      </div>
    `;
  }

  function selectDomain(id: string) {
    selectedDomainId = id;
    selectedNodeId = null;
    renderMap();
    renderDetail();
  }

  function selectNode(id: string) {
    const node = KNOWLEDGE_NODES.find((item) => item.id === id);
    if (!node) return;
    selectedNodeId = id;
    selectedDomainId = node.domainId;
    handlers.visitKnowledge(id);
    renderMap();
    renderDetail();
  }

  function show() {
    if (open) return;
    open = true;
    root.hidden = false;
    root.classList.add('is-open');
    renderMap();
    renderDetail();
    closeButton.focus();
  }

  function hide(returnFocus = true) {
    if (!open) return;
    open = false;
    root.classList.remove('is-open');
    root.hidden = true;
    if (returnFocus) document.querySelector<HTMLAnchorElement>('[data-route-name="atlas"]')?.focus();
  }

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    selectedNodeId = null;
    renderMap();
    renderDetail();
  });

  favOnlyBtn?.addEventListener('click', () => {
    favOnly = !favOnly;
    favOnlyBtn.classList.toggle('is-on', favOnly);
    favOnlyBtn.setAttribute('aria-pressed', String(favOnly));
    selectedNodeId = null;
    renderMap();
    renderDetail();
  });

  zoomInBtn?.addEventListener('click', () => setZoom(zoom * 1.2));
  zoomOutBtn?.addEventListener('click', () => setZoom(zoom / 1.2));
  zoomResetBtn?.addEventListener('click', resetView);

  mapWrap.addEventListener('wheel', (event) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    setZoom(zoom * factor);
  }, { passive: false });

  let dragging = false;
  let moved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let startPanX = 0;
  let startPanY = 0;

  mapWrap.addEventListener('pointerdown', (event) => {
    if ((event.target as HTMLElement).closest('.atlas-zoom')) return;
    dragging = true;
    moved = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    startPanX = panX;
    startPanY = panY;
  });
  window.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    if (!moved) return;
    panX = Math.max(-320, Math.min(320, startPanX + dx));
    panY = Math.max(-240, Math.min(240, startPanY + dy));
    applyTransform();
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
  });

  map.addEventListener('click', (event) => {
    if (moved) return;
    const target = event.target as HTMLElement;
    const domainButton = target.closest<HTMLElement>('[data-domain]');
    const knowledgeButton = target.closest<HTMLElement>('[data-knowledge]');
    if (domainButton?.dataset.domain) selectDomain(domainButton.dataset.domain);
    else if (knowledgeButton?.dataset.knowledge) selectNode(knowledgeButton.dataset.knowledge);
  });

  detail.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const knowledgeButton = target.closest<HTMLElement>('[data-knowledge]');
    if (knowledgeButton?.dataset.knowledge) {
      selectNode(knowledgeButton.dataset.knowledge);
      return;
    }
    const action = target.closest<HTMLElement>('[data-action]');
    if (!action?.dataset.action) return;
    if (action.dataset.action === 'favorite') {
      handlers.toggleFavorite(action.dataset.target!);
      renderMap();
      renderDetail();
      return;
    }
    hide(false);
    if (action.dataset.action === 'lab') handlers.openLab(action.dataset.target!);
    else if (action.dataset.action === 'narrate') handlers.playNarration(action.dataset.target!);
    else if (action.dataset.action === 'body') handlers.selectBody(action.dataset.target!);
  });

  closeButton.addEventListener('click', () => handlers.close());
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    handlers.close();
  });

  return {
    open: show,
    close: () => hide(),
    selectNode(id) {
      show();
      selectNode(id);
    },
    selectDomain(id) {
      if (!KNOWLEDGE_DOMAINS.some((domain) => domain.id === id)) return;
      show();
      selectDomain(id);
    },
    isOpen: () => open,
  };
}
