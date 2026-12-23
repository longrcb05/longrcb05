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
    card: '#F3F8FC',
    border: '#D3E3F0',
    text: '#0F1E2E',
    secondary: '#546E82',
    squares: ['#E2EEF7', '#B8DCF4', '#6BBCEB', '#0284C7', '#075985'],
  },
  dark: {
    card: '#0C141D',
    border: '#1E3044',
    text: '#EEF6FC',
    secondary: '#8CA6BC',
    squares: ['#152332', '#164261', '#0D6DA0', '#0EA5E9', '#38BDF8'],
  },
};

// 7 portrait shades per mode (Nordic Ocean Blue).
// Light mode: shade 1 (bright highlight) -> shade 7 (darkest hair/eyes) gets deeper.
// Dark mode: FLIPPED so shade 1 (bright skin highlight) is soft luminous sky blue & shade 7 stays deep shadow.
const PORTRAIT_SHADES = {
  light: ['#D7EAF8', '#B8DCF4', '#8EC8EE', '#58ADE4', '#0284C7', '#075985', '#082F49'],
  dark: ['#93D8FC', '#56C6FA', '#29A8EA', '#0E81C2', '#105A8A', '#133C5C', '#1A2D42'],
};

// Distinct harmonious Nordic Blue / Teal shades for the 10x10 language grid (up to 6 slices)
const LANG_PALETTE = {
  light: ['#0284C7', '#0D9488', '#38BDF8', '#6366F1', '#075985', '#7C93A6'],
  dark: ['#38BDF8', '#2DD4BF', '#60A5FA', '#818CF8', '#0284C7', '#64748B'],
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
  Dart: '#00B4AB',
  'C#': '#178600',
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
  const sweepColor = mode === 'light' ? '#F5FBFF' : '#FFFFFF';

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

  // --- Animated Typing Greeting + Typing Role + Typing Location (with trailing pixel icons!) ---
  const greetingLines =
    Array.isArray(config.greetingLines) && config.greetingLines.length >= 2
      ? config.greetingLines.slice(0, 2)
      : ['Hi There!', `I'm ${config.fullName || config.name}!`];
  const roleText = config.role || 'I am a Student at Duy Tan University';
  const locationText = config.location || "I'm based in Vietnam";
  const handleText = `@${config.username}`;
  const fullNameText = config.fullName || config.name;

  // Exact JetBrains Mono widths (0.60 * fontSize per char) so trailing icons sit right behind text
  const textX = 434;
  const g1TextW = Math.round(greetingLines[0].length * 12.6);
  const g2TextW = Math.round(greetingLines[1].length * 12.6);
  const roleTextW = Math.round(roleText.length * 9.6);
  const locTextW = Math.round(locationText.length * 8.7);

  const g1Clear = g1TextW + 34;
  const g2Clear = g2TextW + 34;
  const roleClear = roleTextW + 36;
  const locClear = locTextW + 38;
  const greetDur = 10;
  const lineDur = 12;

  const goldHi = mode === 'light' ? '#F59E0B' : '#FBBF24';
  const goldDeep = mode === 'light' ? '#D97706' : '#F59E0B';
  const tealAcc = mode === 'light' ? '#0D9488' : '#2DD4BF';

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

    /* Row 1: Cycling typewriter greeting (Line 1 / Line 2) + trailing icons */
    .gr-1 { opacity: 0; animation: greetShow1 ${greetDur}s linear infinite; }
    @keyframes greetShow1 {
      0%, 44% { opacity: 1; }
      46%, 100% { opacity: 0; }
    }
    .gr-1-shut { transform: translateX(${g1Clear}px); animation: greetType1 ${greetDur}s steps(${Math.max(10, greetingLines[0].length + 2)}, end) infinite; }
    @keyframes greetType1 {
      0% { transform: translateX(0px); }
      13%, 37% { transform: translateX(${g1Clear}px); }
      44%, 100% { transform: translateX(0px); }
    }
    .gr-2 { opacity: 1; animation: greetShow2 ${greetDur}s linear infinite; }
    @keyframes greetShow2 {
      0%, 47% { opacity: 0; }
      48%, 96% { opacity: 1; }
      98%, 100% { opacity: 0; }
    }
    .gr-2-shut { transform: translateX(${g2Clear}px); animation: greetType2 ${greetDur}s steps(${Math.max(16, greetingLines[1].length + 2)}, end) infinite; }
    @keyframes greetType2 {
      0%, 48% { transform: translateX(0px); }
      64%, 89% { transform: translateX(${g2Clear}px); }
      96%, 100% { transform: translateX(0px); }
    }

    /* Row 2: Typewriter university role + trailing graduation cap icon */
    .role-shut { transform: translateX(${roleClear}px); animation: roleType ${lineDur}s steps(${Math.max(20, roleText.length + 2)}, end) infinite; }
    @keyframes roleType {
      0%, 3% { transform: translateX(0px); }
      19%, 82% { transform: translateX(${roleClear}px); }
      91%, 100% { transform: translateX(0px); }
    }

    /* Row 3: Typewriter location + trailing Vietnam pixel flag */
    .loc-shut { transform: translateX(${locClear}px); animation: locType ${lineDur}s steps(${Math.max(14, locationText.length + 2)}, end) infinite; }
    @keyframes locType {
      0%, 14% { transform: translateX(0px); }
      28%, 82% { transform: translateX(${locClear}px); }
      91%, 100% { transform: translateX(0px); }
    }

    .gr-cur { opacity: 0; animation: curBlink 0.85s steps(2, start) infinite; }
    @keyframes curBlink { 0%, 49% { opacity: 0.95; } 50%, 100% { opacity: 0.12; } }
    .wave-hand { transform-box: fill-box; transform-origin: 65% 80%; animation: handWave 1.8s ease-in-out infinite; }
    @keyframes handWave {
      0%, 55%, 100% { transform: rotate(0deg); }
      12%, 34% { transform: rotate(18deg); }
      23%, 44% { transform: rotate(-12deg); }
    }
    .spark-twk { transform-box: fill-box; transform-origin: center; animation: spkTwk 2s ease-in-out infinite; }
    @keyframes spkTwk { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.16); } }
  `;

  // Trailing Pixel Waving Hand icon (placed right after "Hi There!")
  const waveX = textX + g1TextW + 10;
  const pixelWaveBehind = `
    <g class="wave-hand" transform="translate(${waveX}, 266)">
      <rect x="4" y="0" width="4" height="8" rx="1.2" fill="${goldHi}"/>
      <rect x="9" y="1" width="4" height="8" rx="1.2" fill="${goldHi}"/>
      <rect x="14" y="3" width="4" height="7" rx="1.2" fill="${goldDeep}"/>
      <rect x="0" y="7" width="4" height="6" rx="1.2" fill="${goldDeep}"/>
      <rect x="3" y="8" width="14" height="10" rx="2.5" fill="${goldHi}"/>
      <rect x="5" y="10" width="4" height="4" rx="1" fill="#FEF3C7" opacity="0.65"/>
    </g>`;

  // Trailing Pixel Sparkle/Star icon (placed right after "I'm Nguyen Nhat Long!")
  const sparkX = textX + g2TextW + 10;
  const pixelSparkBehind = `
    <g class="spark-twk" transform="translate(${sparkX}, 267)">
      <rect x="7" y="0" width="4.5" height="4.5" rx="1.2" fill="${goldHi}"/>
      <rect x="7" y="14" width="4.5" height="4.5" rx="1.2" fill="${goldHi}"/>
      <rect x="0" y="7" width="4.5" height="4.5" rx="1.2" fill="${tealAcc}"/>
      <rect x="14" y="7" width="4.5" height="4.5" rx="1.2" fill="${tealAcc}"/>
      <rect x="6" y="6" width="6.5" height="6.5" rx="1.6" fill="${litColor}"/>
    </g>`;

  // Trailing Pixel Graduation Cap icon (placed right after "I am a Student at Duy Tan University")
  const eduX = textX + roleTextW + 10;
  const pixelGradCapBehind = `
    <g transform="translate(${eduX}, 319)">
      <rect x="0" y="4" width="22" height="5.5" rx="1.5" fill="${litColor}"/>
      <rect x="4" y="0" width="14" height="4.5" rx="1.3" fill="${theme.squares[4]}"/>
      <rect x="4" y="10.5" width="14" height="5" rx="1.4" fill="${theme.squares[2]}"/>
      <rect x="19" y="10" width="3" height="6" rx="1" fill="${goldHi}"/>
    </g>`;

  // Trailing Pixel Vietnam Flag icon (placed right after "I'm based in Vietnam")
  const flagX = textX + locTextW + 10;
  const pixelVnFlagBehind = `
    <g transform="translate(${flagX}, 359)">
      <rect x="0" y="0" width="24" height="16" rx="3" fill="#DA251D" stroke="${theme.border}" stroke-width="0.8"/>
      <rect x="10.5" y="3.5" width="3" height="9" rx="0.8" fill="#FFCD00"/>
      <rect x="7.5" y="6.5" width="9" height="3" rx="0.8" fill="#FFCD00"/>
      <rect x="9.5" y="5.5" width="5" height="5" rx="1" fill="#FFCD00"/>
    </g>`;

  const handlePillW = Math.max(108, handleText.length * 9 + 28);
  const handlePillX = 1244 - handlePillW;

  const body = `
  <defs>
    <clipPath id="hdr-greet-clip">
      <rect x="${textX - 2}" y="256" width="660" height="42"/>
    </clipPath>
    <clipPath id="hdr-role-clip">
      <rect x="${textX - 2}" y="312" width="660" height="34"/>
    </clipPath>
    <clipPath id="hdr-loc-clip">
      <rect x="${textX - 2}" y="352" width="580" height="32"/>
    </clipPath>
  </defs>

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

  <!-- Row 1: Cycling Typing Greeting + Trailing Pixel Icons -->
  <g clip-path="url(#hdr-greet-clip)">
    <g class="gr-1">
      <text x="${textX}" y="286" font-size="21" font-weight="700" fill="${litColor}">${esc(greetingLines[0])}</text>
      ${pixelWaveBehind}
      <g class="gr-1-shut">
        <rect x="${textX}" y="258" width="656" height="36" fill="${theme.card}"/>
        <rect class="gr-cur" x="${textX}" y="266" width="10" height="21" rx="2.5" fill="${litColor}"/>
      </g>
    </g>
    <g class="gr-2">
      <text x="${textX}" y="286" font-size="21" font-weight="700" fill="${litColor}">${esc(greetingLines[1])}</text>
      ${pixelSparkBehind}
      <g class="gr-2-shut">
        <rect x="${textX}" y="258" width="656" height="36" fill="${theme.card}"/>
        <rect class="gr-cur" x="${textX}" y="266" width="10" height="21" rx="2.5" fill="${litColor}"/>
      </g>
    </g>
  </g>

  <!-- Row 2: Typing University Role + Trailing Pixel Graduation Cap -->
  <g clip-path="url(#hdr-role-clip)">
    <text x="${textX}" y="335" font-size="16" font-weight="700" fill="${theme.text}">${esc(roleText)}</text>
    ${pixelGradCapBehind}
    <g class="role-shut">
      <rect x="${textX}" y="314" width="656" height="30" fill="${theme.card}"/>
      <rect class="gr-cur" x="${textX}" y="320" width="8.5" height="17" rx="2" fill="${theme.squares[3]}"/>
    </g>
  </g>

  <!-- Row 3: Typing Location + Trailing Pixel Vietnam Flag -->
  <g clip-path="url(#hdr-loc-clip)">
    <text x="${textX}" y="373" font-size="14.5" fill="${theme.secondary}">${esc(locationText)}</text>
    ${pixelVnFlagBehind}
    <g class="loc-shut">
      <rect x="${textX}" y="354" width="576" height="28" fill="${theme.card}"/>
      <rect class="gr-cur" x="${textX}" y="360" width="8" height="15" rx="2" fill="${theme.squares[2]}"/>
    </g>
  </g>

  <!-- GitHub Handle Pill -->
  <rect x="${handlePillX}" y="352" width="${handlePillW}" height="30" rx="7" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="${handlePillX + 10}" y="363" width="8" height="8" rx="2" fill="${theme.squares[3]}"/>
  <text x="${handlePillX + 24}" y="372" font-size="13" font-weight="700" fill="${theme.text}">${esc(handleText)}</text>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: `${fullNameText} — GitHub Profile Header`,
    theme,
    regularText: `${locationText} Less More`,
    boldText: `${greetingLines.join(' ')} ${roleText} ${handleText}`,
    extraCss,
    body,
  });
}

