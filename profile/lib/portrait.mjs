import fs from 'node:fs/promises';
import sharp from 'sharp';

/**
 * Loads a photo, crops around the face, downsamples to 40x40,
 * detects plain background via border flood-fill, and quantizes
 * foreground pixels into 7 luminance shades (1 = brightest highlight, 7 = darkest shadow).
 * Empty background cells are 0.
 */
export async function buildPortraitMatrix(photoPath, cropConfig = null) {
  const SIZE = 40;
  let exists = true;
  try {
    await fs.access(photoPath);
  } catch {
    exists = false;
  }

  if (!exists) {
    // Graceful geometric fallback if no photo file exists
    return buildFallbackPortrait(SIZE);
  }

  const image = sharp(photoPath);
  const meta = await image.metadata();
  const width = meta.width || 256;
  const height = meta.height || 256;

  let left = 0;
  let top = 0;
  let cropSize = Math.min(width, height);

  if (cropConfig && Number.isFinite(cropConfig.size)) {
    cropSize = Math.min(Math.round(cropConfig.size), width, height);
    left = Math.max(0, Math.min(width - cropSize, Math.round(cropConfig.left ?? 0)));
    top = Math.max(0, Math.min(height - cropSize, Math.round(cropConfig.top ?? 0)));
  } else {
    // Default face-friendly crop: square biased toward upper-center of portrait
    cropSize = Math.round(Math.min(width, height) * 0.9);
    left = Math.max(0, Math.round((width - cropSize) / 2));
    top = Math.max(0, Math.round((height - cropSize) * 0.12));
  }

  const { data, info } = await sharp(photoPath)
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(SIZE, SIZE, { kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const px = (x, y) => {
    const idx = (y * info.width + x) * info.channels;
    return [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
  };

  // Sample average studio background color from top corners
  const cornerSamples = [
    px(0, 0),
    px(1, 0),
    px(0, 1),
    px(SIZE - 1, 0),
    px(SIZE - 2, 0),
    px(SIZE - 1, 1),
  ];
  const bgR = cornerSamples.reduce((s, p) => s + p[0], 0) / cornerSamples.length;
  const bgG = cornerSamples.reduce((s, p) => s + p[1], 0) / cornerSamples.length;
  const bgB = cornerSamples.reduce((s, p) => s + p[2], 0) / cornerSamples.length;

  const isBgCandidate = (x, y) => {
    const [r, g, b, a] = px(x, y);
    if (a < 40) return true;
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;
    return dist < 44 && chroma < 24;
  };

  // Flood-fill plain background from top edge & upper 72% of left/right edges
  // so white collar/shirt at the bottom of the frame is preserved.
  const isBg = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const queue = [];
  const enqueue = (x, y) => {
    if (x < 0 || x >= SIZE || y < 0 || y >= SIZE || isBg[y][x]) return;
    if (isBgCandidate(x, y)) {
      isBg[y][x] = true;
      queue.push([x, y]);
    }
  };

  for (let x = 0; x < SIZE; x += 1) enqueue(x, 0);
  const sideLimit = Math.floor(SIZE * 0.72);
  for (let y = 0; y < sideLimit; y += 1) {
    enqueue(0, y);
    enqueue(SIZE - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    enqueue(cx + 1, cy);
    enqueue(cx - 1, cy);
    enqueue(cx, cy + 1);
    enqueue(cx, cy - 1);
  }

  // Compute raw luminance and remove bright anti-aliased edge halo pixels adjacent to background
  const lumGrid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const chromaGrid = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const [r, g, b] = px(x, y);
      lumGrid[y][x] = 0.299 * r + 0.587 * g + 0.114 * b;
      chromaGrid[y][x] = Math.max(r, g, b) - Math.min(r, g, b);
    }
  }

  // Defringe pixels directly touching background (e.g. black hair blended with white studio backdrop)
  const cleanLum = lumGrid.map((row) => [...row]);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (isBg[y][x]) continue;
      let touchesBg = false;
      const innerLums = [];
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue;
        if (isBg[ny][nx]) {
          touchesBg = true;
        } else {
          innerLums.push(lumGrid[ny][nx]);
        }
      }
      if (touchesBg && innerLums.length > 0 && chromaGrid[y][x] < 28) {
        const darkestInner = Math.min(...innerLums);
        if (lumGrid[y][x] > darkestInner + 28) {
          cleanLum[y][x] = darkestInner;
        }
      }
    }
  }

  // Compute foreground luminance distribution with blended linear + quantile mapping
  // so facial features (eyes, brows, lips, shading) use all 7 shades crisply.
  const fgLums = [];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!isBg[y][x]) fgLums.push(cleanLum[y][x]);
    }
  }

  fgLums.sort((a, b) => a - b);
  const pLow = fgLums[Math.floor(fgLums.length * 0.03)] ?? 15;
  const pHigh = fgLums[Math.floor(fgLums.length * 0.96)] ?? 240;
  const span = Math.max(1, pHigh - pLow);

  const matrix = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (isBg[y][x]) {
        matrix[y][x] = 0;
        continue;
      }
      const val = cleanLum[y][x];
      const linearNorm = Math.max(0, Math.min(1, (val - pLow) / span));
      // Binary search percentile rank in sorted fgLums
      let lo = 0;
      let hi = fgLums.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (fgLums[mid] < val) lo = mid + 1;
        else hi = mid;
      }
      const rankNorm = fgLums.length > 1 ? lo / (fgLums.length - 1) : linearNorm;
      const blended = linearNorm * 0.62 + rankNorm * 0.38;
      const darkness = 1 - blended; // 0 = brightest highlight, 1 = darkest shadow
      matrix[y][x] = 1 + Math.min(6, Math.floor(darkness * 7));
    }
  }

  return matrix;
}

function buildFallbackPortrait(size) {
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const headDist = Math.hypot((x - cx) / 10, (y - (cy - 4)) / 12);
      const shoulderDist = Math.hypot((x - cx) / 16, (y - (cy + 16)) / 11);
      if (headDist <= 1) {
        matrix[y][x] = Math.max(1, Math.min(7, Math.round(2 + headDist * 5)));
      } else if (shoulderDist <= 1 && y > cy + 5) {
        matrix[y][x] = 4;
      }
    }
  }
  return matrix;
}
