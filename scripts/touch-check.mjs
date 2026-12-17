#!/usr/bin/env node
/**
 * Mobile input check: drives the virtual joystick and Hop button with real touch events
 * (Chrome DevTools Protocol) in a phone-sized viewport and asserts the cherry responds.
 *
 *   npm run dev   # in another terminal
 *   node scripts/touch-check.mjs
 */
import { chromium } from 'playwright-core';

const BASE = process.argv[2] ?? 'http://localhost:5173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(`${BASE}?debug`);
// Phase 2: the game opens on the main menu; tap the real Play button to start.
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
await page.tap('.menu__play');
await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 12000 });
const cdp = await ctx.newCDPSession(page);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
const pos = () => page.evaluate(() => {
  const c = window.__kf.game.controller;
  return { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) };
});

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`);
};

await sleep(800);
const tier = await page.evaluate(() => window.__kf.game.quality.tier);
check('touch device detected (joystick + hop button present)', (await page.$('.joystick')) && (await page.$('.hop-button')), { tier });

// Joystick: press in the left half, drag upward (forward) and hold.
const a = await pos();
await touch('touchStart', [[100, 650]]);
for (let i = 1; i <= 6; i++) {
  await touch('touchMove', [[100, 650 - i * 10]]);
  await sleep(30);
}
await sleep(1200);
const b = await pos();
await touch('touchEnd', []);
check('joystick drag moves the cherry forward (-Z)', b.z < a.z - 3, { before: a, after: b });

// Joystick right.
await sleep(600);
const c = await pos();
await touch('touchStart', [[100, 650]]);
for (let i = 1; i <= 6; i++) {
  await touch('touchMove', [[100 + i * 10, 650]]);
  await sleep(30);
}
await sleep(900);
const d = await pos();
await touch('touchEnd', []);
check('joystick drag right moves the cherry +X', d.x > c.x + 2, { before: c, after: d });

// Hop button.
await sleep(800);
const box = await (await page.$('.hop-button')).boundingBox();
const ground = (await pos()).y;
await touch('touchStart', [[box.x + box.width / 2, box.y + box.height / 2]]);
await touch('touchEnd', []);
await sleep(200);
const air = (await pos()).y;
check('hop button makes the cherry jump', air > ground + 0.4, { ground, air });

// Camera drag on the right half rotates the view.
const yaw0 = await page.evaluate(() => window.__kf.game.cam.yaw);
await touch('touchStart', [[300, 400]]);
for (let i = 1; i <= 8; i++) {
  await touch('touchMove', [[300 - i * 12, 400]]);
  await sleep(20);
}
await touch('touchEnd', []);
await sleep(100);
const yaw1 = await page.evaluate(() => window.__kf.game.cam.yaw);
check('right-half drag orbits the camera', Math.abs(yaw1 - yaw0) > 0.2, { yaw0, yaw1 });

// Phase 3: the same touch controls with the biggest character (King Watermelon).
await page.evaluate(() => {
  const g = window.__kf.game;
  g.debugSetStage(5);
  g.controller.spawn({ x: 0.4, y: 0, z: 24 }, Math.PI);
  g.cam.yaw = 0;
});
await sleep(600);
const k0 = await pos();
await touch('touchStart', [[100, 650]]);
for (let i = 1; i <= 6; i++) {
  await touch('touchMove', [[100, 650 - i * 10]]);
  await sleep(30);
}
await sleep(1100);
const k1 = await pos();
await touch('touchEnd', []);
check('King Watermelon: joystick moves forward', k1.z < k0.z - 3, { before: k0, after: k1 });
await sleep(900);
const kg = (await pos()).y;
const hop2 = await (await page.$('.hop-button')).boundingBox();
await touch('touchStart', [[hop2.x + hop2.width / 2, hop2.y + hop2.height / 2]]);
await touch('touchEnd', []);
await sleep(200);
const ka = (await pos()).y;
check('King Watermelon: Hop button jumps', ka > kg + 0.4, { ground: kg, air: ka });

await browser.close();
console.log(failed ? `\n${failed} touch check(s) failed` : '\nall touch checks passed');
process.exit(failed ? 1 : 0);
