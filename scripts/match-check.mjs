#!/usr/bin/env node
/**
 * Phase 4 checks in a real browser (dev or preview server): the competitive match, AI
 * opponents, absorption, power-ups, the Golden Crown, results, pause in every state, replay
 * cycles (leaks) and the mobile HUD.
 *
 * The `?debug` hook is used to stage scenarios ("lab": bots frozen and parked far away, so one
 * rule is tested at a time) and to record the match's own event stream. Outcomes are always
 * produced by the real match rules running on game time; nothing is forced except where a
 * check says so (e.g. a ranking tie is built by setting XP directly).
 *
 *   npm run dev   # in another terminal
 *   node scripts/match-check.mjs [url]
 */
import { chromium } from 'playwright-core';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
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
const section = (t) => console.log(`\n-- ${t}`);
const G = (fn, arg) => page.evaluate(fn, arg);
const state = () => G(() => window.__kf.game.state);
const waitState = (s, timeout = 10000) => page.waitForFunction((s) => window.__kf?.game?.state === s, s, { timeout }).then(() => true, () => false);
const until = (fn, arg, timeout = 10000) => page.waitForFunction(fn, arg, { timeout, polling: 16 }).then(() => true, () => false);
/** Wait for `s` seconds of match time (optionally sped up with fixed ticks). */
async function gameWait(s, scale = 1) {
  await G((n) => (window.__kf.game.debugTimeScale = n), scale);
  const t0 = await G(() => window.__kf.game.match.elapsed);
  await until((t) => window.__kf.game.match.elapsed >= t || window.__kf.game.match.state !== 'active', t0 + s, 120000);
  await G(() => (window.__kf.game.debugTimeScale = 1));
}
const events = (type) => G((type) => window.__t.ev.filter((e) => !type || e.type === type), type);
const clearEvents = () => G(() => (window.__t.ev.length = 0));

/** Install the test helpers once (the match object lives for the whole page). */
async function installHelpers() {
  await G(() => {
    const g = window.__kf.game;
    const m = g.match;
    const T = (window.__t = { ev: [], shows: 0 });
    const orig = m.update.bind(m);
    m.update = (dt, time) => {
      const evs = orig(dt, time);
      for (const e of evs)
        T.ev.push({
          type: e.type,
          who: e.who,
          kind: e.kind,
          xp: e.xp,
          attacker: e.attacker,
          victim: e.victim,
          reward: e.reward,
          lost: e.lost,
          by: e.by,
          from: e.from,
          to: e.to,
          refreshed: e.refreshed,
          reason: e.result?.reason,
          winner: e.result?.winner,
          gap: e.type === 'absorb' ? m.participants[e.attacker].progression.stage - m.participants[e.victim].progression.stage : undefined,
          t: +m.elapsed.toFixed(3),
        });
      return evs;
    };
    const show = g.results.show.bind(g.results);
    g.results.show = (...a) => {
      T.shows++;
      return show(...a);
    };
    T.freeze = (id) => (m.brains[id].update = () => ({ x: 0, z: 0, jump: false }));
    T.setStage = (id, stage, extraXp = 0) => {
      const S = [0, 50, 125, 250, 450, 750];
      if (id === 0) {
        g.debugSetStage(stage);
        m.participants[0].progression.xp = S[stage] + extraXp;
        return;
      }
      const p = m.participants[id];
      p.progression.xp = S[stage] + extraXp;
      p.progression.stage = stage;
      m.applyStage(p);
    };
    T.place = (id, x, z) => {
      if (id === 0) {
        g.controller.spawn({ x, y: 0, z }, Math.PI);
        g.cam.yaw = 0;
      } else g.debugPlaceBot(id, x, z, 0, false);
    };
    T.dist = (a, b) => {
      const A = m.participants[a].controller.position;
      const B = m.participants[b].controller.position;
      return Math.hypot(A.x - B.x, A.z - B.z);
    };
    /** Freeze every bot at stage 0 on spread-out spots far from the south path. */
    T.lab = () => {
      const pts = g.collectibles.points.filter((p) => Math.hypot(p.x - 0.4, p.z - 16) > 26 && Math.hypot(p.x, p.z) > 14);
      const spots = [];
      for (const p of pts) {
        if (spots.every((s) => s.distanceTo(p) > 9)) spots.push(p);
        if (spots.length >= m.botCount) break;
      }
      for (const p of m.active) {
        p.power.speed = p.power.shield = p.power.magnet = p.power.double = 0;
        p.absorbProgress = 0;
        p.absorbBy = -1;
        p.stealProgress = 0;
        p.cooldownFrom.clear();
        p.protectedFor = 0;
        if (p.isPlayer) continue;
        T.freeze(p.id);
        T.setStage(p.id, 0);
        const s = spots[p.id - 1];
        g.debugPlaceBot(p.id, s.x, s.z, 0, false);
      }
      g.powerups.debugArrange([
        { kind: 'speed', x: -38, y: 0, z: 26 },
        { kind: 'shield', x: 38, y: 0, z: 26 },
        { kind: 'magnet', x: -36, y: 0, z: -30 },
        { kind: 'double', x: 36, y: 0, z: -30 },
      ]);
      T.ev.length = 0;
    };
  });
}

/** Start a match from the menu and wait for GO. */
async function playFromMenu() {
  await page.click('.menu__play');
  return waitState('playing', 12000);
}
/** Restart from pause and wait for GO. */
async function restartFromPause() {
  await page.keyboard.press('Escape');
  await sleep(250);
  await page.click('.pause .kf-btn--gold');
  return waitState('playing', 12000);
}

/* ================================================================== */
await page.goto(`${BASE}?debug&quality=medium`);
await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
await installHelpers();

