#!/usr/bin/env node
/**
 * Visual test harness: opens the running game in Google Chrome (via playwright-core),
 * plays scripted scenarios and saves screenshots + console errors.
 *
 *   npm run dev            # in another terminal
 *   npm run shots          # all scenarios -> screenshots/
 *   node scripts/screenshot.mjs --url http://localhost:5173 --only spawn,closeup
 *
 * Scenarios use the `?debug` hook (window.__kf) to teleport the player / move the camera.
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
const OUT = resolve(args.out ?? 'screenshots');
const ONLY = args.only ? args.only.split(',') : null;
const QUALITY = args.quality ?? 'high';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Teleport the player and optionally set camera yaw/pitch/distance. */
const place = (page, { x, z, heading = Math.PI, yaw, pitch, distance }) =>
  page.evaluate(
    ({ x, z, heading, yaw, pitch, distance }) => {
      const g = window.__kf.game;
      g.controller.spawn({ x, y: 0, z }, heading);
      if (yaw !== undefined) g.cam.yaw = yaw;
      if (pitch !== undefined) g.cam.pitch = pitch;
      if (distance !== undefined) g.cam.distance = distance;
      g.cam.initialised = false;
    },
    { x, z, heading, yaw, pitch, distance },
  );

const scenarios = [
  { name: 'spawn', run: async (page) => { await sleep(2500); } },
  {
    name: 'closeup',
    run: async (page) => {
      await place(page, { x: 0.5, z: 30, heading: 0, yaw: 0.25, pitch: 0.22, distance: 4.2 });
      await sleep(1600);
    },
  },
  {
    name: 'closeup-side',
    run: async (page) => {
      await place(page, { x: 0.5, z: 30, heading: 0.9, yaw: 0.6, pitch: 0.3, distance: 4.6 });
      await sleep(1600);
    },
  },
  {
    name: 'walking',
    run: async (page) => {
      await place(page, { x: 0.5, z: 30, distance: 10 });
      await sleep(400);
      await page.keyboard.down('KeyW');
      await sleep(1200);
      await page.keyboard.down('KeyA');
      await sleep(500);
      await page.keyboard.up('KeyA');
      await sleep(300);
    },
    after: async (page) => page.keyboard.up('KeyW'),
  },
  {
    name: 'jump',
    run: async (page) => {
      await place(page, { x: 2, z: 22, distance: 8, pitch: 0.4 });
      await sleep(800);
      await page.keyboard.press('Space');
      await sleep(260);
    },
  },
  {
    name: 'platform',
    run: async (page) => {
      await place(page, { x: 0, z: 9, distance: 15, pitch: 0.55 });
      await sleep(1500);
    },
  },
  {
    name: 'pond-bridge',
    run: async (page) => {
      await place(page, { x: -25.5, z: -14, heading: -Math.PI / 2, yaw: 0.5, distance: 14, pitch: 0.55 });
      await sleep(1500);
    },
  },
  {
    name: 'orchard',
    run: async (page) => {
      await place(page, { x: 22, z: 6, heading: 2.5, yaw: -0.9, distance: 13, pitch: 0.42 });
      await sleep(1500);
    },
  },
  {
    name: 'overview',
    run: async (page) => {
      await place(page, { x: 0, z: 14, yaw: 0.2, distance: 18, pitch: 0.95 });
      await sleep(1800);
    },
  },
];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: args.headed ? false : true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});

async function runViewport(label, contextOpts) {
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

  const t0 = Date.now();
  // Mobile uses automatic tier detection; desktop is pinned to --quality (default high).
  const q = label === 'mobile' ? '' : `&quality=${QUALITY}`;
  await page.goto(`${BASE}?debug${q}`, { waitUntil: 'load' });
  try {
    await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
    await page.evaluate(() => document.querySelector('.menu__play').click());
    await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 10000 });
  } catch (err) {
    await page.screenshot({ path: resolve(OUT, `${label}-FAILED.png`) });
    console.log(`${label}: game did not start.\n${logs.join('\n')}`);
    throw err;
  }
  const loadMs = Date.now() - t0;
  await sleep(1200);

  const results = [];
  for (const s of scenarios) {
    if (ONLY && !ONLY.includes(s.name)) continue;
    if (label === 'mobile' && !['spawn', 'walking', 'platform'].includes(s.name)) continue;
    await s.run(page);
    const file = resolve(OUT, `${label}-${s.name}.png`);
    await page.screenshot({ path: file });
    if (s.after) await s.after(page);
    const fps = await page.evaluate(() => document.querySelector('.fps')?.textContent ?? '');
    results.push({ scenario: s.name, file, fps });
    console.log(`${label}/${s.name}: ${file}  ${fps}`);
  }
  writeFileSync(resolve(OUT, `${label}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log(`${label}: loaded in ${loadMs} ms, ${logs.length} console warnings/errors`);
  if (logs.length) console.log(logs.slice(0, 20).join('\n'));
  await context.close();
  return results;
}

const [w, h] = (args.size ?? '1600x900').split('x').map(Number);
await runViewport('desktop', { viewport: { width: w, height: h }, deviceScaleFactor: 1 });
if (!args['no-mobile']) {
  await runViewport('mobile', {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
}
await browser.close();
