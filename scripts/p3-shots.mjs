#!/usr/bin/env node
/**
 * Phase 3 screenshots: every evolution stage (gameplay + close-up), the collectible set,
 * collection effects, evolution frames, the royal celebration, and the HUD on phones.
 * Uses the `?debug` hook only to set up camera angles and stages; collection still happens
 * through real movement.
 *
 *   npm run dev            # in another terminal
 *   npm run shots:p3       # -> screenshots/phase-3/
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const OUT = resolve('screenshots/phase-3');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const FRUITS = ['cherry', 'strawberry', 'orange', 'mango', 'pineapple', 'king-watermelon'];

async function open(contextOpts, q) {
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`${BASE}?debug${q ? `&quality=${q}` : ''}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await page.evaluate(() => document.querySelector('.menu__play').click());
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 10000 });
  await sleep(4500); // let the area title fade
  return { context, page, logs };
}
const shot = async (page, name) => {
  await page.screenshot({ path: resolve(OUT, `${name}.png`) });
  console.log('  ' + name);
};
/** Put the player at (x, z) facing `heading`, camera yaw/pitch/distance. */
const place = (page, o) =>
  page.evaluate((o) => {
    const g = window.__kf.game;
    g.controller.spawn({ x: o.x, y: 0, z: o.z }, o.heading ?? Math.PI);
    g.cam.yaw = o.yaw ?? 0;
    if (o.pitch !== undefined) g.cam.pitch = o.pitch;
    if (o.distance !== undefined) g.cam.distance = o.distance;
    g.cam.initialised = false;
  }, o);
/** Photo camera relative to the player (debug only), or null to return to the follow camera. */
const photo = (page, o) =>
  page.evaluate((o) => {
    const g = window.__kf.game;
    const V = window.__kf.THREE.Vector3;
    g.debugPhoto = o ? { offset: new V(o.x, o.y, o.z), lookHeight: o.look, target: o.target ? new V(...o.target) : undefined } : null;
  }, o);
const hideHud = (page, on) => page.evaluate((on) => document.getElementById('ui-root').classList.toggle('shot-clean', on), on);