/* ------------------------------------------------------------------ */
section('Match start and countdown');
check('no match runs on the main menu', await G(() => window.__kf.game.match.state === 'idle' && window.__kf.game.match.active.length === 1));
await page.click('.menu__play');
check('Play reaches the 3-2-1 countdown', await waitState('countdown', 6000));
const cd0 = await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  return {
    bots: m.botCount,
    tier: g.quality.tier,
    names: m.active.filter((p) => !p.isPlayer).map((p) => p.name),
    colors: m.active.filter((p) => !p.isPlayer).map((p) => p.color),
    personalities: [...new Set(m.active.filter((p) => !p.isPlayer).map((p) => p.personality))].sort(),
    pos: m.active.map((p) => [p.controller.position.x, p.controller.position.z]),
    minPlayerDist: Math.min(...m.active.filter((p) => !p.isPlayer).map((p) => p.controller.position.distanceTo(g.controller.position))),
    allFree: m.active.every((p) => g.world.collisions.isFree(p.controller.position.x, p.controller.position.z, 0.3)),
    timer: document.querySelector('.hud__timer')?.textContent,
  };
});
check('standard match: 10 AI opponents on Medium, fixed for the match', cd0.bots === 10 && cd0.tier === 'medium', cd0.bots);
check('opponents have unique original names and colours', new Set(cd0.names).size === cd0.names.length && new Set(cd0.colors).size === cd0.colors.length, cd0.names.join(', '));
check('all five personalities are present', cd0.personalities.join(',') === 'collector,crown,hunter,opportunist,survivor', cd0.personalities);
check('bots spawn on free ground, away from the player (> 13 m)', cd0.allFree && cd0.minPlayerDist > 13, { minPlayerDist: +cd0.minPlayerDist.toFixed(1) });
check('timer shows the full match length (5:00) during the countdown', /5:00/.test(cd0.timer ?? ''), cd0.timer);
const cdNum = await G(() => document.querySelector('.countdown')?.textContent?.trim());
check('countdown shows a number', ['3', '2', '1'].includes(cdNum), cdNum);
const before = await G(() => window.__kf.game.match.active.map((p) => p.controller.position.toArray()));
await page.keyboard.down('KeyW');
await sleep(600);
await page.keyboard.up('KeyW');
const afterCd = await G(() => ({ s: window.__kf.game.match.state, pos: window.__kf.game.match.active.map((p) => p.controller.position.toArray()) }));
const moved = before.map((b, i) => Math.hypot(b[0] - afterCd.pos[i][0], b[2] - afterCd.pos[i][2]));
check('nobody moves during the countdown (player input ignored, bots wait)', afterCd.s === 'countdown' && Math.max(...moved) < 0.05, { maxMove: +Math.max(...moved).toFixed(3) });

// Pause during the countdown freezes it; resume continues it.
await page.keyboard.press('Escape');
await sleep(200);
const pc0 = await G(() => ({ s: window.__kf.game.state, c: window.__kf.game.match.countdown }));
await sleep(1200);
const pc1 = await G(() => ({ s: window.__kf.game.state, c: window.__kf.game.match.countdown }));
check('pause during the countdown freezes it', pc0.s === 'paused' && pc0.c === pc1.c && pc0.c > 0, { before: pc0.c, after: pc1.c });
await page.keyboard.press('Escape');
await sleep(200);
check('resume returns to the countdown, then GO starts play', (await state()) === 'countdown' && (await waitState('playing', 5000)));
const go = await events('go');
check('exactly one GO event', go.length === 1, go.length);

/* ------------------------------------------------------------------ */
section('AI opponents (natural play, 80 s of match time at 4x)');
await clearEvents();
const ai = await G(
  () =>
    new Promise((resolve) => {
      const g = window.__kf.game;
      const m = g.match;
      g.debugTimeScale = 4;
      const pond = (x, z) =>
        Math.min(...[[-26, -22.5, 7], [-25.5, -14, 3.3], [-25, -5.8, 6.3]].map(([cx, cz, r]) => Math.hypot(x - cx, z - cz) - r));
      const travel = new Map();
      const last = new Map();
      const still = new Map();
      const decisions = new Set();
      const issues = { water: 0, outside: 0, stuck: 0, overspeed: 0 };
      let maxRatio = 0;
      const recentFactor = new Map(); // id -> { f, until }
      let lastSample = m.elapsed;
      const t0 = m.elapsed;
      const loop = () => {
        const now = m.elapsed;
        for (const p of m.active) {
          if (p.isPlayer || !p.alive) continue;
          const v = p.controller.velocity;
          // The controller eases down to a lower limit (a boost ending, the crown's weight), so
          // the limit that applied during the last half-second is the fair bound.
          const f = m.speedFactor(p);
          const rf = recentFactor.get(p.id);
          if (!rf || f >= rf.f || now > rf.until) recentFactor.set(p.id, { f, until: now + 0.5 });
          const limit = p.controller.tuning.maxSpeed * Math.max(f, recentFactor.get(p.id).f);
          const ratio = Math.hypot(v.x, v.z) / limit;
          maxRatio = Math.max(maxRatio, ratio);
          if (ratio > 1.02) issues.overspeed++;
          decisions.add(m.brains[p.id].lastDecision.split(' ')[0]);
        }
        if (now - lastSample >= 0.5) {
          lastSample = now;
          for (const p of m.active) {
            if (p.isPlayer || !p.alive) continue;
            const pos = p.controller.position;
            const prev = last.get(p.id);
            if (prev) {
              const d = Math.hypot(pos.x - prev.x, pos.z - prev.z);
              travel.set(p.id, (travel.get(p.id) ?? 0) + d);
              const waiting = m.brains[p.id].goal === 'crown' && m.crown.state === 'idle';
              still.set(p.id, d < 0.12 && !waiting ? (still.get(p.id) ?? 0) + 0.5 : 0);
              if (still.get(p.id) === 6) issues.stuck++;
            }
            last.set(p.id, { x: pos.x, z: pos.z });
            const onBridge = pos.x > -34.2 && pos.x < -16.8 && Math.abs(pos.z + 14) < 1.6;
            if (pond(pos.x, pos.z) < -0.6 && !onBridge) issues.water++;
            if (Math.hypot(pos.x, pos.z) > 49.2) issues.outside++;
          }
        }
        if (now - t0 >= 80 || m.state !== 'active') {
          g.debugTimeScale = 1;
          const bots = m.active.filter((p) => !p.isPlayer);
          resolve({
            seconds: +(now - t0).toFixed(1),
            travel: bots.map((p) => +(travel.get(p.id) ?? 0).toFixed(0)),
            collected: bots.map((p) => p.stats.collected),
            stages: bots.map((p) => p.progression.stage),
            powerups: bots.reduce((a, p) => a + p.stats.powerups, 0),
            decisions: [...decisions].sort(),
            issues,
            maxRatio: +maxRatio.toFixed(3),
          });
        } else requestAnimationFrame(loop);
      };
      loop();
    }),
);
console.log('      ' + JSON.stringify(ai));
check('every bot travels the arena (> 25 m in 80 s)', ai.travel.every((d) => d > 25), ai.travel);
check('bots collect real fruit (all bots ≥ 1)', ai.collected.every((n) => n >= 1), ai.collected);
check('bots evolve by collecting (at least half reach Strawberry or beyond)', ai.stages.filter((s) => s >= 1).length >= ai.stages.length / 2, ai.stages);
check('bots never enter the pond or leave the arena', ai.issues.water === 0 && ai.issues.outside === 0, ai.issues);
check('no bot stuck for 6 s', ai.issues.stuck === 0, ai.issues);
check('no bot exceeds its stage speed × power-up/crown factor', ai.issues.overspeed === 0, { maxRatio: ai.maxRatio });
check('bots pick up power-ups', ai.powerups >= 1, ai.powerups);
check('bots make varied decisions (fruit plus others)', ai.decisions.includes('fruit') && ai.decisions.length >= 3, ai.decisions);
// No hidden XP: every participant's XP equals its ledger of real events.
const ledger = await G(() => {
  const m = window.__kf.game.match;
  const xp = new Map();
  const add = (id, v) => xp.set(id, (xp.get(id) ?? 0) + v);
  for (const e of window.__t.ev) {
    if (e.type === 'collect') add(e.who, e.xp);
    if (e.type === 'absorb') {
      add(e.attacker, e.reward);
      add(e.victim, -e.lost);
    }
  }
  return m.active.filter((p) => !p.isPlayer).map((p) => ({ id: p.id, xp: p.progression.xp, ledger: xp.get(p.id) ?? 0 }));
});
const ledgerBad = ledger.filter((l) => l.xp !== l.ledger);
check('no hidden XP: each bot’s XP equals its collect/absorb event ledger', ledgerBad.length === 0, ledgerBad.slice(0, 3));
const stageOk = await G(() => {
  const S = [0, 50, 125, 250, 450, 750];
  return window.__kf.game.match.active.every((p) => {
    const target = S.filter((x) => p.progression.xp >= x).length - 1;
    return p.progression.stage <= target && p.progression.stage >= Math.min(target, p.progression.stage);
  });
});
check('bot stages never exceed what their XP earns', stageOk);
const absorbs = await events('absorb');
check('natural-play absorptions (if any) all had a stage gap ≥ 1', absorbs.every((e) => e.gap >= 1), { absorptions: absorbs.length });

