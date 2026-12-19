'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

if (process.platform === 'darwin' && app.dock) {
  app.dock.hide();
}

const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'electron', 'assets');

async function renderSvgToPng(svgPath, outPath, width, height) {
  const svgRaw = fs.readFileSync(svgPath, 'utf8');
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: {
      offscreen: false,
      deviceScaleFactor: 1,
      backgroundThrottling: false,
    },
  });

  // Ensure exact CSS viewport size with zoom factor 1
  win.webContents.setZoomFactor(1);
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: transparent !important;
  }
  svg {
    display: block;
    width: ${width}px;
    height: ${height}px;
  }
</style>
</head>
<body>${svgRaw}</body>
</html>`;

  const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  await win.loadURL(dataUrl);
  await win.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  const img = await win.webContents.capturePage({ x: 0, y: 0, width, height });
  const resized = img.getSize().width === width && img.getSize().height === height
    ? img
    : img.resize({ width, height, quality: 'best' });
  fs.writeFileSync(outPath, resized.toPNG());
  win.close();
}

app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  try {
    const iconSvg = path.join(ASSETS_DIR, 'icon.svg');
    const traySvg = path.join(ASSETS_DIR, 'trayTemplate.svg');

    await renderSvgToPng(iconSvg, path.join(ASSETS_DIR, 'icon.png'), 1024, 1024);
    await renderSvgToPng(traySvg, path.join(ASSETS_DIR, 'trayTemplate.png'), 18, 18);
    await renderSvgToPng(traySvg, path.join(ASSETS_DIR, 'trayTemplate@2x.png'), 36, 36);
    console.log('[icons] Rendered icon.png, trayTemplate.png, trayTemplate@2x.png');
    app.exit(0);
  } catch (err) {
    console.error('[icons] Render failed:', err);
    app.exit(1);
  }
});
