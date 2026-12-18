#!/usr/bin/env node
/**
 * Phase 6 screenshots -> screenshots/phase-6/: the new effects (pickup pop, evolution light
 * column, crown sparkles, magnet field, pond ripples and splash, victory fireworks), UI polish
 * (wardrobe fruit caption, button shine, settings with music, menu coin count-up) and mobile
 * (joystick in use, adaptive-resolution overlay). The `?debug` hook only stages the scenes.
 *
 *   npm run dev            # in another terminal
 *   npm run shots:p6 [-- url]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const OUT = resolve('screenshots/phase-6');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function open(viewport, mobile, q = 'high', extra = '') {
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`${BASE}?debug&quality=${q}&seed=3${extra}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await sleep(1200);
  return { context, page, logs };
}
const shot = async (page, name) => {
  await page.screenshot({ path: resolve(OUT, `${name}.png`) });
  console.log('  ' + name);
};
const finish = (name, logs) => {
  writeFileSync(resolve(OUT, `${name}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log(`  console: ${logs.length ? `${logs.length} entries` : 'clean'}`);
};
const G = (page, fn, arg) => page.evaluate(fn, arg);
const photo = (page, o) =>
  G(page, (o) => {
    const g = window.__kf.game;
    const V = window.__kf.THREE.Vector3;
    g.debugPhoto = o ? { offset: new V(o.x, o.y, o.z), lookHeight: o.look ?? 0.8 } : null;
  }, o);
const hideUi = (page, on) => G(page, (on) => document.getElementById('ui-root').classList.toggle('shot-clean', on), on);

/* ------------------------------ Desktop ------------------------------ */
{
  console.log('desktop');
  const { context, page, logs } = await open({ width: 1600, height: 900 }, false);
  await page.addStyleTag({ content: '#ui-root.shot-clean > * { opacity: 0 !important; }' });
  // Menu coin count-up after a finished match.
  await G(page, () => window.__kf.game.profile.debugReplace({ coins: 120 }));
  await page.click('.menu__play');
  await page.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 15000 });
  await G(page, () => {
    const m = window.__kf.game.match;
    m.participants[0].progression.xp = 9000;
    m.debugEnd('timeout', 0);
  });
  await page.waitForFunction(() => window.__kf.game.state === 'results');
  await sleep(2600);
  await shot(page, 'victory-results-fireworks');
  await hideUi(page, true);
  await sleep(700);
  await shot(page, 'victory-fireworks-a');
  await sleep(900);
  await shot(page, 'victory-fireworks-b');
  await hideUi(page, false);
  await page.click('.results__actions .kf-btn--cream');
  await page.waitForFunction(() => window.__kf.game.state === 'menu');
  await sleep(450);
  await shot(page, 'menu-coin-countup');
  await sleep(1500);
  // Settings: music volume is live now.
  await page.click('.menu__settings');
  await sleep(600);
  await shot(page, 'settings-music-and-sfx');
  await page.keyboard.press('Escape');
  await sleep(500);
  // Button shine (hover on Play).
  await page.hover('.menu__play');
  await sleep(250);
  await shot(page, 'menu-play-hover-shine');
  await page.mouse.move(5, 5);
  // Wardrobe fruit caption.
  await page.click('.menu-feature--wardrobe');
  await page.waitForFunction(() => window.__kf.game.state === 'wardrobe');
  await page.click('.wardrobe__fruit:nth-child(4)');
  await sleep(1300);
  await shot(page, 'wardrobe-fruit-caption');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__kf.game.state === 'menu');
  await sleep(900);

  // Gameplay effects (posed with the debug camera, UI hidden).
  await page.click('.menu__play');
  await page.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 15000 });
  await G(page, () => {
    const g = window.__kf.game;
    const m = g.match;
    for (const p of m.active) if (!p.isPlayer) g.debugPlaceBot(p.id, -30 + p.id, -36, 0, false);
    g.controller.spawn({ x: 0.4, y: 0, z: 22 }, Math.PI);
    g.cam.yaw = 0;
  });
  await photo(page, { x: 2.2, y: 1.6, z: 3.4, look: 0.5 });
  await hideUi(page, true);
  await sleep(400);
  // A golden fruit right in front of the player: picked up on the next frame.
  await G(page, () => window.__kf.game.collectibles.debugArrange([{ kind: 'golden', x: 1.15, z: 21.6 }]));
  await page.waitForFunction(() => window.__kf.game.progression.collected >= 1, null, { timeout: 3000, polling: 'raf' }).catch(() => {});
  await sleep(50);
  await shot(page, 'fx-pickup-pop');
  await sleep(600);
  await G(page, () => window.__kf.game.debugSetStage(2, true));
  await sleep(780);
  await shot(page, 'fx-evolution-light-column');
  await sleep(1200);
  await G(page, () => (window.__kf.game.match.participants[0].power.magnet = 8));
  await photo(page, { x: 3.4, y: 2.6, z: 4.6, look: 0.6 });
  await sleep(900);
  await shot(page, 'fx-magnet-field');
  await G(page, () => (window.__kf.game.match.participants[0].power.magnet = 0));
  // Crown sparkles (the player is a King holding the crown).
  await G(page, () => {
    const g = window.__kf.game;
    g.debugSetStage(5);
    g.controller.spawn({ x: g.crown.home.x, y: 0, z: g.crown.home.z + 1.9 }, Math.PI);
  });
  await page.waitForFunction(() => window.__kf.game.match.crown.state !== 'inactive', null, { timeout: 4000 });
  await G(page, () => window.__kf.game.debugLandCrown());
  await photo(page, { x: 3.6, y: 2.4, z: 5.2, look: 2.4 });
  await sleep(900);
  await shot(page, 'fx-crown-sparkles');
  // Pond ripples and a splash.
  await G(page, () => {
    const g = window.__kf.game;
    g.debugSetStage(1);
    g.controller.spawn({ x: -16.5, y: 0, z: -4 }, Math.PI);
  });
  await photo(page, { x: 2, y: 3.2, z: 5.5, look: 0.2 });
  await sleep(500);
  await G(page, () => {
    const g = window.__kf.game;
    const V = window.__kf.THREE.Vector3;
    g.effects.ripple(new V(-22, -0.39, -6.5), 1.6);
    g.effects.ripple(new V(-24.5, -0.39, -3.5), 1.2);
    g.effects.splash(new V(-21, -0.39, -3));
  });
  await sleep(500);
  await shot(page, 'fx-pond-ripples-splash');
  await photo(page, null);
  finish('desktop', logs);
  await context.close();
}

