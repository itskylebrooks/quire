/**
 * Renders Quire's app icons from the self-hosted Fraunces font: a white "Q" on the accent
 * color. Run with `pnpm icons` after changing the design; the PNGs are committed.
 */
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';

import { chromium } from '@playwright/test';

const ACCENT = '#6e2a33'; // Oxblood, as in globals.css.
const font = readFileSync('public/fonts/fraunces-latin-full-normal.woff2').toString('base64');

type Icon = { path: string; size: number; rounded: boolean; glyph: number; badge?: boolean };

const ICONS: Icon[] = [
  { path: 'public/icons/icon-192.png', size: 192, rounded: true, glyph: 0.62 },
  { path: 'public/icons/icon-512.png', size: 512, rounded: true, glyph: 0.62 },
  // Maskable: full bleed, the letter inside the central safe zone (platforms crop to a shape).
  { path: 'public/icons/maskable-512.png', size: 512, rounded: false, glyph: 0.46 },
  // Monochrome badge for Android's status bar: the letter alone, on transparent.
  { path: 'public/icons/badge-96.png', size: 96, rounded: false, glyph: 0.8, badge: true },
  { path: 'src/app/apple-icon.png', size: 180, rounded: false, glyph: 0.6 },
  { path: 'src/app/icon.png', size: 64, rounded: true, glyph: 0.66 },
];

const page = (icon: Icon) => `<!doctype html><html><head><style>
  @font-face { font-family: Fraunces; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
  html, body { margin: 0; background: transparent; }
  .icon {
    width: ${icon.size}px; height: ${icon.size}px; display: flex; align-items: center; justify-content: center;
    background: ${icon.badge ? 'transparent' : ACCENT}; color: #fff;
    border-radius: ${icon.rounded ? Math.round(icon.size * 0.22) : 0}px;
    font-family: Fraunces; font-weight: 600; font-size: ${Math.round(icon.size * icon.glyph)}px;
    line-height: 1; padding-bottom: ${Math.round(icon.size * 0.06)}px; box-sizing: border-box;
  }
</style></head><body><div class="icon">Q</div></body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ deviceScaleFactor: 1 });
await mkdir('public/icons', { recursive: true });
for (const icon of ICONS) {
  await tab.setViewportSize({ width: icon.size, height: icon.size });
  await tab.setContent(page(icon));
  await tab.evaluate(() => document.fonts.ready);
  await tab.locator('.icon').screenshot({ path: icon.path, omitBackground: true });
  console.log('wrote', icon.path);
}
await browser.close();
