import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderIconSvg } from './lib/icons.mjs';
import { buildPixelNameGrid } from './lib/pixel-font.mjs';
import { buildPortraitMatrix } from './lib/portrait.mjs';
import { buildSampleData } from './lib/sample-data.mjs';
import {
  assembleCardSvg,
  esc,
  formatMonthDay,
  formatNumber,
  formatShortDate,
  renderSampleBadge,
  wrapText,
} from './lib/svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT_DIR, 'README.md');

const DEFAULT_COLORS = {
  light: {
    card: '#FBF3EC',
    border: '#EAD3CC',
    text: '#1E0B0C',
    secondary: '#7A5E5A',
    squares: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
  },
  dark: {
    card: '#140A0B',
    border: '#2E1A1C',
    text: '#FBF3EC',
    secondary: '#A98F8B',
    squares: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
  },
};

// 7 portrait shades per mode.
// Light mode: shade 1 (bright highlight) -> shade 7 (darkest hair/eyes) gets darker.
// Dark mode: FLIPPED so shade 1 (bright skin highlight) is luminous & shade 7 (dark hair/eyes) stays deep shadow.
const PORTRAIT_SHADES = {
  light: ['#F7D0C9', '#F4B4AA', '#F09187', '#E8655E', '#D91920', '#9E0B11', '#540508'],
  dark: ['#FF9497', '#FF6468', '#E92B30', '#C41319', '#941015', '#680C11', '#3B0A0E'],
};

// Distinct harmonious shades for the 10x10 language grid (up to 6 slices)
const LANG_PALETTE = {
  light: ['#E1141A', '#9A0B10', '#F08A80', '#D97706', '#6D4C52', '#B59B95'],
  dark: ['#FF5A5E', '#E1141A', '#FF9F68', '#C94A6A', '#9A1218', '#7A5E5A'],
};

const LANG_DOT_COLORS = {
  JavaScript: '#EAB308',
  TypeScript: '#3178C6',
  Python: '#3572A5',
  PHP: '#6366F1',
  'C++': '#F34B7D',
  C: '#555555',
  Java: '#B07219',
  HTML: '#E34C26',
  CSS: '#563D7C',
  Go: '#00ADD8',
  Rust: '#DEA584',
  Shell: '#89E051',
};

