#!/usr/bin/env node
/**
 * Phase 4 screenshots -> screenshots/phase-4/. Uses the `?debug` hook only to set up scenes
 * (stages, positions, camera); absorption, pickups and crown capture happen through real
 * movement and the real match rules.
 *
 *   npm run dev            # in another terminal
 *   npm run shots:p4
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const OUT = resolve('screenshots/phase-4');
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function open(contextOpts, q, seed = 7) {
  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`${BASE}?debug&seed=${seed}${q ? `&quality=${q}` : ''}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await page.evaluate(() => document.querySelector('.menu__play').click());
  return { context, page, logs };
}
const shot = async (page, name) => {
  await page.screenshot({ path: resolve(OUT, `${name}.png`) });
  console.log('  ' + name);
};
const G = (page, fn, arg) => page.evaluate(fn, arg);
const place = (page, o) =>
  G(page, (o) => {
    const g = window.__kf.game;
    g.controller.spawn({ x: o.x, y: 0, z: o.z }, o.heading ?? Math.PI);
    g.cam.yaw = o.yaw ?? 0;
    if (o.pitch !== undefined) g.cam.pitch = o.pitch;
    g.cam.initialised = false;
  }, o);
const photo = (page, o) =>
  G(page, (o) => {
    const g = window.__kf.game;
    const V = window.__kf.THREE.Vector3;
    g.debugPhoto = o ? { offset: new V(o.x, o.y, o.z), lookHeight: o.look ?? 0.6, target: o.target ? new V(...o.target) : undefined } : null;
  }, o);

/* ------------------------------ Desktop ------------------------------ */
{
  console.log('desktop');
  const { context, page, logs } = await open({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }, 'high');
  await page.waitForSelector('#ui-root.is-countdown', { state: 'attached', timeout: 15000 });
  await page.waitForFunction(() => window.__kf.game.match.countdown < 2.75 && window.__kf.game.match.countdown > 2.3, null, { timeout: 5000, polling: 30 });
  await shot(page, 'countdown');
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 10000 });

  // Crowded competitive play: let the match run, then frame a busy area.
  await G(page, () => (window.__kf.game.debugAutopilot = new window.__kf.BotBrain(window.__kf.game.playerP, 5, 0)));
  await sleep(16000);
  await G(page, () => (window.__kf.game.debugAutopilot = null));
  await G(page, () => {
    const g = window.__kf.game;
    const m = g.match;
    // Gather a few bots ahead of the player for a readable crowd shot (the player is briefly
    // protected so the bigger ones don't start absorbing it while the shot is framed).
    const p = g.controller.position;
    m.participants[0].protectedFor = 4;
    [1, 2, 3, 4, 5].forEach((id, i) => {
      const a = Math.PI * (0.15 + (i / 4) * 0.7);
      g.debugPlaceBot(id, p.x + Math.cos(a) * (5 + i * 0.8), p.z - 3 - Math.sin(a) * (5 + i * 0.8), 0, false);
    });
  });
  await sleep(700);
  await shot(page, 'gameplay-crowd');

  // Send every bot to the far side of the garden for the posed shots that follow.
  await G(page, () => {
    const g = window.__kf.game;
    const m = g.match;
    const far = g.collectibles.points.filter((p) => p.z < -18);
    m.active.forEach((p, i) => {
      if (p.isPlayer) return;
      const at = far[(i * 7) % far.length];
      g.debugPlaceBot(p.id, at.x, at.z, 0, false);
    });
  });

  // All four power-ups, facing the camera.
  await place(page, { x: 1.2, z: 27, heading: Math.PI, yaw: 0 });
  await G(page, () => {
    const g = window.__kf.game;
    const kinds = ['speed', 'shield', 'magnet', 'double'];
    g.powerups.debugFacing = 0;
    g.powerups.debugArrange(kinds.map((kind, i) => ({ kind, x: -1.3 + i * 1.45, y: 0.0, z: 21.5 })));
  });
  await photo(page, { x: -0.3, y: 1.05, z: -0.7, target: [0.875, 0.9, 21.5] });
  await G(page, () => document.getElementById('ui-root').classList.add('shot-clean'));
  await page.addStyleTag({ content: '#ui-root.shot-clean .hud, #ui-root.shot-clean .fps { display: none !important; }' });
  await sleep(1200);
  await shot(page, 'powerups-lineup');
  await G(page, () => document.getElementById('ui-root').classList.remove('shot-clean'));
  await G(page, () => (window.__kf.game.powerups.debugFacing = null));
  await photo(page, null);

  // Pick up a power-up for real and show the HUD slot + effect.
  await place(page, { x: 1.2, z: 23.2, heading: Math.PI, yaw: 0 });
  await G(page, () => window.__kf.game.powerups.debugArrange([{ kind: 'shield', x: 1.2, y: 0, z: 21.3 }, { kind: 'speed', x: 1.2, y: 0, z: 19.5 }]));
  await page.keyboard.down('KeyW');
  await sleep(700);
  await page.keyboard.up('KeyW');
  await sleep(500);
  await shot(page, 'powerup-active');

  // Absorption: the player is two stages bigger than a nearby bot and walks into it (side view).
  await G(page, () => {
    const g = window.__kf.game;
    g.playerP.power.shield = 0;
    g.playerP.power.speed = 0;
    g.playerP.power.magnet = 0;
    g.debugSetStage(3);
    g.debugParticipantStage(6, 1);
    g.controller.spawn({ x: 2, y: 0, z: 26 }, Math.PI);
    g.cam.yaw = 0.15;
    g.cam.initialised = false;
    g.debugPlaceBot(6, 2, 23.4, 0, false);
    g.match.brains[6].update = () => ({ x: 0, z: 0, jump: false });
  });
  await sleep(700);
  await shot(page, 'absorb-approach');
  await photo(page, { x: 4.6, y: 1.9, z: -1.6, look: 0.6, target: [2, 0.8, 24.2] });
  // Walk into contact and stop there: absorption needs sustained overlap, a drive-by is not enough.
  await page.keyboard.down('KeyW');
  await page
    .waitForFunction(
      () => {
        const m = window.__kf.game.match;
        const a = m.participants[0].controller;
        const v = m.participants[6].controller;
        return a.position.distanceTo(v.position) < 1.3;
      },
      null,
      { timeout: 5000, polling: 10 },
    )
    .catch(() => {});
  await page.keyboard.up('KeyW');
  // Momentum would carry the player through; settle them in contact (the rules then run unaided).
  await G(page, () => {
    const g = window.__kf.game;
    const v = g.match.participants[6].controller.position;
    g.controller.spawn({ x: v.x + 0.1, y: 0, z: v.z + 0.45 }, Math.PI);
  });
  await page.waitForFunction(() => window.__kf.game.match.participants[6].absorbProgress > 0.5, null, { timeout: 5000, polling: 20 }).catch(() => {});
  await shot(page, 'absorb-progress');
  await page.waitForFunction(() => !window.__kf.game.match.participants[6].alive, null, { timeout: 5000, polling: 10 }).catch(() => {});
  await sleep(60);
  await shot(page, 'absorb-burst');
  await photo(page, null);
  await G(page, () => delete window.__kf.game.match.brains[6].update);

  // Golden Crown: a bot becomes King → the crown spawns and descends.
  await G(page, () => {
    const g = window.__kf.game;
    g.debugParticipantStage(2, 5);
    g.controller.spawn({ x: 0.5, y: 0, z: 13 }, Math.PI);
    g.cam.yaw = 0;
    g.cam.pitch = 0.36;
    g.cam.initialised = false;
  });
  await sleep(4000);
  await shot(page, 'crown-descending');
  await G(page, () => window.__kf.game.debugLandCrown());
  await G(page, () => window.__kf.game.debugPlaceBot(2, 14, 14, 0));
  await sleep(1500);
  await shot(page, 'crown-landed');

  // The player (King) claims the crown by walking onto the platform; rival Kings chase.
  await G(page, () => {
    const g = window.__kf.game;
    g.debugSetStage(5);
    g.controller.spawn({ x: 0, y: 0, z: 6.5 }, Math.PI);
    g.cam.yaw = 0;
    g.cam.initialised = false;
  });
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__kf.game.match.crown.holder === 0, null, { timeout: 6000 }).catch(() => {});
  await page.keyboard.up('KeyW');
  await sleep(900);
  await shot(page, 'crown-captured');
  await G(page, () => {
    const g = window.__kf.game;
    g.debugParticipantStage(3, 5);
    g.debugParticipantStage(4, 5);
    const p = g.controller.position;
    g.debugPlaceBot(3, p.x + 5, p.z + 4, 0);
    g.debugPlaceBot(4, p.x - 5, p.z + 5, 0);
    g.controller.spawn({ x: p.x, y: 0, z: p.z + 8 }, 0);
    g.cam.yaw = Math.PI;
    g.cam.initialised = false;
  });
  await page.keyboard.down('KeyS');
  await sleep(2200);
  await shot(page, 'crown-defense-chase');
  await page.keyboard.up('KeyS');

  // Results: victory (crown) and defeat (time-out), from the real standings.
  await G(page, () => window.__kf.game.match.debugEnd('crown', 0));
  await sleep(1800);
  await shot(page, 'victory');
  await page.click('.results .kf-btn--gold');
  await page.waitForSelector('#ui-root.is-countdown', { state: 'attached', timeout: 10000 });
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 10000 });
  await sleep(6000);
  await G(page, () => {
    const m = window.__kf.game.match;
    const st = m.standings();
    m.debugEnd('timeout', st.find((s) => !s.isPlayer).id);
  });
  await sleep(1800);
  await shot(page, 'defeat-timeout');
  writeFileSync(resolve(OUT, 'desktop-console.log'), logs.join('\n') || '(no warnings or errors)');
  console.log('  console:', logs.length ? logs.slice(0, 4).join(' | ') : 'clean');
  await context.close();
}

