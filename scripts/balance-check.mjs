#!/usr/bin/env node
/**
 * Progression balance measurement. A simple bot plays in real time: it steers toward the
 * nearest fruit with the real controller and collision (no teleporting), re-targets when
 * blocked, and the script records when each evolution happens.
 *
 * The bot is a stand-in for "steady active play"; real players wander and explore more, and
 * a skilled player chains pickups better. Treat the result as a pacing estimate.
 * Phase 4: runs solo (`bots=0`) so it keeps measuring pure collection pacing; competitive match
 * pacing (with opponents, absorption and the crown) is measured by `match-sim.mjs`.
 *
 *   npm run dev   # in another terminal
 *   node scripts/balance-check.mjs [url] [--runs 2]
 */
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const BASE = argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const RUNS = argv.includes('--runs') ? Number(argv[argv.indexOf('--runs') + 1]) : 1;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const all = [];

for (let run = 0; run < RUNS; run++) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto(`${BASE}?debug&quality=low&bots=0`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await page.click('.menu__play');
  await page.waitForSelector('#ui-root.is-playing', { state: 'attached', timeout: 15000 });

  const result = await page.evaluate(
    (seed) =>
      new Promise((resolve) => {
        const g = window.__kf.game;
        const start = performance.now();
        const times = [];
        let lastStage = 0;
        let target = null;
        let bestDist = Infinity;
        let bestAt = performance.now();
        const banned = new Map();
        let rnd = seed;
        const random = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
        const timer = setInterval(() => {
          const now = performance.now();
          const p = g.controller.position;
          const list = g.collectibles
            .snapshot()
            .map((s, i) => ({ ...s, i }))
            .filter((s) => s.state === 'active' && !(banned.get(s.i) > now));
          if (!target || !list.some((s) => s.i === target.i)) {
            list.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
            target = list[Math.floor(random() * Math.min(2, list.length))] ?? null;
            bestDist = Infinity;
            bestAt = now;
          }
          if (target) {
            const dx = target.x - p.x;
            const dz = target.z - p.z;
            const d = Math.hypot(dx, dz);
            if (d < bestDist - 0.3) {
              bestDist = d;
              bestAt = now;
            } else if (now - bestAt > 1200) {
              banned.set(target.i, now + 6000); // blocked: try another fruit
              target = null;
            }
            g.debugIntent = d > 0.01 ? { x: dx / d, z: dz / d } : { x: 0, z: 0 };
          }
          const st = g.progression.stage;
          if (st !== lastStage) {
            times.push({ stage: st, seconds: +((now - start) / 1000).toFixed(1), collected: g.progression.collected, xp: g.progression.xp });
            lastStage = st;
          }
          if (st >= 5 || now - start > 420000) {
            clearInterval(timer);
            g.debugIntent = null;
            resolve({ times, total: +((now - start) / 1000).toFixed(1), collected: g.progression.collected, xp: g.progression.xp, byKind: g.progression.byKind });
          }
        }, 100);
      }),
    1234 + run * 77,
  );
  console.log(`run ${run + 1}: King after ${result.total}s, ${result.collected} fruit, ${result.xp} XP`);
  for (const t of result.times) console.log(`   stage ${t.stage + 1} at ${t.seconds}s (${t.collected} fruit, ${t.xp} XP)`);
  console.log('   by kind', JSON.stringify(result.byKind));
  all.push(result);
  await page.close();
}
await browser.close();