// ============================================================================
// CARD 2: PIXEL DINO RUNNER ARCADE GAME (1280 x 324, pure CSS keyframes)
// ============================================================================
function renderPixelSprite(rows, { x = 0, y = 0, px = 5, gap = 0.7, rx = 1.2, palette = {} } = {}) {
  const parts = [];
  const step = px + gap;
  for (let r = 0; r < rows.length; r += 1) {
    const line = rows[r];
    for (let c = 0; c < line.length; c += 1) {
      const ch = line[c];
      const fill = palette[ch];
      if (!fill) continue;
      const sx = (x + c * step).toFixed(1);
      const sy = (y + r * step).toFixed(1);
      parts.push(`<rect x="${sx}" y="${sy}" width="${px}" height="${px}" rx="${rx}" fill="${fill}"/>`);
    }
  }
  return parts.join('');
}

async function renderAboutCard(config, mode, theme) {
  const W = 1280;
  const H = 324;
  const duration = 12;
  const groundY = 252;
  const dinoX = 180;

  const isDark = mode === 'dark';
  const dinoMain = isDark ? '#38BDF8' : '#0284C7';
  const dinoShade = isDark ? '#0284C7' : '#075985';
  const dinoBelly = isDark ? '#BAE6FD' : '#B8DCF4';
  const cactusMain = isDark ? '#2DD4BF' : '#0D9488';
  const cactusDark = isDark ? '#0D9488' : '#0F766E';
  const bugMain = isDark ? '#FBBF24' : '#D97706';
  const bugDark = isDark ? '#F59E0B' : '#92400E';
  const birdMain = isDark ? '#A78BFA' : '#7C3AED';
  const birdDark = isDark ? '#8B5CF6' : '#5B21B6';
  const bossMain = isDark ? '#FB7185' : '#E11D48';

  // --- Subtle contribution-grid sky dots ---
  const skyDots = [];
  for (let gy = 68; gy <= 238; gy += 22) {
    for (let gx = 46; gx <= W - 46; gx += 24) {
      skyDots.push(
        `<rect x="${gx}" y="${gy}" width="3.5" height="3.5" rx="1" fill="${theme.squares[0]}" opacity="${isDark ? '0.65' : '0.85'}"/>`
      );
    }
  }

  // --- Day Sun (light mode) vs Night Crescent Moon & Twinkling Stars (dark mode) ---
  const sunSprite = [
    '..Y.Y..',
    '.YYYYY.',
    'YYOOOYY',
    '.YYYYY.',
    '..Y.Y..',
  ];
  const moonSprite = [
    '..MMM.',
    '.MM...',
    'MM....',
    'MM....',
    '.MM...',
    '..MMM.',
  ];
  const skyCelestial = isDark
    ? `
      <g transform="translate(1158, 72)">
        ${renderPixelSprite(moonSprite, { px: 5.5, gap: 1, rx: 1.4, palette: { M: '#FDE68A' } })}
      </g>
      <rect class="star-1" x="1110" y="82" width="5" height="5" rx="1.2" fill="#FDE68A"/>
      <rect class="star-2" x="1042" y="96" width="4" height="4" rx="1" fill="#FBF3EC"/>
      <rect class="star-1" x="920" y="76" width="4.5" height="4.5" rx="1" fill="#FDE68A"/>
      <rect class="star-2" x="774" y="88" width="4" height="4" rx="1" fill="#FBF3EC"/>
      <rect class="star-1" x="518" y="78" width="4.5" height="4.5" rx="1" fill="#FDE68A"/>
      <rect class="star-2" x="342" y="92" width="4" height="4" rx="1" fill="#FBF3EC"/>`
    : `
      <g class="sq sun-spin" transform="translate(1156, 70)">
        ${renderPixelSprite(sunSprite, { px: 5.5, gap: 1, rx: 1.4, palette: { Y: '#FBBF24', O: '#F59E0B' } })}
      </g>`;

  // --- Parallax pixel clouds ---
  const cloudSprite = [
    '...CCCC...',
    '.CCCCCCCC.',
    'CCCCCCCCCC',
  ];
  const cloudColor = isDark ? '#182A3B' : '#DCEAF5';
  const cloudHighlight = isDark ? '#233C54' : '#EBF4FB';
  const cloudPalette = { C: cloudColor };
  const cloudSmallSprite = ['..CCCC..', 'CCCCCCCC'];

  // --- Scrolling pixel ground track (tiled twice across 1200px for seamless loop) ---
  const groundTileW = 600;
  const pebbles = [
    [18, 6, 12], [64, 12, 6], [110, 7, 18], [168, 13, 8], [214, 6, 10],
    [270, 11, 16], [332, 7, 8], [386, 13, 14], [442, 6, 10], [498, 12, 18], [556, 7, 8],
  ];
  const buildGroundTile = (offsetX) =>
    pebbles
      .map(
        ([px, py, pw], idx) =>
          `<rect x="${offsetX + px}" y="${groundY + py}" width="${pw}" height="4" rx="1.5" fill="${
            idx % 3 === 0 ? theme.squares[2] : theme.squares[1]
          }" opacity="0.7"/>`
      )
      .join('');

  // --- Pixel Dino T-Rex Sprite (13x12 grid, px=4.8, gap=0.7 -> ~71x66px) ---
  // Positioned so feet rest right at y = groundY (252)
  const dinoPx = 4.8;
  const dinoGap = 0.7;
  const dinoStep = dinoPx + dinoGap;
  const dinoTopY = groundY - 12 * dinoStep + 1;

  const dinoBodyRows = [
    '......RRRRRR.',
    '.....RERRRRRR',
    '.....RRRRRRRR',
    '.....RRRRR...',
    '.....RRRRRRR.',
    'R...RRRRR....',
    'R..RRRRRRR...',
    'RR.RRRRRRBR..',
    'RRRRRRRRRB...',
    '.RRRRRRRR....',
  ];
  const dinoLegARows = [
    '..RR...RR....',
    '..RRR...R....',
  ];
  const dinoLegBRows = [
    '...RR..RR....',
    '...R...RRR...',
  ];
  const dinoPalette = {
    R: dinoMain,
    D: dinoShade,
    B: dinoBelly,
    E: theme.card,
  };

  const dinoBodySvg = renderPixelSprite(dinoBodyRows, {
    x: 0,
    y: 0,
    px: dinoPx,
    gap: dinoGap,
    rx: 1.3,
    palette: dinoPalette,
  });
  const dinoLegASvg = renderPixelSprite(dinoLegARows, {
    x: 0,
    y: 10 * dinoStep,
    px: dinoPx,
    gap: dinoGap,
    rx: 1.3,
    palette: dinoPalette,
  });
  const dinoLegBSvg = renderPixelSprite(dinoLegBRows, {
    x: 0,
    y: 10 * dinoStep,
    px: dinoPx,
    gap: dinoGap,
    rx: 1.3,
    palette: dinoPalette,
  });

  // --- Obstacle 1: Classic Pixel Cactus ---
  const cactusRows = [
    '...GG...',
    '..GGGG..',
    'G.GGGG.G',
    'G.GGGG.G',
    'GGGGGG.G',
    '.GGGGGGG',
    '..GGGG..',
    '..GDDG..',
    '..GGGG..',
    '..GGGG..',
  ];
  const cactusSvg = renderPixelSprite(cactusRows, {
    x: 0,
    y: groundY - 10 * 5.2,
    px: 4.5,
    gap: 0.7,
    rx: 1.2,
    palette: { G: cactusMain, D: cactusDark },
  });

  // --- Obstacle 2: Pixel BUG Monster (creepy-cute dev beetle!) ---
  const bugRows = [
    '.A....A.',
    '..BBBB..',
    '.BEEEEB.',
    'BBBBBBBB',
    'B.BBBB.B',
    '.BBBBBB.',
    'B.B..B.B',
  ];
  const bugSvg = `
    <g>
      ${renderPixelSprite(bugRows, {
        x: 0,
        y: groundY - 7 * 5.6,
        px: 4.9,
        gap: 0.7,
        rx: 1.3,
        palette: { B: bugMain, A: bugDark, E: theme.card },
      })}
      <rect x="6" y="${groundY - 56}" width="32" height="14" rx="3.5" fill="${bugMain}" opacity="0.2" stroke="${bugMain}" stroke-width="1"/>
      <text x="22" y="${groundY - 46}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${bugMain}">BUG</text>
    </g>`;

  // --- Obstacle 3: Swooping Flapping Pixel Pterodactyl Bird (mid-high, Dino ducks under!) ---
  const birdFrameA = [
    '....WW....',
    '...WWW....',
    '..WWWW....',
    'BBWWWWWW..',
    '.BBEWWWWWW',
    '....WWWW..',
  ];
  const birdFrameB = [
    '..........',
    '..........',
    'BBWWWWWW..',
    '.BBEWWWWWW',
    '..WWWWWW..',
    '...WWW....',
  ];
  const birdY = 148;
  const birdPalette = { W: birdMain, B: birdDark, E: theme.card };
  const birdSvg = `
    <g class="bird-a">${renderPixelSprite(birdFrameA, { x: 0, y: birdY, px: 4.8, gap: 0.7, rx: 1.2, palette: birdPalette })}</g>
    <g class="bird-b">${renderPixelSprite(birdFrameB, { x: 0, y: birdY, px: 4.8, gap: 0.7, rx: 1.2, palette: birdPalette })}</g>
  `;

  // --- Obstacle 4: Boss Double 404 Barrier ---
  const bossRows = [
    '..GG.....GG..',
    '.GGGG...GGGG.',
    'G.GG.G.G.GG.G',
    'GGGGGG.GGGGGG',
    '.GGGG...GGGG.',
    '..GG.....GG..',
    '..GG.....GG..',
    '..GG.....GG..',
    '..GG.....GG..',
  ];
  const bossSvg = `
    <g>
      ${renderPixelSprite(bossRows, {
        x: 0,
        y: groundY - 9 * 5.2,
        px: 4.5,
        gap: 0.7,
        rx: 1.2,
        palette: { G: bossMain },
      })}
      <rect x="16" y="${groundY - 66}" width="36" height="15" rx="4" fill="${bossMain}"/>
      <text x="34" y="${groundY - 55}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#FFFFFF">404</text>
    </g>`;

  // --- Score HUD steps synchronized with each obstacle cleared ---
  // Obstacle clear times: Cactus 23.5%, Bug 46.5%, Bird duck 68.5%, 404 Boss 88.5%
  const scoreSteps = [
    { val: '0000', start: 0, end: 23.5, rest: 0 },
    { val: '0100', start: 23.5, end: 46.5, rest: 0 },
    { val: '0250', start: 46.5, end: 68.5, rest: 0 },
    { val: '0400', start: 68.5, end: 88.5, rest: 1 },
    { val: '0650', start: 88.5, end: 99.5, rest: 0 },
  ];

  const scoreCss = [];
  const scoreSvg = [];
  scoreSteps.forEach((s, idx) => {
    const pre = Math.max(0, Number((s.start - 0.1).toFixed(2)));
    const endPre = Math.max(s.start + 0.1, Number((s.end - 0.1).toFixed(2)));
    const kf =
      idx === 0
        ? `0%,${endPre}%{opacity:1;}${s.end}%,100%{opacity:0;}`
        : `0%,${pre}%{opacity:0;}${s.start}%,${endPre}%{opacity:1;}${s.end}%,100%{opacity:0;}`;
    scoreCss.push(`.sc-${idx}{opacity:${s.rest};animation:sc${idx} ${duration}s step-end infinite;}`);
    scoreCss.push(`@keyframes sc${idx}{${kf}}`);
    scoreSvg.push(
      `<text class="sc-${idx}" x="668" y="30" font-size="14" font-weight="700" fill="${dinoMain}">${s.val}</text>`
    );
  });

  // Floating "+100", "+150", "DUCK! +150", "+250" popups above Dino when clearing each obstacle
  const popups = [
    { text: '+100', color: cactusMain, start: 22.5, end: 32 },
    { text: '+150', color: bugMain, start: 45.5, end: 55 },
    { text: 'DODGE! +150', color: birdMain, start: 67.5, end: 77 },
    { text: '+250', color: bossMain, start: 87.5, end: 97 },
  ];
  const popupCss = [];
  const popupSvg = [];
  popups.forEach((p, idx) => {
    const pre = Math.max(0, Number((p.start - 0.5).toFixed(2)));
    const mid = Number((p.start + 1.5).toFixed(2));
    popupCss.push(`
      .pop-${idx} { opacity: 0; animation: popAnim${idx} ${duration}s ease-out infinite; }
      @keyframes popAnim${idx} {
        0%, ${pre}% { opacity: 0; transform: translateY(8px) scale(0.8); }
        ${mid}% { opacity: 1; transform: translateY(-4px) scale(1.08); }
        ${p.end}%, 100% { opacity: 0; transform: translateY(-28px) scale(0.95); }
      }`);
    popupSvg.push(
      `<text class="pop-${idx}" x="${dinoX + 34}" y="132" text-anchor="middle" font-size="13" font-weight="700" fill="${p.color}">${p.text}</text>`
    );
  });

  const playerName = String(config.name || config.username || 'PLAYER').toUpperCase();
  const hudTitle = 'ARCADE // PIXEL DINO RUN';
  const footerHint = 'JUMP OVER BUGS - DUCK UNDER BIRDS - PURE CSS SVG';

  const extraCss = `
    /* Continuous scrolling desert ground */
    .ground-track {
      animation: scrollGround 1.37s linear infinite;
    }
    @keyframes scrollGround {
      0% { transform: translateX(0px); }
      100% { transform: translateX(-${groundTileW}px); }
    }

    /* Parallax clouds */
    .cloud-1 { transform: translateX(360px); animation: cloudDrift1 18s linear -12.5s infinite; }
    @keyframes cloudDrift1 {
      0% { transform: translateX(1260px); }
      100% { transform: translateX(-160px); }
    }
    .cloud-2 { transform: translateX(840px); animation: cloudDrift2 24s linear -7s infinite; }
    @keyframes cloudDrift2 {
      0% { transform: translateX(1260px); }
      100% { transform: translateX(-160px); }
    }

    /* Sun / twinkling stars */
    .sun-spin { animation: sunPulse 4s ease-in-out infinite; }
    @keyframes sunPulse {
      0%, 100% { transform: translate(1156px, 70px) scale(1); }
      50% { transform: translate(1156px, 70px) scale(1.08); }
    }
    .star-1 { animation: twinkle 2.2s ease-in-out infinite; }
    .star-2 { animation: twinkle 2.8s ease-in-out 1.1s infinite; }
    @keyframes twinkle {
      0%, 100% { opacity: 0.95; }
      50% { opacity: 0.2; }
    }

    /* Dino sprinting leg alternation */
    .dino-leg-a { opacity: 1; animation: legStepA 0.22s steps(2, start) infinite; }
    .dino-leg-b { opacity: 0; animation: legStepB 0.22s steps(2, start) infinite; }
    @keyframes legStepA { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    @keyframes legStepB { 0%, 49% { opacity: 0; } 50%, 100% { opacity: 1; } }

    /* Dino jump and duck choreography synced to obstacles (resting: mid-leap over Bug) */
    .dino-rig {
      transform: translate(${dinoX}px, ${(dinoTopY - 76).toFixed(1)}px);
      transform-origin: 36px 66px;
      animation: dinoChoreo ${duration}s ease-in-out infinite;
    }
    @keyframes dinoChoreo {
      0%, 17.5% { transform: translate(${dinoX}px, ${dinoTopY.toFixed(1)}px) scale(1, 1); }
      /* Jump 1: Cactus (passes at 22.4%) */
      22.4% { transform: translate(${dinoX}px, ${(dinoTopY - 94).toFixed(1)}px) scale(0.96, 1.05); }
      27.3%, 40.5% { transform: translate(${dinoX}px, ${dinoTopY.toFixed(1)}px) scale(1, 1); }
      /* Jump 2: Pixel BUG (passes at 45.4%) */
      45.4% { transform: translate(${dinoX}px, ${(dinoTopY - 94).toFixed(1)}px) scale(0.96, 1.05); }
      50.3%, 62.5% { transform: translate(${dinoX}px, ${dinoTopY.toFixed(1)}px) scale(1, 1); }
      /* Duck under swooping Bird (passes at 67.4%) */
      64.5%, 70.5% { transform: translate(${dinoX}px, ${(dinoTopY + 22).toFixed(1)}px) scale(1.18, 0.66); }
      72.5%, 82.0% { transform: translate(${dinoX}px, ${dinoTopY.toFixed(1)}px) scale(1, 1); }
      /* Hero Jump 3: 404 Boss Barrier (passes at 87.4%) */
      87.4% { transform: translate(${dinoX}px, ${(dinoTopY - 104).toFixed(1)}px) scale(0.95, 1.06); }
      92.8%, 100% { transform: translate(${dinoX}px, ${dinoTopY.toFixed(1)}px) scale(1, 1); }
    }

    /* Pixel foot dust puffs */
    .dust-p { opacity: 0; animation: dustKick 0.55s ease-out infinite; }
    .dust-p2 { opacity: 0; animation: dustKick 0.55s ease-out 0.27s infinite; }
    @keyframes dustKick {
      0% { opacity: 0.85; transform: translate(0px, 0px) scale(1); }
      100% { opacity: 0; transform: translate(-28px, -10px) scale(0.3); }
    }

    /* Obstacles scrolling linearly at exact constant ground speed */
    .obs-1 { transform: translateX(920px); animation: obsRun1 ${duration}s linear infinite; }
    @keyframes obsRun1 {
      0%, 2% { transform: translateX(1300px); }
      28.7%, 100% { transform: translateX(-100px); }
    }
    .obs-2 { transform: translateX(${dinoX + 12}px); animation: obsRun2 ${duration}s linear infinite; }
    @keyframes obsRun2 {
      0%, 25% { transform: translateX(1300px); }
      51.7%, 100% { transform: translateX(-100px); }
    }
    .obs-3 { transform: translateX(580px); animation: obsRun3 ${duration}s linear infinite; }
    @keyframes obsRun3 {
      0%, 47% { transform: translateX(1300px); }
      73.7%, 100% { transform: translateX(-100px); }
    }
    .obs-4 { transform: translateX(1040px); animation: obsRun4 ${duration}s linear infinite; }
    @keyframes obsRun4 {
      0%, 67% { transform: translateX(1300px); }
      93.7%, 100% { transform: translateX(-100px); }
    }

    /* Pterodactyl flapping wings */
    .bird-a { opacity: 1; animation: flapA 0.34s steps(2, start) infinite; }
    .bird-b { opacity: 0; animation: flapB 0.34s steps(2, start) infinite; }
    @keyframes flapA { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    @keyframes flapB { 0%, 49% { opacity: 0; } 50%, 100% { opacity: 1; } }

    /* Celebratory COMBO badge */
    .combo-badge { opacity: 0; animation: comboFlash ${duration}s ease-out infinite; }
    @keyframes comboFlash {
      0%, 87% { opacity: 0; transform: scale(0.85); }
      89% { opacity: 1; transform: scale(1.08); }
      91%, 96% { opacity: 1; transform: scale(1); }
      99%, 100% { opacity: 0; transform: scale(0.9); }
    }

    .hud-pulse { animation: hudBlink 1.1s ease-in-out infinite; }
    @keyframes hudBlink { 0%, 100% { opacity: 0.95; } 50% { opacity: 0.4; } }

    ${scoreCss.join('\n    ')}
    ${popupCss.join('\n    ')}
  `;

  const body = `
  <defs>
    <clipPath id="dino-arena-clip">
      <rect x="34" y="60" width="1212" height="218" rx="9"/>
    </clipPath>
  </defs>

  <!-- Arcade HUD top bar -->
  <path d="M 1 16 Q 1 1 16 1 L ${W - 16} 1 Q ${W - 1} 1 ${W - 1} 16 L ${W - 1} 50 L 1 50 Z" fill="${theme.squares[0]}" opacity="0.6"/>
  <line x1="1" y1="50" x2="${W - 1}" y2="50" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Left Title -->
  <rect class="hud-pulse" x="28" y="19" width="12" height="12" rx="3" fill="${dinoMain}"/>
  <rect x="44" y="22" width="6" height="6" rx="1.5" fill="${cactusMain}"/>
  <text x="60" y="30" font-size="13.5" font-weight="700" fill="${theme.text}">${hudTitle}</text>

  <!-- Center Live Score + Combo Flash -->
  <rect x="572" y="13" width="144" height="25" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  <text x="586" y="30" font-size="12.5" font-weight="700" fill="${theme.secondary}">SCORE</text>
  ${scoreSvg.join('')}

  <g class="sq combo-badge">
    <rect x="730" y="13" width="112" height="25" rx="6" fill="${dinoMain}"/>
    <text x="786" y="30" text-anchor="middle" font-size="11.5" font-weight="700" fill="#FFFFFF">COMBO x4!</text>
  </g>

  <!-- Right HI-Score & Hearts -->
  <text x="${W - 186}" y="30" text-anchor="end" font-size="12" fill="${theme.secondary}">HI 00999 · ${esc(playerName)}</text>
  <rect x="${W - 168}" y="13" width="138" height="25" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="${W - 156}" y="21" width="9" height="9" rx="2" fill="${dinoMain}"/>
  <rect x="${W - 143}" y="21" width="9" height="9" rx="2" fill="${dinoMain}"/>
  <rect x="${W - 130}" y="21" width="9" height="9" rx="2" fill="${dinoMain}"/>
  <text x="${W - 42}" y="30" text-anchor="end" font-size="11.5" font-weight="700" fill="${theme.text}">x1.5 SPD</text>

  <!-- Game Arena Frame -->
  <rect x="33" y="59" width="1214" height="220" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Clipped Scrolling Arena -->
  <g clip-path="url(#dino-arena-clip)">
    <!-- Subtle contribution-grid sky backdrop -->
    <g>${skyDots.join('')}</g>

    <!-- Day Sun / Night Moon & Stars -->
    ${skyCelestial}

    <!-- Drifting Pixel Clouds -->
    <g class="cloud-1">
      ${renderPixelSprite(cloudSprite, { x: 0, y: 80, px: 5.5, gap: 1, rx: 1.5, palette: cloudPalette })}
      <rect x="13" y="80" width="24" height="5.5" rx="1.5" fill="${cloudHighlight}" opacity="0.6"/>
    </g>
    <g class="cloud-2">
      ${renderPixelSprite(cloudSmallSprite, { x: 0, y: 112, px: 4.5, gap: 1, rx: 1.3, palette: cloudPalette })}
    </g>

    <!-- Ground Horizon Line + Scrolling Pebbles -->
    <line x1="34" y1="${groundY}" x2="1246" y2="${groundY}" stroke="${theme.border}" stroke-width="2"/>
    <g class="ground-track">
      ${buildGroundTile(34)}
      ${buildGroundTile(34 + groundTileW)}
      ${buildGroundTile(34 + groundTileW * 2)}
    </g>

    <!-- Pixel Foot Dust Puffs behind Dino -->
    <rect class="dust-p" x="${dinoX + 6}" y="${groundY - 7}" width="5.5" height="5.5" rx="1.4" fill="${theme.squares[2]}"/>
    <rect class="dust-p2" x="${dinoX + 14}" y="${groundY - 5}" width="4.5" height="4.5" rx="1.2" fill="${theme.squares[1]}"/>

    <!-- Obstacles -->
    <g class="obs-1">${cactusSvg}</g>
    <g class="obs-2">${bugSvg}</g>
    <g class="obs-3">${birdSvg}</g>
    <g class="obs-4">${bossSvg}</g>

    <!-- Pixel T-Rex Dino -->
    <g class="dino-rig">
      ${dinoBodySvg}
      <g class="dino-leg-a">${dinoLegASvg}</g>
      <g class="dino-leg-b">${dinoLegBSvg}</g>
    </g>

    <!-- Floating Score Popups -->
    ${popupSvg.join('')}
  </g>

  <!-- Bottom Control Bar -->
  <g transform="translate(36, 290)">
    <rect x="0" y="0" width="54" height="17" rx="4" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <text x="27" y="12" text-anchor="middle" font-size="9.5" font-weight="700" fill="${theme.secondary}">SPACE</text>
    <text x="64" y="12" font-size="10.5" fill="${theme.secondary}">Jump</text>
    <rect x="108" y="0" width="22" height="17" rx="4" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
    <text x="119" y="12" text-anchor="middle" font-size="9.5" font-weight="700" fill="${theme.secondary}">v</text>
    <text x="138" y="12" font-size="10.5" fill="${theme.secondary}">Duck</text>
  </g>
  <text x="${W / 2}" y="302" text-anchor="middle" font-size="11.5" fill="${theme.secondary}">${footerHint}</text>

  <!-- Obstacle Legend -->
  <rect x="${W - 224}" y="293" width="10" height="10" rx="2.5" fill="${cactusMain}"/>
  <text x="${W - 208}" y="302" font-size="10.5" fill="${theme.secondary}">Cactus</text>
  <rect x="${W - 154}" y="293" width="10" height="10" rx="2.5" fill="${bugMain}"/>
  <text x="${W - 138}" y="302" font-size="10.5" fill="${theme.secondary}">Bug</text>
  <rect x="${W - 104}" y="293" width="10" height="10" rx="2.5" fill="${birdMain}"/>
  <text x="${W - 88}" y="302" font-size="10.5" fill="${theme.secondary}">Bird</text>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Pixel Dino Runner Arcade Game',
    theme,
    regularText: `HI 00999 · ${playerName} ${footerHint} Jump Duck Cactus Bug Bird`,
    boldText: `${hudTitle} SCORE 0000 0100 0250 0400 0650 +100 +150 +250 DODGE! BUG 404 COMBO x4! x1.5 SPD SPACE v`,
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
        const ratio = b / (maxBlocks - 1);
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
  const streakColor = mode === 'light' ? '#0284C7' : '#38BDF8';
  const streakStroke = mode === 'light' ? '#082F49' : '#E0F2FE';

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
// CARD 7C: RECENT COMMITS ACROSS REPOSITORIES (full width, 1280 x 386)
// ============================================================================
async function renderCommitsCard(data, mode, theme) {
  const W = 1280;
  const commits = (data.recentCommits || []).slice(0, 5);
  const rowGap = 58;
  const startY = 74;
  const H = Math.max(260, startY + Math.max(1, commits.length) * rowGap + 22);
  const duration = 13;

  const isDark = mode === 'dark';
  const beamColor = isDark ? '#38BDF8' : '#0284C7';
  const beamGlow = isDark ? '#2DD4BF' : '#6BBCEB';
  const addColor = isDark ? '#2DD4BF' : '#0D9488';
  const delColor = isDark ? '#FB7185' : '#E11D48';

  const repoAccentList = isDark
    ? ['#38BDF8', '#2DD4BF', '#818CF8', '#FBBF24', '#F472B6']
    : ['#0284C7', '#0D9488', '#4F46E5', '#D97706', '#DB2777'];
  const repoColorMap = new Map();
  for (const c of commits) {
    if (!repoColorMap.has(c.repo)) {
      repoColorMap.set(c.repo, repoAccentList[repoColorMap.size % repoAccentList.length]);
    }
  }

  const railX = 52;
  const sideRailX = 72;
  const yFirst = startY + 23;
  const yLast = startY + Math.max(0, commits.length - 1) * rowGap + 23;
  const railLen = Math.max(10, yLast - yFirst);
  const hasSideArc = commits.length >= 3;
  const sideArcD = hasSideArc
    ? `M ${railX} ${yLast} L ${sideRailX - 6} ${yLast} Q ${sideRailX} ${yLast} ${sideRailX} ${yLast - 6} L ${sideRailX} ${yFirst + 12} Q ${sideRailX} ${yFirst + 4} ${sideRailX - 8} ${yFirst + 2} L ${railX} ${yFirst}`
    : '';
  const sideArcLen = hasSideArc ? railLen + 56 : 0;

  const boldChars = ['RECENT COMMITS', 'LIVE', 'Sample data'];
  const regularChars = ['$ git log --all --stat', `${repoColorMap.size} repos`];

  const rowsSvg = commits
    .map((c, idx) => {
      const y = startY + idx * rowGap;
      const cy = y + 23;
      const isLatest = idx === 0;
      const nodeDelay = (0.3 + idx * 0.36).toFixed(2);
      const wipeDelay = (0.45 + idx * 0.36).toFixed(2);
      const tailDelay = (0.9 + idx * 0.36).toFixed(2);

      const repoColor = repoColorMap.get(c.repo) || beamColor;
      const repoLabel = c.repo.length > 16 ? `${c.repo.slice(0, 14)}..` : c.repo;
      const hash = (c.hash || '0000000').slice(0, 7);
      const rawMsg = String(c.message || 'update').trim();
      const msg = rawMsg.length > 54 ? `${rawMsg.slice(0, 51).trimEnd()}...` : rawMsg;
      const addStr = `+${c.additions ?? 0}`;
      const delStr = `-${c.deletions ?? 0}`;
      const dateStr = formatMonthDay(c.date) || c.date || '';

      boldChars.push(repoLabel, hash, addStr, delStr);
      regularChars.push(msg, dateStr);

      // 4-square proportional diffstat blocks (green for additions, red for deletions)
      const totalChanges = (c.additions || 0) + (c.deletions || 0);
      const greenSquares =
        totalChanges <= 0
          ? 2
          : Math.max(
              c.additions > 0 ? 1 : 0,
              Math.min(c.deletions > 0 ? 3 : 4, Math.round((c.additions / totalChanges) * 4))
            );
      const diffBlocks = Array.from({ length: 4 }, (_, dIdx) => {
        const dx = 1104 + dIdx * 11;
        const fill = dIdx < greenSquares ? addColor : delColor;
        const dDelay = (0.95 + idx * 0.36 + dIdx * 0.05).toFixed(2);
        return `<rect class="sq cm-sq" style="animation-delay:${dDelay}s" x="${dx}" y="${y + 19}" width="8" height="8" rx="2" fill="${fill}"/>`;
      }).join('');

      const radarRings = isLatest
        ? `<rect class="sq cm-rad1" x="${railX - 11}" y="${cy - 11}" width="22" height="22" rx="5.5" fill="none" stroke="${beamColor}" stroke-width="1.6"/>
           <rect class="sq cm-rad2" x="${railX - 11}" y="${cy - 11}" width="22" height="22" rx="5.5" fill="none" stroke="${beamGlow}" stroke-width="1.2"/>`
        : '';

      return `
      <g>
        <!-- Timeline commit node -->
        ${radarRings}
        <rect class="sq cm-node" style="animation-delay:${nodeDelay}s" x="${railX - 7}" y="${cy - 7}" width="14" height="14" rx="3.5" fill="${
          isLatest ? beamColor : repoColor
        }" stroke="${theme.card}" stroke-width="2"/>

        <!-- Row card background -->
        <rect class="cm-card" style="animation-delay:${nodeDelay}s" x="92" y="${y}" width="1154" height="46" rx="9" fill="${
          theme.squares[0]
        }" fill-opacity="${isLatest ? '0.58' : '0.32'}" stroke="${
          isLatest ? beamColor : theme.border
        }" stroke-width="${isLatest ? '1.3' : '1'}"/>

        <!-- Repo badge pill -->
        <g class="cm-repo" style="animation-delay:${nodeDelay}s">
          <rect x="104" y="${y + 10}" width="174" height="26" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.1"/>
          <rect x="114" y="${y + 18}" width="10" height="10" rx="2.5" fill="${repoColor}"/>
          <text x="131" y="${y + 27}" font-size="12.5" font-weight="700" fill="${theme.text}">${esc(repoLabel)}</text>
        </g>

        <!-- Hash + Commit message unveiled by laser scan -->
        <g clip-path="url(#cm-msg-clip)">
          <g class="cm-text" style="animation-delay:${nodeDelay}s">
            <text x="292" y="${y + 27}" font-size="13" font-weight="700" fill="${beamColor}">${esc(hash)}</text>
            <text x="364" y="${y + 27}" font-size="13.5" fill="${theme.text}">${esc(msg)}</text>
          </g>
          <g class="cm-laser" style="animation-delay:${wipeDelay}s">
            <rect x="290" y="${y + 5}" width="644" height="36" fill="${theme.card}"/>
            <rect x="290" y="${y + 5}" width="644" height="36" fill="${theme.squares[0]}" fill-opacity="${
              isLatest ? '0.58' : '0.32'
            }"/>
            <rect x="280" y="${y + 7}" width="10" height="32" rx="2" fill="${beamGlow}" opacity="0.25"/>
            <rect x="286" y="${y + 7}" width="4" height="32" rx="1.5" fill="${beamColor}"/>
            <rect x="288" y="${y + 17}" width="7" height="12" rx="2" fill="${beamColor}"/>
          </g>
        </g>

        <!-- Diffstat (+add / -del + 4 squares) -->
        <g class="cm-tail" style="animation-delay:${tailDelay}s">
          <text x="1028" y="${y + 27}" text-anchor="end" font-size="12" font-weight="700" fill="${addColor}">${esc(addStr)}</text>
          <text x="1090" y="${y + 27}" text-anchor="end" font-size="12" font-weight="700" fill="${delColor}">${esc(delStr)}</text>
        </g>
        ${diffBlocks}

        <!-- Commit date pill -->
        <g class="cm-tail" style="animation-delay:${tailDelay}s">
          <rect x="1160" y="${y + 11}" width="74" height="24" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>
          <text x="1197" y="${y + 27}" text-anchor="middle" font-size="11.5" fill="${theme.secondary}">${esc(dateStr)}</text>
        </g>
      </g>`;
    })
    .join('\n');

  const extraCss = `
    .cm-live { animation: cmLivePulse 1.4s ease-in-out infinite; }
    @keyframes cmLivePulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }

    .cm-rail {
      stroke-dasharray: ${railLen};
      stroke-dashoffset: 0;
      animation: cmDrawRail ${duration}s ease-in-out infinite;
    }
    @keyframes cmDrawRail {
      0%, 2% { stroke-dashoffset: ${railLen}; opacity: 0.3; }
      18%, 84% { stroke-dashoffset: 0; opacity: 1; }
      91%, 100% { stroke-dashoffset: ${railLen}; opacity: 0.3; }
    }

    .cm-arc {
      stroke-dasharray: ${sideArcLen};
      stroke-dashoffset: 0;
      animation: cmDrawArc ${duration}s ease-in-out infinite;
    }
    @keyframes cmDrawArc {
      0%, 8% { stroke-dashoffset: ${sideArcLen}; opacity: 0; }
      24%, 84% { stroke-dashoffset: 0; opacity: 0.55; }
      91%, 100% { stroke-dashoffset: ${sideArcLen}; opacity: 0; }
    }

    .cm-node {
      opacity: 1;
      animation: cmNodePop ${duration}s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    @keyframes cmNodePop {
      0%, 2% { opacity: 0; transform: scale(0.2) rotate(-45deg); }
      6% { opacity: 1; transform: scale(1.22) rotate(0deg); }
      9%, 83% { opacity: 1; transform: scale(1) rotate(0deg); }
      90%, 100% { opacity: 0; transform: scale(0.2) rotate(-45deg); }
    }

    .cm-rad1 { opacity: 0.5; animation: cmRadar ${duration}s ease-out infinite; }
    .cm-rad2 { opacity: 0.25; animation: cmRadar ${duration}s ease-out 0.6s infinite; }
    @keyframes cmRadar {
      0%, 16% { opacity: 0; transform: scale(0.8); }
      22% { opacity: 0.85; transform: scale(1); }
      35% { opacity: 0; transform: scale(1.95); }
      52% { opacity: 0; transform: scale(0.85); }
      57% { opacity: 0.85; transform: scale(1); }
      70%, 100% { opacity: 0; transform: scale(1.95); }
    }

    .cm-card, .cm-repo {
      opacity: 1;
      animation: cmSlideIn ${duration}s ease-out infinite;
    }
    @keyframes cmSlideIn {
      0%, 2% { opacity: 0; transform: translateX(-10px); }
      7%, 83% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(-10px); }
    }

    .cm-text {
      opacity: 1;
      animation: cmTextPresence ${duration}s linear infinite;
    }
    @keyframes cmTextPresence {
      0%, 1.5% { opacity: 0; }
      2.5%, 85% { opacity: 1; }
      90%, 100% { opacity: 0; }
    }

    .cm-laser {
      opacity: 0;
      transform: translateX(650px);
      animation: cmLaserSweep ${duration}s cubic-bezier(0.25, 0.85, 0.35, 1) infinite;
    }
    @keyframes cmLaserSweep {
      0% { opacity: 1; transform: translateX(0px); }
      8.5% { opacity: 1; transform: translateX(650px); }
      9.5%, 84% { opacity: 0; transform: translateX(650px); }
      89% { opacity: 1; transform: translateX(650px); }
      95%, 100% { opacity: 1; transform: translateX(0px); }
    }

    .cm-sq {
      opacity: 1;
      animation: cmSqPop ${duration}s ease-out infinite;
    }
    @keyframes cmSqPop {
      0%, 2% { opacity: 0; transform: scale(0.2); }
      6% { opacity: 1; transform: scale(1.18); }
      9%, 83% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.2); }
    }

    .cm-tail {
      opacity: 1;
      animation: cmTailIn ${duration}s ease-out infinite;
    }
    @keyframes cmTailIn {
      0%, 2% { opacity: 0; transform: translateX(8px); }
      7%, 83% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(8px); }
    }

    .cm-pulse {
      opacity: 0;
      animation: cmPulseTravel ${duration}s ease-in-out infinite;
    }
    @keyframes cmPulseTravel {
      0%, 24% { opacity: 0; transform: translate(${railX - 4}px, ${yFirst - 4}px) scale(0.5); }
      28% { opacity: 1; transform: translate(${railX - 4}px, ${yFirst - 4}px) scale(1.15); }
      46% { opacity: 1; transform: translate(${railX - 4}px, ${yLast - 4}px) scale(1); }
      50% { opacity: 0; transform: translate(${railX - 4}px, ${yLast - 4}px) scale(0.4); }
      54% { opacity: 0; transform: translate(${sideRailX - 4}px, ${yLast - 4}px) scale(0.5); }
      58% { opacity: 1; transform: translate(${sideRailX - 4}px, ${yLast - 4}px) scale(1.05); }
      74% { opacity: 1; transform: translate(${sideRailX - 4}px, ${yFirst + 6}px) scale(1); }
      78% { opacity: 1; transform: translate(${railX - 4}px, ${yFirst - 4}px) scale(1.25); }
      82%, 100% { opacity: 0; transform: translate(${railX - 4}px, ${yFirst - 4}px) scale(0.3); }
    }
  `;

  const topRightBadge = data.isSample
    ? renderSampleBadge({ x: W - 138, y: 15, theme })
    : `<rect x="${W - 118}" y="14" width="88" height="24" rx="6" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.1"/>
       <text x="${W - 74}" y="30" text-anchor="middle" font-size="11.5" fill="${theme.secondary}">${repoColorMap.size} repos</text>`;

  const body = `
  <defs>
    <clipPath id="cm-msg-clip">
      <rect x="286" y="64" width="654" height="${H - 72}"/>
    </clipPath>
  </defs>

  <!-- Header bar -->
  <path d="M 1 16 Q 1 1 16 1 L ${W - 16} 1 Q ${W - 1} 1 ${W - 1} 16 L ${W - 1} 52 L 1 52 Z" fill="${theme.squares[0]}" opacity="0.58"/>
  <line x1="1" y1="52" x2="${W - 1}" y2="52" stroke="${theme.border}" stroke-width="1.2"/>
  <rect x="28" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[3]}"/>
  <rect x="46" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[2]}"/>
  <rect x="64" y="21" width="11" height="11" rx="2.5" fill="${theme.squares[1]}"/>
  <text x="92" y="31" font-size="14.5" font-weight="700" fill="${theme.text}">RECENT COMMITS</text>
  <rect class="cm-live" x="234" y="21" width="8" height="8" rx="2" fill="${beamColor}"/>
  <text x="248" y="30" font-size="11" font-weight="700" fill="${beamColor}">LIVE</text>
  <text x="296" y="31" font-size="12" fill="${theme.secondary}">$ git log --all --stat</text>
  ${topRightBadge}

  <!-- Multi-repo git rail -->
  ${
    hasSideArc
      ? `<path class="cm-arc" d="${sideArcD}" fill="none" stroke="${theme.squares[2]}" stroke-width="2" stroke-linecap="round"/>`
      : ''
  }
  <line class="cm-rail" x1="${railX}" y1="${yFirst}" x2="${railX}" y2="${yLast}" stroke="${beamColor}" stroke-width="2.5" stroke-linecap="round"/>

  <!-- Commit rows -->
  ${rowsSvg}

  <!-- Traveling energy pulse packet -->
  <rect class="cm-pulse" x="0" y="0" width="8" height="8" rx="2" fill="${beamColor}" stroke="${theme.card}" stroke-width="1.4"/>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'Recent Commits Across Repositories',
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
// CARD 9: FOOTER (1280 x 168 — git push bar + animated typing outro lines)
// ============================================================================
async function renderFooterCard(config, mode, theme) {
  const W = 1280;
  const H = 168;
  const duration = 11;
  const outroDur = 12;
  const cmdText = '$ git push origin main';
  const doneText = 'Everything up-to-date';
  const outroLines =
    Array.isArray(config.outroLines) && config.outroLines.length > 0
      ? config.outroLines.slice(0, 3)
      : [
          'Thanks for visiting!',
          'Shoot me a message on Telegram!',
          "I'm always down to collab :)",
        ];

  const accent = mode === 'light' ? theme.squares[3] : theme.squares[4];

  const count = 26;
  const startX = 336;
  const y = 38;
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

  // Build 3-line cycling centered outro typing animation WITH trailing icons
  const outroCssParts = [];
  const outroSvgParts = [];
  const slicePct = 100 / outroLines.length;
  const goldHi = mode === 'light' ? '#F59E0B' : '#FBBF24';
  const tealAcc = mode === 'light' ? '#0D9488' : '#2DD4BF';

  const buildOutroIcon = (idx, ix) => {
    if (idx === 0) {
      // Peace/V hand pixel icon after "Thanks for visiting!"
      return `
        <g transform="translate(${ix}, 114)">
          <rect x="3" y="0" width="4" height="9" rx="1.2" fill="${goldHi}"/>
          <rect x="10" y="0" width="4" height="9" rx="1.2" fill="${goldHi}"/>
          <rect x="2" y="9" width="13" height="9" rx="2.5" fill="${goldHi}"/>
          <rect x="5" y="11" width="4" height="4" rx="1" fill="#FEF3C7" opacity="0.65"/>
        </g>`;
    }
    if (idx === 1) {
      // Telegram logo icon right after "Shoot me a message on Telegram!"
      return renderIconSvg('telegram', { x: ix, y: 114, size: 19, color: accent });
    }
    // Sparkle/collab icon right after "I'm always down to collab :)"
    return `
      <g transform="translate(${ix}, 115)">
        <rect x="6" y="0" width="4.5" height="4.5" rx="1.2" fill="${goldHi}"/>
        <rect x="6" y="13" width="4.5" height="4.5" rx="1.2" fill="${goldHi}"/>
        <rect x="0" y="6.5" width="4.5" height="4.5" rx="1.2" fill="${tealAcc}"/>
        <rect x="12" y="6.5" width="4.5" height="4.5" rx="1.2" fill="${tealAcc}"/>
        <rect x="5" y="5.5" width="6.5" height="6.5" rx="1.6" fill="${accent}"/>
      </g>`;
  };

  outroLines.forEach((line, idx) => {
    const s = Number((idx * slicePct).toFixed(2));
    const inEnd = Number((s + slicePct * 0.3).toFixed(2));
    const holdEnd = Number((s + slicePct * 0.82).toFixed(2));
    const e = Number(((idx + 1) * slicePct - 1.2).toFixed(2));
    const textW = Math.round(line.length * 11.1);
    const totalW = textW + 30;
    const startTextX = Math.round((W - totalW) / 2);
    const iconX = startTextX + textW + 10;
    const clearDist = totalW + 12;

    outroCssParts.push(`
      .out-${idx} { opacity: ${idx === 0 ? 1 : 0}; animation: outVis${idx} ${outroDur}s linear infinite; }
      @keyframes outVis${idx} {
        0%, ${Math.max(0, s - 0.5).toFixed(2)}% { opacity: ${idx === 0 ? 1 : 0}; }
        ${s}%, ${e}% { opacity: 1; }
        ${Math.min(100, e + 0.8).toFixed(2)}%, 100% { opacity: 0; }
      }
      .out-sh-${idx} { transform: translateX(${clearDist}px); animation: outType${idx} ${outroDur}s steps(${Math.max(12, line.length + 2)}, end) infinite; }
      @keyframes outType${idx} {
        0%, ${s}% { transform: translateX(0px); }
        ${inEnd}%, ${holdEnd}% { transform: translateX(${clearDist}px); }
        ${e}%, 100% { transform: translateX(0px); }
      }
    `);

    outroSvgParts.push(`
      <g class="out-${idx}">
        <text x="${startTextX}" y="132" font-size="18.5" font-weight="700" fill="${accent}">${esc(line)}</text>
        ${buildOutroIcon(idx, iconX)}
        <g class="out-sh-${idx}">
          <rect x="${startTextX - 4}" y="108" width="${totalW + 24}" height="34" fill="${theme.card}"/>
          <rect class="out-cur" x="${startTextX - 4}" y="114" width="9" height="19" rx="2.2" fill="${accent}"/>
        </g>
      </g>
    `);
  });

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
    .out-cur { opacity: 0; animation: outCurBlink 0.9s steps(2, start) infinite; }
    @keyframes outCurBlink { 0%, 49% { opacity: 0.95; } 50%, 100% { opacity: 0.15; } }
    ${outroCssParts.join('\n    ')}
  `;

  const body = `
  <defs>
    <clipPath id="footer-outro-clip">
      <rect x="140" y="102" width="1000" height="46"/>
    </clipPath>
  </defs>

  <!-- Top Row: git push origin main + filling square bar + Everything up-to-date -->
  <rect x="34" y="40" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
  <text x="58" y="51" font-size="15.5" font-weight="700" fill="${theme.text}">${esc(cmdText)}</text>

  <g>${barParts.join('')}</g>

  <g class="f-done">
    <rect x="916" y="30" width="328" height="32" rx="8" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
    <rect x="932" y="40" width="12" height="12" rx="3" fill="${theme.squares[3]}"/>
    <path d="M934.8 46.2l2.1 2.1 4.4-4.4" fill="none" stroke="${theme.card}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="954" y="51" font-size="15" font-weight="700" fill="${theme.text}">${esc(doneText)}</text>
  </g>

  <!-- Divider -->
  <line x1="34" y1="84" x2="${W - 34}" y2="84" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Bottom Row: Cycling animated outro lines -->
  <rect x="110" y="121" width="9" height="9" rx="2.2" fill="${theme.squares[2]}"/>
  <rect x="124" y="121" width="9" height="9" rx="2.2" fill="${accent}"/>
  <rect x="${W - 133}" y="121" width="9" height="9" rx="2.2" fill="${accent}"/>
  <rect x="${W - 119}" y="121" width="9" height="9" rx="2.2" fill="${theme.squares[2]}"/>

  <g clip-path="url(#footer-outro-clip)">
    ${outroSvgParts.join('')}
  </g>
  `;

  return assembleCardSvg({
    width: W,
    height: H,
    title: 'git push origin main — Thanks for visiting!',
    theme,
    regularText: '',
    boldText: `${cmdText} ${doneText} ${outroLines.join(' ')}`,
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
  ${pictureTag('about', `${fullName} — Pixel Dino Runner arcade game`, '100%')}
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

<p align="center">
  ${pictureTag('commits', `${config.username} recent commit history across repositories`, '100%')}
</p>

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
      ['commits', () => renderCommitsCard(data, mode, theme)],
      ...links.map((link, idx) => [`link-${idx}`, () => renderLinkCard(link, idx, mode, theme)]),
      ['footer', () => renderFooterCard(config, mode, theme)],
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
