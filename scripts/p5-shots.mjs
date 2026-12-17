#!/usr/bin/env node
/**
 * Phase 5 screenshots -> screenshots/phase-5/: wardrobe & shop (every tab, try-on, purchase
 * celebration, the four sets on different fruits, a trophy-locked item), trophies, results with
 * rewards after a real match, cosmetics in gameplay, phone layouts, and a catalogue sheet of
 * every cosmetic on several fruits. The `?debug` hook only seeds the profile and frames shots.
 *
 *   npm run dev            # in another terminal
 *   npm run shots:p5 [-- url]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const OUT = resolve('screenshots/phase-5');
mkdirSync(resolve(OUT, 'catalog'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

// A plausible mid-way profile (every unlocked achievement matches the stats; nothing invented
// beyond what these numbers would have earned).
const SHOWCASE = {
  coins: 640,
  owned: ['skin-mint', 'skin-midnight', 'head-pirate-hat', 'face-eye-patch', 'outfit-parrot', 'head-ninja-band', 'outfit-ninja-sash', 'head-laurel'],
  equipped: { skin: 'skin-classic', head: 'head-pirate-hat', face: null, outfit: null },
  achievements: {
    'first-fruit': Date.now() - 5e8,
    'fruit-100': Date.now() - 2e8,
    evolve: Date.now() - 4.9e8,
    king: Date.now() - 3e8,
    'crown-capture': Date.now() - 2.5e8,
    'crown-steal': Date.now() - 1.5e8,
    'absorb-1': Date.now() - 4e8,
    fashion: Date.now() - 1e8,
  },
  stats: { matches: 7, wins: 0, crownWins: 0, timeoutWins: 0, podiums: 3, fruit: 186, golden: 3, absorbs: 9, timesAbsorbed: 4, evolutions: 31, kings: 3, captures: 2, steals: 1, crownTime: 27.5, powerups: 14, coinsEarned: 812, playTime: 1610 },
  bests: { xp: 912, fruit: 41, absorbs: 3, crownTime: 14.2, coins: 96, rank: 2, kingTime: 131.6 },
  unseen: { items: ['head-laurel'], achievements: ['crown-steal'] },
};

async function open(viewport, mobile, q = 'high') {
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(`${BASE}?debug&quality=${q}&seed=11`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 90000 });
  await page.evaluate((p) => window.__kf.game.profile.debugReplace(p), SHOWCASE);
  await page.evaluate(() => window.__kf.game.player.setLoadout(window.__kf.game.profile.get().equipped));
  return { context, page, logs };
}
const shot = async (page, name) => {
  await page.screenshot({ path: resolve(OUT, `${name}.png`) });
  console.log('  ' + name);
};
const finish = (name, logs) => {
  writeFileSync(resolve(OUT, `${name}-console.log`), logs.join('\n') || '(no warnings or errors)');
  console.log(`  console: ${logs.length ? `${logs.length} entries` : 'clean'}`);
};
const tap = (page, sel, mobile) => (mobile ? page.tap(sel) : page.click(sel));
const wardrobe = async (page, mobile) => {
  await tap(page, '.menu-feature--wardrobe', mobile);
  await page.waitForFunction(() => window.__kf.game.state === 'wardrobe');
  await sleep(1300);
};
const tab = (page, t, mobile) => tap(page, `.wardrobe__tab[data-tab="${t}"]`, mobile);
const card = (page, id, mobile) => tap(page, `.wcard[data-id="${id}"]`, mobile);
const fruit = (page, i, mobile) => tap(page, `.wardrobe__fruit:nth-child(${i + 1})`, mobile);

/* ------------------------------ Desktop ------------------------------ */
{
  console.log('desktop');
  const { context, page, logs } = await open({ width: 1600, height: 900 }, false);
  await sleep(800);
  await shot(page, 'menu-coins-badges');
  await wardrobe(page, false);
  await shot(page, 'wardrobe-skins');
  await card(page, 'skin-rainbow', false);
  await sleep(900);
  await shot(page, 'wardrobe-skin-tryon-rainbow');
  await tab(page, 'head', false);
  await card(page, 'head-royal-crown', false);
  await sleep(900);
  await shot(page, 'wardrobe-hats-tryon-royal-crown');
  // Buy the Little Gold Crown (two taps) and catch the celebration.
  await card(page, 'head-little-crown', false);
  await sleep(300);
  await page.click('.wardrobe__buy');
  await sleep(250);
  await shot(page, 'wardrobe-buy-confirm');
  await page.click('.wardrobe__buy.is-confirm');
  await sleep(420);
  await shot(page, 'wardrobe-purchase-celebration');
  await sleep(1600);
  await card(page, 'head-laurel', false);
  await sleep(600);
  await shot(page, 'wardrobe-new-achievement-item');
  await tab(page, 'outfit', false);
  await card(page, 'outfit-golden-wings', false);
  await sleep(700);
  await shot(page, 'wardrobe-trophy-locked-item');
  // Sets on different fruits.
  await tab(page, 'sets', false);
  const sets = [
    ['pirate', 5],
    ['ninja', 3],
    ['royal', 2],
    ['golden', 4],
  ];
  for (const [id, stage] of sets) {
    await card(page, `set:${id}`, false);
    await fruit(page, stage, false);
    await sleep(1500);
    await shot(page, `wardrobe-set-${id}`);
  }
  // Spin the preview (back view of the pirate parrot / ninja tails).
  await card(page, 'set:ninja', false);
  await fruit(page, 1, false);
  await sleep(900);
  const box = await (await page.$('.wardrobe__stage')).boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) await page.mouse.move(box.x + box.width * 0.3 + i * 17, box.y + box.height * 0.5);
  await page.mouse.up();
  await sleep(500);
  await shot(page, 'wardrobe-drag-spin-back-view');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__kf.game.state === 'menu');
  await sleep(900);
  await page.click('.menu-feature--trophies');
  await sleep(700);
  await shot(page, 'trophies-achievements');
  await page.click('.trophies__tab[data-tab="records"]');
  await sleep(400);
  await shot(page, 'trophies-records');
  await page.keyboard.press('Escape');
  await sleep(500);

  // A real match wearing the pirate set: play (autopilot) then finish; show rewards.
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.profile.equip('face', 'face-eye-patch');
    g.profile.equip('outfit', 'outfit-parrot');
    g.player.setLoadout(g.profile.get().equipped);
  });
  await page.click('.menu__play');
  await page.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 15000 });
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.debugAutopilot = new window.__kf.BotBrain(g.match.participants[0], 5, 0);
    g.debugTimeScale = 6;
  });
  await page.waitForFunction(() => window.__kf.game.match.participants[0].progression.stage >= 2, null, { timeout: 120000 }).catch(() => {});
  await page.evaluate(() => (window.__kf.game.debugTimeScale = 1));
  await sleep(1500);
  await shot(page, 'gameplay-wearing-cosmetics');
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.debugAutopilot = null;
    const m = g.match;
    m.participants[0].progression.xp = Math.max(m.participants[0].progression.xp, 2000);
    m.debugEnd('timeout', 0);
  });
  await page.waitForFunction(() => window.__kf.game.state === 'results');
  await sleep(4200);
  await shot(page, 'results-rewards');
  finish('desktop', logs);
  await context.close();
}