/* ------------------------------------------------------------------ */
section('Pursuit and avoidance (lab)');
await G(() => window.__t.lab());
const hunt = await G(
  () =>
    new Promise((resolve) => {
      const { game: g, BotBrain } = window.__kf;
      const m = g.match;
      const T = window.__t;
      // A Hunter (Mango) and a Cherry 7 m away; a Survivor Cherry next to a frozen Pineapple.
      T.setStage(1, 3);
      T.place(1, 3, 22);
      T.setStage(2, 0);
      T.place(2, 3, 15);
      m.participants[1].personality = 'hunter';
      m.brains[1] = new BotBrain(m.participants[1], 99, 0);
      T.setStage(3, 0);
      T.place(3, -8, 20);
      T.setStage(4, 4);
      T.place(4, -8, 25.5);
      m.participants[3].personality = 'survivor';
      m.brains[3] = new BotBrain(m.participants[3], 98, 0);
      const d0 = { hunt: T.dist(1, 2), flee: T.dist(3, 4) };
      const t0 = m.elapsed;
      const loop = () => {
        if (m.elapsed - t0 < 1.4) return requestAnimationFrame(loop);
        resolve({ d0, d1: { hunt: T.dist(1, 2), flee: T.dist(3, 4) }, hunter: m.brains[1].lastDecision, survivor: m.brains[3].lastDecision });
      };
      loop();
    }),
);
check('a Hunter chases a smaller fruit in range', hunt.hunter === 'hunt' && hunt.d1.hunt < hunt.d0.hunt - 3, hunt);
check('a smaller fruit flees a bigger one', hunt.survivor.startsWith('flee') && hunt.d1.flee > hunt.d0.flee + 2, hunt);

