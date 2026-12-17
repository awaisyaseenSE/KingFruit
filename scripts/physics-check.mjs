#!/usr/bin/env node
/**
 * Gameplay sanity checks run in a real browser against the dev server:
 * walks the cherry with real keyboard input and asserts collision / ground-following results.
 *
 *   npm run dev   # in another terminal
 *   node scripts/physics-check.mjs
 */
import { chromium } from 'playwright-core';

const BASE = process.argv[2] ?? 'http://localhost:5173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
// Phase 4: no AI opponents here, so nothing but the world can push the cherry (bots are covered by match-check).
await page.goto(`${BASE}?debug&quality=medium&bots=0`);
// Phase 2: the game opens on the main menu; start a session with the real Play button.
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
await page.click('.menu__play');
await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 12000 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const spawn = (x, z) =>
  page.evaluate(([x, z]) => {
    const g = window.__kf.game;
    g.controller.spawn({ x, y: 0, z }, Math.PI);
    g.cam.yaw = 0;
  }, [x, z]);
const state = () =>
  page.evaluate(() => {
    const c = window.__kf.game.controller;
    return { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2), speed: +Math.hypot(c.velocity.x, c.velocity.z).toFixed(2) };
  });
async function hold(key, ms, sampleMaxY = false) {
  await page.keyboard.down(key);
  let maxY = -Infinity;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (sampleMaxY) maxY = Math.max(maxY, (await state()).y);
    await sleep(50);
  }
  await page.keyboard.up(key);
  return maxY;
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(detail)}`);
};

// 1. Acceleration and deceleration: speed builds up, then eases to a stop.
await spawn(1, 28);
await sleep(300);
await page.keyboard.down('KeyW');
await sleep(90);
const early = await state();
await sleep(700);
const cruise = await state();
await page.keyboard.up('KeyW');
await sleep(120);
const braking = await state();
await sleep(700);
const stopped = await state();
check('accelerates smoothly', early.speed > 0 && early.speed < cruise.speed, { early: early.speed, cruise: cruise.speed });
check('decelerates smoothly', braking.speed > 0 && braking.speed < cruise.speed && stopped.speed === 0, { braking: braking.speed, stopped: stopped.speed });

// 2. Pond blocks the player (walk west from the bridge-east path into the east lobe).
await spawn(-14, -5);
await sleep(300);
await hold('KeyA', 3000);
const pond = await state();
check('pond blocks walking into water', pond.x > -19.5, pond);

// 3. Bridge: walk west across the bridge; the deck arches up and the player reaches the far side.
await spawn(-15.5, -14);
await sleep(300);
const bridgeMaxY = await hold('KeyA', 4200, true);
const bridgeEnd = await state();
check('bridge is walkable end to end', bridgeEnd.x < -33, bridgeEnd);
check('bridge deck arches above the water', bridgeMaxY > 1.0, { maxY: bridgeMaxY });

// 4. Trees block the player (hero cherry tree at (-9.5, 21)).
await spawn(-9.5, 25);
await sleep(300);
await hold('KeyW', 1500);
const tree = await state();
check('tree trunk blocks the player', tree.z > 21.4 && tree.z < 22.6, tree);

// 5. Royal platform: climb both tiers from the south and stop at the pedestal.
await spawn(0, 11);
await sleep(300);
await hold('KeyW', 2500);
const top = await state();
check('climbs the platform tiers', top.y > 0.8, top);
check('pedestal blocks the player', top.z > 1.3 && top.z < 1.8, top);

// 6. World boundary.
await spawn(0, 40);
await sleep(300);
await hold('KeyS', 3000);
const edge = await state();
check('play boundary holds', Math.hypot(edge.x, edge.z) <= 49.01, edge);

// 7. Jump leaves the ground and lands again.
await spawn(1, 28);
await sleep(400);
await page.keyboard.press('Space');
await sleep(180);
const air = await state();
await sleep(1200);
const land = await state();
check('jump goes up and lands', air.y > land.y + 0.4, { air: air.y, land: land.y });

check('no runtime errors', errors.length === 0, errors.slice(0, 5));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