function seededRandom(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shortCommitHash(message, date) {
  return crypto.createHash('sha1').update(`${message}|${date}`).digest('hex').slice(0, 7);
}

// ============================================================================
// CARD 1: HEADER (1280 x 420)
// ============================================================================
async function renderHeaderCard(config, portraitMatrix, mode, theme) {
  const W = 1280;
  const H = 420;
  const shades = PORTRAIT_SHADES[mode];
  const emptyColor = theme.squares[0];
  const duration = 13;

  // --- Left: 40x40 portrait mosaic ---
  const frameX = 32;
  const frameY = 26;
  const frameSize = 368;
  const pStartX = 39;
  const pStartY = 33;
  const pPitch = 8.9;
  const pSq = 7.4;

  const portraitRects = [];
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const shadeIdx = portraitMatrix[y][x];
      const rx = (pStartX + x * pPitch).toFixed(1);
      const ry = (pStartY + y * pPitch).toFixed(1);
      if (shadeIdx === 0) {
        portraitRects.push(
          `<rect x="${rx}" y="${ry}" width="${pSq}" height="${pSq}" rx="1.8" fill="${emptyColor}"/>`
        );
      } else {
        const wave = Math.min(23, Math.floor((x + y) / 3.35));
        const fill = shades[shadeIdx - 1];
        // Subtle empty square underneath so clearing reveals the contribution grid cleanly
        portraitRects.push(
          `<rect x="${rx}" y="${ry}" width="${pSq}" height="${pSq}" rx="1.8" fill="${emptyColor}"/>`
        );
        portraitRects.push(
          `<rect class="sq p-w${wave}" x="${rx}" y="${ry}" width="${pSq}" height="${pSq}" rx="1.8" fill="${fill}"/>`
        );
      }
    }
  }

  // --- Right: 5x7 pixel-font name on a contribution grid ---
  const { grid, rows, cols } = buildPixelNameGrid(config.name, 2, 2);
  const gridBoxX = 432;
  const gridBoxY = 40;
  const gridBoxW = 812;
  const gridBoxH = 188;

  const pitch = Math.min(gridBoxW / cols, gridBoxH / rows);
  const gSq = Number((pitch * 0.81).toFixed(2));
  const gRx = Number(Math.max(2, gSq * 0.22).toFixed(2));
  const actualW = cols * pitch - (pitch - gSq);
  const actualH = rows * pitch - (pitch - gSq);
  const gOriginX = gridBoxX + (gridBoxW - actualW) / 2;
  const gOriginY = gridBoxY + (gridBoxH - actualH) / 2;

  const rng = seededRandom(420505);
  const nameBgRects = [];
  const nameFgRects = [];
  const nameSweepRects = [];
  const litColor = mode === 'light' ? theme.squares[3] : theme.squares[4];
  const litDeepColor = mode === 'light' ? theme.squares[4] : theme.squares[3];
  const sweepColor = mode === 'light' ? '#FFF8F6' : '#FFFFFF';

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = (gOriginX + c * pitch).toFixed(1);
      const y = (gOriginY + r * pitch).toFixed(1);
      const isLetter = grid[r][c];
      const randRoll = rng();
      const bgLevel = randRoll < 0.42 ? 0 : randRoll < 0.68 ? 1 : randRoll < 0.88 ? 2 : 3;

      // Always render base empty square
      nameBgRects.push(
        `<rect x="${x}" y="${y}" width="${gSq}" height="${gSq}" rx="${gRx}" fill="${emptyColor}"/>`
      );

      // Initial random contribution graph layer that fades down when the name lights up
      if (bgLevel > 0) {
        nameBgRects.push(
          `<rect class="n-bg" x="${x}" y="${y}" width="${gSq}" height="${gSq}" rx="${gRx}" fill="${theme.squares[bgLevel]}"/>`
        );
      }

      if (isLetter) {
        // Slight vertical tonal nuance across the 7 rows of each letter
        const fill = r <= 4 ? litColor : litDeepColor;
        const colDelay = (0.75 + c * 0.032).toFixed(3);
        const sweepDelay = (3.1 + (c + r * 0.4) * 0.028).toFixed(3);
        nameFgRects.push(
          `<rect class="sq n-lit" style="animation-delay:${colDelay}s" x="${x}" y="${y}" width="${gSq}" height="${gSq}" rx="${gRx}" fill="${fill}"/>`
        );
        nameSweepRects.push(
          `<rect class="n-sweep" style="animation-delay:${sweepDelay}s" x="${x}" y="${y}" width="${gSq}" height="${gSq}" rx="${gRx}" fill="${sweepColor}"/>`
        );
      }
    }
  }

  // --- Role & Location underneath ---
  const roleLines = wrapText(config.role, 72, 2);
  const roleTextSvg = roleLines
    .map(
      (line, idx) =>
        `<text x="434" y="${282 + idx * 27}" font-size="18" font-weight="700" fill="${theme.text}">${esc(line)}</text>`
    )
    .join('\n    ');

  const metaY = roleLines.length > 1 ? 354 : 336;
  const locationText = config.location || '';
  const handleText = `@${config.username}`;
  const fullNameText = config.fullName || config.name;

  // Legend squares on the right of the divider
  const legendSquares = theme.squares
    .map(
      (col, idx) =>
        `<rect x="${1144 + idx * 14}" y="240" width="10" height="10" rx="2.2" fill="${col}"/>`
    )
    .join('');

  // Generate 24 portrait wave rules
  const waveRules = Array.from({ length: 24 }, (_, w) => {
    const delay = (w * 0.055).toFixed(3);
    return `.p-w${w}{animation:pPop ${duration}s ease-in-out ${delay}s infinite;}`;
  }).join('\n    ');

  const extraCss = `
    ${waveRules}
    @keyframes pPop {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      6% { opacity: 1; transform: scale(1.06); }
      8%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    .n-bg { opacity: 0.16; animation: bgGraph ${duration}s ease-in-out infinite; }
    @keyframes bgGraph {
      0%, 8% { opacity: 0.92; }
      18%, 82% { opacity: 0.16; }
      90%, 100% { opacity: 0.92; }
    }
    .n-lit { opacity: 1; animation: nameLight ${duration}s ease-in-out infinite; }
    @keyframes nameLight {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      6% { opacity: 1; transform: scale(1.1); }
      9%, 80% { opacity: 1; transform: scale(1); }
      86%, 100% { opacity: 0; transform: scale(0.3); }
    }
    .n-sweep { opacity: 0; animation: nameSweep ${duration}s ease-in-out infinite; }
    @keyframes nameSweep {
      0%, 4% { opacity: 0; }
      8% { opacity: 0.62; }
      14%, 44% { opacity: 0; }
      48% { opacity: 0.42; }
      54%, 100% { opacity: 0; }
    }
    .hdr-meta { opacity: 1; animation: metaFade ${duration}s ease-in-out infinite; }
    @keyframes metaFade {
      0%, 10% { opacity: 0; transform: translateY(6px); }
      17%, 82% { opacity: 1; transform: translateY(0); }
      90%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  // Location pin line icon (16x16)
  const pinIcon = `
    <g transform="translate(434, ${metaY - 13}) scale(0.68)">
      <path d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10Z" fill="none" stroke="${theme.squares[3]}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="10" y="9" width="4" height="4" rx="1" fill="${theme.squares[3]}"/>
    </g>`;

  const handlePillW = Math.max(108, handleText.length * 9 + 28);
  const handlePillX = 1244 - handlePillW;

  const body = `
  <!-- Left 40x40 portrait frame -->
  <rect x="${frameX}" y="${frameY}" width="${frameSize}" height="${frameSize}" rx="12" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  <g>${portraitRects.join('')}</g>

  <!-- Right pixel-font name grid -->
  <g>${nameBgRects.join('')}${nameFgRects.join('')}${nameSweepRects.join('')}</g>

  <!-- Divider & mini graph scale -->
  <line x1="434" y1="245" x2="1096" y2="245" stroke="${theme.border}" stroke-width="1.2"/>
  <text x="1136" y="249" text-anchor="end" font-size="10.5" fill="${theme.secondary}">Less</text>
  ${legendSquares}
  <text x="1220" y="249" font-size="10.5" fill="${theme.secondary}">More</text>

  <!-- Role & Location -->
  <g class="hdr-meta">
    ${roleTextSvg}
    ${pinIcon}
    <text x="456" y="${metaY}" font-size="14" fill="${theme.secondary}">${esc(locationText)}</text>
    <text x="434" y="388" font-size="12.5" fill="${theme.secondary}">${esc(fullNameText)}</text>
    <rect x="${handlePillX}" y="${metaY - 19}" width="${handlePillW}" height="28" rx="7" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
    <rect x="${handlePillX + 10}" y="${metaY - 9}" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
    <text x="${handlePillX + 24}" y="${metaY}" font-size="13" font-weight="700" fill="${theme.text}">${esc(handleText)}</text>
  </g>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: `${fullNameText} — GitHub Profile Header`,
    theme,
    regularText: `${locationText} ${fullNameText} Less More`,
    boldText: `${roleLines.join(' ')} ${handleText}`,
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 2: ABOUT (git log --graph, 1280 x dynamic)
// ============================================================================
async function renderAboutCard(config, mode, theme) {
  const W = 1280;
  const commits = (config.about || []).slice(0, 6);
  const rowHeight = 56;
  const topOffset = 88;
  const H = Math.max(280, topOffset + commits.length * rowHeight + 28);
  const duration = 12;

  const lineStartY = topOffset + 12;
  const lineEndY = topOffset + (commits.length - 1) * rowHeight + 12;
  const lineLen = Math.max(10, lineEndY - lineStartY);

  const regularChars = [];
  const boldChars = ['$ git log --graph --oneline', 'main', '(HEAD -> main)'];

  const rowsSvg = commits
    .map((item, idx) => {
      const hash = shortCommitHash(item.message, item.date);
      const y = topOffset + idx * rowHeight;
      const isHead = idx === 0;
      const delay = (0.3 + idx * 0.42).toFixed(2);
      const nodeColor = isHead
        ? theme.squares[3]
        : idx === 1
          ? theme.squares[2]
          : theme.squares[1];
      const msgX = isHead ? 304 : 164;
      const maxMsgChars = isHead ? 78 : 94;
      const msg =
        item.message.length > maxMsgChars
          ? `${item.message.slice(0, maxMsgChars - 3).trimEnd()}...`
          : item.message;

      regularChars.push(msg, item.date);
      boldChars.push(hash);

      const datePillW = Math.max(66, item.date.length * 8.2 + 22);
      const datePillX = W - 36 - datePillW;

      const headBadge = isHead
        ? `<rect x="158" y="${y - 2}" width="132" height="26" rx="6" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1.2"/>
           <text x="224" y="${y + 15}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.squares[3]}">(HEAD -&gt; main)</text>`
        : '';

      const headHalo = isHead
        ? `<rect x="46" y="${y}" width="22" height="22" rx="5.5" fill="none" stroke="${theme.squares[3]}" stroke-width="1.4" opacity="0.5"/>`
        : '';

      return `
      <g class="log-row" style="animation-delay:${delay}s">
        ${headHalo}
        <rect x="50" y="${y + 4}" width="14" height="14" rx="3.5" fill="${nodeColor}" stroke="${theme.card}" stroke-width="2"/>
        <text x="82" y="${y + 16}" font-size="14" font-weight="700" fill="${theme.squares[3]}">${esc(hash)}</text>
        ${headBadge}
        <text x="${msgX}" y="${y + 16}" font-size="14.5" fill="${theme.text}">${esc(msg)}</text>
        <rect x="${datePillX}" y="${y - 1}" width="${datePillW}" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
        <text x="${datePillX + datePillW / 2}" y="${y + 15}" text-anchor="middle" font-size="12" fill="${theme.secondary}">${esc(item.date)}</text>
      </g>`;
    })
    .join('\n');

  const extraCss = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch ${duration}s ease-in-out infinite;
    }
    @keyframes drawBranch {
      0%, 2% { stroke-dashoffset: ${lineLen}; opacity: 0.4; }
      20%, 82% { stroke-dashoffset: 0; opacity: 1; }
      90%, 100% { stroke-dashoffset: ${lineLen}; opacity: 0.4; }
    }
    .log-row {
      opacity: 1;
      animation: rowReveal ${duration}s ease-out infinite;
    }
    @keyframes rowReveal {
      0%, 2% { opacity: 0; transform: translateX(-10px); }
      8%, 80% { opacity: 1; transform: translateX(0); }
      88%, 100% { opacity: 0; transform: translateX(-10px); }
    }
  `;

  const body = `
  <!-- Terminal header bar -->
  <path d="M 1 16 Q 1 1 16 1 L ${W - 16} 1 Q ${W - 1} 1 ${W - 1} 16 L ${W - 1} 52 L 1 52 Z" fill="${theme.squares[0]}" opacity="0.55"/>
  <line x1="1" y1="52" x2="${W - 1}" y2="52" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="28" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <rect x="46" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[2]}"/>
  <rect x="64" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[1]}"/>
  <text x="92" y="31" font-size="13.5" font-weight="700" fill="${theme.text}">$ git log --graph --oneline</text>

  <rect x="${W - 102}" y="14" width="72" height="24" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="${W - 92}" y="22" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
  <text x="${W - 78}" y="30" font-size="12" font-weight="700" fill="${theme.text}">main</text>

  <!-- Vertical git branch line -->
  <line class="branch-line" x1="57" y1="${lineStartY}" x2="57" y2="${lineEndY}" stroke="${theme.squares[2]}" stroke-width="2.6" stroke-linecap="round"/>

  <!-- Commit rows -->
  ${rowsSvg}
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'About — git log graph',
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 3: STACK (8 square tiles per row, 1280 x dynamic)
// ============================================================================
async function renderStackCard(config, mode, theme) {
  const W = 1280;
  const items = (config.stack || []).slice(0, 16);
  const colsPerRow = 8;
  const tileSize = 136;
  const gap = 16;
  const numRows = Math.max(1, Math.ceil(items.length / colsPerRow));
  const topY = 76;
  const H = topY + numRows * tileSize + (numRows - 1) * gap + 34;
  const duration = 12;

  const iconColor = mode === 'light' ? theme.squares[3] : theme.squares[4];
  const boldChars = ['TECH STACK'];
  const regularChars = [`${items.length} tools`];

  const tilesSvg = items
    .map((tool, idx) => {
      const row = Math.floor(idx / colsPerRow);
      const col = idx % colsPerRow;
      const itemsInRow = Math.min(colsPerRow, items.length - row * colsPerRow);
      const rowWidth = itemsInRow * tileSize + (itemsInRow - 1) * gap;
      const rowStartX = (W - rowWidth) / 2;

      const x = rowStartX + col * (tileSize + gap);
      const y = topY + row * (tileSize + gap);
      const delay = (0.15 + idx * 0.11).toFixed(2);
      const label = tool.name || tool.icon;
      boldChars.push(label);

      const iconSvg = renderIconSvg(tool.icon || tool.name, {
        x: x + 46,
        y: y + 28,
        size: 44,
        color: iconColor,
      });

      return `
      <g class="sq tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="12" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.3"/>
        <rect x="${x + tileSize - 24}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${theme.squares[1]}"/>
        <rect x="${x + tileSize - 15}" y="${y + 10}" width="6" height="6" rx="1.5" fill="${theme.squares[2]}"/>
        <rect x="${x + tileSize - 15}" y="${y + 19}" width="6" height="6" rx="1.5" fill="${theme.squares[3]}"/>
        ${iconSvg}
        <text x="${x + tileSize / 2}" y="${y + 106}" text-anchor="middle" font-size="13" font-weight="700" fill="${theme.text}">${esc(label)}</text>
      </g>`;
    })
    .join('\n');

  const extraCss = `
    .tile {
      opacity: 1;
      animation: tileFlip ${duration}s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes tileFlip {
      0%, 2% { opacity: 0; transform: scaleX(0); }
      7% { opacity: 1; transform: scaleX(1.04); }
      10%, 82% { opacity: 1; transform: scaleX(1); }
      89%, 100% { opacity: 0; transform: scaleX(0); }
    }
  `;

  const body = `
  <!-- Section header -->
  <rect x="36" y="28" width="9" height="9" rx="2" fill="${theme.squares[2]}"/>
  <rect x="48" y="28" width="9" height="9" rx="2" fill="${theme.squares[3]}"/>
  <rect x="36" y="40" width="9" height="9" rx="2" fill="${theme.squares[3]}"/>
  <rect x="48" y="40" width="9" height="9" rx="2" fill="${theme.squares[4]}"/>
  <text x="68" y="44" font-size="16" font-weight="700" fill="${theme.text}">TECH STACK</text>

  <rect x="${W - 118}" y="26" width="82" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
  <text x="${W - 77}" y="42" text-anchor="middle" font-size="12" fill="${theme.secondary}">${items.length} tools</text>

  <!-- 8-per-row square tiles -->
  ${tilesSvg}
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Tech Stack',
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 4: STATS (half width, 630 x 360)
// ============================================================================
async function renderStatsCard(data, mode, theme) {
  const W = 630;
  const H = 360;
  const duration = 12;
  const s = data.stats || {};

  const metrics = [
    { label: 'Commits', value: s.commits ?? 0 },
    { label: 'PRs', value: s.prs ?? 0 },
    { label: 'Issues', value: s.issues ?? 0 },
    { label: 'Stars', value: s.stars ?? 0 },
    { label: 'Repos', value: s.repos ?? 0 },
  ];

  const maxBlocks = 10;
  const maxVal = Math.max(100, ...metrics.map((m) => m.value));
  const baseY = 294;
  const blockW = 56;
  const blockH = 13;
  const blockGap = 4;
  const pitchY = blockH + blockGap;

  const boldChars = ['GITHUB STATS'];
  const regularChars = ['log scale', 'Sample data'];

  if (Number.isFinite(s.followers) && s.followers > 0) {
    regularChars.push(`${formatNumber(s.followers)} followers`);
  }

  const towersSvg = metrics
    .map((metric, colIdx) => {
      const cx = 95 + colIdx * 110;
      const x = cx - blockW / 2;
      const numStr = formatNumber(metric.value);
      boldChars.push(numStr);
      regularChars.push(metric.label);

      const blocks =
        metric.value <= 0
          ? 0
          : Math.max(
              1,
              Math.min(
                maxBlocks,
                Math.round((Math.log10(metric.value + 1) / Math.log10(maxVal + 1)) * maxBlocks)
              )
            );

      const parts = [];
      // Faint background grid slots (10 slots tall)
      for (let b = 0; b < maxBlocks; b += 1) {
        const by = baseY - (b + 1) * pitchY + blockGap;
        parts.push(
          `<rect x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[0]}" opacity="0.48"/>`
        );
      }

      // Active stacked blocks dropping in bottom-to-top
      for (let b = 0; b < blocks; b += 1) {
        const by = baseY - (b + 1) * pitchY + blockGap;
        const ratio = blocks === 1 ? 1 : b / (maxBlocks - 1);
        const shadeIdx = ratio < 0.25 ? 1 : ratio < 0.55 ? 2 : ratio < 0.85 ? 3 : 4;
        const delay = (0.2 + colIdx * 0.14 + b * 0.085).toFixed(3);
        parts.push(
          `<rect class="sq blk" style="animation-delay:${delay}s" x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[shadeIdx]}"/>`
        );
      }

      // Exact number sitting right above the tower
      const topY = baseY - blocks * pitchY - 8;
      const numDelay = (0.32 + colIdx * 0.14 + blocks * 0.085).toFixed(3);
      parts.push(
        `<text class="val-num" style="animation-delay:${numDelay}s" x="${cx}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" fill="${theme.text}">${esc(numStr)}</text>`
      );

      // Metric label below baseline
      parts.push(
        `<text x="${cx}" y="324" text-anchor="middle" font-size="12.5" fill="${theme.secondary}">${esc(metric.label)}</text>`
      );

      return parts.join('\n    ');
    })
    .join('\n');

  const extraCss = `
    .blk {
      opacity: 1;
      animation: blockDrop ${duration}s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes blockDrop {
      0%, 2% { opacity: 0; transform: translateY(-28px); }
      7% { opacity: 1; transform: translateY(1.5px); }
      9%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(-14px); }
    }
    .val-num {
      opacity: 1;
      animation: numPop ${duration}s ease-out infinite;
    }
    @keyframes numPop {
      0%, 2% { opacity: 0; transform: translateY(-6px); }
      7%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(-6px); }
    }
  `;

  const topRightBadge = data.isSample
    ? renderSampleBadge({ x: W - 134, y: 24, theme })
    : Number.isFinite(s.followers)
      ? `<text x="${W - 32}" y="40" text-anchor="end" font-size="12" fill="${theme.secondary}">${esc(formatNumber(s.followers))} followers</text>`
      : '';

  const body = `
  <!-- Header -->
  <rect x="32" y="36" width="8" height="10" rx="2" fill="${theme.squares[1]}"/>
  <rect x="43" y="30" width="8" height="16" rx="2" fill="${theme.squares[2]}"/>
  <rect x="54" y="24" width="8" height="22" rx="2" fill="${theme.squares[3]}"/>
  <text x="74" y="42" font-size="15.5" font-weight="700" fill="${theme.text}">GITHUB STATS</text>
  ${topRightBadge}

  <!-- Baseline -->
  <line x1="36" y1="${baseY + 6}" x2="${W - 36}" y2="${baseY + 6}" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Stacked block towers -->
  ${towersSvg}

  <text x="${W - 36}" y="344" text-anchor="end" font-size="10.5" fill="${theme.secondary}" opacity="0.8">log scale</text>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'GitHub Stats',
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 5: LANGUAGES (half width, 630 x 360, 10x10 = 100% grid)
// ============================================================================
function allocateHundredSquares(languages) {
  const valid = (languages || []).filter((l) => (l.bytes || l.percent || 0) > 0);
  if (valid.length === 0) {
    return [{ name: 'No data', squares: 100 }];
  }

  // Keep top 5 + combine remainder into "Other" if > 6
  let grouped = valid;
  if (valid.length > 6) {
    const top5 = valid.slice(0, 5);
    const otherWeight = valid.slice(5).reduce((sum, l) => sum + (l.bytes || l.percent), 0);
    grouped = [...top5, { name: 'Other', bytes: otherWeight, percent: otherWeight }];
  }

  const totalWeight = grouped.reduce((sum, l) => sum + (l.bytes || l.percent), 0);
  const exact = grouped.map((l) => {
    const raw = ((l.bytes || l.percent) / totalWeight) * 100;
    return {
      name: l.name,
      floor: Math.floor(raw),
      remainder: raw - Math.floor(raw),
    };
  });

  // Ensure every included language gets at least 1 square if total allows
  let allocated = exact.reduce((sum, e) => sum + e.floor, 0);
  let remaining = 100 - allocated;

  const byRemainder = exact
    .map((item, idx) => ({ idx, remainder: item.remainder }))
    .sort((a, b) => b.remainder - a.remainder);

  for (let i = 0; i < remaining; i += 1) {
    exact[byRemainder[i % byRemainder.length].idx].floor += 1;
  }

  return exact
    .filter((e) => e.floor > 0)
    .map((e) => ({ name: e.name, squares: e.floor }));
}

async function renderLanguagesCard(data, mode, theme) {
  const W = 630;
  const H = 360;
  const duration = 13;
  const palette = LANG_PALETTE[mode];
  const slices = allocateHundredSquares(data.languages);

  const boldChars = ['TOP LANGUAGES'];
  const regularChars = ['1 square = 1%', 'Sample data'];

  // Map 100 squares in order of language slices
  const cellColors = [];
  const sliceStartIdx = [];
  slices.forEach((slice, sIdx) => {
    sliceStartIdx.push(cellColors.length);
    const color = palette[sIdx % palette.length];
    for (let k = 0; k < slice.squares; k += 1) {
      cellColors.push(color);
    }
  });
  while (cellColors.length < 100) cellColors.push(theme.squares[0]);

  // 10x10 grid on the left
  const gx0 = 38;
  const gy0 = 80;
  const cellSize = 20;
  const pitch = 24;

  const gridParts = [];
  for (let i = 0; i < 100; i += 1) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gx0 + c * pitch;
    const y = gy0 + r * pitch;
    const delay = (0.15 + i * 0.022).toFixed(3);
    gridParts.push(
      `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="4" fill="${theme.squares[0]}"/>`
    );
    gridParts.push(
      `<rect class="sq l-cell" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="4" fill="${cellColors[i]}"/>`
    );
  }

  // Legend on the right
  const legendX = 312;
  const legendW = 282;
  const legendRowGap = slices.length <= 5 ? 44 : 38;
  const legendStartY = 86;

  const legendParts = slices
    .map((slice, idx) => {
      const y = legendStartY + idx * legendRowGap;
      const color = palette[idx % palette.length];
      const pctText = `${slice.squares}%`;
      const delay = (0.2 + sliceStartIdx[idx] * 0.022).toFixed(3);
      boldChars.push(slice.name, pctText);

      const barW = Math.max(6, Math.round((slice.squares / 100) * legendW));

      return `
      <g class="l-item" style="animation-delay:${delay}s">
        <rect x="${legendX}" y="${y}" width="14" height="14" rx="3.5" fill="${color}"/>
        <text x="${legendX + 24}" y="${y + 12}" font-size="13.5" font-weight="700" fill="${theme.text}">${esc(slice.name)}</text>
        <text x="${legendX + legendW}" y="${y + 12}" text-anchor="end" font-size="13.5" font-weight="700" fill="${theme.secondary}">${esc(pctText)}</text>
        <rect x="${legendX}" y="${y + 21}" width="${legendW}" height="5" rx="2.5" fill="${theme.squares[0]}"/>
        <rect x="${legendX}" y="${y + 21}" width="${barW}" height="5" rx="2.5" fill="${color}"/>
      </g>`;
    })
    .join('\n');

  const extraCss = `
    .l-cell {
      opacity: 1;
      animation: langPop ${duration}s ease-out infinite;
    }
    @keyframes langPop {
      0%, 1.5% { opacity: 0; transform: scale(0.2); }
      5% { opacity: 1; transform: scale(1.08); }
      7%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.2); }
    }
    .l-item {
      opacity: 1;
      animation: legFade ${duration}s ease-out infinite;
    }
    @keyframes legFade {
      0%, 1.5% { opacity: 0; transform: translateX(8px); }
      6%, 82% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  const topRightBadge = data.isSample ? renderSampleBadge({ x: W - 134, y: 24, theme }) : '';

  const body = `
  <!-- Header -->
  <rect x="32" y="27" width="9" height="9" rx="2" fill="${palette[0]}"/>
  <rect x="44" y="27" width="9" height="9" rx="2" fill="${palette[1]}"/>
  <rect x="32" y="39" width="9" height="9" rx="2" fill="${palette[2]}"/>
  <rect x="44" y="39" width="9" height="9" rx="2" fill="${palette[3]}"/>
  <text x="64" y="42" font-size="15.5" font-weight="700" fill="${theme.text}">TOP LANGUAGES</text>
  ${topRightBadge}

  <!-- 10x10 Grid frame -->
  <rect x="28" y="70" width="256" height="256" rx="11" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  <g>${gridParts.join('')}</g>
  <text x="156" y="344" text-anchor="middle" font-size="11" fill="${theme.secondary}">1 square = 1%</text>

  <!-- Legend -->
  ${legendParts}
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Top Languages',
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 6: STREAK (full width, 1280 x 320)
// ============================================================================
async function renderStreakCard(data, mode, theme) {
  const W = 1280;
  const H = 320;
  const duration = 14;
  const cal = data.calendar || { weeks: [], totalContributions: 0, currentStreak: {}, longestStreak: {} };
  const weeks = (cal.weeks || []).slice(-53);

  const longestStart = cal.longestStreak?.start || null;
  const longestEnd = cal.longestStreak?.end || null;

  // Build ordered index of days inside the longest streak so they ignite one day at a time
  const longestStreakOrder = new Map();
  if (longestStart && longestEnd) {
    let idx = 0;
    for (const w of weeks) {
      for (const d of w.days || []) {
        if (d.date >= longestStart && d.date <= longestEnd) {
          longestStreakOrder.set(d.date, idx++);
        }
      }
    }
  }

  const gx0 = 72;
  const gy0 = 112;
  const sq = 11.4;
  const pitch = 14.4;

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabels = [];
  let lastMonth = -1;

  const gridParts = [];
  const streakGlowParts = [];
  const streakColor = mode === 'light' ? '#E1141A' : '#FF5A5E';
  const streakStroke = mode === 'light' ? '#6E070B' : '#FFF1F0';

  weeks.forEach((week, wIdx) => {
    const days = week.days || [];
    if (days.length > 0) {
      const m = Number(days[0].date.split('-')[1]) - 1;
      if (m !== lastMonth && wIdx < weeks.length - 1) {
        monthLabels.push(
          `<text x="${(gx0 + wIdx * pitch).toFixed(1)}" y="99" font-size="11" fill="${theme.secondary}">${months[m]}</text>`
        );
        lastMonth = m;
      }
    }

    const weekDelay = (0.12 + wIdx * 0.032).toFixed(3);
    days.forEach((day) => {
      const x = (gx0 + wIdx * pitch).toFixed(1);
      const y = (gy0 + day.weekday * pitch).toFixed(1);
      const lvl = Math.max(0, Math.min(4, day.level || 0));
      const fill = theme.squares[lvl];

      gridParts.push(
        `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.4" fill="${theme.squares[0]}"/>`
      );
      if (lvl > 0) {
        gridParts.push(
          `<rect class="sq yr-sq" style="animation-delay:${weekDelay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.4" fill="${fill}"/>`
        );
      }

      if (longestStreakOrder.has(day.date)) {
        const sIdx = longestStreakOrder.get(day.date);
        const stepDelay = Math.min(0.085, 2.0 / Math.max(1, longestStreakOrder.size));
        const sDelay = (2.05 + sIdx * stepDelay).toFixed(3);
        streakGlowParts.push(
          `<rect class="sq st-sq" style="animation-delay:${sDelay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.4" fill="${streakColor}" stroke="${streakStroke}" stroke-width="1.4"/>`
        );
      }
    });
  });

  // Compute date range strings
  const firstDate = weeks[0]?.days?.[0]?.date;
  const lastWeek = weeks[weeks.length - 1]?.days || [];
  const lastDate = lastWeek[lastWeek.length - 1]?.date;

  const totalRange = firstDate && lastDate ? `${formatShortDate(firstDate)} - ${formatShortDate(lastDate)}` : 'Past 12 months';
  const currCount = cal.currentStreak?.count || 0;
  const currRange =
    currCount > 0 && cal.currentStreak?.start
      ? `${formatMonthDay(cal.currentStreak.start)} - ${formatMonthDay(cal.currentStreak.end)}`
      : 'No active streak';

  const longCount = cal.longestStreak?.count || 0;
  const longRange =
    longCount > 0 && cal.longestStreak?.start
      ? `${formatMonthDay(cal.longestStreak.start)} - ${formatMonthDay(cal.longestStreak.end)}`
      : 'No streak yet';

  const totalStr = formatNumber(cal.totalContributions || 0);
  const currStr = `${currCount}d`;
  const longStr = `${longCount}d`;

  const boldChars = [
    'CONTRIBUTION STREAK',
    totalStr,
    currStr,
    longStr,
    'Total Contributions',
    'Current Streak',
    'Longest Streak',
  ];
  const regularChars = [
    ...months,
    'Mon',
    'Wed',
    'Fri',
    'Less',
    'More',
    'Longest streak highlighted',
    totalRange,
    currRange,
    longRange,
    'Sample data',
  ];

  const legendSquares = theme.squares
    .map(
      (col, idx) =>
        `<rect x="${736 + idx * 14}" y="230" width="11" height="11" rx="2.4" fill="${col}"/>`
    )
    .join('');

  const extraCss = `
    .yr-sq {
      opacity: 1;
      animation: yrPop ${duration}s ease-out infinite;
    }
    @keyframes yrPop {
      0%, 1.5% { opacity: 0; transform: scale(0.25); }
      5%, 83% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    .st-sq {
      opacity: 1;
      animation: streakIgnite ${duration}s ease-out infinite;
    }
    @keyframes streakIgnite {
      0%, 1.5% { opacity: 0; transform: scale(0.3); }
      5% { opacity: 1; transform: scale(1.22); }
      8%, 81% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.3); }
    }
    .st-card {
      opacity: 1;
      animation: statTile ${duration}s ease-out infinite;
    }
    @keyframes statTile {
      0%, 3% { opacity: 0; transform: translateX(10px); }
      9%, 83% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(10px); }
    }
  `;

  const topRightBadge = data.isSample ? renderSampleBadge({ x: W - 140, y: 24, theme }) : '';

  const body = `
  <!-- Header -->
  <rect x="34" y="29" width="10" height="10" rx="2.4" fill="${theme.squares[1]}"/>
  <rect x="47" y="29" width="10" height="10" rx="2.4" fill="${theme.squares[3]}"/>
  <rect x="60" y="29" width="10" height="10" rx="2.4" fill="${theme.squares[4]}"/>
  <text x="82" y="40" font-size="16" font-weight="700" fill="${theme.text}">CONTRIBUTION STREAK</text>
  ${topRightBadge}

  <!-- Left full-year graph panel -->
  <rect x="32" y="68" width="820" height="222" rx="12" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  ${monthLabels.join('')}
  <text x="42" y="${(gy0 + 1 * pitch + 9).toFixed(1)}" font-size="10.5" fill="${theme.secondary}">Mon</text>
  <text x="42" y="${(gy0 + 3 * pitch + 9).toFixed(1)}" font-size="10.5" fill="${theme.secondary}">Wed</text>
  <text x="42" y="${(gy0 + 5 * pitch + 9).toFixed(1)}" font-size="10.5" fill="${theme.secondary}">Fri</text>

  <g>${gridParts.join('')}${streakGlowParts.join('')}</g>

  <!-- Graph footer legend -->
  <rect x="72" y="230" width="11" height="11" rx="2.4" fill="${streakColor}" stroke="${streakStroke}" stroke-width="1.3"/>
  <text x="90" y="240" font-size="11.5" fill="${theme.secondary}">Longest streak highlighted</text>
  <text x="728" y="240" text-anchor="end" font-size="11" fill="${theme.secondary}">Less</text>
  ${legendSquares}
  <text x="810" y="240" font-size="11" fill="${theme.secondary}">More</text>

  <!-- Right metric stack -->
  <g class="st-card" style="animation-delay:0.4s">
    <rect x="874" y="68" width="374" height="66" rx="11" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.2"/>
    <text x="894" y="96" font-size="13" font-weight="700" fill="${theme.text}">Total Contributions</text>
    <text x="894" y="117" font-size="11.5" fill="${theme.secondary}">${esc(totalRange)}</text>
    <text x="1228" y="110" text-anchor="end" font-size="25" font-weight="700" fill="${theme.squares[3]}">${esc(totalStr)}</text>
  </g>

  <g class="st-card" style="animation-delay:0.7s">
    <rect x="874" y="146" width="374" height="66" rx="11" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.2"/>
    <text x="894" y="174" font-size="13" font-weight="700" fill="${theme.text}">Current Streak</text>
    <text x="894" y="195" font-size="11.5" fill="${theme.secondary}">${esc(currRange)}</text>
    <text x="1228" y="188" text-anchor="end" font-size="25" font-weight="700" fill="${theme.text}">${esc(currStr)}</text>
  </g>

  <g class="st-card" style="animation-delay:1.9s">
    <rect x="874" y="224" width="374" height="66" rx="11" fill="${theme.squares[0]}" fill-opacity="0.72" stroke="${streakColor}" stroke-width="1.6"/>
    <rect x="894" y="242" width="9" height="9" rx="2.2" fill="${streakColor}"/>
    <text x="910" y="252" font-size="13" font-weight="700" fill="${theme.text}">Longest Streak</text>
    <text x="894" y="273" font-size="11.5" fill="${theme.secondary}">${esc(longRange)}</text>
    <text x="1228" y="266" text-anchor="end" font-size="25" font-weight="700" fill="${streakColor}">${esc(longStr)}</text>
  </g>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Contribution Graph and Streak',
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 7A: PROJECTS HEADING CARD (1280 x 80)
// ============================================================================
async function renderProjectsHeaderCard(config, mode, theme) {
  const W = 1280;
  const H = 80;
  const duration = 11;
  const count = (config.projects || []).length;
  const subtitle = `${count} repositories — click any card to open`;

  const stripSquares = Array.from({ length: 14 }, (_, i) => {
    const x = W - 36 - (14 - i) * 16;
    const shade = theme.squares[1 + (i % 4)];
    const delay = (0.15 + i * 0.08).toFixed(2);
    return `
      <rect x="${x}" y="34" width="12" height="12" rx="3" fill="${theme.squares[0]}"/>
      <rect class="sq p-dot" style="animation-delay:${delay}s" x="${x}" y="34" width="12" height="12" rx="3" fill="${shade}"/>`;
  }).join('');

  const extraCss = `
    .p-dot {
      opacity: 1;
      animation: dotPulse ${duration}s ease-out infinite;
    }
    @keyframes dotPulse {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      7%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.3); }
    }
  `;

  const body = `
  <rect x="34" y="29" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
  <rect x="47" y="29" width="10" height="10" rx="2.5" fill="${theme.squares[2]}"/>
  <rect x="34" y="42" width="10" height="10" rx="2.5" fill="${theme.squares[1]}"/>
  <rect x="47" y="42" width="10" height="10" rx="2.5" fill="${theme.squares[4]}"/>
  <text x="70" y="45" font-size="16.5" font-weight="700" fill="${theme.text}">FEATURED PROJECTS</text>
  <text x="274" y="45" font-size="13" fill="${theme.secondary}">${esc(subtitle)}</text>
  ${stripSquares}
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Featured Projects',
    theme,
    regularText: subtitle,
    boldText: 'FEATURED PROJECTS',
    extraCss,
    body,
    radius: 14,
  });
}

