import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = resolve(import.meta.dirname, '..');
const ASSETS_DIR = join(ROOT, 'electron', 'assets');
const BUILD_DIR = join(ROOT, 'build');
const ICONSET_DIR = join(BUILD_DIR, 'icon.iconset');

const electronPath = require('electron');
mkdirSync(BUILD_DIR, { recursive: true });

// 1. Render crisp PNGs from SVG via Electron's Chromium engine
execFileSync(electronPath, [join(ROOT, 'scripts', 'render-icon-assets.cjs')], {
  stdio: 'inherit',
});

const sourcePng = join(ASSETS_DIR, 'icon.png');
if (!existsSync(sourcePng)) {
  throw new Error(`Missing rendered icon PNG: ${sourcePng}`);
}

// 2. Build macOS .icns iconset
if (process.platform === 'darwin') {
  rmSync(ICONSET_DIR, { recursive: true, force: true });
  mkdirSync(ICONSET_DIR, { recursive: true });

  const sizes = [
    ['icon_16x16.png', 16],
    ['icon_16x16@2x.png', 32],
    ['icon_32x32.png', 32],
    ['icon_32x32@2x.png', 64],
    ['icon_128x128.png', 128],
    ['icon_128x128@2x.png', 256],
    ['icon_256x256.png', 256],
    ['icon_256x256@2x.png', 512],
    ['icon_512x512.png', 512],
    ['icon_512x512@2x.png', 1024],
  ];

  for (const [name, px] of sizes) {
    execFileSync('sips', ['-z', String(px), String(px), sourcePng, '--out', join(ICONSET_DIR, name)], {
      stdio: 'ignore',
    });
  }

  const icnsOut = join(BUILD_DIR, 'icon.icns');
  execFileSync('iconutil', ['-c', 'icns', ICONSET_DIR, '-o', icnsOut], { stdio: 'inherit' });
  rmSync(ICONSET_DIR, { recursive: true, force: true });
  console.log(`[icons] Generated ${icnsOut}`);
}
