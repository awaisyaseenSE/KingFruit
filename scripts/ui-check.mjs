#!/usr/bin/env node
/**
 * Phase 2 UI / flow checks in a real browser. Every functional button is pressed through the
 * real UI. It also checks that pause stops movement and rendering, that restart resets cleanly,
 * that settings persist (including the graphics reload path), and that repeated
 * play → pause → restart → settings → main-menu cycles do not leak event listeners, DOM
 * nodes, scene objects, GPU resources or JS heap.
 *
 *   npm run dev   # in another terminal
 *   node scripts/ui-check.mjs
 */
import { chromium } from 'playwright-core';

const BASE = process.argv[2] ?? 'http://localhost:5173/';
const CYCLES = 6;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

// Count live DOM event listeners (add minus remove), and record loading progress values.
await context.addInitScript(() => {
  const reg = new WeakMap();
  let live = 0;
  const byType = {};
  const key = (type, opts) => `${type}|${typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture)}`;
  const add = EventTarget.prototype.addEventListener;
  const rem = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (fn) {
      let m = reg.get(this);
      if (!m) reg.set(this, (m = new Map()));
      const k = key(type, opts);
      let set = m.get(k);
      if (!set) m.set(k, (set = new Set()));
      if (!set.has(fn)) {
        set.add(fn);
        live++;
        byType[type] = (byType[type] ?? 0) + 1;
      }
    }
    return add.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    const set = reg.get(this)?.get(key(type, opts));
    if (set?.delete(fn)) {
      live--;
      byType[type]--;
    }
    return rem.call(this, type, fn, opts);
  };
  window.__listeners = () => ({ live, byType: { ...byType } });

  window.__progress = [];
  const poll = () => {
    const t = document.querySelector('.kf-progress__pct')?.textContent;
    if (t && window.__progress[window.__progress.length - 1] !== t) window.__progress.push(t);
    if (!document.querySelector('#ui-root.is-menu')) requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
});

const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const cdp = await context.newCDPSession(page);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};

const state = () => page.evaluate(() => window.__kf.game.state);
const pos = () =>
  page.evaluate(() => {
    const c = window.__kf.game.controller;
    return { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2), heading: +c.heading.toFixed(2) };
  });
const visible = (sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5 && !el.closest('[hidden]');
  }, sel);
const waitState = (s, timeout = 6000) =>
  page.waitForFunction((s) => window.__kf?.game?.state === s, s, { timeout }).then(
    () => true,
    () => false,
  );
// Polls an async condition until it holds or the timeout passes (avoids racing CSS transitions).
const until = async (fn, timeout = 2500) => {
  const end = Date.now() + timeout;
  for (;;) {
    if (await fn()) return true;
    if (Date.now() > end) return false;
    await sleep(80);
  }
};
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('kingfruit.settings.v1') ?? 'null'));
const snapshot = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(200);
  await cdp.send('HeapProfiler.collectGarbage');
  return page.evaluate(() => {
    const g = window.__kf.game;
    let objects = 0;
    const geos = new Set();
    g.scene.traverse((o) => {
      objects++;
      if (o.geometry) geos.add(o.geometry.uuid);
    });
    // Everything the game owns that can be drawn: the scene plus pooled objects that are attached
    // only while in use (the player's other fruit models, Phase 4's near-opponent rigs).
    const owned = new Set(geos);
    const pooled = [...(g.player.allRoots ?? []), ...(g.botVisuals?.allRigRoots ?? [])];
    for (const root of pooled) root.traverse((o) => o.geometry && owned.add(o.geometry.uuid));
    const mem = g.gfx.renderer.info.memory;
    return {
      listeners: window.__listeners().live,
      dom: document.getElementsByTagName('*').length,
      objects,
      geometries: mem.geometries,
      sceneGeometries: geos.size,
      ownedGeometries: owned.size,
      textures: mem.textures,
      programs: g.gfx.renderer.info.programs.length,
      heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
    };
  });
};
const holdKey = async (key, ms) => {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
};

