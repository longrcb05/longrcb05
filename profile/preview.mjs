import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const PORT = Number(process.env.PORT || 4173);

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildReadmeStackHtml(config, mode, cacheBust) {
  const img = (name, alt, width) =>
    `<img src="/profile/cards/${name}-${mode}.svg?v=${cacheBust}" alt="${esc(alt)}" style="width:${width};height:auto;display:inline-block;vertical-align:top;">`;

  const projects = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const projectRows = [];
  for (let i = 0; i < projects.length; i += 2) {
    const pair = projects
      .slice(i, i + 2)
      .map(
        (p, off) =>
          `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" style="width:49%;display:inline-block;">${img(
            `project-${i + off}`,
            p.name,
            '100%'
          )}</a>`
      )
      .join('');
    projectRows.push(`<div class="row pair">${pair}</div>`);
  }

  const linkButtons = links
    .map(
      (l, idx) =>
        `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" style="width:23.5%;display:inline-block;">${img(
          `link-${idx}`,
          l.label,
          '100%'
        )}</a>`
    )
    .join('');

  return `
    <section class="gh-frame gh-${mode}">
      <div class="gh-chrome">
        <span class="gh-path">${esc(config.username)} / <strong>README.md</strong></span>
        <span class="gh-pill">${mode === 'light' ? 'Light mode' : 'Dark mode'} · 896px GitHub width</span>
      </div>
      <article class="gh-body">
        <div class="row">${img('header', `${config.fullName} header`, '100%')}</div>
        <div class="row">${img('about', 'About git log', '100%')}</div>
        <div class="row">${img('stack', 'Tech stack', '100%')}</div>
        <div class="row pair">
          <div style="width:49%;">${img('stats', 'GitHub stats', '100%')}</div>
          <div style="width:49%;">${img('languages', 'Top languages', '100%')}</div>
        </div>
        <div class="row">${img('streak', 'Contribution streak', '100%')}</div>
        <div class="row">${img('projects-header', 'Featured projects', '100%')}</div>
        ${projectRows.join('\n')}
        <div class="row">${img('commits', 'Recent repository commits', '100%')}</div>
        <div class="row links">${linkButtons}</div>
        <div class="row">${img('footer', 'git push origin main', '100%')}</div>
      </article>
    </section>
  `;
}

function buildHtml(config, cacheBust) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(config.username)} — GitHub Profile README Preview</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #0b121b;
      color: #eef6fc;
      padding: 24px 20px 64px;
    }
    header.toolbar {
      max-width: 1840px;
      margin: 0 auto 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      background: #121d2b;
      border: 1px solid #22354a;
      border-radius: 12px;
    }
    .toolbar h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .toolbar p {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: #8ca6bc;
    }
    .controls {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .controls button {
      border: 1px solid #29415a;
      background: #172536;
      color: #eef6fc;
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .controls button.active {
      background: #0284c7;
      border-color: #38bdf8;
      color: #fff;
    }
    main.stage {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: flex-start;
      gap: 28px;
      margin: 0 auto;
    }
    .gh-frame {
      width: 100%;
      max-width: 960px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid;
      box-shadow: 0 18px 44px rgba(0, 0, 0, 0.35);
    }
    .gh-light {
      background: #ffffff;
      border-color: #d1d9e0;
      color: #1f2328;
    }
    .gh-dark {
      background: #0d1117;
      border-color: #30363d;
      color: #e6edf3;
    }
    .gh-chrome {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      font-size: 13px;
      border-bottom: 1px solid inherit;
    }
    .gh-light .gh-chrome {
      background: #f6f8fa;
      border-bottom: 1px solid #d1d9e0;
    }
    .gh-dark .gh-chrome {
      background: #161b22;
      border-bottom: 1px solid #30363d;
    }
    .gh-pill {
      font-size: 11.5px;
      opacity: 0.78;
    }
    .gh-body {
      max-width: 896px;
      margin: 0 auto;
      padding: 24px 0 28px;
    }
    @media (max-width: 940px) {
      .gh-body { padding: 20px 16px; }
    }
    .row {
      margin-bottom: 14px;
      font-size: 0;
    }
    .row:last-child { margin-bottom: 0; }
    .pair, .links {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1.5%;
    }
    body[data-view="light"] .gh-dark { display: none; }
    body[data-view="dark"] .gh-light { display: none; }
  </style>
</head>
<body data-view="both">
  <header class="toolbar">
    <div>
      <h1>${esc(config.fullName)} (@${esc(config.username)}) — Animated SVG README Preview</h1>
      <p>Rendered at GitHub README width (896px). Cards load strictly as standalone &lt;img&gt; SVGs — zero external fonts or scripts.</p>
    </div>
    <div class="controls">
      <button type="button" class="active" data-set="both">Both (Light + Dark)</button>
      <button type="button" data-set="light">Light Only</button>
      <button type="button" data-set="dark">Dark Only</button>
      <button type="button" id="reload-btn">Restart Loops</button>
    </div>
  </header>
  <main class="stage">
    ${buildReadmeStackHtml(config, 'light', cacheBust)}
    ${buildReadmeStackHtml(config, 'dark', cacheBust)}
  </main>
  <script>
    const buttons = document.querySelectorAll('[data-set]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        document.body.dataset.view = btn.dataset.set;
        buttons.forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
    document.getElementById('reload-btn').addEventListener('click', () => {
      const ts = Date.now();
      document.querySelectorAll('.gh-body img').forEach((img) => {
        img.src = img.src.split('?')[0] + '?v=' + ts;
      });
    });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
      const html = buildHtml(config, Date.now());
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(html);
      return;
    }

    if (url.pathname.startsWith('/profile/cards/') && url.pathname.endsWith('.svg')) {
      const fileName = path.basename(url.pathname);
      const filePath = path.join(CARDS_DIR, fileName);
      const svg = await fs.readFile(filePath, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(svg);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Server error: ${err.message}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[profile/preview] Listening at http://127.0.0.1:${PORT}/`);
});
