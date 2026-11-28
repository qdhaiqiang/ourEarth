export type RouteName =
  | 'home'
  | 'earth-lab'
  | 'moon-lab'
  | 'orbit-lab'
  | 'cosmic-lab'
  | 'sky'
  | 'atlas'
  | 'search'
  | 'not-found';

export interface Route {
  name: RouteName;
  path: string;
  title: string;
}

const ROUTES: Record<RouteName, Omit<Route, 'name'>> = {
  home: { path: '/', title: '我们的地球 · 宇宙图集' },
  'earth-lab': { path: '/lab/earth', title: '地球地理实验 · 我们的地球' },
  'moon-lab': { path: '/lab/moon', title: '月相与食实验 · 我们的地球' },
  'orbit-lab': { path: '/lab/orbits', title: '卫星轨道实验 · 我们的地球' },
  'cosmic-lab': { path: '/lab/cosmic', title: '宇宙尺度阶梯 · 我们的地球' },
  sky: { path: '/sky', title: '真实星空 · 我们的地球' },
  atlas: { path: '/atlas', title: '知识星图 · 我们的地球' },
  search: { path: '/search', title: '检索 · 我们的地球' },
  'not-found': { path: '/404', title: '未找到这个坐标 · 我们的地球' },
};

const KNOWN_SUFFIXES = [
  '/lab/earth',
  '/lab/moon',
  '/lab/orbits',
  '/lab/cosmic',
  '/sky',
  '/atlas',
  '/search',
] as const;

function detectBasePath(pathname: string): string {
  const clean = pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '') || '/';
  for (const suffix of KNOWN_SUFFIXES) {
    if (clean === suffix) return '';
    if (clean.endsWith(suffix)) return clean.slice(0, clean.length - suffix.length);
  }
  return clean === '/' ? '' : clean;
}

/** 自动兼容根路径（/）与子路径托管（如 GitHub Pages 的 /ourEarth） */
export const APP_BASE = typeof location !== 'undefined' ? detectBasePath(location.pathname) : '';

export function withBase(path: string): string {
  if (!APP_BASE) return path;
  if (path === APP_BASE || path.startsWith(`${APP_BASE}/`) || path.startsWith(`${APP_BASE}?`)) return path;
  return `${APP_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export function stripBase(pathname: string): string {
  const clean = pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '') || '/';
  if (APP_BASE && clean === APP_BASE) return '/';
  if (APP_BASE && clean.startsWith(`${APP_BASE}/`)) return clean.slice(APP_BASE.length) || '/';
  return clean;
}

export function appAssetUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${APP_BASE}${normalized}`;
}

export function parseRoute(pathname: string): Route {
  const path = stripBase(pathname);
  for (const name of Object.keys(ROUTES) as RouteName[]) {
    if (name !== 'not-found' && ROUTES[name].path === path) {
      return { name, ...ROUTES[name] };
    }
  }
  return { name: 'not-found', ...ROUTES['not-found'] };
}

export interface Router {
  current(): Route;
  navigate(path: string, options?: { replace?: boolean }): void;
  start(handler: (route: Route) => void): void;
}

export function createRouter(): Router {
  let handler: ((route: Route) => void) | null = null;

  function dispatch() {
    handler?.(parseRoute(location.pathname));
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[data-route]');
    if (!anchor || anchor.target === '_blank') return;
    const rawHref = anchor.getAttribute('href') ?? '/';
    const target = rawHref.startsWith('/') ? withBase(rawHref) : rawHref;
    const url = new URL(target, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    dispatch();
  });

  window.addEventListener('popstate', dispatch);

  return {
    current: () => parseRoute(location.pathname),
    navigate(path, options = {}) {
      const target = path.startsWith('/') ? withBase(path) : path;
      const url = new URL(target, location.href);
      if (url.origin !== location.origin) return;
      if (options.replace) history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      else history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
      dispatch();
    },
    start(next) {
      handler = next;
      dispatch();
    },
  };
}

export function replaceQuery(params: Record<string, string | null>): void {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}