/* ------------------------------ Phones ------------------------------- */
for (const d of [
  { name: 'phone-portrait', viewport: { width: 390, height: 844 } },
  { name: 'phone-landscape', viewport: { width: 844, height: 390 } },
]) {
  console.log(d.name);
  const { context, page, logs } = await open(d.viewport, true, 'medium');
  await sleep(800);
  await shot(page, `${d.name}-menu`);
  await wardrobe(page, true);
  await shot(page, `${d.name}-wardrobe-skins`);
  await tab(page, 'sets', true);
  await card(page, 'set:pirate', true);
  await fruit(page, 5, true);
  await sleep(1500);
  await shot(page, `${d.name}-wardrobe-set`);
  await tab(page, 'head', true);
  await card(page, 'head-royal-crown', true);
  await sleep(400);
  await shot(page, `${d.name}-wardrobe-buy`);
  await tap(page, '.wardrobe__back', true);
  await page.waitForFunction(() => window.__kf.game.state === 'menu');
  await sleep(900);
  await tap(page, '.menu-feature--trophies', true);
  await sleep(800);
  await shot(page, `${d.name}-trophies`);
  await page.keyboard.press('Escape');
  await sleep(600);
  await tap(page, '.menu__play', true);
  await page.waitForFunction(() => window.__kf.game.state === 'playing', null, { timeout: 15000 });
  await sleep(400);
  await page.evaluate(() => {
    const m = window.__kf.game.match;
    m.participants[0].progression.xp = 3000;
    m.debugEnd('timeout', 0);
  });
  await page.waitForFunction(() => window.__kf.game.state === 'results');
  await sleep(4000);
  await shot(page, `${d.name}-results-rewards`);
  finish(d.name, logs);
  await context.close();
}

