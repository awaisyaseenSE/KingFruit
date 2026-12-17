#!/usr/bin/env node
/**
 * Phase 2 UI screenshot harness. Drives the real UI (clicks, keys, touches) in Google Chrome
 * and saves screenshots of every screen at several device sizes to screenshots/phase-2/.
 *
 *   npm run dev              # in another terminal
 *   npm run shots:ui         # all devices
 *   node scripts/ui-shots.mjs --only desktop,phone-portrait
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : 'true']);
    return acc;
  }, []),
);
const BASE = args.url ?? 'http://localhost:5173/';
const OUT = resolve(args.out ?? 'screenshots/phase-2');
const ONLY = args.only ? args.only.split(',') : null;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEVICES = [
  { name: 'desktop', opts: { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }, quality: 'high', full: true },
  { name: 'laptop', opts: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }, quality: 'medium', menuOnly: true },
  {
    name: 'phone-portrait',
    opts: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    full: true,
  },
  {
    name: 'phone-landscape',
    opts: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    full: true,
  },
  {
    name: 'tablet-portrait',
    opts: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    menuOnly: true,
  },
  {
    name: 'tablet-landscape',
    opts: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    menuOnly: true,
  },
];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});

async function shot(page, device, name) {
  const file = resolve(OUT, `${device}-${name}.png`);
  await page.screenshot({ path: file });
  console.log(`  ${device}/${name}`);
}

async function tap(page, selector, touch) {
  if (touch) await page.tap(selector);
  else await page.click(selector);
}

for (const d of DEVICES) {
  if (ONLY && !ONLY.includes(d.name)) continue;
  const context = await browser.newContext(d.opts);
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  const touch = Boolean(d.opts.hasTouch);
  const q = d.quality ? `&quality=${d.quality}` : '';
  console.log(d.name);

  // Loading screen: captured mid-way through the real world build.
  await page.goto(`${BASE}?debug${q}`, { waitUntil: 'domcontentloaded' });
  if (d.full) {
    await page
      .waitForFunction(() => parseInt(document.querySelector('.kf-progress__pct')?.textContent ?? '0', 10) >= 30, null, {
        timeout: 30000,
        polling: 50,
      })
      .catch(() => {});
    await shot(page, d.name, 'loading');
  }

  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await sleep(2600); // entrance animations + first wave
  await shot(page, d.name, 'menu');

  if (!d.menuOnly) {
    // Settings from the menu.
    await tap(page, '.menu__settings', touch);
    await sleep(700);
    await shot(page, d.name, 'settings');
    await page.keyboard.press('Escape');
    await sleep(500);

    // Wardrobe (Phase 5; a "coming soon" panel in Phase 2).
    await tap(page, '.menu-feature--wardrobe', touch);
    await sleep(1400);
    await shot(page, d.name, 'wardrobe');
    await tap(page, '.wardrobe__back', touch);
    await sleep(700);

    // Play: capture the camera flight, then the HUD.
    await tap(page, '.menu__play', touch);
    await sleep(700);
    await shot(page, d.name, 'play-transition');
    await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 15000 });
    await sleep(1400);
    await shot(page, d.name, 'hud');

    // Pause menu via the HUD button.
    await tap(page, '.hud__pause', touch);
    await sleep(700);
    await shot(page, d.name, 'pause');

    // Settings from pause.
    await tap(page, '.pause .kf-btn--cream', touch);
    await sleep(700);
    await shot(page, d.name, 'pause-settings');
    await page.keyboard.press('Escape');
    await sleep(400);
  }

  const fps = await page.evaluate(() => document.querySelector('.fps')?.textContent ?? '');
  writeFileSync(resolve(OUT, `${d.name}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log(`  ${fps}\n  console: ${logs.length ? logs.join(' | ') : 'clean'}`);
  await context.close();
}

if (!ONLY || ONLY.includes('uikit')) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${BASE}?debug&uikit&quality=low`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await sleep(1500);
  await shot(page, 'desktop', 'uikit-components');
  await context.close();
}

await browser.close();