/* ------------------------------ Phones ------------------------------ */
for (const [name, viewport] of [
  ['phone-portrait', { width: 390, height: 844 }],
  ['phone-landscape', { width: 844, height: 390 }],
]) {
  console.log(name);
  const { context, page, logs } = await open({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 20000 });
  await G(page, () => (window.__kf.game.debugAutopilot = new window.__kf.BotBrain(window.__kf.game.playerP, 9, 0)));
  await sleep(9000);
  await G(page, () => (window.__kf.game.debugAutopilot = null));
  await G(page, () => {
    const g = window.__kf.game;
    g.debugSetStage(5);
    g.debugParticipantStage(1, 5);
    g.debugLandCrown();
    g.controller.spawn({ x: 0, y: 0, z: 6.5 }, Math.PI);
    g.cam.yaw = 0;
    g.cam.initialised = false;
    g.playerP.power.speed = 5;
    g.playerP.power.double = 8;
  });
  await page.waitForFunction(() => window.__kf.game.match.crown.holder === 0, null, { timeout: 6000 }).catch(() => {});
  await sleep(2500);
  await shot(page, `${name}-hud-crown`);
  await G(page, () => window.__kf.game.match.debugEnd('crown', 0));
  await sleep(1800);
  await shot(page, `${name}-victory`);
  writeFileSync(resolve(OUT, `${name}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log('  console:', logs.length ? logs.slice(0, 4).join(' | ') : 'clean');
  await context.close();
}
await browser.close();