// ============================================================================
// CARD 7B: INDIVIDUAL PROJECT CARD (half width, 630 x 236)
// ============================================================================
async function renderProjectCard(project, index, mode, theme) {
  const W = 630;
  const H = 236;
  const duration = 11;
  const baseDelay = index * 0.18;

  const descLines = wrapText(project.description || '', 62, 2);
  const lang = project.language || 'Code';
  const langColor = LANG_DOT_COLORS[lang] || theme.squares[3];
  const tags = (project.tags || []).slice(0, 3);

  const boldChars = [project.name || '', lang];
  const regularChars = [...descLines, ...tags];

  // Top-right 3x2 pixel cluster motif
  const cluster = [];
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const idx = r * 3 + c;
      const fill = theme.squares[1 + ((idx + index) % 4)];
      const delay = (baseDelay + 0.1 + idx * 0.08).toFixed(2);
      cluster.push(
        `<rect x="${548 + c * 14}" y="${26 + r * 14}" width="10" height="10" rx="2.4" fill="${theme.squares[0]}"/>`
      );
      cluster.push(
        `<rect class="sq pj-sq" style="animation-delay:${delay}s" x="${548 + c * 14}" y="${26 + r * 14}" width="10" height="10" rx="2.4" fill="${fill}"/>`
      );
    }
  }

  // Right-aligned tag pills on bottom row
  let tagCursorX = W - 32;
  const tagParts = [];
  for (let i = tags.length - 1; i >= 0; i -= 1) {
    const tag = `#${tags[i]}`;
    regularChars.push('#');
    const pillW = Math.max(54, tag.length * 7.6 + 20);
    tagCursorX -= pillW;
    const delay = (baseDelay + 0.45 + i * 0.12).toFixed(2);
    tagParts.unshift(`
      <g class="pj-fade" style="animation-delay:${delay}s">
        <rect x="${tagCursorX}" y="176" width="${pillW}" height="26" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.1"/>
        <text x="${tagCursorX + pillW / 2}" y="193" text-anchor="middle" font-size="11.5" fill="${theme.secondary}">${esc(tag)}</text>
      </g>`);
    tagCursorX -= 8;
  }

  // Repo square icon
  const repoIcon = `
    <g transform="translate(32, 28)">
      <rect x="0" y="0" width="28" height="28" rx="7" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.1"/>
      <rect x="6" y="6" width="7" height="7" rx="1.8" fill="${theme.squares[3]}"/>
      <rect x="15" y="6" width="7" height="7" rx="1.8" fill="${theme.squares[1]}"/>
      <rect x="6" y="15" width="7" height="7" rx="1.8" fill="${theme.squares[2]}"/>
      <rect x="15" y="15" width="7" height="7" rx="1.8" fill="${theme.squares[4]}"/>
    </g>`;

  const descSvg = descLines
    .map(
      (line, idx) =>
        `<text x="34" y="${96 + idx * 24}" font-size="14" fill="${theme.secondary}">${esc(line)}</text>`
    )
    .join('\n  ');

  const extraCss = `
    .pj-sq {
      opacity: 1;
      animation: pjPop ${duration}s ease-out infinite;
    }
    @keyframes pjPop {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      7%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    .pj-fade {
      opacity: 1;
      animation: pjSlide ${duration}s ease-out infinite;
    }
    @keyframes pjSlide {
      0%, 2% { opacity: 0; transform: translateY(6px); }
      8%, 82% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = `
  ${repoIcon}
  <g class="pj-fade" style="animation-delay:${(baseDelay + 0.15).toFixed(2)}s">
    <text x="72" y="48" font-size="18" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>
  </g>
  ${cluster.join('')}

  <g class="pj-fade" style="animation-delay:${(baseDelay + 0.3).toFixed(2)}s">
    ${descSvg}
  </g>

  <line x1="32" y1="156" x2="${W - 32}" y2="156" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Language square dot + name -->
  <g class="pj-fade" style="animation-delay:${(baseDelay + 0.42).toFixed(2)}s">
    <rect x="34" y="183" width="12" height="12" rx="3" fill="${langColor}"/>
    <text x="54" y="194" font-size="13.5" font-weight="700" fill="${theme.text}">${esc(lang)}</text>
  </g>

  <!-- Tags -->
  ${tagParts.join('')}
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: `Project: ${project.name}`,
    theme,
    regularText: regularChars.join(' '),
    boldText: boldChars.join(' '),
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 8: LINK BUTTONS (4 small cards, 300 x 108 each)
// ============================================================================
async function renderLinkCard(link, index, mode, theme) {
  const W = 300;
  const H = 108;
  const duration = 10;
  const delay = (0.15 + index * 0.18).toFixed(2);
  const iconColor = mode === 'light' ? theme.squares[3] : theme.squares[4];

  const iconSvg = renderIconSvg(link.icon || link.label, {
    x: 34,
    y: 40,
    size: 28,
    color: iconColor,
  });

  const extraCss = `
    .lk-pop {
      opacity: 1;
      animation: lkPop ${duration}s ease-out ${delay}s infinite;
    }
    @keyframes lkPop {
      0%, 2% { opacity: 0; transform: scale(0.7); }
      7% { opacity: 1; transform: scale(1.04); }
      10%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.7); }
    }
    .lk-sq {
      opacity: 1;
      animation: lkSq ${duration}s ease-out infinite;
    }
    @keyframes lkSq {
      0%, 2% { opacity: 0; transform: scale(0.2); }
      8%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.2); }
    }
  `;

  const body = `
  <!-- Square icon tile -->
  <g class="sq lk-pop">
    <rect x="20" y="26" width="56" height="56" rx="12" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.3"/>
    ${iconSvg}
  </g>

  <!-- Label & handle -->
  <text x="92" y="51" font-size="16" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
  <text x="92" y="74" font-size="12.5" fill="${theme.secondary}">${esc(link.handle || '')}</text>

  <!-- Corner pixel indicator -->
  <rect class="sq lk-sq" style="animation-delay:${(0.25 + index * 0.18).toFixed(2)}s" x="262" y="20" width="8" height="8" rx="2" fill="${theme.squares[2]}"/>
  <rect class="sq lk-sq" style="animation-delay:${(0.35 + index * 0.18).toFixed(2)}s" x="273" y="20" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
  <rect class="sq lk-sq" style="animation-delay:${(0.45 + index * 0.18).toFixed(2)}s" x="273" y="31" width="8" height="8" rx="2" fill="${theme.squares[4]}"/>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: `${link.label} (${link.handle || link.url})`,
    theme,
    regularText: link.handle || '',
    boldText: link.label || '',
    extraCss,
    body,
    radius: 14,
  });
}

// ============================================================================
// CARD 9: FOOTER (1280 x 116)
// ============================================================================
async function renderFooterCard(mode, theme) {
  const W = 1280;
  const H = 116;
  const duration = 11;
  const cmdText = '$ git push origin main';
  const doneText = 'Everything up-to-date';

  const count = 26;
  const startX = 336;
  const y = 50;
  const sq = 16;
  const pitch = 21;

  const barParts = [];
  for (let i = 0; i < count; i += 1) {
    const x = startX + i * pitch;
    const ratio = i / (count - 1);
    const shadeIdx = ratio < 0.25 ? 1 : ratio < 0.55 ? 2 : ratio < 0.85 ? 3 : 4;
    const delay = (0.35 + i * 0.08).toFixed(3);
    barParts.push(
      `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${theme.squares[0]}"/>`
    );
    barParts.push(
      `<rect class="sq f-sq" style="animation-delay:${delay}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${theme.squares[shadeIdx]}"/>`
    );
  }

  const doneDelay = (0.35 + count * 0.08 + 0.15).toFixed(2);

  const extraCss = `
    .f-sq {
      opacity: 1;
      animation: fillBar ${duration}s ease-out infinite;
    }
    @keyframes fillBar {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      6% { opacity: 1; transform: scale(1.1); }
      8%, 82% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    .f-done {
      opacity: 1;
      animation: doneReveal ${duration}s ease-out ${doneDelay}s infinite;
    }
    @keyframes doneReveal {
      0%, 2% { opacity: 0; transform: translateX(-8px); }
      7%, 80% { opacity: 1; transform: translateX(0); }
      87%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
  <!-- Left command prompt -->
  <rect x="34" y="52" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
  <text x="58" y="63" font-size="15.5" font-weight="700" fill="${theme.text}">${esc(cmdText)}</text>

  <!-- Center filling bar of squares -->
  <g>${barParts.join('')}</g>

  <!-- Right completion message -->
  <g class="f-done">
    <rect x="916" y="42" width="328" height="32" rx="8" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
    <rect x="932" y="52" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <path d="M934.8 58.2l2.1 2.1 4.4-4.4" fill="none" stroke="${theme.card}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="954" y="63" font-size="15" font-weight="700" fill="${theme.text}">${esc(doneText)}</text>
  </g>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'git push origin main — Everything up-to-date',
    theme,
    regularText: '',
    boldText: `${cmdText} ${doneText}`,
    extraCss,
    body,
    radius: 14,
  });
}

// ============================================================================
// README.md GENERATOR
// ============================================================================
function pictureTag(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${esc(
    alt
  )}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;
}

function buildReadme(config) {
  const fullName = config.fullName || config.name;
  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const projectPairs = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects.slice(i, i + 2).map((proj, offset) => {
      const idx = i + offset;
      const pic = pictureTag(
        `project-${idx}`,
        `${proj.name}: ${proj.description} (${proj.language})`,
        '49%'
      );
      return `<a href="${esc(proj.url)}">${pic}</a>`;
    });
    projectPairs.push(`<p align="center">${pair.join(' ')}</p>`);
  }

  const linkRow = links
    .map((link, idx) => {
      const pic = pictureTag(
        `link-${idx}`,
        `${link.label} (${link.handle || link.url})`,
        '23%'
      );
      return `<a href="${esc(link.url)}">${pic}</a>`;
    })
    .join(' ');

  return `<!-- Generated by profile/render.mjs — edit profile/config.json to customize -->