/* ------------------------------ Phones ------------------------------- */
for (const d of [
  { name: 'phone-portrait', viewport: { width: 390, height: 844 } },
  { name: 'phone-landscape', viewport: { width: 844, height: 390 } },
]) {
  console.log(d.name);
  const { context, page, logs } = await open(d.viewport, true, 'medium');
  await shot(page, `${d.name}-menu`);
  await page.tap('.menu__play');
  await page.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 15000 });
  await sleep(600);
  // Hold the joystick forward-right while the screenshot is taken.
  const cdp = await context.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const jx = 100;
  const jy = d.viewport.height - 110;
  await touch('touchStart', [[jx, jy]]);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [[jx + i * 5, jy - i * 9]]);
    await sleep(16);
  }
  await sleep(700);
  await shot(page, `${d.name}-joystick-in-use`);
  await touch('touchEnd', []);
  // Adaptive resolution kicking in (simulated slow device): the overlay shows the scale.
  await G(page, () => (window.__kf.game.debugFrameMs = 34));
  await page.waitForFunction(() => window.__kf.game.gfx.renderScale <= 0.8, null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  await shot(page, `${d.name}-adaptive-resolution`);
  await G(page, () => (window.__kf.game.debugFrameMs = 0));
  finish(d.name, logs);
  await context.close();
}

await browser.close();
