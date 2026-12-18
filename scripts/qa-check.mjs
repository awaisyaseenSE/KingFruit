#!/usr/bin/env node
/**
 * Phase 6 QA in real browsers (Chrome, plus the WebKit engine when Playwright's WebKit is
 * installed): every button on every screen, all six fruits, a complete natural match, music
 * (real audio signal, track changes, pause ducking, separate volumes), adaptive resolution,
 * mobile gestures and the follow-joystick, the Dash (player, bots, touch button), layouts on nine
 * screen sizes, and console errors.
 *
 *   npm run dev   # in another terminal
 *   node scripts/qa-check.mjs [url]
 */
import { chromium, webkit } from 'playwright-core';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};
const section = (t) => console.log(`\n-- ${t}`);
const chrome = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });

async function open(browser, { viewport = { width: 1280, height: 720 }, mobile = false, query = '' } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || (m.type() === 'warning' && /GL_|WebGL/.test(m.text()))) && errors.push(m.text()));
  await page.goto(`${BASE}?debug${query}`);
  await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 180000 });
  await sleep(1200);
  return { context, page, errors };
}
const state = (p) => p.evaluate(() => window.__kf.game.state);
const waitState = (p, s, t = 15000) => p.waitForFunction((s) => window.__kf.game.state === s, s, { timeout: t }).then(() => true, () => false);
const visible = (p, sel) =>
  p.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('[hidden]') && Number(getComputedStyle(el).opacity) > 0.05 && getComputedStyle(el).visibility !== 'hidden';
  }, sel);