<p align="center">
  ${pictureTag('header', `${fullName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', `About ${fullName} — git log timeline`, '100%')}
</p>

<p align="center">
  ${pictureTag('stack', `${fullName}'s tech stack`, '100%')}
</p>

<p align="center">${pictureTag('stats', `${config.username} GitHub statistics`, '49%')} ${pictureTag(
    'languages',
    `${config.username} top programming languages`,
    '49%'
  )}</p>

<p align="center">
  ${pictureTag('streak', `${config.username} GitHub contribution graph and streak`, '100%')}
</p>

<p align="center">
  ${pictureTag('projects-header', 'Featured projects', '100%')}
</p>

${projectPairs.join('\n\n')}

<p align="center">${linkRow}</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

// ============================================================================
// MAIN ORCHESTRATOR
// ============================================================================
async function loadGithubData(username) {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: Boolean(parsed.isSample) };
  } catch {
    return buildSampleData(username);
  }
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGithubData(config.username);
  const photoPath = path.resolve(ROOT_DIR, config.photo || 'avatar.jpg');
  const portraitMatrix = await buildPortraitMatrix(photoPath, config.photoCrop || null);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const colors = {
    light: { ...DEFAULT_COLORS.light, ...(config.colors?.light || {}) },
    dark: { ...DEFAULT_COLORS.dark, ...(config.colors?.dark || {}) },
  };

  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const written = [];

  for (const mode of ['light', 'dark']) {
    const theme = colors[mode];

    const jobs = [
      ['header', () => renderHeaderCard(config, portraitMatrix, mode, theme)],
      ['about', () => renderAboutCard(config, mode, theme)],
      ['stack', () => renderStackCard(config, mode, theme)],
      ['stats', () => renderStatsCard(data, mode, theme)],
      ['languages', () => renderLanguagesCard(data, mode, theme)],
      ['streak', () => renderStreakCard(data, mode, theme)],
      ['projects-header', () => renderProjectsHeaderCard(config, mode, theme)],
      ...projects.map((proj, idx) => [
        `project-${idx}`,
        () => renderProjectCard(proj, idx, mode, theme),
      ]),
      ...links.map((link, idx) => [`link-${idx}`, () => renderLinkCard(link, idx, mode, theme)]),
      ['footer', () => renderFooterCard(mode, theme)],
    ];

    for (const [name, fn] of jobs) {
      const svg = await fn();
      const outFile = path.join(CARDS_DIR, `${name}-${mode}.svg`);
      await fs.writeFile(outFile, svg, 'utf8');
      written.push(`${name}-${mode}.svg`);
    }
  }

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `[profile/render] Generated ${written.length} SVG cards in profile/cards/ and updated README.md` +
      (data.isSample ? ' (using Sample data — no profile/data/github.json found).' : ' (using fetched GitHub data).')
  );
}

main().catch((err) => {
  console.error(`[profile/render] Error: ${err.stack || err.message}`);
  process.exit(1);
});
