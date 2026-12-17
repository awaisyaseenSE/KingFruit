#!/usr/bin/env node
/**
 * Phase 3 gameplay checks in a real browser: spawn-point validity, fruit collection by real
 * movement, XP maths, a complete Cherry → King Watermelon progression (model, size, radius,
 * stats, camera per stage), respawning, pause/resume during an evolution, restart and main
 * menu resets, King-size navigation (bridge, platform), and resource stability across cycles.
 * Phase 4: runs with `bots=0` and a fixed seed so these single-player rules are tested in
 * isolation and deterministically; AI opponents and the crown are covered by match-check.mjs.
 *
 *   npm run dev   # in another terminal
 *   node scripts/gameplay-check.mjs
 */
import { chromium } from 'playwright-core';

const BASE = process.argv[2] ?? 'http://localhost:5173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await context.addInitScript(() => {
  const reg = new WeakMap();
  let live = 0;
  const add = EventTarget.prototype.addEventListener;
  const rem = EventTarget.prototype.removeEventListener;
  const key = (t, o) => `${t}|${typeof o === 'boolean' ? o : Boolean(o && o.capture)}`;
  EventTarget.prototype.addEventListener = function (t, fn, o) {
    if (fn) {
      let m = reg.get(this);
      if (!m) reg.set(this, (m = new Map()));
      let s = m.get(key(t, o));
      if (!s) m.set(key(t, o), (s = new Set()));
      if (!s.has(fn)) (s.add(fn), live++);
    }
    return add.call(this, t, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (t, fn, o) {
    if (reg.get(this)?.get(key(t, o))?.delete(fn)) live--;
    return rem.call(this, t, fn, o);
  };
  window.__listeners = () => live;
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => (m.type() === 'error' || (m.type() === 'warning' && /GL_|WebGL/.test(m.text()))) && errors.push(m.text()));
const cdp = await context.newCDPSession(page);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};
const G = (fn, arg) => page.evaluate(fn, arg);
const waitState = (s, timeout = 9000) => page.waitForFunction((s) => window.__kf?.game?.state === s, s, { timeout }).then(() => true, () => false);

/** Walk into the active fruit nearest to the player using real keyboard movement. */
async function walkCollect() {
  const before = await G(() => window.__kf.game.progression.collected);
  for (let attempt = 0; attempt < 6; attempt++) {
    const plan = await G((attempt) => {
      const g = window.__kf.game;
      const p = g.controller.position;
      const list = g.collectibles.snapshot().filter((s) => s.state === 'active');
      list.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      const t = list[attempt % list.length];
      // Approach from whichever side is free; camera yaw 0 so W = −Z, S = +Z, A = −X, D = +X.
      const sides = [
        [0, 2.4, 'KeyW'],
        [0, -2.4, 'KeyS'],
        [2.4, 0, 'KeyA'],
        [-2.4, 0, 'KeyD'],
      ];
      for (const [dx, dz, key] of sides) {
        if (g.world.collisions.isFree(t.x + dx, t.z + dz, g.controller.radius + 0.1)) {
          g.controller.spawn({ x: t.x + dx, y: 0, z: t.z + dz }, Math.PI);
          g.cam.yaw = 0;
          return { key, t };
        }
      }
      return null;
    }, attempt);
    if (!plan) continue;
    await sleep(60);
    await page.keyboard.down(plan.key);
    await sleep(420);
    await page.keyboard.up(plan.key);
    await sleep(80);
    const now = await G(() => window.__kf.game.progression.collected);
    if (now > before) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
await page.goto(`${BASE}?debug&quality=medium&bots=0&seed=5`);
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });

// 1. Spawn points are valid and reachable.
const spawn = await G(() => {
  const g = window.__kf.game;
  const T = window.__kf.THREE;
  const bad = [];
  for (const p of g.collectibles.points) {
    const ok = g.world.collisions.isFree(p.x, p.z, 0.6) && Math.hypot(p.x, p.z) < 48.5;
    if (!ok) bad.push([+p.x.toFixed(1), +p.z.toFixed(1)]);
  }
  const active = g.collectibles.snapshot();
  const onPoints = active.every((s) => s.point >= 0 && g.collectibles.points[s.point].distanceTo(new T.Vector3(s.x, s.y, s.z)) < 1e-6);
  return { points: g.collectibles.points.length, bad: bad.slice(0, 5), badCount: bad.length, active: active.length, slots: g.collectibles.sessionSlots, onPoints };
});
check('spawn points avoid trees, rocks, props, water and the boundary', spawn.badCount === 0 && spawn.points > 200, spawn);
check('every active fruit sits on a validated spawn point', spawn.onPoints && spawn.active === spawn.slots && spawn.active > 0, spawn);

// 2. Menu: fruit animate but cannot be collected.
await sleep(1500);
check('no collection on the main menu', (await G(() => window.__kf.game.progression.collected)) === 0);

await page.click('.menu__play');
await waitState('playing');
await sleep(400);
check('fresh session: Cherry, 0 XP', await G(() => {
  const g = window.__kf.game;
  return g.progression.xp === 0 && g.player.active.design.id === 'cherry' && g.controller.radius === 0.45;
}));

