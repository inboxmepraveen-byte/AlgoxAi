// 🌟 SPA URL ROUTING MAPPING FOR ALGOXAI
// Enables distinct URLs for each page (e.g. /overview, /screener, /journal, /cpr, /harmonic)
// while keeping full Single Page Application (SPA) speed and zero page reload.

export const ROUTE_MAP = {
  '/': { mainTab: 'Markets & Tools', subTab: 'Overview' },
  '/overview': { mainTab: 'Markets & Tools', subTab: 'Overview' },
  '/screener': { mainTab: 'Markets & Tools', subTab: 'Market Screener' },
  '/market-screener': { mainTab: 'Markets & Tools', subTab: 'Market Screener' },
  '/heatmap': { mainTab: 'Markets & Tools', subTab: 'Market Heatmap' },
  '/market-heatmap': { mainTab: 'Markets & Tools', subTab: 'Market Heatmap' },
  '/journal': { mainTab: 'Markets & Tools', subTab: 'Trading Journal' },
  '/trading-journal': { mainTab: 'Markets & Tools', subTab: 'Trading Journal' },
  '/cpr': { mainTab: 'Built-in Indicators', subTab: 'CPR Strategy' },
  '/cpr-strategy': { mainTab: 'Built-in Indicators', subTab: 'CPR Strategy' },
  '/harmonic': { mainTab: 'Built-in Indicators', subTab: 'Harmonic Strategy' },
  '/harmonic-strategy': { mainTab: 'Built-in Indicators', subTab: 'Harmonic Strategy' },
  '/algo': { mainTab: 'Algo Trading', subTab: 'Algo Activation' },
  '/positions': { mainTab: 'Algo Trading', subTab: 'Positions & Algo' },
  '/copy-trading': { mainTab: 'Copy Trading', subTab: 'All Clients' }
};

export const SUBTAB_TO_PATH = {
  'Overview': '/overview',
  'Market Screener': '/screener',
  'Market Heatmap': '/heatmap',
  'Trading Journal': '/journal',
  'CPR Strategy': '/cpr',
  'Harmonic Strategy': '/harmonic',
  'Algo Activation': '/algo',
  'Positions & Algo': '/positions',
  'All Clients': '/copy-trading'
};

export const MAINTAB_DEFAULT_PATH = {
  'Markets & Tools': '/overview',
  'Built-in Indicators': '/cpr',
  'Algo Trading': '/algo',
  'Copy Trading': '/copy-trading'
};

export function getTabFromPathname(pathname) {
  const normalized = (pathname || '/').toLowerCase().replace(/\/$/, '') || '/';
  if (ROUTE_MAP[normalized]) {
    return ROUTE_MAP[normalized];
  }
  return { mainTab: 'Markets & Tools', subTab: 'Overview' };
}

export function updateUrlForTab(subTab, mainTab) {
  const targetPath = SUBTAB_TO_PATH[subTab] || (mainTab ? MAINTAB_DEFAULT_PATH[mainTab] : '/overview');
  if (window.location.pathname !== targetPath) {
    window.history.pushState({ mainTab, subTab }, '', targetPath);
  }
}
