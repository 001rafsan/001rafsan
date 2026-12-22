import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));

function renderPreviewHtml() {
  const projLinks = (config.projects || []).slice(0, 4);
  const links = (config.links || []).slice(0, 4);

  const section = (mode) => {
    const bg = mode === 'dark' ? '#0d1117' : '#ffffff';
    const fg = mode === 'dark' ? '#f0f6fc' : '#1f2328';
    const border = mode === 'dark' ? '#30363d' : '#d0d7de';
    const img = (name, alt, width) =>
      `<img src="/profile/cards/${name}-${mode}.svg" alt="${alt}" style="width:${width};display:inline-block;vertical-align:top;">`;

    return `
      <section class="panel" style="background:${bg};color:${fg};border:1px solid ${border};">
        <div class="panel-head" style="border-bottom:1px solid ${border};">
          <strong>${mode === 'dark' ? 'Dark Mode' : 'Light Mode'}</strong>
          <span>GitHub README width (896px)</span>
        </div>
        <div class="readme">
          ${img('header', 'Header', '100%')}
          ${img('about', 'About', '100%')}
          ${img('stack', 'Stack', '100%')}
          <div class="row">
            ${img('stats', 'Stats', '49%')}
            ${img('languages', 'Languages', '49%')}
          </div>
          ${img('streak', 'Streak', '100%')}
          ${img('projects-heading', 'Projects', '100%')}
          <div class="row">
            <a href="${projLinks[0].url}" target="_blank" style="width:49%;display:block;">${img('project-0', projLinks[0].name, '100%')}</a>
            <a href="${projLinks[1].url}" target="_blank" style="width:49%;display:block;">${img('project-1', projLinks[1].name, '100%')}</a>
          </div>
          <div class="row">
            <a href="${projLinks[2].url}" target="_blank" style="width:49%;display:block;">${img('project-2', projLinks[2].name, '100%')}</a>
            <a href="${projLinks[3].url}" target="_blank" style="width:49%;display:block;">${img('project-3', projLinks[3].name, '100%')}</a>
          </div>
          <div class="row">
            ${links.map((l, i) => `<a href="${l.url}" target="_blank" style="width:23.5%;display:block;">${img(`link-${i}`, l.label, '100%')}</a>`).join('')}
          </div>
          ${img('footer', 'Footer', '100%')}
        </div>
      </section>
    `;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${config.shortName} — GitHub Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 16px 64px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #09090b;
      color: #f4f4f5;
    }
    .toolbar {
      max-width: 960px;
      margin: 0 auto 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    button {
      background: #27272a;
      color: #f4f4f5;
      border: 1px solid #3f3f46;
      border-radius: 8px;
      padding: 8px 14px;
      cursor: pointer;
      font-weight: 600;
    }
    button.active {
      background: #e1141a;
      border-color: #e1141a;
    }
    .panel {
      max-width: 960px;
      margin: 0 auto 28px;
      border-radius: 12px;
      overflow: hidden;
    }
    .panel-head {
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      font-size: 13px;
    }
    .readme {
      max-width: 896px;
      margin: 0 auto;
      padding: 28px 20px 36px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: stretch;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>@${config.username}</strong> — Animated SVG Profile Cards Preview</div>
    <div style="display:flex;gap:8px;">
      <button id="btn-both" class="active" onclick="show('both')">Both</button>
      <button id="btn-dark" onclick="show('dark')">Dark</button>
      <button id="btn-light" onclick="show('light')">Light</button>
    </div>
  </div>
  <div id="wrap-dark">${section('dark')}</div>
  <div id="wrap-light">${section('light')}</div>
  <script>
    function show(mode) {
      document.getElementById('wrap-dark').style.display = (mode === 'light') ? 'none' : 'block';
      document.getElementById('wrap-light').style.display = (mode === 'dark') ? 'none' : 'block';
      ['both', 'dark', 'light'].forEach(m => {
        document.getElementById('btn-' + m).classList.toggle('active', m === mode);
      });
    }
  </script>
</body>
</html>`;
}

const PORT = 4321;
const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/preview.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPreviewHtml());
    return;
  }
  if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
    const safeName = path.basename(urlPath);
    const filePath = path.join(__dirname, 'cards', safeName);
    try {
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}/`);
});