/* ------------------------------------------------------------------ */
section('Absorption (lab)');
await G(() => window.__t.lab());
await G(() => {
  const T = window.__t;
  T.setStage(0, 2); // player: Orange
  T.place(0, 0.4, 18);
  T.setStage(1, 1, 30); // Strawberry with 30 XP inside its stage
  T.place(1, 0.4, 17.75);
});
await gameWait(0.3);
const ab1 = await G(() => {
  const v = window.__kf.game.match.participants[1];
  return { alive: v.alive, progress: +v.absorbProgress.toFixed(2), by: v.absorbBy, meter: document.querySelector('.meter')?.className };
});
check('absorption needs sustained contact (in progress after 0.3 s, not instant)', ab1.alive && ab1.progress > 0.15 && ab1.progress < 0.8 && ab1.by === 0, ab1);
await gameWait(0.8);
const ab2 = await G(() => {
  const g = window.__kf.game;
  const v = g.match.participants[1];
  const fruitXp = window.__t.ev.filter((e) => e.type === 'collect' && e.who === 0).reduce((a, e) => a + e.xp, 0);
  return { alive: v.alive, xp: v.progression.xp, stage: v.progression.stage, lost: v.stats.xpLost, playerXp: g.match.participants[0].progression.xp, fruitXp, toast: document.querySelector('.match-toast')?.textContent };
});
const abEv = (await events('absorb'))[0];
check('a one-stage-bigger fruit absorbs after ~0.75 s of contact', !ab2.alive && abEv?.attacker === 0 && abEv?.victim === 1, { ab2, abEv });
check('reward = 12 + 8 × victim stage (20 XP) goes to the attacker', abEv?.reward === 20 && ab2.playerXp === 125 + 20 + ab2.fruitXp, { reward: abEv?.reward, playerXp: ab2.playerXp, fruitMeanwhile: ab2.fruitXp });
// The absorb event carries this absorption's loss (stats.xpLost is the whole match's total).
check('victim loses 35% of in-stage XP (floor 10) and keeps its stage', abEv?.lost === 10 && ab2.xp === 70 && ab2.stage === 1, { lost: abEv?.lost, xp: ab2.xp, stage: ab2.stage });
check('absorption announced in the HUD', /absorbed/i.test(ab2.toast ?? ''), ab2.toast);
await gameWait(2.7);
const rs = await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  const v = m.participants[1];
  const pos = v.controller.position;
  const threats = m.active.filter((o) => o !== v && o.alive && o.progression.stage > v.progression.stage);
  return {
    alive: v.alive,
    protectedFor: +v.protectedFor.toFixed(2),
    free: g.world.collisions.isFree(pos.x, pos.z, v.controller.radius),
    nearestThreat: +Math.min(...threats.map((o) => o.controller.position.distanceTo(pos))).toFixed(1),
  };
});
check('victim respawns after 2.5 s on free ground, away from bigger fruit, with spawn protection', rs.alive && rs.protectedFor > 2.5 && rs.free && rs.nearestThreat > 8, rs);
// Spawn protection: pressing a protected fruit does nothing.
await G(() => {
  window.__t.place(0, 0.4, 18);
  window.__t.place(1, 0.4, 17.75);
});
await gameWait(0.9);
const prot = await G(() => ({ alive: window.__kf.game.match.participants[1].alive, p: window.__kf.game.match.participants[1].absorbProgress }));
check('spawn protection blocks absorption', prot.alive && prot.p === 0, prot);
// Anti-farming: the same attacker can't re-absorb the same victim within 30 s; another can.
await G(() => {
  const m = window.__kf.game.match;
  m.participants[1].protectedFor = 0;
});
await gameWait(1.0);
const farm = await G(() => ({ alive: window.__kf.game.match.participants[1].alive, p: window.__kf.game.match.participants[1].absorbProgress }));
check('repeat cooldown: the same attacker cannot farm the same victim', farm.alive && farm.p === 0, farm);
await G(() => {
  const T = window.__t;
  T.place(0, 6, 22);
  T.setStage(2, 3);
  T.place(2, 0.4, 18.2);
});
await gameWait(1.1);
const other = await G(() => ({ alive: window.__kf.game.match.participants[1].alive, ev: window.__t.ev.filter((e) => e.type === 'absorb').map((e) => [e.attacker, e.victim]) }));
check('a different bigger fruit can still absorb it (bot absorbs bot)', !other.alive && other.ev.some(([a, v]) => a === 2 && v === 1), other);
// Equal stages never absorb; they are softly separated.
await G(() => {
  const T = window.__t;
  T.setStage(3, 2);
  T.setStage(4, 2);
  T.place(3, 8, 15);
  T.place(4, 8.1, 15.1);
});
await gameWait(1.5);
const eq = await G(() => {
  const m = window.__kf.game.match;
  const [a, b] = [m.participants[3], m.participants[4]];
  return { alive: a.alive && b.alive, p: a.absorbProgress + b.absorbProgress, d: +window.__t.dist(3, 4).toFixed(2), min: +(a.controller.radius + b.controller.radius).toFixed(2) };
});
check('equal stages cannot absorb each other and are pushed apart', eq.alive && eq.p === 0 && eq.d >= eq.min * 0.95, eq);
// Escape: breaking contact lets the progress decay.
await G(() => {
  const T = window.__t;
  T.setStage(5, 0);
  T.place(5, -6, 15);
  T.place(4, -6, 15.35); // stage 2 vs stage 0
});
await gameWait(0.35);
await G(() => window.__t.place(5, -6, 10));
await gameWait(1.0);
const esc = await G(() => ({ alive: window.__kf.game.match.participants[5].alive, p: window.__kf.game.match.participants[5].absorbProgress }));
check('breaking contact escapes: progress decays to zero', esc.alive && esc.p === 0, esc);
// The AI can absorb the player; the player cannot act while absorbed.
await G(() => {
  const T = window.__t;
  T.setStage(0, 0, 20);
  T.place(0, 0.4, 24);
  T.setStage(6, 2);
  T.place(6, 0.4, 23.7);
});
await until(() => !window.__kf.game.match.participants[0].alive, null, 3000);
const pd0 = await G(() => ({ alive: window.__kf.game.match.participants[0].alive, xp: window.__kf.game.match.participants[0].progression.xp, pos: window.__kf.game.controller.position.toArray() }));
await page.keyboard.down('KeyW');
await sleep(500);
await page.keyboard.up('KeyW');
const pd1 = await G(() => ({ alive: window.__kf.game.match.participants[0].alive, pos: window.__kf.game.controller.position.toArray() }));
check('a bigger bot absorbs the player; the player loses 35% of in-stage XP (20 → 13)', !pd0.alive && pd0.xp === 13, pd0);
check('player input is ignored while absorbed', !pd1.alive && Math.hypot(pd1.pos[0] - pd0.pos[0], pd1.pos[2] - pd0.pos[2]) < 0.05, { before: pd0.pos, after: pd1.pos });
await until(() => window.__kf.game.match.participants[0].alive, null, 6000);
check('the player respawns with spawn protection', await G(() => window.__kf.game.match.participants[0].alive && window.__kf.game.match.participants[0].protectedFor > 2));
// Shield blocks absorption.
await G(() => {
  const T = window.__t;
  const m = window.__kf.game.match;
  T.setStage(7, 0);
  m.participants[7].power.shield = 7;
  T.place(7, 10, 26);
  T.place(6, 10, 26.3);
});
await gameWait(1.2);
const sh = await G(() => ({ alive: window.__kf.game.match.participants[7].alive, p: window.__kf.game.match.participants[7].absorbProgress }));
check('Golden Shield blocks absorption', sh.alive && sh.p === 0, sh);
const twoAtk = await G(() => {
  const T = window.__t;
  const m = window.__kf.game.match;
  m.participants[7].power.shield = 0;
  T.setStage(8, 2); // same stage as bot 6, so the two attackers ignore each other
  T.place(8, 10.2, 25.8);
  window.__t.ev.length = 0;
  return true;
});
await gameWait(1.2);
const sim = await G(() => window.__t.ev.filter((e) => e.type === 'absorb' && e.victim === 7));
check('two attackers on one victim: exactly one absorption, one reward', twoAtk && sim.length === 1, sim);