/* ------------------------------------------------------------------ */
await page.goto(`${BASE}?debug`);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
const progress = await page.evaluate(() => window.__progress.map((t) => parseInt(t, 10)));
const monotonic = progress.every((v, i) => i === 0 || v >= progress[i - 1]);
check('loading progress is real, monotonic and reaches 100%', monotonic && progress.at(-1) === 100 && progress.length >= 6, {
  steps: progress.length,
  values: progress.join(','),
});
await sleep(1200);

// Menu
check('main menu visible with logo, Play, coins, settings', (await visible('.menu .kf-logo')) && (await visible('.menu__play')) && (await visible('.menu__settings')));
check('coin balance starts at 0', (await page.textContent('.kf-coins__value')) === '0');
check('loading screen removed after transition', (await page.$('.loading')) === null);
const m0 = await pos();
await holdKey('KeyW', 600);
const m1 = await pos();
check('movement keys ignored on the main menu', m0.x === m1.x && m0.z === m1.z, { before: m0, after: m1 });
check('cherry faces the camera on the menu', Math.abs(m0.heading) < 0.05, m0);

// Phase 5: Wardrobe and Trophies (were "coming soon" panels in Phase 2)
await page.click('.menu-feature--wardrobe');
// The menu's hide transition takes ~0.5-0.6 s, so wait for it instead of sampling at a fixed time.
check(
  'Wardrobe opens the wardrobe screen',
  await until(async () => (await state()) === 'wardrobe' && (await visible('.wardrobe__panel')) && !(await visible('.menu__play'))),
);
await page.click('.wardrobe__back');
await sleep(600);
check('Back closes the wardrobe and returns to the menu', (await state()) === 'menu' && !(await visible('.wardrobe__panel')) && (await visible('.menu__play')));
await page.click('.menu-feature--trophies');
await sleep(450);
check('Trophies opens the trophies panel', (await visible('.trophies .kf-panel')) && (await page.textContent('.trophies .kf-ribbon__text')) === 'Trophies');
await page.keyboard.press('Escape');
await sleep(450);
check('Escape closes the panel', !(await visible('.trophies .kf-panel')));