/* ------------------------------ Desktop ------------------------------ */
{
  console.log('desktop');
  const { context, page, logs } = await open({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }, 'high');
  await page.addStyleTag({ content: '#ui-root.shot-clean .hud, #ui-root.shot-clean .fps { display: none !important; }' });

  // Collectible showcase on the south path, seen up close.
  await place(page, { x: 1.2, z: 24, heading: Math.PI, yaw: 0 });
  await page.evaluate(() => {
    const kinds = ['cherry', 'strawberry', 'orange', 'mango', 'pineapple', 'golden'];
    window.__kf.game.collectibles.debugArrange(kinds.map((kind, i) => ({ kind, x: -0.4 + (i % 3) * 1.25, z: 19.6 - Math.floor(i / 3) * 1.3 })));
  });
  await photo(page, { x: 0.6, y: 1.5, z: -1.2, look: 0, target: [0.85, 0.45, 18.9] });
  await hideHud(page, true);
  await sleep(1000);
  await shot(page, 'collectibles-showcase');
  await hideHud(page, false);
  await photo(page, null);

  // Every stage: gameplay framing and a front close-up.
  for (let i = 0; i < 6; i++) {
    await page.evaluate((i) => window.__kf.game.debugSetStage(i), i);
    await place(page, { x: 2.5, z: 21, heading: Math.PI, yaw: 0.25, pitch: 0.44 });
    await sleep(1600);
    await shot(page, `stage${i + 1}-${FRUITS[i]}-gameplay`);
    // Close-up: the fruit faces +Z (heading ≈ 0); the photo camera stands in front of it.
    await place(page, { x: 2.5, z: 21, heading: 0.3, yaw: 0 });
    const k = [1, 1.12, 1.24, 1.36, 1.5, 1.72][i];
    await photo(page, { x: 1.1 * k, y: 1.25 * k, z: 3.4 * k, look: 0.72 * k });
    await hideHud(page, true);
    await sleep(1300);
    await shot(page, `stage${i + 1}-${FRUITS[i]}-closeup`);
    await hideHud(page, false);
    await photo(page, null);
  }
  await page.evaluate(() => window.__kf.game.debugSetStage(0));

  // Collection effect: walk into a fruit, capture mid-splash.
  await place(page, { x: 1.2, z: 19.2, heading: Math.PI, yaw: 0.2, pitch: 0.4, distance: 8 });
  await page.evaluate(() => window.__kf.game.collectibles.debugArrange([{ kind: 'strawberry', x: 1.2, z: 17.2 }, { kind: 'orange', x: 2.4, z: 14.6 }]));
  await sleep(500);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__kf.game.progression.collected >= 1, null, { timeout: 4000 });
  await sleep(90);
  await shot(page, 'collect-effect');
  await page.waitForFunction(() => window.__kf.game.progression.collected >= 2, null, { timeout: 4000 }).catch(() => {});
  await sleep(140);
  await page.keyboard.up('KeyW');
  await shot(page, 'collect-effect-2');

  // Golden fruit pickup.
  await place(page, { x: -2.5, z: 22, heading: Math.PI, yaw: 0.1, pitch: 0.38, distance: 8 });
  await page.evaluate(() => window.__kf.game.collectibles.debugArrange([{ kind: 'golden', x: -2.5, z: 19.6 }]));
  await sleep(700);
  await shot(page, 'golden-fruit');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__kf.game.progression.byKind.golden >= 1, null, { timeout: 4000 });
  await sleep(110);
  await page.keyboard.up('KeyW');
  await shot(page, 'golden-collect');

  // Evolution frames: Cherry -> Strawberry.
  await page.evaluate(() => window.__kf.game.debugSetStage(0));
  await place(page, { x: 2.5, z: 21, heading: Math.PI, yaw: 0.35, pitch: 0.36 });
  await sleep(1200);
  await page.evaluate(() => window.__kf.game.debugSetStage(1, true));
  await sleep(380);
  await shot(page, 'evolution-1-anticipation');
  await sleep(330);
  await shot(page, 'evolution-2-reveal');
  await sleep(600);
  await shot(page, 'evolution-3-banner');
  await sleep(1500);

  // Pause during an evolution: everything must freeze.
  await page.evaluate(() => window.__kf.game.debugSetStage(2, true));
  await sleep(300);
  await page.keyboard.press('Escape');
  await sleep(500);
  await shot(page, 'pause-during-evolution');
  await page.keyboard.press('Escape');
  await sleep(2200);

  // Royal evolution: Pineapple -> King Watermelon.
  await page.evaluate(() => window.__kf.game.debugSetStage(4));
  await place(page, { x: 2.5, z: 21, heading: 0.5, yaw: 0.5, pitch: 0.34 });
  await sleep(1500);
  await page.evaluate(() => window.__kf.game.debugSetStage(5, true));
  await sleep(450);
  await shot(page, 'royal-1-anticipation');
  await sleep(500);
  await shot(page, 'royal-2-crowning');
  await sleep(1100);
  await shot(page, 'royal-3-celebration');
  await sleep(4000);
  await place(page, { x: 0.4, z: 13.5, heading: 0.4, yaw: 0.4, pitch: 0.3 });
  await sleep(1500);
  await shot(page, 'royal-4-king-exploring');
  await place(page, { x: 0.4, z: 13.5, heading: 0.4 + Math.PI, yaw: 0.4, pitch: 0.36 });
  await sleep(1500);
  await shot(page, 'royal-5-king-back');
  writeFileSync(resolve(OUT, 'desktop-console.log'), logs.join('\n') || '(no warnings or errors)');
  console.log('  console:', logs.length ? logs.slice(0, 5).join(' | ') : 'clean');
  await context.close();
}

/* ------------------------------ Phones ------------------------------ */
for (const [name, viewport] of [
  ['phone-portrait', { width: 390, height: 844 }],
  ['phone-landscape', { width: 844, height: 390 }],
]) {
  console.log(name);
  const { context, page, logs } = await open({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.evaluate(() => window.__kf.game.debugSetStage(2));
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.progression.xp = 190;
    g.progression.collected = 23;
    g.updateHud();
  });
  await place(page, { x: 2.5, z: 21, heading: Math.PI, yaw: 0.2, pitch: 0.44 });
  await sleep(1500);
  await shot(page, `${name}-hud`);
  await page.evaluate(() => window.__kf.game.debugSetStage(3, true));
  await sleep(1250);
  await shot(page, `${name}-evolution-banner`);
  await sleep(2000);
  await page.evaluate(() => window.__kf.game.debugSetStage(5, true));
  await sleep(2100);
  await shot(page, `${name}-royal`);
  writeFileSync(resolve(OUT, `${name}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log('  console:', logs.length ? logs.slice(0, 5).join(' | ') : 'clean');
  await context.close();
}
await browser.close();