/* ------------------------------------------------------------------ */
section('Power-ups (lab, picked up by walking)');
await G(() => window.__t.lab());
const DUR = { speed: 6, shield: 7, magnet: 8, double: 10 };
/** Walk the player 1.6 m north into a power-up of `kind`. */
async function pickup(kind, x = 0.4, z = 20) {
  await G(
    ({ kind, x, z }) => {
      const g = window.__kf.game;
      window.__t.place(0, x, z);
      g.powerups.debugArrange([{ kind, x, y: g.controller.position.y, z: z - 1.6 }]);
    },
    { kind, x, z },
  );
  const n0 = await G((k) => window.__t.ev.filter((e) => e.type === 'powerup' && e.who === 0 && e.kind === k).length, kind);
  await sleep(80);
  await page.keyboard.down('KeyW');
  await until(({ k, n0 }) => window.__t.ev.filter((e) => e.type === 'powerup' && e.who === 0 && e.kind === k).length > n0, { k: kind, n0 }, 2000);
  await page.keyboard.up('KeyW');
  await sleep(250);
  return G((k) => ({ t: window.__kf.game.match.participants[0].power[k], slot: !!document.querySelector(`.hud__powers .power-slot--${k}:not([hidden])`), slots: document.querySelectorAll('.hud__powers .power-slot:not([hidden])').length }), kind);
}
for (const kind of ['speed', 'shield', 'magnet', 'double']) {
  const r = await pickup(kind);
  check(`${kind}: picked up by walking into it, full duration, HUD slot shown`, r.t > DUR[kind] - 0.8 && r.t <= DUR[kind] && r.slot && r.slots === 1, r);
  await G(() => window.__t.lab());
  await G(() => window.__t.place(0, 0.4, 20));
}
// Speed boost: top speed × 1.35.
const topSpeed = async () => {
  await G(() => window.__t.place(0, 0.4, 24));
  await page.keyboard.down('KeyW');
  let v = 0;
  for (let i = 0; i < 14; i++) {
    await sleep(70);
    v = Math.max(v, await G(() => Math.hypot(window.__kf.game.controller.velocity.x, window.__kf.game.controller.velocity.z)));
  }
  await page.keyboard.up('KeyW');
  return v;
};
const v0 = await topSpeed();
await G(() => (window.__kf.game.match.participants[0].power.speed = 6));
const v1 = await topSpeed();
check('Speed Boost raises top speed by ~35%', v1 / v0 > 1.28 && v1 / v0 < 1.42, { base: +v0.toFixed(2), boosted: +v1.toFixed(2) });
await G(() => window.__t.lab());
// Magnet: a fruit 4.5 m away flies in only with the magnet.
const magnetRun = async (withMagnet) => {
  await G((w) => {
    const g = window.__kf.game;
    window.__t.place(0, 0.4, 20);
    g.match.participants[0].power.magnet = w ? 8 : 0;
    g.collectibles.debugArrange([{ kind: 'cherry', x: 4.9, z: 20 }]);
    window.__t.ev.length = 0;
  }, withMagnet);
  await gameWait(1.6);
  return G(() => (window.__kf.game.collectibles.isActive(0) ? 0 : 1));
};
const noMag = await magnetRun(false);
const mag = await magnetRun(true);
check('Fruit Magnet pulls in fruit 4.5 m away (control without magnet: not collected)', noMag === 0 && mag === 1, { without: noMag, with: mag });
// Double XP: the same cherry is worth twice as much.
const dbl = await G(
  () =>
    new Promise((resolve) => {
      const g = window.__kf.game;
      const m = g.match;
      window.__t.place(0, 0.4, 20);
      m.participants[0].power.double = 10;
      m.participants[0].power.magnet = 0;
      g.collectibles.debugArrange([{ kind: 'cherry', x: 0.4, z: 19.2 }]);
      window.__t.ev.length = 0;
      const cu = m.catchUp(m.participants[0]);
      const t0 = m.elapsed;
      const loop = () => {
        const e = window.__t.ev.find((x) => x.type === 'collect' && x.who === 0);
        if (e || m.elapsed - t0 > 2) resolve({ xp: e?.xp, expected: Math.round(5 * 2 * cu) });
        else requestAnimationFrame(loop);
      };
      loop();
    }),
);
check('Double XP doubles fruit XP (cherry 5 → 10)', dbl.xp === dbl.expected && dbl.expected === 10, dbl);
// Expiry, on game time, with an end event and the HUD slot removed.
await G(() => {
  const m = window.__kf.game.match;
  m.participants[0].power.double = 0;
  m.participants[0].power.speed = 1.0;
  window.__t.ev.length = 0;
});
await gameWait(1.3);
const exp = await G(() => ({ t: window.__kf.game.match.participants[0].power.speed, ev: window.__t.ev.filter((e) => e.type === 'powerupEnd' && e.who === 0).map((e) => e.kind), slots: document.querySelectorAll('.hud__powers .power-slot:not([hidden])').length }));
check('power-ups expire on time (event raised, HUD slot removed)', exp.t === 0 && exp.ev.includes('speed') && exp.slots === 0, exp);
// No stacking: a second pickup of the same kind refreshes (never exceeds the duration); max 2 kinds.
await G(() => window.__t.lab());
await pickup('speed');
await G(() => (window.__kf.game.match.participants[0].power.speed = 3));
const again = await pickup('speed');
check('same kind again refreshes the timer, never stacks above its duration', again.t > 5 && again.t <= 6, again);
await pickup('magnet');
const third = await G(async () => {
  const g = window.__kf.game;
  window.__t.place(0, 0.4, 20);
  g.powerups.debugArrange([{ kind: 'double', x: 0.4, y: g.controller.position.y, z: 20 }]);
  return true;
});
await gameWait(0.5);
const third2 = await G(() => ({ power: { ...window.__kf.game.match.participants[0].power }, stillThere: window.__kf.game.powerups.list().some((p) => p.kind === 'double' && Math.abs(p.z - 20) < 0.1) }));
check('at most two power-ups at once (a third kind is left for others)', third && third2.power.double === 0 && third2.stillThere, third2);

