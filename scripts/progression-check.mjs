#!/usr/bin/env node
/**
 * Phase 5 checks in a real browser: saves (LocalStorage persistence, corrupted and tampered
 * data, v1 migration, storage unavailable), coins (finished vs abandoned matches, exactly once),
 * the shop (two-tap buying, insufficient coins, trophy-locked items, equip / take off, try-on
 * reverts), achievements and the cosmetics they unlock, personal bests, fairness (cosmetics never
 * change gameplay values), the wardrobe and trophies UI on desktop and phones, and leak cycles.
 *
 *   npm run dev   # in another terminal
 *   node scripts/progression-check.mjs [url]
 */
import { chromium } from 'playwright-core';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};
const section = (t) => console.log(`\n-- ${t}`);

const LISTENERS = () => {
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
};

/** A fresh browser context (empty storage unless `init` seeds it). */
async function session({ viewport = { width: 1280, height: 760 }, mobile = false, init, query = '' } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  await context.addInitScript(LISTENERS);
  if (init) await context.addInitScript(init.fn, init.arg);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || (m.type() === 'warning' && /GL_|WebGL/.test(m.text()))) && errors.push(m.text()));
  await page.goto(`${BASE}?debug&quality=medium${query}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  return { context, page, errors };
}
const P = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__kf.game.profile.get())));
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('kingfruit.profile.v2') ?? 'null'));
const waitState = (page, s, t = 12000) => page.waitForFunction((s) => window.__kf.game.state === s, s, { timeout: t }).then(() => true, () => false);
const visible = (page, sel) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0.05;
  }, sel);

/** Finish a match quickly: GO, optional real play, then a forced end with the given result. */
async function finishMatch(page, { play = 0, reason = 'timeout', winnerIsPlayer = false } = {}) {
  await page.click('.menu__play');
  if (!(await waitState(page, 'playing', 15000))) throw new Error('match did not start');
  if (play > 0) {
    await page.evaluate((seed) => {
      const g = window.__kf.game;
      g.debugAutopilot = new window.__kf.BotBrain(g.match.participants[0], seed, 0);
      g.debugTimeScale = 6;
    }, 7);
    await page.waitForFunction((n) => window.__kf.game.match.participants[0].stats.collected >= n, play, { timeout: 120000 }).catch(() => {});
    await page.evaluate(() => {
      window.__kf.game.debugAutopilot = null;
      window.__kf.game.debugTimeScale = 1;
    });
  }
  await page.evaluate(
    ({ reason, winnerIsPlayer }) => {
      const m = window.__kf.game.match;
      // Rank decides a time-out win: give the player (or not) the most XP.
      if (winnerIsPlayer) m.participants[0].progression.xp = 10000;
      m.debugEnd(reason, winnerIsPlayer ? 0 : m.standings().find((s) => !s.isPlayer).id);
    },
    { reason, winnerIsPlayer },
  );
  await waitState(page, 'results', 6000);
  await sleep(300);
}

/* ================================================================== */
section('Fresh profile and saves');
{
  const { context, page, errors } = await session();
  const p = await P(page);
  check('fresh profile: 0 coins, only Classic owned, default loadout, no achievements', p.coins === 0 && p.owned.join() === 'skin-classic' && p.equipped.skin === 'skin-classic' && !p.equipped.head && Object.keys(p.achievements).length === 0, p);
  check('menu shows the real coin balance and no badges', (await page.textContent('.menu .kf-coins__value')) === '0' && !(await visible(page, '.menu-feature__badge')));
  const unpatched = await page.evaluate(() => !window.__kf.game.player.active.design.skin.material.customProgramCacheKey().includes('skin'));
  check('Classic skin leaves the cherry material untouched (Phase 1–4 look preserved)', unpatched);
  check('no runtime errors (fresh)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}
{
  const { context, page, errors } = await session({ init: { fn: () => localStorage.setItem('kingfruit.profile.v2', '{not json!!'), arg: null } });
  const p = await P(page);
  check('corrupted save JSON: game loads with a default profile', p.coins === 0 && p.owned.length === 1 && errors.length === 0, { coins: p.coins, errors: errors.slice(0, 2) });
  await context.close();
}
{
  const tampered = {
    version: 2,
    coins: -50,
    owned: ['skin-mint', 'does-not-exist', 42, 'head-pirate-hat', 'head-pirate-hat'],
    equipped: { skin: 'skin-golden', head: 'head-pirate-hat', face: 'face-monocle', outfit: 'nope' },
    achievements: { 'first-fruit': 1700000000000, bogus: 5 },
    stats: { fruit: 'lots', matches: 3.7, crownTime: -4 },
    bests: { xp: 300, rank: 0 },
    unseen: { items: ['skin-mint', 'skin-golden'], achievements: ['first-fruit', 'bogus'] },
  };
  const { context, page } = await session({ init: { fn: (t) => localStorage.setItem('kingfruit.profile.v2', JSON.stringify(t)), arg: tampered } });
  const p = await P(page);
  const ok =
    p.coins === 0 &&
    p.owned.join() === 'skin-classic,skin-mint,head-pirate-hat' &&
    p.equipped.skin === 'skin-classic' && // golden not owned → default
    p.equipped.head === 'head-pirate-hat' &&
    p.equipped.face === null &&
    p.equipped.outfit === null &&
    Object.keys(p.achievements).join() === 'first-fruit' &&
    p.stats.fruit === 0 &&
    p.stats.matches === 3 &&
    p.stats.crownTime === 0 &&
    p.bests.xp === 300 &&
    p.bests.rank === undefined &&
    p.unseen.items.join() === 'skin-mint' &&
    p.unseen.achievements.join() === 'first-fruit';
  check('tampered save: invalid values clamped or dropped, equipped items must be owned', ok, p);
  const wears = await page.evaluate(() => window.__kf.game.debugLoadout.head);
  check('the avatar wears the saved loadout on load', wears === 'head-pirate-hat', wears);
  await context.close();
}
{
  const { context, page } = await session({ init: { fn: () => localStorage.getItem('kingfruit.profile.v2') || localStorage.setItem('kingfruit.profile.v1', JSON.stringify({ coins: 77 })), arg: null } });
  const p = await P(page);
  const s = await stored(page);
  check('Phase 2 save (v1, coins only) is migrated', p.coins === 77 && s?.version === 2 && s?.coins === 77, { coins: p.coins, stored: s?.coins });
  await context.close();
}

/* ================================================================== */
section('Coins: finished matches pay once, abandoned matches pay nothing');
const main = await session();
const page = main.page;
{
  // Abandon via Restart and via Main Menu.
  await page.click('.menu__play');
  await waitState(page, 'playing', 15000);
  await page.keyboard.press('Escape');
  await sleep(250);
  await page.click('.pause .kf-btn--gold');
  await waitState(page, 'playing', 15000);
  await page.keyboard.press('Escape');
  await sleep(250);
  await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
  await waitState(page, 'menu', 8000);
  await sleep(900); // the veil finishes fading before the menu accepts Play again
  const p = await P(page);
  check('abandoning (Restart, Main Menu) earns nothing and records no match', p.coins === 0 && p.stats.matches === 0, { coins: p.coins, matches: p.stats.matches });

  // A real (short) match with collection, then a time-out end.
  await finishMatch(page, { play: 4 });
  const r = await page.evaluate(() => {
    const g = window.__kf.game;
    const me = g.match.participants[0];
    return { fruit: me.stats.collected, absorbs: me.stats.absorbed, lines: [...document.querySelectorAll('.results__lines li')].map((li) => [li.querySelector('span').textContent, Number(li.querySelector('b').textContent.slice(1))]) };
  });
  const p1 = await P(page);
  const sum = r.lines.reduce((a, [, c]) => a + c, 0);
  check('finished match: coins = breakdown total (incl. achievement rewards)', p1.coins === sum && sum > 0, { coins: p1.coins, lines: r.lines });
  check('breakdown matches the rules (finish +10, 1 coin per 3 fruit)', r.lines.some(([l, c]) => l === 'Match finished' && c === 10) && (Math.floor(r.fruit / 3) === 0 || r.lines.some(([l, c]) => l.startsWith(`${r.fruit} fruit`) && c === Math.floor(r.fruit / 3))), r);
  check('lifetime stats recorded once (1 match, fruit counted)', p1.stats.matches === 1 && p1.stats.fruit === r.fruit, p1.stats);
  check('First Bite unlocked by real collection, reward paid once', 'first-fruit' in p1.achievements && r.lines.some(([l]) => /achievement/i.test(l)), Object.keys(p1.achievements));
  await page.waitForFunction(() => /\+\d+/.test(document.querySelector('.results__coin-value').textContent) && Number(document.querySelector('.results__coin-value').textContent.slice(1)) > 0, null, { timeout: 6000 });
  await sleep(2500);
  const shown = await page.evaluate(() => Number(document.querySelector('.results__coin-value').textContent.slice(1)));
  check('results count the coins up to the real total', shown === sum, { shown, sum });
  // Staying on results longer must not pay again.
  await sleep(1200);
  const p2 = await P(page);
  check('results never pay twice', p2.coins === p1.coins && p2.stats.matches === 1);
  // Play Again → second finished match adds exactly one more.
  await page.click('.results__again');
  await waitState(page, 'playing', 15000);
  await page.evaluate(() => window.__kf.game.match.debugEnd('timeout', window.__kf.game.match.standings().find((s) => !s.isPlayer).id));
  await waitState(page, 'results', 6000);
  const p3 = await P(page);
  check('Play Again: the next finished match is recorded once more', p3.stats.matches === 2 && p3.coins > p2.coins, { matches: p3.stats.matches, coins: [p2.coins, p3.coins] });
  const persisted = await stored(page);
  check('progress is saved to LocalStorage immediately', persisted.coins === p3.coins && persisted.stats.matches === 2);
  await page.click('.results__actions .kf-btn--cream');
  await waitState(page, 'menu', 8000);
  // Phase 6: the menu counts newly earned coins up.
  const counted = await page.waitForFunction((c) => document.querySelector('.menu .kf-coins__value').textContent.replace(/,/g, '') === String(c), p3.coins, { timeout: 5000 }).then(() => true, () => false);
  check('menu coin counter counts up to the balance', counted);
}

/* ================================================================== */
section('Personal bests and achievement unlocks (committed match records)');
{
  const base = await P(page);
  const rec = { rank: 4, participants: 11, won: false, reason: 'timeout', xp: 40, fruit: 2, golden: 0, absorbs: 0, timesAbsorbed: 1, evolutions: 0, kingAt: -1, captures: 0, steals: 0, crownTime: 0, powerups: 0, powerupKinds: 0, duration: 300 };
  const low = await page.evaluate((rec) => window.__kf.game.profile.commitMatch({ ...rec, xp: 1 }), rec);
  const p1 = await P(page);
  check('a worse match keeps the bests', p1.bests.xp === base.bests.xp && !low.newBests.includes('xp'), { before: base.bests.xp, after: p1.bests.xp });
  const high = await page.evaluate((rec) => window.__kf.game.profile.commitMatch({ ...rec, xp: 5000, fruit: 90, rank: 1, kingAt: 120.4 }), rec);
  const p2 = await P(page);
  // Rank 1 may already be the best from the real matches above, so it is checked by value only.
  check('a better match sets new bests (XP, fruit, fastest King; rank 1 kept)', p2.bests.xp === 5000 && p2.bests.fruit === 90 && p2.bests.rank === 1 && p2.bests.kingTime === 120.4 && ['xp', 'fruit', 'kingTime'].every((k) => high.newBests.includes(k)), { bests: p2.bests, newBests: high.newBests });
  const crown = await page.evaluate((rec) => window.__kf.game.profile.commitMatch({ ...rec, rank: 1, won: true, reason: 'crown', kingAt: 100, captures: 1, crownTime: 20, powerupKinds: 4, timesAbsorbed: 0 }), rec);
  const p3 = await P(page);
  check('crown victory unlocks Crown Defender, Crown Grabber, Untouchable, Power Player and pays their rewards', ['crown-win', 'crown-capture', 'untouchable', 'power-all', 'king'].every((id) => id in p3.achievements) && crown.achievementCoins > 0, crown.achievements);
  check('achievement cosmetics are granted (Solid Gold, Golden Laurel, Golden Wings)', ['skin-golden', 'head-laurel', 'outfit-golden-wings'].every((id) => p3.owned.includes(id)), p3.owned);
  const again = await page.evaluate((rec) => window.__kf.game.profile.commitMatch({ ...rec, rank: 1, won: true, reason: 'crown', kingAt: 100, captures: 1 }), rec);
  check('achievements never pay twice', !again.achievements.includes('crown-win') && !again.achievements.includes('king'), again.achievements);
}

/* ================================================================== */
section('Shop and wardrobe');
{
  await page.evaluate(() => window.__kf.game.profile.debugReplace({ coins: 130, owned: ['skin-mint'] }));
  await page.click('.menu-feature--wardrobe');
  await waitState(page, 'wardrobe', 4000);
  await sleep(500);
  check('wardrobe opens over the live 3D fruit (one scene, flow = wardrobe)', (await visible(page, '.wardrobe__panel')) && (await visible(page, '.wardrobe__stage')));
  // Too expensive: Royal Crown (400).
  await page.click('.wardrobe__tab[data-tab="head"]');
  await page.click('.wcard[data-id="head-royal-crown"]');
  await sleep(250);
  const need = await page.textContent('.wardrobe__detail-actions');
  const tryOn = await page.evaluate(() => window.__kf.game.debugLoadout.head);
  check('selecting an item tries it on immediately (even before buying)', tryOn === 'head-royal-crown', tryOn);
  check('not enough coins: "Need N more", no Buy button', /Need 270 more/.test(need) && !(await page.$('.wardrobe__buy')), need);
  check('the profile refuses an unaffordable purchase', (await page.evaluate(() => window.__kf.game.profile.buy('head-royal-crown'))) === false && (await P(page)).coins === 130);
  // Trophy-locked: Golden Laurel.
  await page.click('.wcard[data-id="head-laurel"]');
  await sleep(200);
  const lockedText = await page.textContent('.wardrobe__detail-actions');
  check('trophy items show their achievement and cannot be bought', /Unlock: Long Live the King/.test(lockedText) && (await page.evaluate(() => window.__kf.game.profile.buy('head-laurel'))) === false, lockedText);
  // Affordable: Ninja Headband (180)? no: 130 coins → Little Gold Crown (150) no → buy Eye Patch (120).
  await page.click('.wardrobe__tab[data-tab="face"]');
  await page.click('.wcard[data-id="face-eye-patch"]');
  await sleep(200);
  await page.click('.wardrobe__buy');
  await sleep(200);
  const afterFirstTap = await P(page);
  check('buying needs a confirmation tap (first tap spends nothing)', afterFirstTap.coins === 130 && !afterFirstTap.owned.includes('face-eye-patch') && !!(await page.$('.wardrobe__buy.is-confirm')));
  await page.click('.wardrobe__buy.is-confirm');
  await sleep(400);
  const bought = await P(page);
  const anim = await page.evaluate(() => document.querySelector('.wcard[data-id="face-eye-patch"]').classList.contains('is-unlocking'));
  check('confirming spends exactly the price, grants and equips the item', bought.coins === 10 && bought.owned.includes('face-eye-patch') && bought.equipped.face === 'face-eye-patch', { coins: bought.coins, face: bought.equipped.face });
  check('unlock celebration plays on the card', anim);
  check('cannot buy the same item twice', (await page.evaluate(() => window.__kf.game.profile.buy('face-eye-patch'))) === false && (await P(page)).coins === 10);
  // Take off, equip again.
  await page.click('.wardrobe__takeoff');
  await sleep(200);
  check('Take off clears the slot', (await P(page)).equipped.face === null && (await page.evaluate(() => window.__kf.game.debugLoadout.face)) === null);
  await page.click('.wardrobe__equip');
  await sleep(200);
  check('Equip puts it back', (await P(page)).equipped.face === 'face-eye-patch');
  check('the skin slot can never be emptied', (await page.evaluate(() => window.__kf.game.profile.equip('skin', null))) === false);
  // Try-on reverts when leaving.
  await page.click('.wardrobe__tab[data-tab="outfit"]');
  await page.click('.wcard[data-id="outfit-parrot"]');
  await sleep(200);
  const trying = await page.evaluate(() => window.__kf.game.debugLoadout.outfit);
  // Preview the King, spin the fruit.
  await page.click('.wardrobe__fruit:nth-child(6)');
  await sleep(500);
  const king = await page.evaluate(() => window.__kf.game.player.stage);
  const h0 = await page.evaluate(() => window.__kf.game.controller.heading);
  const box = await (await page.$('.wardrobe__stage')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * 0.3 + i * 18, box.y + box.height * 0.5);
  await page.mouse.up();
  const h1 = await page.evaluate(() => window.__kf.game.controller.heading);
  check('the preview can be any evolution stage (King shown)', king === 5, king);
  check('dragging spins the preview', Math.abs(h1 - h0) > 1, { h0, h1 });
  await page.keyboard.press('Escape');
  await waitState(page, 'menu', 4000);
  await sleep(500);
  const after = await page.evaluate(() => ({ l: window.__kf.game.debugLoadout, stage: window.__kf.game.player.stage }));
  check('leaving the wardrobe reverts try-ons to the saved loadout and the Cherry', trying === 'outfit-parrot' && after.l.outfit === null && after.l.face === 'face-eye-patch' && after.stage === 0, after);
}

/* ================================================================== */
section('Wardrobe achievements and sets');
{
  await page.evaluate(() => window.__kf.game.profile.debugReplace({ coins: 1000, owned: ['skin-mint', 'face-eye-patch', 'head-pirate-hat'] }));
  await page.click('.menu-feature--wardrobe');
  await waitState(page, 'wardrobe', 4000);
  await page.click('.wardrobe__tab[data-tab="outfit"]');
  await page.click('.wcard[data-id="outfit-parrot"]');
  await page.click('.wardrobe__buy');
  await page.click('.wardrobe__buy.is-confirm');
  await sleep(300);
  const p = await P(page);
  check('owning 4 cosmetics + Classic does not yet unlock Fashionista', !('fashion' in p.achievements), p.owned.length);
  await page.click('.wardrobe__tab[data-tab="skin"]');
  await page.click('.wcard[data-id="skin-sunset"]');
  await page.click('.wardrobe__buy');
  await page.click('.wardrobe__buy.is-confirm');
  await sleep(300);
  const p2 = await P(page);
  check('the 5th cosmetic unlocks Fashionista (+40 once)', 'fashion' in p2.achievements && p2.coins === 1000 - 280 - 100 + 40, { coins: p2.coins });
  await page.click('.wardrobe__tab[data-tab="sets"]');
  await page.click('.wcard[data-id="set:pirate"]');
  await sleep(200);
  const wearBtn = await page.$('.wardrobe__detail-actions .kf-btn--green:not(.is-static)');
  if (wearBtn) await wearBtn.click();
  await sleep(300);
  const p3 = await P(page);
  check('wearing a complete set unlocks Dressed to Impress', 'full-set' in p3.achievements && p3.equipped.head === 'head-pirate-hat' && p3.equipped.face === 'face-eye-patch' && p3.equipped.outfit === 'outfit-parrot', p3.equipped);
  const toast = await page.evaluate(() => document.querySelector('.wardrobe__toast').textContent);
  check('wardrobe shows an achievement toast', /Achievement/.test(toast), toast);
  await page.keyboard.press('Escape');
  await waitState(page, 'menu', 4000);
  await sleep(400);
  check('menu badges count unseen unlocks', await visible(page, '.menu-feature--trophies .menu-feature__badge'));
  await page.click('.menu-feature--trophies');
  await sleep(500);
  const tro = await page.evaluate(() => ({ done: document.querySelectorAll('.tcard.is-done').length, total: document.querySelectorAll('.tcard').length, summary: document.querySelector('.trophies__summary').textContent }));
  const unlockedCount = Object.keys((await P(page)).achievements).length;
  check('Trophies lists every achievement with real unlock state', tro.total === 18 && tro.done === unlockedCount, { ...tro, unlockedCount });
  await page.click('.trophies__tab[data-tab="records"]');
  await sleep(200);
  const rec = await page.evaluate(() => ({ bests: document.querySelectorAll('.tbest').length, rows: document.querySelectorAll('.trophies__stats dt').length }));
  check('Records show personal bests and lifetime stats', rec.bests === 7 && rec.rows === 17, rec);
  await page.keyboard.press('Escape');
  await sleep(400);
  check('opening Trophies clears its badge', !(await visible(page, '.menu-feature--trophies .menu-feature__badge')));
}

/* ================================================================== */
section('Fairness: cosmetics never change gameplay');
{
  const measure = (stage) =>
    page.evaluate((stage) => {
      const g = window.__kf.game;
      g.debugSetStage(stage);
      const c = g.controller;
      return JSON.stringify({ r: c.radius, t: c.tuning, scale: g.player.active.root.scale.x.toFixed(3) });
    }, stage);
  await page.evaluate(() => window.__kf.game.player.setLoadout({ skin: 'skin-classic', head: null, face: null, outfit: null }));
  const plain0 = await measure(0);
  const plain5 = await measure(5);
  await page.evaluate(() => window.__kf.game.player.setLoadout({ skin: 'skin-golden', head: 'head-pirate-hat', face: 'face-monocle', outfit: 'outfit-golden-wings' }));
  const dressed0 = await measure(0);
  const dressed5 = await measure(5);
  check('collision radius, speed, acceleration, jump and scale identical with cosmetics (Cherry and King)', plain0 === dressed0 && plain5 === dressed5, { plain0, dressed0 });
  const colliders = await page.evaluate(() => window.__kf.game.world.collisions.all.length);
  await page.evaluate(() => window.__kf.game.player.setLoadout({ skin: 'skin-classic', head: null, face: null, outfit: null }));
  const colliders2 = await page.evaluate(() => window.__kf.game.world.collisions.all.length);
  check('cosmetics add no colliders to the world', colliders === colliders2 && colliders > 50, { colliders, colliders2 });
  await page.evaluate(() => window.__kf.game.debugSetStage(0));
  await page.evaluate(() => window.__kf.game.player.setLoadout(window.__kf.game.profile.get().equipped));
}

/* ================================================================== */
section('Leak cycles (wardrobe, trophies, buying, equipping)');
{
  const snap = () =>
    page.evaluate(() => {
      const g = window.__kf.game;
      let objects = 0;
      g.scene.traverse(() => objects++);
      const r = g.gfx.renderer.info;
      return { listeners: window.__listeners(), dom: document.getElementsByTagName('*').length, objects, textures: r.memory.textures, programs: r.programs.length };
    });
  const cycle = async () => {
    await page.click('.menu-feature--wardrobe');
    await waitState(page, 'wardrobe', 4000);
    for (const t of ['skin', 'head', 'face', 'outfit', 'sets', 'skin']) {
      await page.click(`.wardrobe__tab[data-tab="${t}"]`);
      const first = await page.$('.wcard:nth-child(3)');
      await first?.click();
    }
    await page.click('.wardrobe__fruit:nth-child(4)');
    await sleep(200);
    await page.keyboard.press('Escape');
    await waitState(page, 'menu', 4000);
    await page.click('.menu-feature--trophies');
    await sleep(250);
    await page.keyboard.press('Escape');
    await sleep(450);
  };
  await cycle();
  const a = await snap();
  for (let i = 0; i < 4; i++) await cycle();
  const b = await snap();
  console.log(`      baseline ${JSON.stringify(a)}\n      after 4 cycles ${JSON.stringify(b)}`);
  check('no growth in listeners, DOM, scene objects, textures or programs', JSON.stringify(a) === JSON.stringify(b), { a, b });
}
check('no runtime errors or WebGL warnings (desktop session)', main.errors.length === 0, main.errors.slice(0, 4));
await main.context.close();

/* ================================================================== */
section('Persistence across a reload');
{
  const { context, page: pg, errors } = await session();
  await pg.evaluate(() => window.__kf.game.profile.debugReplace({ coins: 500 }));
  await pg.click('.menu-feature--wardrobe');
  await waitState(pg, 'wardrobe', 4000);
  await pg.click('.wardrobe__tab[data-tab="head"]');
  await pg.click('.wcard[data-id="head-ninja-band"]');
  await pg.click('.wardrobe__buy');
  await pg.click('.wardrobe__buy.is-confirm');
  await sleep(300);
  await pg.keyboard.press('Escape');
  await waitState(pg, 'menu', 4000);
  await pg.reload();
  await pg.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  const p = await P(pg);
  const wear = await pg.evaluate(() => window.__kf.game.debugLoadout.head);
  const meshes = await pg.evaluate(() => window.__kf.game.player.active.mount.children.length);
  check('after a reload: coins, owned and equipped items persist, and the fruit wears them', p.coins === 320 && p.owned.includes('head-ninja-band') && p.equipped.head === 'head-ninja-band' && wear === 'head-ninja-band' && meshes === 1, { coins: p.coins, wear, meshes });
  check('no runtime errors (reload session)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}
{
  // LocalStorage unavailable (e.g. private mode): the game keeps working in memory.
  const { context, page: pg, errors } = await session({
    init: {
      fn: () => {
        Storage.prototype.setItem = () => {
          throw new Error('QuotaExceededError');
        };
      },
      arg: null,
    },
  });
  const ok = await pg.evaluate(() => {
    const pr = window.__kf.game.profile;
    pr.debugReplace({ coins: 200 });
    const bought = pr.buy('face-eye-patch');
    return { bought, coins: pr.get().coins, saved: pr.saved };
  });
  check('storage unavailable: no crash, purchases work for the session, save flagged as failed', ok.bought && ok.coins === 80 && ok.saved === false && errors.length === 0, { ok, errors: errors.slice(0, 2) });
  await context.close();
}

/* ================================================================== */
section('Responsive wardrobe and trophies (phones, emulated)');
for (const vp of [
  { name: 'phone portrait', width: 390, height: 844 },
  { name: 'phone landscape', width: 844, height: 390 },
  { name: 'tablet', width: 1024, height: 768 },
]) {
  const { context, page: pg, errors } = await session({ viewport: { width: vp.width, height: vp.height }, mobile: vp.name.startsWith('phone') });
  await pg.evaluate(() => window.__kf.game.profile.debugReplace({ coins: 300 }));
  if (vp.name.startsWith('phone')) await pg.tap('.menu-feature--wardrobe');
  else await pg.click('.menu-feature--wardrobe');
  await waitState(pg, 'wardrobe', 4000);
  await sleep(700);
  const layout = await pg.evaluate(() => {
    const R = (sel) => {
      const el = document.querySelector(sel);
      const b = el?.getBoundingClientRect();
      return b && b.width ? { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } : null;
    };
    const inside = (a) => a && a.x >= -1 && a.y >= -1 && a.r <= innerWidth + 1 && a.b <= innerHeight + 1;
    const hit = (a, b) => a && b && a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y;
    const panel = R('.wardrobe__panel');
    const stage = R('.wardrobe__stage');
    const fruits = R('.wardrobe__fruits');
    const back = R('.wardrobe__back');
    const coins = R('.wardrobe .kf-coins');
    const cards = [...document.querySelectorAll('.wcard')].map((c) => c.getBoundingClientRect());
    const tabs = [...document.querySelectorAll('.wardrobe__tab')].map((c) => c.getBoundingClientRect());
    return {
      onScreen: [panel, fruits, back, coins].every(inside),
      overlaps: [hit(panel, fruits) && 'panel×fruits', hit(back, coins) && 'back×coins', hit(panel, back) && 'panel×back', hit(panel, coins) && 'panel×coins'].filter(Boolean),
      stageArea: stage ? Math.round(stage.w * stage.h) : 0,
      minCard: Math.min(...cards.map((c) => Math.min(c.width, c.height))),
      minTab: Math.min(...tabs.map((c) => Math.min(c.width, c.height))),
    };
  });
  check(`${vp.name}: wardrobe panel, fruit picker, back and coins on screen without overlaps`, layout.onScreen && layout.overlaps.length === 0 && layout.stageArea > 40000, layout);
  check(`${vp.name}: cards and tabs are comfortably tappable (≥ 40 px)`, layout.minCard >= 40 && layout.minTab >= 36, layout);
  await pg.click('.wardrobe__tab[data-tab="head"]');
  await pg.click('.wcard[data-id="head-little-crown"]');
  await sleep(150);
  check(`${vp.name}: Buy button visible for an affordable item`, await visible(pg, '.wardrobe__buy'));
  await pg.click('.wardrobe__back');
  await waitState(pg, 'menu', 4000);
  await sleep(500);
  await pg.click('.menu-feature--trophies');
  await sleep(600);
  const tro = await pg.evaluate(() => {
    const p = document.querySelector('.trophies .kf-panel').getBoundingClientRect();
    return { inside: p.left >= -1 && p.top >= -1 && p.right <= innerWidth + 1 && p.bottom <= innerHeight + 1, w: Math.round(p.width) };
  });
  check(`${vp.name}: trophies panel fits the screen`, tro.inside, tro);
  check(`${vp.name}: no runtime errors`, errors.length === 0, errors.slice(0, 3));
  await context.close();
}

await browser.close();
console.log(`\n${total - failed}/${total} progression checks passed`);
process.exit(failed ? 1 : 0);