// 3. Collection through real movement + XP maths.
const ok1 = await walkCollect();
const c1 = await G(() => {
  const g = window.__kf.game;
  const xpTable = { cherry: 5, strawberry: 8, orange: 12, mango: 16, pineapple: 22, golden: 40 };
  const sum = Object.entries(g.progression.byKind).reduce((a, [k, n]) => a + xpTable[k] * n, 0);
  return { collected: g.progression.collected, xp: g.progression.xp, sum, hudCount: document.querySelector('.hud__count-value').textContent };
});
check('walking into a fruit collects it', ok1 && c1.collected >= 1, c1);
check('XP equals the sum of collected fruit values; HUD counter matches', c1.xp === c1.sum && c1.hudCount === String(c1.collected), c1);

// 4. Respawn: a collected slot comes back on a new valid point away from the player.
const full = await G(() => window.__kf.game.collectibles.sessionSlots);
const res0 = await G(() => window.__kf.game.collectibles.activeCount);
await sleep(8600);
const res1 = await G(() => window.__kf.game.collectibles.activeCount);
check('collected fruit respawn (active count restored)', res0 < full && res1 === full, { right_after: res0, after_9s: res1, slots: full });

// 5. Full progression Cherry → King Watermelon by collecting.
const stages = [];
const t0 = Date.now();
for (let i = 0; i < 140; i++) {
  const st = await G(() => {
    const g = window.__kf.game;
    return { stage: g.progression.stage, evo: g.evolution.active };
  });
  if (stages[stages.length - 1] !== st.stage) {
    const info = await G(() => {
      const g = window.__kf.game;
      return {
        stage: g.progression.stage,
        model: g.player.active.design.id,
        attached: g.player.attachedCount,
        radius: g.controller.radius,
        speed: g.controller.tuning.maxSpeed,
        scale: +g.player.active.root.scale.y.toFixed(2),
        hud: document.querySelector('.kf-fruit__name').textContent,
      };
    });
    stages.push(st.stage);
    console.log('      stage', JSON.stringify(info));
  }
  if (st.stage === 5 && !st.evo) break;
  if (st.evo) {
    await sleep(300);
    continue;
  }
  await walkCollect();
}
const fin = await G(() => {
  const g = window.__kf.game;
  return { stage: g.progression.stage, xp: g.progression.xp, collected: g.progression.collected, model: g.player.active.design.id };
});
check('complete progression reaches King Watermelon', fin.stage === 5 && fin.model === 'watermelon' && fin.xp >= 750, { ...fin, seconds: Math.round((Date.now() - t0) / 1000) });
check('stages advanced one at a time, in order', stages.join(',') === '0,1,2,3,4,5', stages.join(','));
const king = await G(() => {
  const g = window.__kf.game;
  const S = [0.45, 0.5, 0.56, 0.61, 0.67, 0.77];
  return {
    attached: g.player.attachedCount,
    radius: g.controller.radius,
    expectedRadius: S[5],
    maxSpeed: g.controller.tuning.maxSpeed,
    camDist: +g.cam.effectiveDistance.toFixed(2),
    crownVisible: (() => {
      let v = false;
      g.player.active.root.traverse((o) => o.name === 'RoyalCrown' && (v = o.visible && o.parent.visible));
      return v;
    })(),
    hudMax: document.querySelector('.kf-xp').classList.contains('is-max'),
  };
});
check('King: one model attached, King collision radius and stats, crown shown, HUD at max', king.attached === 1 && king.radius === king.expectedRadius && king.maxSpeed === 7.45 && king.crownVisible && king.hudMax, king);
check('camera pulled back for the King', king.camDist > 9.5 * 1.3, king);

// 6. King-size navigation: bridge and platform.
await G(() => {
  const g = window.__kf.game;
  g.controller.spawn({ x: -15.5, y: 0, z: -14 }, Math.PI);
  g.cam.yaw = 0;
});
await sleep(200);
await page.keyboard.down('KeyA');
let maxY = 0;
for (let i = 0; i < 50; i++) {
  maxY = Math.max(maxY, await G(() => window.__kf.game.controller.position.y));
  await sleep(90);
}
await page.keyboard.up('KeyA');
const bridge = await G(() => window.__kf.game.controller.position.x);
check('King crosses the bridge without getting stuck', bridge < -33 && maxY > 1, { x: +bridge.toFixed(2), maxY: +maxY.toFixed(2) });
await G(() => {
  const g = window.__kf.game;
  g.controller.spawn({ x: 0, y: 0, z: 11 }, Math.PI);
  g.cam.yaw = 0;
});
await page.keyboard.down('KeyW');
await sleep(2600);
await page.keyboard.up('KeyW');
const plat = await G(() => window.__kf.game.controller.position.toArray().map((v) => +v.toFixed(2)));
check('King climbs the platform tiers and stops at the pedestal', plat[1] > 0.8 && plat[2] > 1.2 && plat[2] < 2.3, plat);