// Settings from the menu
await page.click('.menu__settings');
await sleep(450);
check('Settings opens from the menu', await visible('.settings .kf-panel'));
const setSlider = (index, value) =>
  page.evaluate(
    ([index, value]) => {
      const el = document.querySelectorAll('.settings .kf-slider')[index];
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    [index, value],
  );
await setSlider(0, 1.8);
await setSlider(2, 35);
const switches = await page.$$('.settings .kf-switch');
await switches[0].click(); // invert Y
await switches[1].click(); // reduce motion
await page.click('.settings .kf-seg__opt:has-text("Far")');
await sleep(200);
const live1 = await page.evaluate(() => {
  const g = window.__kf.game;
  return {
    sensitivity: g.input.sensitivity,
    invertY: g.input.invertY,
    distance: g.cam.preferredDistance,
    reduceMotion: document.getElementById('ui-root').classList.contains('reduce-motion'),
  };
});
const s1 = await stored();
check('settings apply live', live1.sensitivity === 1.8 && live1.invertY && live1.distance === 12.5 && live1.reduceMotion, live1);
check('settings persist to localStorage', s1?.sensitivity === 1.8 && s1?.invertY === true && s1?.cameraDistance === 'far' && s1?.sfxVolume === 35, s1);

// Graphics quality: choose Low → reload notice → Reload now → runs Low.
await page.click('.settings .kf-seg__opt:has-text("Low")');
await sleep(200);
check('changing graphics quality offers a reload', (await visible('.kf-note__apply')) && /after a reload/.test(await page.textContent('.kf-note')));
await Promise.all([page.waitForEvent('load'), page.click('.kf-note__apply')]);
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
const tierAfter = await page.evaluate(() => window.__kf.game.quality.tier);
const kept = await page.evaluate(() => ({ s: window.__kf.game.input.sensitivity, d: window.__kf.game.cam.preferredDistance }));
check('after reload the game runs the chosen tier and keeps settings', tierAfter === 'low' && kept.s === 1.8 && kept.d === 12.5, { tierAfter, ...kept });
await sleep(800);
await page.click('.menu__settings');
await sleep(400);
await page.click('.settings .kf-seg__opt:has-text("Auto")');
await page.click('.settings .kf-panel__footer .kf-btn--cream'); // Defaults
await sleep(200);
const s2 = await stored();
check('"Defaults" restores default settings', s2?.sensitivity === 1 && s2?.invertY === false && s2?.cameraDistance === 'normal' && s2?.quality === 'auto', s2);
await page.click('.settings .kf-panel__footer .kf-btn--green'); // Done
await sleep(450);
check('"Done" closes settings', !(await visible('.settings .kf-panel')));
await Promise.all([page.waitForEvent('load'), page.reload()]);
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
await sleep(1200);

// Play
const t0 = Date.now();
await page.click('.menu__play');
const startedState = await state();
const counted = await waitState('countdown', 4000);
const reached = await waitState('playing', 6000);
check('Play starts a camera transition, a 3-2-1 countdown, then gameplay', startedState === 'starting' && counted && reached, { startedState, counted, ms: Date.now() - t0 });
await sleep(300);
check('HUD shows pause button and current fruit', (await visible('.hud__pause')) && (await page.textContent('.kf-fruit__name')) === 'Cherry');
check('menu hidden during play', !(await visible('.menu__play')));
check('camera view offset cleared in gameplay', await page.evaluate(() => !window.__kf.game.cam.camera.view?.enabled));
const p0 = await pos();
await holdKey('KeyW', 500);
const p1 = await pos();
check('cherry moves during play', p1.z < p0.z - 1, { before: p0, after: p1 });

// Pause via HUD button
await page.click('.hud__pause');
await sleep(400);
check('pause button opens the pause menu', (await state()) === 'paused' && (await visible('.pause .kf-panel')));
const f0 = await page.evaluate(() => window.__kf.game.gfx.renderer.info.render.frame);
const q0 = await pos();
await holdKey('KeyW', 700);
const q1 = await pos();
const f1 = await page.evaluate(() => window.__kf.game.gfx.renderer.info.render.frame);
check('no movement while paused', q0.x === q1.x && q0.z === q1.z, { before: q0, after: q1 });
check('rendering stops while paused', f1 === f0, { framesBefore: f0, framesAfter: f1 });

// Resume button, then Space must hop (not re-trigger a focused button)
await page.click('.pause .kf-btn--green');
await sleep(350);
check('Resume returns to gameplay', (await state()) === 'playing' && !(await visible('.pause .kf-panel')));
const y0 = (await pos()).y;
await page.keyboard.press('Space');
await sleep(180);
const y1 = (await pos()).y;
check('Space hops after resuming (no stray button focus)', (await state()) === 'playing' && y1 > y0 + 0.3, { y0, y1 });
await sleep(900);

// Escape toggles pause
await page.keyboard.press('Escape');
await sleep(250);
const escPaused = await state();
await page.keyboard.press('Escape');
await sleep(250);
check('Escape pauses and resumes', escPaused === 'paused' && (await state()) === 'playing');

// Auto-pause on focus loss
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await sleep(200);
check('game auto-pauses when the window loses focus', (await state()) === 'paused');

// Settings from pause → back to pause menu
await page.click('.pause .kf-btn--cream:has-text("Settings")');
await sleep(450);
check('Settings opens from the pause menu', (await visible('.settings .kf-panel')) && !(await visible('.pause .kf-panel')));
await page.click('.settings .kf-panel__close');
await sleep(450);
check('closing Settings returns to the pause menu', (await visible('.pause .kf-panel')) && (await state()) === 'paused');

// Restart
await page.click('.pause .kf-btn--gold');
await waitState('playing', 6000);
await sleep(300);
const r = await pos();
check('Restart resets the cherry to the start, facing the platform', Math.abs(r.x - 0.4) < 0.05 && Math.abs(r.z - 12.4) < 0.05 && Math.abs(r.heading - 3.14) < 0.05, r);

// Main menu
await page.keyboard.press('Escape');
await sleep(300);
await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
const back = await waitState('menu', 3000);
await sleep(600);
check('Main Menu returns to the menu (menu shown, HUD hidden)', back && (await visible('.menu__play')) && !(await visible('.hud__pause')));
const mm = await pos();
check('cherry is back on its menu mark facing the camera', Math.abs(mm.heading) < 0.05 && Math.abs(mm.z - 12.4) < 0.05, mm);
await sleep(1500);

/* ---------------- Leak check: repeated full cycles ---------------- */
// One warm-up cycle first: some things legitimately appear once (a coming-soon illustration
// on first open, GPU buffers uploaded when a mesh is first on screen). Leaks show up as
// growth across the following cycles.
const cycle = async () => {
  await page.click('.menu__play');
  await waitState('playing', 9000);
  await holdKey('KeyD', 250);
  await page.keyboard.press('Escape');
  await sleep(200);
  await page.click('.pause .kf-btn--gold'); // restart
  await waitState('playing', 6000);
  await page.click('.hud__pause');
  await sleep(200);
  await page.click('.pause .kf-btn--cream:has-text("Settings")');
  await sleep(300);
  await page.keyboard.press('Escape'); // close settings
  await sleep(300);
  await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
  await waitState('menu', 3000);
  await page.click('.menu-feature--trophies');
  await sleep(300);
  await page.keyboard.press('Escape');
  await sleep(400);
  await page.click('.menu-feature--wardrobe');
  await sleep(500);
  await page.keyboard.press('Escape');
  await sleep(600);
};
await cycle();
await sleep(4500);
const base = await snapshot();
for (let i = 0; i < CYCLES; i++) await cycle();
await sleep(4500); // let area-title and hint timers finish
const after = await snapshot();
console.log(`      baseline (after warm-up) ${JSON.stringify(base)}\n      after ${CYCLES} cycles ${JSON.stringify(after)}`);
check('no event-listener growth across cycles', after.listeners === base.listeners, { base: base.listeners, after: after.listeners });
check('no DOM node growth across cycles', after.dom === base.dom, { base: base.dom, after: after.dom });
check('no scene object growth across cycles', after.objects === base.objects, { base: base.objects, after: after.objects });
// GPU geometry uploads are lazy (a mesh uploads the first time it is on screen), so the upload
// count may still creep toward the number of geometries the game owns (scene + pooled models);
// it must never exceed it (plus the post-processing full-screen quads), and neither set may grow.
check(
  'no GPU resource growth (geometries bounded by the scene, textures and programs constant)',
  after.sceneGeometries === base.sceneGeometries &&
    after.ownedGeometries === base.ownedGeometries &&
    after.geometries <= after.ownedGeometries + 4 &&
    after.textures === base.textures &&
    after.programs === base.programs,
  {
    base: { uploaded: base.geometries, scene: base.sceneGeometries, owned: base.ownedGeometries, textures: base.textures, programs: base.programs },
    after: { uploaded: after.geometries, scene: after.sceneGeometries, owned: after.ownedGeometries, textures: after.textures, programs: after.programs },
  },
);
check('JS heap stable across cycles (< 3 MB growth)', after.heapMB - base.heapMB < 3, { base: base.heapMB, after: after.heapMB });

check('no runtime errors', errors.length === 0, errors.slice(0, 5));
await browser.close();
console.log(`\n${total - failed}/${total} UI checks passed`);
process.exit(failed ? 1 : 0);