/* --------------------- Catalogue: every cosmetic --------------------- */
{
  console.log('catalogue');
  const { context, page, logs } = await open({ width: 360, height: 360 }, false);
  await page.addStyleTag({ content: '#ui-root > * { display: none !important; }' });
  const ids = [
    'skin-sunset', 'skin-ocean', 'skin-mint', 'skin-candy', 'skin-midnight', 'skin-golden', 'skin-rainbow',
    'head-little-crown', 'head-laurel', 'head-royal-crown', 'head-ninja-band', 'head-pirate-hat',
    'face-eye-patch', 'face-monocle', 'outfit-royal-cape', 'outfit-ninja-sash', 'outfit-parrot', 'outfit-golden-wings',
  ];
  const stages = [0, 2, 5];
  const files = [];
  for (const id of ids) {
    for (const stage of stages) {
      const back = id === 'outfit-royal-cape' || id === 'outfit-ninja-sash' || id === 'outfit-golden-wings';
      await page.evaluate(
        ({ id, stage, back }) => {
          const g = window.__kf.game;
          const V = window.__kf.THREE.Vector3;
          const slot = id.split('-')[0];
          g.player.setLoadout({ skin: 'skin-classic', head: null, face: null, outfit: null, [slot]: id });
          g.player.setStage(stage);
          const S = [1, 1.12, 1.24, 1.36, 1.5, 1.72][stage];
          const a = back ? Math.PI - 0.6 : 0.5;
          g.debugPhoto = { offset: new V(Math.sin(a) * 3.1 * S, 1.45 * S, Math.cos(a) * 3.1 * S), lookHeight: 1.0 * S };
        },
        { id, stage, back },
      );
      await sleep(550);
      const f = resolve(OUT, 'catalog', `${id}-${stage}.png`);
      await page.screenshot({ path: f });
      files.push(f);
    }
  }
  finish('catalogue', logs);
  await context.close();
  // Compose: one row per item (Cherry, Orange, King Watermelon).
  const sheet = await browser.newPage({ viewport: { width: 3 * 240 + 4, height: 100 } });
  const imgs = files.map((f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="width:240px;display:block">`).join('');
  await sheet.setContent(`<body style="margin:0;background:#1d2a22"><div id=g style="display:grid;grid-template-columns:repeat(3,240px);gap:2px">${imgs}</div></body>`);
  await sleep(300);
  await (await sheet.$('#g')).screenshot({ path: resolve(OUT, 'cosmetics-catalogue.png') });
  console.log('  cosmetics-catalogue');
}

await browser.close();