/* ================================================================== */
section('Every button on every screen (desktop)');
{
  const { context, page, errors } = await open(chrome, { query: '&quality=medium&seed=5' });
  await page.evaluate(() => window.__kf.game.profile.debugReplace({ coins: 500, owned: ['face-eye-patch'] }));
  // Main menu → Settings: every control.
  await page.click('.menu__settings');
  await sleep(450);
  const settings = await page.evaluate(() => {
    const g = window.__kf.game;
    const before = JSON.stringify(g.settings.get());
    const segs = [...document.querySelectorAll('.settings .kf-seg button')];
    const toggles = [...document.querySelectorAll('.settings [role="switch"]')];
    const sliders = [...document.querySelectorAll('.settings input[type="range"]')];
    return { before, segs: segs.length, toggles: toggles.length, sliders: sliders.length };
  });
  for (const sel of ['.settings .kf-seg button:not(.is-active)']) {
    const b = await page.$(sel);
    await b?.click();
  }
  const toggle = await page.$('.settings [role="switch"]');
  await toggle?.click();
  await page.evaluate(() => {
    const s = document.querySelector('.settings input[type="range"]');
    s.value = '35';
    s.dispatchEvent(new Event('input', { bubbles: true }));
    s.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(200);
  const changed = await page.evaluate((before) => JSON.stringify(window.__kf.game.settings.get()) !== before, settings.before);
  check('Settings: segmented buttons, toggles and sliders exist and change saved settings', settings.segs >= 3 && settings.toggles >= 2 && settings.sliders >= 3 && changed, settings);
  await page.keyboard.press('Escape');
  await sleep(450);
  check('Settings closes back to the menu', !(await visible(page, '.settings .kf-panel')) && (await state(page)) === 'menu');
  // Wardrobe: back, tabs, fruit buttons, buy/confirm/cancel, equip, take off.
  await page.click('.menu-feature--wardrobe');
  await waitState(page, 'wardrobe');
  let tabsOk = true;
  for (const t of ['skin', 'head', 'face', 'outfit', 'sets']) {
    await page.click(`.wardrobe__tab[data-tab="${t}"]`);
    tabsOk &&= await page.evaluate((t) => document.querySelector(`.wardrobe__tab[data-tab="${t}"]`).classList.contains('is-active') && document.querySelectorAll('.wcard').length > 0, t);
  }
  check('Wardrobe: all five tabs open their items', tabsOk);
  let fruitsOk = true;
  for (let i = 0; i < 6; i++) {
    await page.click(`.wardrobe__fruit:nth-child(${i + 1})`);
    fruitsOk &&= (await page.evaluate(() => window.__kf.game.player.stage)) === i;
  }
  check('Wardrobe: all six fruit preview buttons work', fruitsOk);
  await page.click('.wardrobe__tab[data-tab="head"]');
  await page.click('.wcard[data-id="head-ninja-band"]');
  await page.click('.wardrobe__buy');
  await page.click('.wardrobe__detail-actions .kf-btn--cream'); // Cancel
  const cancelled = await page.evaluate(() => !window.__kf.game.profile.owns('head-ninja-band') && !!document.querySelector('.wardrobe__buy:not(.is-confirm)'));
  await page.click('.wardrobe__buy');
  await page.click('.wardrobe__buy.is-confirm');
  await sleep(300);
  const bought = await page.evaluate(() => window.__kf.game.profile.owns('head-ninja-band'));
  await page.click('.wardrobe__takeoff');
  const off = await page.evaluate(() => window.__kf.game.profile.get().equipped.head === null);
  await page.click('.wardrobe__equip');
  const on = await page.evaluate(() => window.__kf.game.profile.get().equipped.head === 'head-ninja-band');
  check('Wardrobe: Buy → Cancel, Buy → Confirm, Take off and Equip all work', cancelled && bought && off && on, { cancelled, bought, off, on });
  await page.click('.wardrobe__back');
  check('Wardrobe: Back returns to the menu', await waitState(page, 'menu', 4000));
  await sleep(700);
  // Trophies: tabs, Done, close (X).
  await page.click('.menu-feature--trophies');
  await sleep(400);
  await page.click('.trophies__tab[data-tab="records"]');
  const rec = await page.evaluate(() => document.querySelectorAll('.tbest').length);
  await page.click('.trophies__tab[data-tab="achievements"]');
  const ach = await page.evaluate(() => document.querySelectorAll('.tcard').length);
  await page.click('.trophies .kf-panel__footer .kf-btn');
  await sleep(400);
  const doneClosed = !(await visible(page, '.trophies .kf-panel'));
  await page.click('.menu-feature--trophies');
  await sleep(400);
  await page.click('.trophies .kf-panel__close');
  await sleep(400);
  check('Trophies: both tabs, Done and the close button work', rec === 7 && ach === 18 && doneClosed && !(await visible(page, '.trophies .kf-panel')), { rec, ach });
  // Play → HUD pause → Resume / Settings / Restart / Main Menu.
  await page.click('.menu__play');
  await waitState(page, 'playing');
  await page.click('.hud__pause');
  await sleep(300);
  const paused = (await state(page)) === 'paused';
  await page.click('.pause .kf-btn--green');
  await sleep(300);
  const resumed = (await state(page)) === 'playing';
  await page.click('.hud__pause');
  await sleep(300);
  await page.click('.pause .kf-btn--cream:has-text("Settings")');
  await sleep(400);
  const setOpen = await visible(page, '.settings .kf-panel');
  await page.keyboard.press('Escape');
  await sleep(400);
  await page.click('.pause .kf-btn--gold');
  const restarted = await waitState(page, 'playing');
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
  const toMenu = await waitState(page, 'menu', 6000);
  check('Pause: HUD pause, Resume, Settings, Restart and Main Menu all work', paused && resumed && setOpen && restarted && toMenu, { paused, resumed, setOpen, restarted, toMenu });
  await sleep(900);
  // Results: Play Again and Main Menu.
  await page.click('.menu__play');
  await waitState(page, 'playing');
  await page.evaluate(() => window.__kf.game.match.debugEnd('timeout', 1));
  await waitState(page, 'results', 5000);
  await page.click('.results__again');
  const again = await waitState(page, 'playing');
  await page.evaluate(() => window.__kf.game.match.debugEnd('crown', 0));
  await waitState(page, 'results', 5000);
  await page.click('.results__actions .kf-btn--cream');
  const back = await waitState(page, 'menu', 6000);
  check('Results: Play Again and Main Menu work', again && back);
  check('no runtime errors (buttons)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('All six fruit characters in play');
{
  const { context, page, errors } = await open(chrome, { query: '&quality=high&bots=0' });
  await page.click('.menu__play');
  await waitState(page, 'playing');
  const fruits = [];
  for (let i = 0; i < 6; i++) {
    const r = await page.evaluate((i) => {
      const g = window.__kf.game;
      g.debugSetStage(i);
      let meshes = 0;
      g.player.active.root.traverse((o) => o.isMesh && o.visible && meshes++);
      return { id: g.player.active.design.id, attached: g.player.attachedCount, meshes, radius: g.controller.radius };
    }, i);
    // Walk a little as this fruit: it must move.
    const z0 = await page.evaluate(() => window.__kf.game.controller.position.z);
    await page.keyboard.down('KeyW');
    await sleep(400);
    await page.keyboard.up('KeyW');
    const z1 = await page.evaluate(() => window.__kf.game.controller.position.z);
    fruits.push({ ...r, moved: +(z0 - z1).toFixed(2) });
  }
  const ids = fruits.map((f) => f.id).join(',');
  check('every fruit renders as the active character (one model, its meshes, its radius)', ids === 'cherry,strawberry,orange,mango,pineapple,watermelon' && fruits.every((f) => f.attached === 1 && f.meshes > 10 && f.moved > 0.5), fruits);
  check('no runtime errors (characters)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('A complete natural match (autopilot player, 6× speed)');
{
  const { context, page, errors } = await open(chrome, { query: '&quality=low&seed=21' });
  await page.click('.menu__play');
  await waitState(page, 'playing');
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.debugAutopilot = new window.__kf.BotBrain(g.match.participants[0], 21, 0);
    g.debugTimeScale = 6;
  });
  const ended = await waitState(page, 'results', 150000);
  const r = await page.evaluate(() => {
    const g = window.__kf.game;
    const res = g.match.result;
    const botDashes = g.match.participants.slice(1).reduce((n, p) => n + p.stats.dashes, 0);
    return { reason: res?.reason, n: res?.standings.length, dur: Math.round(res?.duration ?? 0), kings: res?.standings.filter((s) => s.stage === 5).length, open: !document.querySelector('.results').hidden, coins: g.profile.get().coins, botDashes, playerDashes: g.match.participants[0].stats.dashes };
  });
  check('a full match plays out to results without help', ended && ['crown', 'timeout'].includes(r.reason) && r.n === 7 && r.open && r.coins > 0, r);
  check('bots use the Dash to escape during a natural match', r.botDashes > 0, { botDashes: r.botDashes, autopilotPlayerDashes: r.playerDashes });
  check('no runtime errors (full match)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('Dash (Shift / Dash button): burst, cooldown, absorb escape, crown rule');
{
  const { context, page, errors } = await open(chrome, { query: '&seed=21' });
  await page.click('.menu__play');
  await waitState(page, 'playing');
  await sleep(300);
  const me = () =>
    page.evaluate(() => {
      const g = window.__kf.game;
      const p = g.match.participants[0];
      const v = g.controller.velocity;
      return { speed: +Math.hypot(v.x, v.z).toFixed(2), max: g.controller.tuning.maxSpeed, dash: +p.dash.toFixed(2), cd: +p.dashCooldown.toFixed(2), dashes: p.stats.dashes, alive: p.alive, absorb: +p.absorbProgress.toFixed(2), chip: document.querySelector('.dash-chip').className };
    });
  const chipReady = (await me()).chip.includes('is-ready') && (await visible(page, '.dash-chip'));
  await page.keyboard.down('KeyW');
  await sleep(500);
  await page.keyboard.press('Shift');
  await sleep(60);
  const burst = await me();
  await page.keyboard.press('Shift');
  await sleep(60);
  const again = await me();
  await page.keyboard.up('KeyW');
  check('Shift dashes: a burst above normal top speed, then a 5 s cooldown', chipReady && burst.speed > burst.max * 1.6 && burst.dashes === 1 && burst.cd > 4.5, burst);
  check('a second dash during the cooldown does nothing; the HUD chip shows the cooldown', again.dashes === 1 && !again.chip.includes('is-ready'), again);

  // Absorb escape: a bigger bot held against the player starts absorbing; a dash clears it.
  await sleep(400); // let the first burst end
  const caught = await page.evaluate(async () => {
    const g = window.__kf.game;
    const p = g.match.participants[0];
    p.protectedFor = 0;
    p.dashCooldown = 0;
    g.debugParticipantStage(1, 3);
    for (let i = 0; i < 60 && p.absorbProgress < 0.3; i++) {
      const c = g.controller.position;
      g.debugPlaceBot(1, c.x + 0.2, c.z + 0.2);
      await new Promise((r) => setTimeout(r, 40));
    }
    return p.absorbProgress >= 0.3 && p.absorbBy === 1;
  });
  await page.keyboard.press('Shift');
  await sleep(50); // the dash applies on the next game frame
  const during = [];
  for (let i = 0; i < 4; i++) {
    during.push(await me());
    await sleep(60);
  }
  check('dashing clears absorb progress and nobody can absorb a dashing fruit', caught && during.every((d) => d.absorb === 0 && d.alive) && during[0].dashes === 2, { caught, during: during.map((d) => ({ absorb: d.absorb, dash: d.dash, alive: d.alive })) });

  // The crown holder can't dash (the crown is heavy).
  const crown = await page.evaluate(async () => {
    const g = window.__kf.game;
    const T = window.__kf.THREE;
    const p = g.match.participants[0];
    g.debugPlaceBot(1, 30, 30);
    g.debugSetStage(5);
    g.debugLandCrown();
    g.controller.spawn(new T.Vector3(0, 0, 0.6), Math.PI);
    p.dashCooldown = 0;
    for (let i = 0; i < 60 && !(g.crown.state === 'held' && g.crown.holder === 0); i++) await new Promise((r) => setTimeout(r, 50));
    return { held: g.crown.state === 'held' && g.crown.holder === 0, canDash: g.match.canDash(p) };
  });
  await page.keyboard.press('Shift');
  await sleep(80);
  const afterCrown = await me();
  check('the crown holder cannot dash', crown.held && !crown.canDash && afterCrown.dashes === 2 && afterCrown.chip.includes('is-blocked'), { ...crown, dashes: afterCrown.dashes, chip: afterCrown.chip });
  check('no runtime errors (dash)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('Music and sound');
{
  const { context, page, errors } = await open(chrome, { query: '&quality=low&seed=8' });
  // Measure the real output of the music and SFX buses.
  await page.mouse.click(5, 5); // a user gesture unlocks audio
  await sleep(600);
  await page.evaluate(() => {
    const a = window.__kf.game.audio;
    const ctx = a.ctx;
    const tap = (node) => {
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      node.connect(an);
      return an;
    };
    window.__an = { music: tap(a.musicBus), sfx: tap(a.sfxBus) };
    window.__rms = (k) => {
      const an = window.__an[k];
      const d = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
    };
  });
  const peak = async (k, ms = 2500) => {
    let m = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      m = Math.max(m, await page.evaluate((k) => window.__rms(k), k));
      await sleep(60);
    }
    return m;
  };
  const menuTrack = await page.evaluate(() => window.__kf.game.audio.musicTrack);
  const menuLevel = await peak('music');
  check('menu music plays (real signal on the music bus)', menuTrack === 'menu' && menuLevel > 0.003, { menuTrack, level: +menuLevel.toFixed(4) });
  await page.click('.menu__play');
  await waitState(page, 'playing');
  const matchTrack = await page.evaluate(() => window.__kf.game.audio.musicTrack);
  const matchLevel = await peak('music', 2000);
  check('the match has its own track', matchTrack === 'match' && matchLevel > 0.003, { matchTrack, level: +matchLevel.toFixed(4) });
  await page.keyboard.press('Escape');
  await sleep(500);
  const pausedLevel = await peak('music', 1500);
  check('pausing ducks the music (quieter, not stopped)', pausedLevel > 0.0005 && pausedLevel < matchLevel * 0.8, { pausedLevel: +pausedLevel.toFixed(4), matchLevel: +matchLevel.toFixed(4) });
  await page.keyboard.press('Escape');
  await sleep(300);
  // Separate volume controls: music to 0 silences music only.
  await page.evaluate(() => window.__kf.game.settings.update({ musicVolume: 0 }));
  await sleep(400);
  const muted = await peak('music', 1200);
  // Collect a fruit to make an SFX.
  await page.evaluate(() => {
    const g = window.__kf.game;
    g.controller.spawn({ x: 0.4, y: 0, z: 20 }, Math.PI);
    g.cam.yaw = 0;
    g.collectibles.debugArrange([{ kind: 'golden', x: 0.4, z: 19.3 }]);
  });
  const sfx = await peak('sfx', 900);
  const busGain = await page.evaluate(() => window.__kf.game.audio.musicBus.gain.value);
  check('Music volume 0 silences the music bus while sound effects still play', busGain < 0.01 && sfx > 0.003, { busGain: +busGain.toFixed(3), muted: +muted.toFixed(4), sfx: +sfx.toFixed(4) });
  await page.evaluate(() => window.__kf.game.settings.update({ musicVolume: 70 }));
  // Crown phase and the victory sting.
  await page.evaluate(() => window.__kf.game.debugParticipantStage(1, 5));
  await page.waitForFunction(() => window.__kf.game.audio.musicTrack === 'crown', null, { timeout: 4000 }).catch(() => {});
  const crownTrack = await page.evaluate(() => window.__kf.game.audio.musicTrack);
  check('the Golden Crown switches to the crown theme', crownTrack === 'crown', crownTrack);
  await page.evaluate(() => {
    const m = window.__kf.game.match;
    m.participants[0].progression.xp = 9999;
    m.debugEnd('timeout', 0);
  });
  await waitState(page, 'results', 5000);
  const sting = await peak('music', 2000);
  await page.waitForFunction(() => window.__kf.game.audio.musicTrack === 'results', null, { timeout: 9000 }).catch(() => {});
  const after = await page.evaluate(() => window.__kf.game.audio.musicTrack);
  check('victory music plays, then the calm results loop', sting > 0.003 && after === 'results', { sting: +sting.toFixed(4), after });
  await page.click('.results__actions .kf-btn--cream');
  await waitState(page, 'menu', 6000);
  await sleep(400);
  check('back on the menu, the menu theme returns', (await page.evaluate(() => window.__kf.game.audio.musicTrack)) === 'menu');
  check('no runtime errors (audio)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('Adaptive resolution');
{
  const { context, page, errors } = await open(chrome, { query: '&quality=high' });
  const s0 = await page.evaluate(() => window.__kf.game.gfx.renderScale);
  await page.evaluate(() => (window.__kf.game.debugFrameMs = 33));
  await page.waitForFunction(() => window.__kf.game.gfx.renderScale <= 0.8, null, { timeout: 12000 }).catch(() => {});
  const low = await page.evaluate(() => ({ scale: window.__kf.game.gfx.renderScale, pr: window.__kf.game.gfx.renderer.getPixelRatio() }));
  await page.evaluate(() => (window.__kf.game.debugFrameMs = 33));
  await sleep(9000);
  const floor = await page.evaluate(() => window.__kf.game.gfx.renderScale);
  check('slow frames (≈30 fps) lower the render resolution, never below 60%', s0 === 1 && low.scale < 1 && floor >= 0.6, { s0, low, floor });
  await page.evaluate(() => (window.__kf.game.debugFrameMs = 0));
  await page.waitForFunction(() => window.__kf.game.gfx.renderScale === 1, null, { timeout: 40000 }).catch(() => {});
  const back = await page.evaluate(() => window.__kf.game.gfx.renderScale);
  check('smooth frames restore full resolution step by step', back === 1, back);
  check('no runtime errors (adaptive)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('Mobile: gestures, selection, joystick');
{
  const { context, page, errors } = await open(chrome, { viewport: { width: 390, height: 844 }, mobile: true, query: '&quality=medium' });
  const css = await page.evaluate(() => {
    const b = getComputedStyle(document.body);
    return { touch: b.touchAction, select: b.userSelect || b.webkitUserSelect, callout: b.webkitTouchCallout ?? 'n/a', overscroll: b.overscrollBehavior };
  });
  check('page blocks scrolling, text selection and long-press callouts', css.touch === 'none' && css.select === 'none' && css.overscroll === 'none', css);
  const prevented = await page.evaluate(() => {
    const mk = (el, type) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    return { canvasMove: mk(document.getElementById('game-canvas'), 'touchmove'), gesture: mk(document, 'gesturestart'), dbl: mk(document.body, 'dblclick'), menu: mk(document.body, 'contextmenu') };
  });
  check('pinch (gesturestart), double-tap zoom, context menu and page drags are prevented', prevented.canvasMove && prevented.gesture && prevented.dbl && prevented.menu, prevented);
  await page.tap('.menu-feature--wardrobe');
  await waitState(page, 'wardrobe');
  const gridScroll = await page.evaluate(() => {
    const e = new Event('touchmove', { bubbles: true, cancelable: true });
    document.querySelector('.wardrobe__grid').dispatchEvent(e);
    return !e.defaultPrevented;
  });
  check('scrollable panels (shop grid) still scroll', gridScroll);
  await page.tap('.wardrobe__back');
  await waitState(page, 'menu');
  await sleep(800);
  await page.tap('.menu__play');
  await waitState(page, 'playing');
  const cdp = await context.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[110, 640]]);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', [[110, 640 - i * 14]]);
    await sleep(16);
  }
  const fwd = await page.evaluate(() => {
    const j = document.querySelector('.joystick');
    return { top: parseFloat(j.style.top), r: getComputedStyle(j).getPropertyValue('--joy-r') };
  });
  // Without lifting the thumb, swing back the other way: direction flips immediately.
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', [[110, 640 - 168 + i * 14]]);
    await sleep(16);
  }
  await sleep(250);
  const vz = await page.evaluate(() => window.__kf.game.controller.velocity.z);
  await touch('touchEnd', []);
  check('joystick follows the thumb past its rim and reverses without lifting', fwd.top < 600 && vz > 0.5, { follow: fwd, vzAfterReverse: +vz.toFixed(2) });
  await sleep(200);
  await page.tap('.dash-button');
  await sleep(80);
  const tapDash = await page.evaluate(() => ({ dashes: window.__kf.game.match.participants[0].stats.dashes, chipHidden: document.querySelector('.dash-chip').hidden, button: document.querySelector('.dash-button').className }));
  check('the touch Dash button dashes and shows its cooldown (no keyboard chip on touch)', tapDash.dashes === 1 && tapDash.chipHidden && !tapDash.button.includes('is-ready'), tapDash);
  check('no runtime errors (mobile)', errors.length === 0, errors.slice(0, 3));
  await context.close();
}

/* ================================================================== */
section('Layouts on nine screen sizes (menu, HUD in a match, wardrobe)');
for (const [name, w, h, mobile] of [
  ['small phone', 320, 568, true],
  ['Android phone', 360, 740, true],
  ['large phone', 412, 915, true],
  ['phone landscape', 740, 360, true],
  ['large phone landscape', 915, 412, true],
  ['tablet portrait', 768, 1024, true],
  ['tablet landscape', 1024, 768, true],
  ['laptop', 1366, 768, false],
  ['desktop', 1920, 1080, false],
]) {
  const { context, page, errors } = await open(chrome, { viewport: { width: w, height: h }, mobile, query: '&quality=low' });
  const onScreen = (sels) =>
    page.evaluate((sels) => {
      const bad = [];
      for (const sel of sels) {
        const el = document.querySelector(sel);
        if (!el) {
          bad.push(`${sel} missing`);
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0) continue;
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(sel);
      }
      return bad;
    }, sels);
  const menuBad = await onScreen(['.menu__play', '.menu-feature--wardrobe', '.menu-feature--trophies', '.menu__settings', '.menu .kf-coins']);
  if (mobile) await page.tap('.menu__play');
  else await page.click('.menu__play');
  await waitState(page, 'playing');
  await sleep(500);
  const hudBad = await onScreen(['.hud__pause', '.kf-xp', '.hud__timer', '.hud__rank', ...(mobile ? ['.joystick', '.hop-button', '.dash-button'] : ['.dash-chip'])]);
  const overlap = await page.evaluate(() => {
    const R = (s) => document.querySelector(s)?.getBoundingClientRect();
    const hit = (a, b) => a && b && a.width && b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const out = [];
    for (const a of ['.hud__timer', '.hud__rank', '.hud__board', '.kf-xp', '.hud__pause', '.hop-button']) for (const b of ['.joystick__ring', '.hop-button', '.dash-button']) if (a !== b && hit(R(a), R(b))) out.push(`${a}×${b}`);
    return out;
  });
  await page.keyboard.press('Escape');
  await sleep(300);
  await page.click('.pause .kf-btn--cream:has-text("Main Menu")');
  await waitState(page, 'menu');
  await sleep(900);
  if (mobile) await page.tap('.menu-feature--wardrobe');
  else await page.click('.menu-feature--wardrobe');
  await waitState(page, 'wardrobe');
  await sleep(600);
  const wardBad = await onScreen(['.wardrobe__panel', '.wardrobe__back', '.wardrobe__fruits', '.wardrobe .kf-coins']);
  check(`${name} ${w}×${h}: menu, HUD and wardrobe fit, controls unobstructed`, menuBad.length === 0 && hudBad.length === 0 && wardBad.length === 0 && overlap.length === 0 && errors.length === 0, { menuBad, hudBad, wardBad, overlap, errors: errors.slice(0, 2) });
  await context.close();
}

await chrome.close();

/* ================================================================== */
section('WebKit engine (Safari compatibility, emulated iPhone; not a real device)');
{
  let wk = null;
  try {
    wk = await webkit.launch({ headless: true });
  } catch {
    console.log('      WebKit not installed (npx playwright-core install webkit): skipped');
  }
  if (wk) {
    const ctx = await wk.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${BASE}?debug&quality=medium`);
    const loaded = await page.waitForSelector('#ui-root.is-menu', { state: 'attached', timeout: 180000 }).then(() => true, () => false);
    await sleep(1500);
    const gl = await page.evaluate(() => window.__kf?.game.gfx.renderer.capabilities.isWebGL2);
    await page.tap('.menu__play');
    const played = await waitState(page, 'playing', 20000);
    await sleep(2000);
    const run = await page.evaluate(() => ({ bots: window.__kf.game.match.botCount, t: window.__kf.game.match.elapsed }));
    await page.keyboard.press('Escape');
    await sleep(300);
    await page.tap('.pause .kf-btn--cream:has-text("Main Menu")');
    await waitState(page, 'menu');
    await sleep(900);
    await page.tap('.menu-feature--wardrobe');
    const ward = await waitState(page, 'wardrobe');
    check('WebKit: loads, renders with WebGL2, plays a match, opens the wardrobe, no errors', loaded && gl && played && run.t > 0.5 && ward && errors.length === 0, { gl, run, errors: errors.slice(0, 3) });
    await wk.close();
  }
}

console.log(`\n${total - failed}/${total} QA checks passed`);
process.exit(failed ? 1 : 0);
