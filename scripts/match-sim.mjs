#!/usr/bin/env node
/**
 * Complete simulated matches with distinct seeds. The player is driven by the same AI brain as
 * the bots ("autopilot", Opportunist personality), and the game runs several fixed 1/60 s steps
 * per rendered frame. Reports match length, end reason, winner, when the first King appeared,
 * crown activity, absorptions, and AI health checks (bots stuck, bots in water/out of bounds,
 * repeated absorption of the same victim inside the anti-farm cooldown).
 *
 * These are AUTOMATED SIMULATIONS (bot vs bots), not human playtests.
 *
 *   npm run dev   # in another terminal
 *   node scripts/match-sim.mjs [url] [--seeds 1,2,3] [--speed 6] [--quality low]
 */
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const BASE = argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const SEEDS = arg('--seeds', '11,22,33,44,55').split(',').map(Number);
const SPEED = Number(arg('--speed', '6'));
const QUALITY = arg('--quality', 'low');
const BOTS = arg('--bots', '');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const results = [];

for (const seed of SEEDS) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}?debug&quality=${QUALITY}&seed=${seed}${BOTS ? `&bots=${BOTS}` : ''}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await page.click('.menu__play');
  await page.waitForFunction(() => window.__kf.game.state === 'countdown' || window.__kf.game.state === 'playing', null, { timeout: 15000 });
  const r = await page.evaluate(
    ({ speed, seed }) =>
      new Promise((resolve) => {
        const kf = window.__kf;
        const g = kf.game;
        const m = g.match;
        g.debugAutopilot = new kf.BotBrain(g.playerP, seed * 7 + 1, 0);
        // Anti-farming audit: log every absorption and flag repeats inside the cooldown.
        const origAbsorb = m.absorb.bind(m);
        const lastPair = new Map();
        m.absorb = (a, v, now) => {
          const k = `${a.id}>${v.id}`;
          if (lastPair.has(k) && now - lastPair.get(k) < 30) issues.repeatAbsorb++;
          lastPair.set(k, now);
          absorbLog.push({ a: a.name, v: v.name, t: +now.toFixed(1), stageGap: a.progression.stage - v.progression.stage });
          if (a.progression.stage - v.progression.stage < 1) issues.badAbsorb = (issues.badAbsorb ?? 0) + 1;
          return origAbsorb(a, v, now);
        };
        g.debugTimeScale = speed;
        const firstStage = {};
        const absorbLog = [];
        const issues = { stuck: 0, inWater: 0, outOfBounds: 0, repeatAbsorb: 0 };
        const lastPos = new Map();
        const still = new Map();
        let lastSample = -1;
        let crownAppeared = -1;
        let firstCapture = -1;
        let captures = 0;
        let steals = 0;
        const evolutionsAt = [];
        const seenEvents = new Set();
        const pondSDF = (x, z) => {
          const C = [
            [-26, -22.5, 7],
            [-25.5, -14, 3.3],
            [-25, -5.8, 6.3],
          ];
          return Math.min(...C.map(([cx, cz, r]) => Math.hypot(x - cx, z - cz) - r));
        };
        const tick = () => {
          const now = m.elapsed;
          for (const p of m.active) {
            const st = p.progression.stage;
            const k = `${p.id}:${st}`;
            if (!seenEvents.has(k)) {
              seenEvents.add(k);
              if (st > 0) evolutionsAt.push({ who: p.name, stage: st, t: +now.toFixed(1) });
              if (!(st in firstStage)) firstStage[st] = +now.toFixed(1);
            }
          }
          if (m.crown.state !== 'inactive' && crownAppeared < 0) crownAppeared = now;
          if (m.crown.state === 'held' && firstCapture < 0) firstCapture = now;
          if (now - lastSample >= 1 && m.state === 'active') {
            lastSample = now;
            for (const p of m.active) {
              if (!p.alive || p.isPlayer) continue;
              const pos = p.controller.position;
              const prev = lastPos.get(p.id);
              // Kings deliberately wait at the pedestal while the crown descends: not "stuck".
              const waiting = m.brains[p.id]?.goal === 'crown' && m.crown.state === 'idle';
              if (prev && !waiting && Math.hypot(pos.x - prev.x, pos.z - prev.z) < 0.25) still.set(p.id, (still.get(p.id) ?? 0) + 1);
              else still.set(p.id, 0);
              if ((still.get(p.id) ?? 0) === 6) {
                issues.stuck++;
                const b = m.brains[p.id];
                (issues.stuckAt ??= []).push(`${p.name}@${pos.x.toFixed(1)},${pos.z.toFixed(1)} ${b.goal}/${b.lastDecision}`);
              }
              lastPos.set(p.id, { x: pos.x, z: pos.z });
              const onBridge = pos.x > -34.2 && pos.x < -16.8 && Math.abs(pos.z + 14) < 1.6;
              if (pondSDF(pos.x, pos.z) < -0.6 && !onBridge) issues.inWater++;
              if (Math.hypot(pos.x, pos.z) > 49.2) issues.outOfBounds++;
            }
          }
          if (m.state === 'ended') {
            const res = m.result;
            const st = res.standings;
            resolve({
              reason: res.reason,
              duration: +res.duration.toFixed(1),
              winner: st[0].name,
              playerRank: st.find((s) => s.isPlayer).rank,
              playerStage: g.playerP.progression.stage,
              playerXp: g.playerP.progression.xp,
              firstKingAt: firstStage[5] ?? null,
              firstStageAt: firstStage,
              crownAppeared: crownAppeared >= 0 ? +crownAppeared.toFixed(1) : null,
              firstCapture: firstCapture >= 0 ? +firstCapture.toFixed(1) : null,
              kings: st.filter((s) => s.stage === 5).length,
              absorbs: m.active.reduce((a, p) => a + p.stats.absorbed, 0),
              steals: m.active.filter((p) => p.stats.crownTime > 0).length - 1,
              crownTimes: st.filter((s) => s.crownTime > 0).map((s) => `${s.name}:${s.crownTime.toFixed(1)}`),
              stages: st.map((s) => s.stage).join(''),
              topXp: st.slice(0, 3).map((s) => `${s.name}:${s.xp}`),
              issues,
              evolutions: evolutionsAt.length,
            });
            return;
          }
          requestAnimationFrame(tick);
        };
        tick();
      }),
    { speed: SPEED, seed },
  );
  r.seed = seed;
  r.errors = errors.length;
  results.push(r);
  console.log(JSON.stringify(r));
  await page.close();
}
await browser.close();

const n = results.length;
const avg = (f) => (results.reduce((a, r) => a + (f(r) ?? 0), 0) / n).toFixed(1);
console.log('\nSUMMARY');
console.log(`matches ${n}; crown wins ${results.filter((r) => r.reason === 'crown').length}; time-outs ${results.filter((r) => r.reason === 'timeout').length}`);
console.log(`avg duration ${avg((r) => r.duration)} s; avg first King ${avg((r) => r.firstKingAt)} s; avg crown capture ${avg((r) => r.firstCapture)} s`);
console.log(`autopilot player: avg rank ${avg((r) => r.playerRank)}; reached King in ${results.filter((r) => r.playerStage === 5).length}/${n}; won ${results.filter((r) => r.playerRank === 1).length}/${n}`);
console.log(`issues: stuck ${results.reduce((a, r) => a + r.issues.stuck, 0)}, in water ${results.reduce((a, r) => a + r.issues.inWater, 0)}, out of bounds ${results.reduce((a, r) => a + r.issues.outOfBounds, 0)}, errors ${results.reduce((a, r) => a + r.errors, 0)}`);
