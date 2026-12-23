import * as simpleIcons from 'simple-icons';

const SLUG_ALIASES = {
  css3: 'css',
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  cpp: 'cplusplus',
  'c++': 'cplusplus',
  node: 'nodedotjs',
  nodejs: 'nodedotjs',
  'node.js': 'nodedotjs',
  tailwind: 'tailwindcss',
  'tailwind css': 'tailwindcss',
  next: 'nextdotjs',
  nextjs: 'nextdotjs',
  'next.js': 'nextdotjs',
  vue: 'vuedotjs',
  vuejs: 'vuedotjs',
  nuxt: 'nuxtdotjs',
  express: 'express',
  postgres: 'postgresql',
  mongo: 'mongodb',
  twitter: 'x',
};

// Simple crisp 24x24 line icons when simple-icons does not ship a logo
const LINE_ICONS = {
  java: `
    <path d="M5 10h10v5a5 5 0 0 1-5 5H9a4 4 0 0 1-4-4v-6Z" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M15 11h2.5a2.5 2.5 0 0 1 0 5H15" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M8.5 7c0-1.4 1.5-1.6 1.5-3M12 7c0-1.4 1.5-1.6 1.5-3" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M4 22h14" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round"/>
  `,
  linkedin: `
    <rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="COLOR" stroke-width="1.8"/>
    <path d="M8 10.5v6M8 7.5v.2" fill="none" stroke="COLOR" stroke-width="2" stroke-linecap="round"/>
    <path d="M12 16.5v-6m0 2.2c0-1.5 1.1-2.4 2.4-2.4 1.4 0 2.1.9 2.1 2.5v3.7" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  email: `
    <rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="COLOR" stroke-width="1.8"/>
    <path d="M4 7l8 6 8-6" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  mail: `
    <rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="COLOR" stroke-width="1.8"/>
    <path d="M4 7l8 6 8-6" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  vscode: `
    <path d="M16.5 3.5L21 5.6v12.8l-4.5 2.1L7 12l9.5-8.5Z" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16.5 3.5v17M3.5 8.5L7 12l-3.5 3.5" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  globe: `
    <circle cx="12" cy="12" r="9" fill="none" stroke="COLOR" stroke-width="1.8"/>
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" fill="none" stroke="COLOR" stroke-width="1.6"/>
  `,
  default: `
    <path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5.5l-3 13" fill="none" stroke="COLOR" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  `,
};

function slugToExportKey(slug) {
  const clean = slug.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  return `si${clean[0].toUpperCase()}${clean.slice(1)}`;
}

/**
 * Renders a 24x24 icon positioned at (x, y) scaled to `size`.
 * Uses simple-icons when available; falls back to a clean custom line icon.
 */
export function renderIconSvg(rawSlug, { x = 0, y = 0, size = 24, color = '#E1141A' } = {}) {
  const normalized = String(rawSlug || '').trim().toLowerCase();
  const mapped = SLUG_ALIASES[normalized] || normalized;
  const key = slugToExportKey(mapped);
  const icon = key ? simpleIcons[key] : null;
  const scale = size / 24;

  if (icon?.path) {
    return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})"><path d="${icon.path}" fill="${color}"/></g>`;
  }

  const lineSvg = (LINE_ICONS[mapped] || LINE_ICONS[normalized] || LINE_ICONS.default).replaceAll(
    'COLOR',
    color
  );
  return `<g transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${lineSvg}</g>`;
}