/* ------------------------------------------------------------------ */
section('Golden Crown (lab)');
await restartFromPause();
await G(() => window.__t.lab());
const c0 = await G(() => ({ s: window.__kf.game.match.crown.state, visible: window.__kf.game.crown.object.visible }));
check('no crown until somebody becomes King', c0.s === 'inactive', c0);
await G(() => window.__t.setStage(1, 5));
await until(() => window.__kf.game.match.crown.state === 'idle', null, 2000);
const c1 = await G(() => {
  const g = window.__kf.game;
  return {
    s: g.match.crown.state,
    ev: window.__t.ev.filter((e) => e.type === 'crownSpawn'),
    landsIn: +g.match.crownLandsIn.toFixed(1),
    objective: document.querySelector('.objective')?.textContent,
    toast: document.querySelector('.match-toast')?.textContent,
  };
});
check('first King spawns the crown (event, announcement, HUD countdown to landing)', c1.s === 'idle' && c1.ev.length === 1 && c1.ev[0].by === 1 && c1.landsIn > 13 && /land/i.test(c1.objective ?? ''), c1);
// Nobody can take it while it descends; non-Kings can never take it.
await G(() => {
  const T = window.__t;
  const g = window.__kf.game;
  T.setStage(0, 4);
  T.place(0, g.crown.home.x, g.crown.home.z + 1.9);
});
await gameWait(3.5);
check('the crown cannot be taken while it descends', (await G(() => window.__kf.game.match.crown.state)) === 'idle');
await G(() => window.__kf.game.debugLandCrown());
await gameWait(1.0);
check('a non-King standing on it cannot capture it', (await G(() => window.__kf.game.match.crown.state)) === 'idle');
await G(() => window.__t.setStage(0, 5));
await until(() => window.__kf.game.match.crown.state === 'held', null, 3000);
const c2 = await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  return { holder: m.crown.holder, speed: m.speedFactor(m.participants[0]), mode: document.querySelector('.objective')?.className, text: document.querySelector('.objective')?.textContent };
});
check('a King captures it by reaching the pedestal', c2.holder === 0, c2);
check('holder is slightly slowed (× 0.92) and the HUD shows the defence', Math.abs(c2.speed - 0.92) < 1e-6 && /defend/i.test(c2.mode + c2.text), c2);
// Stealing: transfer immunity first, then sustained contact, then the countdown restarts.
await G(() => {
  const T = window.__t;
  const g = window.__kf.game;
  const p = g.controller.position;
  T.place(1, p.x + 1.4, p.z);
});
await gameWait(2.0);
const st1 = await G(() => ({ holder: window.__kf.game.match.crown.holder, prog: window.__kf.game.match.participants[1].stealProgress, imm: window.__kf.game.match.crown.immunity }));
check('transfer immunity: no steal progress right after a capture', st1.holder === 0 && st1.prog === 0, st1);
await until(() => window.__kf.game.match.participants[1].stealProgress > 0.2, null, 6000);
const prog = await G(() => ({ meter: document.querySelector('.meter')?.className, prog: window.__kf.game.match.participants[1].stealProgress }));
check('steal progress is shown to the holder', /steal|danger/.test(prog.meter ?? ''), prog);
await until(() => window.__kf.game.match.crown.holder === 1, null, 3000);
const st2 = await G(() => ({ holder: window.__kf.game.match.crown.holder, defense: +window.__kf.game.match.crown.defense.toFixed(2), ev: window.__t.ev.filter((e) => e.type === 'crownSteal').map((e) => [e.from, e.to]) }));
check('sustained contact by another King steals it; defence restarts', st2.holder === 1 && st2.defense < 0.3 && st2.ev.some(([f, t]) => f === 0 && t === 1), st2);
// Shield interrupts stealing (the bot holds it now; give the bot a shield; player presses).
await G(() => (window.__kf.game.match.participants[1].power.shield = 7));
await gameWait(5.0, 2);
const sh2 = await G(() => ({ holder: window.__kf.game.match.crown.holder, prog: window.__kf.game.match.participants[0].stealProgress }));
check('Golden Shield on the holder interrupts stealing', sh2.holder === 1 && sh2.prog === 0, sh2);
await G(() => (window.__kf.game.match.participants[1].power.shield = 0));
await until(() => window.__kf.game.match.crown.holder === 0, null, 5000);
check('stolen back by the player after the immunity window', (await G(() => window.__kf.game.match.crown.holder)) === 0);
// Invalid holder → the crown returns safely to the platform.
await G(() => {
  const m = window.__kf.game.match;
  window.__t.place(1, 20, 30);
  m.participants[0].alive = false; // simulated: the holder vanished
  m.participants[0].respawnIn = 0.5;
});
await until(() => window.__kf.game.match.crown.state === 'idle', null, 3000);
const ret = await G(() => {
  const g = window.__kf.game;
  return { s: g.match.crown.state, d: +g.crown.position.distanceTo(g.crown.home).toFixed(2), ev: window.__t.ev.filter((e) => e.type === 'crownReturn').length };
});
check('invalid holder: the crown returns to the platform', ret.s === 'idle' && ret.ev >= 1, ret);
await until(() => window.__kf.game.match.participants[0].alive, null, 3000);
// Simultaneous capture: two Kings arrive on the same frame → exactly one holder.
await G(() => {
  const g = window.__kf.game;
  const T = window.__t;
  T.place(0, 15, 25);
  T.setStage(2, 5);
  window.__t.ev.length = 0;
  g.debugPlaceBot(1, g.crown.home.x + 1.8, g.crown.home.z + 0.4, 0, false);
  g.debugPlaceBot(2, g.crown.home.x - 1.8, g.crown.home.z + 0.4, 0, false);
});
await gameWait(0.5);
const simCap = await G(() => ({ caps: window.__t.ev.filter((e) => e.type === 'crownCapture').map((e) => e.who), holder: window.__kf.game.match.crown.holder }));
check('two Kings on the crown at once: exactly one capture', simCap.caps.length === 1 && [1, 2].includes(simCap.holder), simCap);

// Pause freezes the defence countdown.
await page.keyboard.press('Escape');
await sleep(200);
const pz0 = await G(() => window.__kf.game.match.crown.defense);
await sleep(1200);
const pz1 = await G(() => window.__kf.game.match.crown.defense);
check('pause freezes the crown defence countdown', pz0 === pz1 && (await state()) === 'paused', { pz0, pz1 });
await page.keyboard.press('Escape');
await sleep(200);

/* ------------------------------------------------------------------ */
section('AI crown victory → player defeat');
await G(() => window.__t.ev.splice(0));
await G(() => window.__t.shows = 0);
await gameWait(25, 8);
const aiWin = await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  const r = m.result;
  const mine = r?.standings.find((s) => s.isPlayer);
  return {
    flow: g.state,
    reason: r?.reason,
    winner: r?.winner,
    ends: window.__t.ev.filter((e) => e.type === 'end').length,
    shows: window.__t.shows,
    cls: document.querySelector('.results')?.className,
    heading: document.querySelector('.results__heading')?.textContent,
    winnerName: document.querySelector('.results__winner')?.textContent,
    winnerReal: m.participants[r?.winner]?.name,
    rankCard: document.querySelector('.results__card b')?.textContent,
    playerRank: mine?.rank,
    total: r?.standings.length,
  };
});
check('a bot that defends the crown for 20 s wins', aiWin.flow === 'results' && aiWin.reason === 'crown' && [1, 2].includes(aiWin.winner), aiWin);
check('the match ends exactly once (one end event, one results screen)', aiWin.ends === 1 && aiWin.shows === 1, aiWin);
check('defeat screen: friendly heading, real winner, the player’s real rank', /defeat/.test(aiWin.cls) && /try again/i.test(aiWin.heading) && aiWin.winnerName.includes(aiWin.winnerReal) && aiWin.rankCard === `#${aiWin.playerRank}`, aiWin);
const frozen0 = await G(() => ({ e: window.__kf.game.match.elapsed, b: window.__kf.game.match.participants[3].controller.position.toArray() }));
await page.keyboard.press('Escape');
await sleep(800);
const frozen1 = await G(() => ({ s: window.__kf.game.state, e: window.__kf.game.match.elapsed, ends: window.__t.ev.filter((e) => e.type === 'end').length }));
check('results freeze the match (no time passes, Escape does not pause, no second end)', frozen1.s === 'results' && frozen1.e === frozen0.e && frozen1.ends === 1, frozen1);

