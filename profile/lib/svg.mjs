import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const FONTS_DIR = path.join(ROOT_DIR, 'node_modules/@fontsource/jetbrains-mono/files');

const fontBufferCache = new Map();

async function loadFontBuffer(weight) {
  if (fontBufferCache.has(weight)) return fontBufferCache.get(weight);
  const fileName = `jetbrains-mono-latin-${weight}-normal.woff2`;
  const buf = await fs.readFile(path.join(FONTS_DIR, fileName));
  fontBufferCache.set(weight, buf);
  return buf;
}

/**
 * Subsets JetBrains Mono (400 & 700) to ONLY the characters used in a given card
 * and returns @font-face rules with base64-encoded WOFF2 data URIs.
 */
export async function buildEmbeddedFontCss(regularText = '', boldText = '') {
  const uniqueRegular = [...new Set(String(regularText))].sort().join('');
  const uniqueBold = [...new Set(String(boldText))].sort().join('');

  const rules = [];

  if (uniqueRegular.length > 0) {
    const raw = await loadFontBuffer(400);
    const subset = await subsetFont(raw, uniqueRegular, { targetFormat: 'woff2' });
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${subset.toString(
        'base64'
      )}) format('woff2');}`
    );
  }

  if (uniqueBold.length > 0) {
    const raw = await loadFontBuffer(700);
    const subset = await subsetFont(raw, uniqueBold, { targetFormat: 'woff2' });
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${subset.toString(
        'base64'
      )}) format('woff2');}`
    );
  }

  return rules.join('\n');
}

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else if (lines.length + 1 < maxLines) {
      if (current) lines.push(current);
      current = word;
    } else {
      truncated = true;
      break;
    }
  }
  if (current) lines.push(current);

  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxChars - 3 ? `${last.slice(0, maxChars - 3).trimEnd()}...` : `${last}...`;
  }
  return lines;
}

export function formatNumber(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('en-US');
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return isoDate;
  return `${months[m - 1]} ${d}, ${y}`;
}

export function formatMonthDay(isoDate) {
  if (!isoDate) return '';
  const [, m, d] = isoDate.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!m || !d) return isoDate;
  return `${months[m - 1]} ${d}`;
}

/**
 * Wraps card contents inside a GitHub-safe standalone SVG document.
 */
export async function assembleCardSvg({
  width,
  height,
  title,
  theme,
  regularText = '',
  boldText = '',
  extraCss = '',
  body = '',
  radius = 16,
}) {
  const fontCss = await buildEmbeddedFontCss(regularText, boldText);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style><![CDATA[
    ${fontCss}
    svg { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .sq { transform-box: fill-box; transform-origin: center; }
    ${extraCss}
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; transition: none !important; }
    }
  ]]></style>
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
  ${body}
</svg>
`;
}

export function renderSampleBadge({ x, y, theme }) {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="106" height="22" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="8" y="7" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
    <text x="22" y="15" font-size="10.5" font-weight="700" fill="${theme.secondary}">Sample data</text>
  </g>`;
}
