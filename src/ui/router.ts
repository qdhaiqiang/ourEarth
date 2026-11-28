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

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';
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
    const url = new URL(anchor.href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    dispatch();
  });

  window.addEventListener('popstate', dispatch);

  return {
    current: () => parseRoute(location.pathname),
    navigate(path, options = {}) {
      const url = new URL(path, location.href);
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