/* ------------------------------------------------------------------ */
section('Play Again → fresh match; player crown victory');
await page.click('.results__again');
check('Play Again starts a fresh match with a countdown', await waitState('countdown', 6000));
const fresh = await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  return {
    elapsed: m.elapsed,
    crown: m.crown.state,
    xp: m.active.map((p) => p.progression.xp).reduce((a, b) => a + b, 0),
    stages: m.active.map((p) => p.progression.stage).reduce((a, b) => a + b, 0),
    powers: m.active.map((p) => p.power.speed + p.power.shield + p.power.magnet + p.power.double).reduce((a, b) => a + b, 0),
    stats: m.active.map((p) => p.stats.collected + p.stats.absorbed + p.stats.crownTime).reduce((a, b) => a + b, 0),
    alive: m.active.every((p) => p.alive),
    results: document.querySelector('.results')?.hidden,
    model: g.player.active.design.id,
  };
});
check('replay resets every participant, the crown, power-ups and stats', fresh.elapsed === 0 && fresh.crown === 'inactive' && fresh.xp === 0 && fresh.stages === 0 && fresh.powers === 0 && fresh.stats === 0 && fresh.alive && fresh.results && fresh.model === 'cherry', fresh);
await waitState('playing', 6000);
await G(() => {
  window.__t.lab();
  window.__t.shows = 0;
  const g = window.__kf.game;
  window.__t.setStage(0, 5);
  window.__t.place(0, g.crown.home.x, g.crown.home.z + 1.9);
});
await until(() => window.__kf.game.match.crown.state === 'idle', null, 3000);
await G(() => window.__kf.game.debugLandCrown());
await until(() => window.__kf.game.match.crown.holder === 0, null, 3000);
// Countdown ticks: the HUD objective shows the remaining seconds.
await gameWait(12, 6);
const tick = await G(() => ({ time: document.querySelector('.objective__time')?.textContent, defense: window.__kf.game.match.crown.defense }));
check('HUD shows the defence time remaining', /\d/.test(tick.time ?? '') && tick.defense > 11, tick);
await gameWait(10, 6);
const win = await G(() => {
  const g = window.__kf.game;
  const r = g.match.result;
  return {
    flow: g.state,
    reason: r?.reason,
    winner: r?.winner,
    shows: window.__t.shows,
    cls: document.querySelector('.results')?.className,
    heading: document.querySelector('.results__heading')?.textContent,
    badge: document.querySelector('.results__badge')?.textContent,
    crownCard: [...document.querySelectorAll('.results__card')].map((c) => c.textContent),
  };
});
check('the player wins by defending the crown for 20 s', win.flow === 'results' && win.reason === 'crown' && win.winner === 0 && win.shows === 1, win);
check('victory screen distinguishes a crown defence', /victory/.test(win.cls) && /victory/i.test(win.heading) && /crown defended/i.test(win.badge), { heading: win.heading, badge: win.badge });

/* ------------------------------------------------------------------ */
section('Time limit and tie-breaks');
await page.click('.results__again');
await waitState('playing', 12000);
await G(() => {
  const m = window.__kf.game.match;
  window.__t.lab();
  window.__t.shows = 0;
  const [p0, b1, b2, b3] = [m.participants[0], m.participants[1], m.participants[2], m.participants[3]];
  p0.progression.xp = 100;
  for (const b of [b1, b2, b3]) b.progression.xp = 300;
  b2.stats.crownTime = 5;
  b3.stats.crownTime = 5;
  b2.stats.collected = 3;
  b3.stats.collected = 9;
  m.elapsed = 300 - 1.0;
});
await until(() => window.__kf.game.match.state === 'ended', null, 5000);
const to = await G(() => {
  const g = window.__kf.game;
  const r = g.match.result;
  return {
    reason: r?.reason,
    winner: r?.winner,
    order: r?.standings.slice(0, 3).map((s) => s.id),
    ranks: r?.standings.map((s) => s.rank).join(','),
    shows: window.__t.shows,
    heading: document.querySelector('.results__heading')?.textContent,
    badge: document.querySelector('.results__badge')?.textContent,
    rule: document.querySelector('.results__rule')?.textContent,
    timer: document.querySelector('.hud__timer')?.textContent,
  };
});
check('the match ends when the timer reaches 0:00', to.reason === 'timeout' && to.shows === 1, to);
check('time-out ranking: XP, then crown time, then fruit collected', to.winner === 3 && to.order.join(',') === '3,2,1', to.order);
check('time-out result is labelled and the ranking rule is shown', /time/i.test(to.heading) && /time-out/i.test(to.badge) && /XP/.test(to.rule), { heading: to.heading, badge: to.badge });
// Crown completes on the same frame as the time-out → one end, by crown.
await page.click('.results__again');
await waitState('playing', 12000);
await G(() => {
  const g = window.__kf.game;
  const m = g.match;
  window.__t.lab();
  window.__t.ev.length = 0;
  window.__t.setStage(1, 5);
});
await until(() => window.__kf.game.match.crown.state === 'idle', null, 3000);
await G(() => {
  const g = window.__kf.game;
  g.debugLandCrown();
  g.debugPlaceBot(1, g.crown.home.x, g.crown.home.z + 1.9, 0, false);
});
await until(() => window.__kf.game.match.crown.holder === 1, null, 3000);
await G(() => {
  const m = window.__kf.game.match;
  // Both cross their limit on the very next tick.
  m.crown.defense = 20 - 1e-4;
  m.elapsed = 300 - 1e-4;
});
await until(() => window.__kf.game.match.state === 'ended', null, 5000);
const both = await G(() => ({ reason: window.__kf.game.match.result.reason, ends: window.__t.ev.filter((e) => e.type === 'end').length }));
check('crown defence and time-out on the same frame: one end, crown wins', both.reason === 'crown' && both.ends === 1, both);

/* ------------------------------------------------------------------ */
section('Pause freezes every gameplay timer');
await page.click('.results__again');
await waitState('playing', 12000);
await G(() => {
  const T = window.__t;
  const m = window.__kf.game.match;
  T.lab();
  T.setStage(0, 2);
  T.place(0, 0.4, 18);
  T.setStage(1, 0);
  T.place(1, 0.4, 17.75);
  m.participants[0].power.speed = 4;
  T.setStage(2, 5); // crown spawns and starts descending
  m.participants[3].alive = false;
  m.participants[3].respawnIn = 2;
});
await sleep(250);
await page.keyboard.press('Escape');
await sleep(200);
const snapT = () =>
  G(() => {
    const m = window.__kf.game.match;
    return { e: m.elapsed, abs: m.participants[1].absorbProgress, pw: m.participants[0].power.speed, land: m.crownLandsIn, resp: m.participants[3].respawnIn, prot: m.participants[3].protectedFor };
  });
const pa = await snapT();
await sleep(1500);
const pb = await snapT();
check('pause freezes match time, absorption, power-up, crown-arrival and respawn timers', JSON.stringify(pa) === JSON.stringify(pb) && pa.abs > 0 && pa.land > 0, { pa, pb });
await page.keyboard.press('Escape');
await sleep(600);
const pc = await snapT();
check('resume continues exactly where it stopped', pc.e > pb.e && pc.pw < pb.pw, { before: pb.e, after: pc.e });

