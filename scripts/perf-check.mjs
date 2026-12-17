#!/usr/bin/env node
/**
 * Render-cost measurement: draw calls, triangles and frame times at fixed camera spots, plus the
 * main menu (when present) and the paused state. Works against Phase 1 builds too (they start
 * straight in gameplay), so the two can be compared. On Phase 4+ builds it also measures the
 * crowded worst case: every opponent close to the camera, with five Kings at the Royal Platform.
 *
 *   node scripts/perf-check.mjs [url] [--quality medium] [--mobile] [--king] [--uncapped]
 *
 * --cosmetics (Phase 5+) wears the heaviest cosmetic loadout for the whole run.
 * --uncapped turns off vsync and Chrome's frame-rate limit, so frame times show the real cost on
 * this machine instead of a flat 16.7 ms (useful to compare builds; still not a phone figure).
 *
 * Note: frame times measure this machine's GPU only; they say nothing about phones.
 */
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const BASE = argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const QUALITY = argv.includes('--quality') ? argv[argv.indexOf('--quality') + 1] : 'medium';
const MOBILE = argv.includes('--mobile');
const KING = argv.includes('--king');
// Phase 5+: wear the heaviest cosmetic loadout (animated skin, crown, monocle, parrot).
const COSMETICS = argv.includes('--cosmetics');
const UNCAPPED = argv.includes('--uncapped');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', ...(UNCAPPED ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])],
});
const context = await browser.newContext(
  MOBILE
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
);
const page = await context.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tLoad = Date.now();
await page.goto(`${BASE}?debug&quality=${QUALITY}`);
await page.waitForFunction(() => window.__kf?.game, null, { timeout: 90000 });
await page.waitForFunction(() => /is-(menu|playing)/.test(document.getElementById('ui-root').className), null, { timeout: 90000 });
const loadMs = Date.now() - tLoad;

/** Sample frame times with rAF and read the renderer counters for the last frame. */
const sample = (ms = 3000) =>
  page.evaluate(async (ms) => {
    const g = window.__kf.game;
    const r = (g.gfx ?? g.renderer)?.renderer ?? g.gfx.renderer;
    const times = [];
    let last = performance.now();
    const end = last + ms;
    await new Promise((resolve) => {
      const f = (t) => {
        times.push(t - last);
        last = t;
        if (t < end) requestAnimationFrame(f);
        else resolve();
      };
      requestAnimationFrame(f);
    });
    times.shift();
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return {
      calls: r.info.render.calls,
      ktris: Math.round(r.info.render.triangles / 1000),
      avgMs: +avg.toFixed(2),
      p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(2),
      frames: times.length,
    };
  }, ms);

const results = {};
const isMenu = await page.evaluate(() => document.getElementById('ui-root').classList.contains('is-menu'));
if (COSMETICS)
  await page.evaluate(() => {
    const g = window.__kf.game;
    const all = ['skin-rainbow', 'head-royal-crown', 'face-monocle', 'outfit-parrot'];
    g.profile.debugReplace({ owned: all, equipped: { skin: 'skin-rainbow', head: 'head-royal-crown', face: 'face-monocle', outfit: 'outfit-parrot' } });
    g.player.setLoadout(g.profile.get().equipped);
  });
if (isMenu) {
  await sleep(1500);
  results.menu = await sample();
  await page.evaluate(() => document.querySelector('.menu__play').click());
  // Phase 4 adds a 3-2-1 countdown before play.
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 15000 });
}
await sleep(800);
if (KING) await page.evaluate(() => window.__kf.game.debugSetStage?.(5));

const spots = {
  'phase1-spawn': { x: 0.5, z: 30, yaw: 0 },
  plaza: { x: 0, z: 14, yaw: 0 },
  orchard: { x: 22, z: 6, yaw: -0.9 },
  pond: { x: -25.5, z: -14, yaw: 0.5 },
};
for (const [name, s] of Object.entries(spots)) {
  await page.evaluate((s) => {
    const g = window.__kf.game;
    g.controller.spawn({ x: s.x, y: 0, z: s.z }, Math.PI);
    g.cam.yaw = s.yaw;
    g.cam.pitch = 0.44;
    g.cam.distance = 9.5;
    g.cam.initialised = false;
  }, s);
  await sleep(700);
  results[name] = await sample(2500);
}

// Phase 4+: crowded worst case — five Kings contesting the platform, all other bots close by.
const hasMatch = await page.evaluate(() => !!window.__kf.game.match);
if (hasMatch) {
  const crowd = await page.evaluate(() => {
    const g = window.__kf.game;
    const m = g.match;
    g.controller.spawn({ x: 0, y: 0, z: 9 }, Math.PI);
    g.cam.yaw = 0;
    g.cam.pitch = 0.44;
    g.cam.distance = 9.5;
    g.cam.initialised = false;
    const bots = m.active.filter((p) => !p.isPlayer);
    bots.forEach((p, i) => {
      const king = i < 5;
      if (king) {
        p.progression.xp = 750;
        p.progression.stage = 5;
        m.applyStage(p);
      }
      const a = (i / bots.length) * Math.PI * 2;
      const r = king ? 4 : 7;
      g.debugPlaceBot(p.id, Math.cos(a) * r, 2 + Math.sin(a) * r, 0, false);
    });
    return bots.length;
  });
  await sleep(1500);
  results['crowd-5-kings'] = { bots: crowd, ...(await sample(3000)), lod: await page.evaluate(() => window.__kf.game.botVisuals.stats()) };
}

if (isMenu) {
  await page.keyboard.press('Escape');
  await sleep(500);
  const f0 = await page.evaluate(() => window.__kf.game.gfx.renderer.info.render.frame);
  await sleep(2000);
  const f1 = await page.evaluate(() => window.__kf.game.gfx.renderer.info.render.frame);
  results.paused = { renderCallsIn2s: f1 - f0 };
}

const cdp = await context.newCDPSession(page);
await cdp.send('HeapProfiler.collectGarbage');
const memory = await page.evaluate(() => {
  const r = window.__kf.game.gfx.renderer.info;
  return { geometries: r.memory.geometries, textures: r.memory.textures, programs: r.programs.length, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) };
});
console.log(JSON.stringify({ url: BASE, quality: QUALITY, mobile: MOBILE, king: KING, cosmetics: COSMETICS, uncapped: UNCAPPED, loadMs, memory, results }));
await browser.close();