// 7. Pause during an evolution freezes it; resume completes it.
await page.keyboard.press('Escape');
await sleep(200);
await page.click('.pause .kf-btn--gold'); // restart
await waitState('playing');
await sleep(300);
await G(() => window.__kf.game.debugSetStage(1, true));
await sleep(250);
await page.keyboard.press('Escape');
await sleep(150);
const p1 = await G(() => {
  const g = window.__kf.game;
  const m = g.collectibles.meshes.cherry.instanceMatrix.array.slice(0, 16).join(',');
  return { t: g.evolution.t, active: g.evolution.active, stage: g.progression.stage, m, particles: g.effects.particleCount };
});
await sleep(1500);
const p2 = await G(() => {
  const g = window.__kf.game;
  const m = g.collectibles.meshes.cherry.instanceMatrix.array.slice(0, 16).join(',');
  return { t: g.evolution.t, active: g.evolution.active, stage: g.progression.stage, m, particles: g.effects.particleCount };
});
check('pause freezes the evolution timeline, collectible animation and particles', p1.active && p1.t === p2.t && p1.m === p2.m && p1.particles === p2.particles && p2.stage === 0, {
  t: [p1.t, p2.t],
  stage: p2.stage,
});
await page.keyboard.press('Escape');
await sleep(1800);
const p3 = await G(() => ({ active: window.__kf.game.evolution.active, stage: window.__kf.game.progression.stage, model: window.__kf.game.player.active.design.id }));
check('resume finishes the evolution', !p3.active && p3.stage === 1 && p3.model === 'strawberry', p3);

// 8. Restart resets XP, stage, model, radius, collectibles and stats.
const fresh = await G(() => JSON.stringify(window.__kf.game.collectibles.snapshot().map((s) => [s.kind, s.point])));
await walkCollect();
await page.keyboard.press('Escape');
await sleep(200);
await page.click('.pause .kf-btn--gold');
await waitState('playing');
await sleep(300);
const rs = await G(() => {
  const g = window.__kf.game;
  return {
    xp: g.progression.xp,
    stage: g.progression.stage,
    collected: g.progression.collected,
    model: g.player.active.design.id,
    radius: g.controller.radius,
    layout: JSON.stringify(g.collectibles.snapshot().map((s) => [s.kind, s.point])),
    hud: document.querySelector('.hud__count-value').textContent,
    evo: g.evolution.active,
  };
});
check('Restart resets XP, evolution, model, radius and HUD', rs.xp === 0 && rs.stage === 0 && rs.collected === 0 && rs.model === 'cherry' && rs.radius === 0.45 && rs.hud === '0' && !rs.evo, rs);
check('Restart restores the same fresh collectible layout', rs.layout === fresh);

// 9. Main menu restores the cherry mascot.
await G(() => window.__kf.game.debugSetStage(4));
await page.keyboard.press('Escape');
await sleep(200);
await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
await waitState('menu');
await sleep(500);
const mm = await G(() => ({ model: window.__kf.game.player.active.design.id, xp: window.__kf.game.progression.xp, heading: window.__kf.game.controller.heading }));
check('Main Menu restores the Cherry mascot with a fresh session', mm.model === 'cherry' && mm.xp === 0 && Math.abs(mm.heading) < 0.05, mm);

// 10. Resource stability across cycles with collection and evolutions.
const snap = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(150);
  return G(() => {
    const g = window.__kf.game;
    let objects = 0;
    const geos = new Set();
    g.scene.traverse((o) => {
      objects++;
      if (o.geometry) geos.add(o.geometry.uuid);
    });
    const r = g.gfx.renderer.info;
    return { listeners: window.__listeners(), dom: document.getElementsByTagName('*').length, objects, sceneGeos: geos.size, textures: r.memory.textures, programs: r.programs.length, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) };
  });
};
const cycle = async () => {
  await page.click('.menu__play');
  await waitState('playing');
  await walkCollect();
  await G(() => window.__kf.game.debugSetStage(5, true));
  await sleep(2600);
  await page.keyboard.press('Escape');
  await sleep(200);
  await page.click('.pause .kf-btn--gold');
  await waitState('playing');
  await page.keyboard.press('Escape');
  await sleep(200);
  await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
  await waitState('menu');
  await sleep(600);
};
await cycle();
await sleep(4500);
const base = await snap();
for (let i = 0; i < 4; i++) await cycle();
await sleep(4500);
const after = await snap();
console.log(`      baseline ${JSON.stringify(base)}\n      after 4 cycles ${JSON.stringify(after)}`);
check(
  'no growth in listeners, DOM, scene objects, geometries, textures or programs',
  after.listeners === base.listeners && after.dom === base.dom && after.objects === base.objects && after.sceneGeos === base.sceneGeos && after.textures === base.textures && after.programs === base.programs,
  { base, after },
);
check('JS heap stable across cycles (< 3 MB growth)', after.heapMB - base.heapMB < 3, { base: base.heapMB, after: after.heapMB });

check('no runtime errors or WebGL warnings', errors.length === 0, errors.slice(0, 5));
await browser.close();
console.log(`\n${total - failed}/${total} gameplay checks passed`);
process.exit(failed ? 1 : 0);