/* ------------------------------------------------------------------ */
section('Replay cycles: no leaks');
const snap = async () => {
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(200);
  return G(() => {
    const g = window.__kf.game;
    let objects = 0;
    const geos = new Set();
    g.scene.traverse((o) => {
      objects++;
      if (o.geometry) geos.add(o.geometry.uuid);
    });
    const r = g.gfx.renderer.info;
    return {
      flow: g.state,
      listeners: window.__listeners(),
      dom: document.getElementsByTagName('*').length,
      objects,
      sceneGeos: geos.size,
      rigPool: g.botVisuals.allRigRoots.length,
      textures: r.memory.textures,
      programs: r.programs.length,
      heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
    };
  });
};
let menuChecked = false;
const cycle = async () => {
  // playing → results (crown win by a bot) → Play Again → playing → pause → Main Menu → Play
  await G(() => window.__kf.game.match.debugEnd('timeout', 1));
  await waitState('results', 4000);
  await page.click('.results__again');
  await waitState('playing', 12000);
  await gameWait(3, 4);
  await G(() => window.__kf.game.match.debugEnd('crown', 0));
  await waitState('results', 4000);
  await page.click('.results__actions .kf-btn--cream');
  await waitState('menu', 6000);
  await sleep(400);
  if (!menuChecked) {
    menuChecked = true;
    const mm = await G(() => {
      const g = window.__kf.game;
      return { model: g.player.active.design.id, match: g.match.state, bots: g.match.participants.filter((p) => !p.isPlayer && p.alive).length, crown: g.crown.object.visible, results: document.querySelector('.results').hidden };
    });
    check('Main Menu: Cherry mascot back, no match, no bots, no crown, results closed', mm.model === 'cherry' && mm.match === 'idle' && mm.bots === 0 && !mm.crown && mm.results, mm);
  }
  await sleep(1200);
  snaps.push(await snap()); // measured on the menu: the same state every cycle
  await playFromMenu();
  await gameWait(2, 4);
};
const snaps = [];
for (let i = 0; i < 5; i++) await cycle();
const base = snaps[0];
const after = snaps[snaps.length - 1];
console.log('      menu snapshots ' + JSON.stringify(snaps.map((s) => [s.objects, s.sceneGeos, s.dom, s.listeners, s.heapMB])));
console.log(`      baseline ${JSON.stringify(base)}\n      after 4 cycles ${JSON.stringify(after)}`);
check('no growth in listeners, DOM, scene objects, geometries, rig pool, textures or programs', after.flow === 'menu' && after.rigPool === base.rigPool && after.listeners === base.listeners && after.dom === base.dom && after.objects === base.objects && after.sceneGeos === base.sceneGeos && after.textures === base.textures && after.programs === base.programs, { base, after });
check('JS heap stable across replay cycles (< 4 MB growth)', after.heapMB - base.heapMB < 4, { base: base.heapMB, after: after.heapMB });

check('no runtime errors or WebGL warnings (desktop)', errors.length === 0, errors.slice(0, 5));
await context.close();

/* ------------------------------------------------------------------ */
section('Mobile: touch controls and HUD layout during a match');
for (const vp of [
  { name: 'phone portrait', width: 390, height: 844 },
  { name: 'phone landscape', width: 844, height: 390 },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${BASE}?debug`);
  await p.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await p.tap('.menu__play');
  await p.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 12000 });
  // Bring up every HUD element: a King bot (crown objective), a power-up on the player.
  await p.evaluate(() => {
    const g = window.__kf.game;
    const m = g.match;
    const b = m.participants[1];
    b.progression.xp = 750;
    b.progression.stage = 5;
    m.applyStage(b);
    m.participants[0].power.speed = 6;
    m.participants[0].power.magnet = 8;
  });
  await p.waitForTimeout(900);
  const s = await ctx.newCDPSession(p);
  const tch = (type, pts) => s.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const a = await p.evaluate(() => window.__kf.game.controller.position.toArray());
  const jb = await (await p.$('.joystick')).boundingBox();
  const jx = jb.x + jb.width / 2;
  const jy = jb.y + jb.height / 2;
  await tch('touchStart', [[jx, jy]]);
  for (let i = 1; i <= 8; i++) {
    await tch('touchMove', [[jx, jy - i * 8]]);
    await p.waitForTimeout(16);
  }
  await p.waitForTimeout(700);
  await tch('touchEnd', []);
  const b = await p.evaluate(() => window.__kf.game.controller.position.toArray());
  check(`${vp.name}: joystick moves the player during a match`, Math.hypot(b[0] - a[0], b[2] - a[2]) > 1.5, { moved: +Math.hypot(b[0] - a[0], b[2] - a[2]).toFixed(2) });
  const layout = await p.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || el.closest('[hidden]')) return null;
      const b = el.getBoundingClientRect();
      return b.width && b.height ? { x: b.left, y: b.top, r: b.right, b: b.bottom } : null;
    };
    const hit = (A, B) => A && B && A.x < B.r && A.r > B.x && A.y < B.b && A.b > B.y;
    const top = ['.hud__timer', '.hud__rank', '.objective', '.hud__powers', '.kf-xp', '.hud__pause', '.hud__count'].map((sel) => [sel, r(sel)]);
    const controls = [['.joystick', r('.joystick')], ['.hop-button', r('.hop-button')]];
    const overlaps = [];
    for (const [a, A] of top) for (const [c, C] of controls) if (hit(A, C)) overlaps.push(`${a}×${c}`);
    const pairs = [['.objective', '.kf-xp'], ['.objective', '.hud__rank'], ['.hud__timer', '.kf-xp'], ['.hud__powers', '.objective']];
    for (const [a, c] of pairs) if (hit(r(a), r(c))) overlaps.push(`${a}×${c}`);
    const vis = Object.fromEntries(['.hud__timer', '.hud__rank', '.objective', '.hud__powers', '.hud__board'].map((sel) => [sel, !!r(sel)]));
    const offscreen = top.filter(([, A]) => A && (A.x < -1 || A.y < -1 || A.r > innerWidth + 1 || A.b > innerHeight + 1)).map(([s]) => s);
    return { overlaps, vis, offscreen };
  });
  check(`${vp.name}: timer, rank, crown objective and power-ups visible`, layout.vis['.hud__timer'] && layout.vis['.hud__rank'] && layout.vis['.objective'] && layout.vis['.hud__powers'], layout.vis);
  check(`${vp.name}: HUD never overlaps the joystick or Hop, nor itself, and stays on screen`, layout.overlaps.length === 0 && layout.offscreen.length === 0, layout);
  check(`${vp.name}: compact layout hides the full leaderboard`, !layout.vis['.hud__board'], layout.vis);
  check(`${vp.name}: no runtime errors`, errs.length === 0, errs.slice(0, 3));
  await ctx.close();
}

await browser.close();
console.log(`\n${total - failed}/${total} match checks passed`);
process.exit(failed ? 1 : 0);
