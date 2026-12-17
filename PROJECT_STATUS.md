# Project Status

**Last updated:** 2026-12-17
**Phase:** 5, Progression & Customization. **Complete; awaiting owner review.**
Phases 1–3 are approved. Phase 4 (competitive AI and the Golden Crown) was finished and the owner
moved straight on to Phase 5; its full report is in git history (`f1dec0c`, PROJECT_STATUS.md).
Nothing from later phases has started: no online features, ads, CrazyGames SDK, real-money
purchases, paid services or new maps.

Git: Phase 4 was committed as a checkpoint (`f1dec0c`) before Phase 5 began. The checkpoint
excludes `images/Phase3-images/` and `images/Phase4-images/`, which remain untracked and untouched.
Phase 5 is left uncommitted for review (`git status` / `git diff`).

---

## 1. Phase 5 deliverables

| Requirement | Status | Where / notes |
| --- | --- | --- |
| Customisation screen with a rotatable, animated 3D fruit preview | ✅ | **Wardrobe** (`ui/Wardrobe.ts`): the real player fruit in the live scene (one renderer, one scene), framed by `MenuShot`'s wardrobe mode. Drag to spin with inertia; it turns back to face you when idle. Any of the six stages can be previewed, and the fruit keeps its full animation (idle, blink, cheer) |
| Coins earned through gameplay | ✅ | Committed once when a finished match's results appear; abandoned matches earn nothing; breakdown on the results screen (`progression/Catalog.ts` `REWARDS`) |
| Unlockable fruit skins | ✅ | 7 skins + Classic: Sunset Glaze, Ocean Breeze, Mint Frost, Candy Pop, Midnight (stars), Rainbow Swirl (animated), Solid Gold. Implemented as a shader recolour that keeps every painted detail; Classic leaves the material untouched |
| Golden crowns | ✅ | Little Gold Crown, Golden Laurel, Royal Crown (plus the Solid Gold skin and Golden Wings in the Golden set) |
| Ninja accessories | ✅ | Ninja Headband (silver leaf plate, fluttering tails), Ninja Sash (bow and tails), Midnight skin |
| Pirate accessories | ✅ | Captain Hat (tricorn with gold trim, doubloon and plume), Eye Patch, Parrot Pal (animated: looks around, flaps) |
| Royal cosmetics | ✅ | Royal Crown (violet velvet, amethyst and pearls), Royal Monocle, Royal Cape (animated, ermine collar) |
| Achievements | ✅ | 18, with rewards; 3 unlock cosmetics (Crown Defender → Solid Gold, Long Live the King → Golden Laurel, Top of the Orchard → Golden Wings) |
| Personal best scores | ✅ | 7 bests (XP, fruit, absorbed, crown hold, coins, best finish, fastest King); "New best!" marks on results |
| Match statistics | ✅ | 17 lifetime counters in Trophies → Records; this match's numbers on results |
| Persistent LocalStorage saves | ✅ | `progression/Profile.ts`: versioned (v2), validated on load, migrates Phase 2's v1 coins, survives corrupted or tampered data, works in memory if storage is unavailable |
| Polished shop interface | ✅ | Tabs (Skins, Hats, Faces, Outfits, Sets), rarity-tinted cards with price, owned, equipped, trophy and "New" tags, a detail bar, two-tap Buy → Confirm, "Need N more" |
| Shop "inspired by the attached visual references" | ⚠️ | **No Phase 5 references were attached** (no `images/Phase5-images/`). The shop follows the Phase 2 UI references and design system instead; see `ART_DIRECTION.md` §11 |
| Everything obtainable through gameplay; no unfair advantages | ✅ | Coins only from matches; 3 items from achievements. Cosmetics never change radius, speed, acceleration, jump, scale or colliders (tested on the Cherry and the King) |
| No real money or paid services | ✅ | None anywhere |
| Unlock animations, sound effects, reward celebrations | ✅ | Card stamp and shine, confetti and burst on the 3D fruit, cheer, toast; results count coins up with achievement and item chips popping in. New procedural sounds: coin, purchase, equip, achievement, deny |
| Preserve gameplay and visual quality | ✅ | All earlier suites pass; Classic look unpatched; performance unchanged without cosmetics (§3) |
| Tests: saves, cosmetic selection, rewards, responsive UI | ✅ | New `progression-check` (68 checks), §2 |
| PROJECT_STATUS.md | ✅ | This file. Also GAME_DESIGN §2e, ART_DIRECTION §11, ROADMAP, README, AGENTS, ASSET_LICENSES |

### New files

- `src/progression/`: `Catalog.ts` (cosmetics, sets, coin rules, achievements, bests) and
  `Profile.ts` (save store, rewards, achievements).
- `src/characters/Accessories.ts`: 11 procedural accessories fitted to any fruit, with
  per-material merging.
- `src/ui/`: `Wardrobe.ts`, `Trophies.ts` and `art/CosmeticArt.ts`.
- `src/styles/progression.css`.
- `scripts/`: `progression-check.mjs` and `p5-shots.mjs`.

### Changes to existing behaviour

- **Main menu:** the Wardrobe and Trophies buttons now open real screens (they were "coming
  soon"). The coin counter shows the real balance, and red badges count unseen unlocks.
- **Results:** a rewards strip with coins (breakdown), achievements, unlocked items and new bests.
- **Characters:** `FruitCharacter` gained a cosmetic mount, a skin-look hook (eyelids follow the
  skin), and switches to hide the top, an eye or the King's cape. The King's fur trim is named
  `RoyalTrim`. `PlayerAvatar.setLoadout` dresses all six stages. Bots are unchanged.
- **Camera:** `MenuShot` eases between framings (menu and wardrobe) instead of snapping.
- **Profile:** the Phase 2 `ProfileStore` (coins only) moved from `core/Settings.ts` to
  `progression/Profile.ts`.
- **Win detection:** a time-out victory is now decided by the final ranking for rewards too (it
  already was for the results screen).
- **Tests:** `ui-check` and `ui-shots` now cover the real Wardrobe and Trophies screens instead of
  the "coming soon" panels. A `match-check` assertion was made exact: it read the whole match's XP
  lost instead of that absorption's.

---

## 2. Testing actually performed (2026-12-17)

macOS, Google Chrome (headless, GPU via ANGLE/Metal) through `playwright-core`. Phone and tablet
sizes are Chrome emulation with touch. **No real phone or tablet was used, no human playtest was
run, and the new sounds were not listened to.**

| Suite | Dev server | Production build (`vite preview`) |
| --- | --- | --- |
| `npm run build` (tsc + Vite) | ✅ | JS 374 kB (119 kB gz) + three.js 769 kB (194 kB gz) + CSS 91 kB (19 kB gz); `dist/` 1.4 MB |
| `test:physics` | ✅ 11/11 | ✅ 11/11 |
| `test:touch` | ✅ 7/7 | ✅ 7/7 |
| `test:ui` | ✅ 40/40 | ✅ 40/40 |
| `test:gameplay` | ✅ 21/21 | ✅ 21/21 |
| `test:match` | 93/94 → test fixed (see §1) | ✅ 94/94 |
| `test:progression` (new) | ✅ 68/68 | ✅ 68/68 |
| `shots:p5` | ✅ reviewed, console clean on desktop, phones and catalogue | — |

The production run used the final code. Two small changes came after the last dev-server
runs: the Ninja Sash now replaces the King's cape, and reward chips are compact on short
screens.

**`test:progression` (68 checks) covers:**

**Saves**
- A fresh profile has 0 coins, only Classic and no badges; Classic leaves the material unpatched.
- Corrupted JSON loads defaults.
- Tampered data is cleaned: negative coins, unknown or duplicate items, equipped-but-unowned
  items, bogus achievements, NaN and fractional stats, invalid bests.
- The saved loadout is worn on load, and v1 coins migrate.
- Coins, owned and equipped items survive a reload, and the fruit wears them.
- With storage unavailable there is no crash, purchases work for the session, and the failed
  save is flagged.

**Coins**
- Restart and Main Menu from pause earn nothing.
- A real match (autopilot collection) pays exactly its breakdown, including the finish line and
  1 coin per 3 fruit.
- The counter counts up to the true total, results never pay twice, and Play Again records one
  more match.
- Progress is saved immediately, and the menu counter matches.

**Bests and achievements**
- A worse match keeps the bests; a better one sets XP, fruit and fastest King.
- A crown win unlocks Crown Defender, Crown Grabber, Untouchable, Power Player and Long Live the
  King, with rewards and cosmetics granted; none pay twice.
- First Bite unlocks through real collection.
- The 5th cosmetic unlocks Fashionista (+40 exactly), and wearing a full set unlocks Dressed to
  Impress (with a toast).
- Badges count unseen unlocks and clear when viewed.
- Trophies list all 18 achievements with real state, plus 7 bests and 17 stats.

**Shop**
- Selecting an item tries it on.
- Unaffordable items show "Need 270 more" and the store refuses them.
- Trophy items show their achievement and can't be bought.
- Buy needs a confirmation tap; confirming spends exactly the price, grants and equips the item,
  and plays the card celebration. The same item can't be bought twice.
- Take off and Equip work; the skin slot can't be emptied.
- The King preview works, and dragging spins the fruit.
- Leaving reverts try-ons and the preview stage.

**Fairness:** collision radius, speed, acceleration, jump and scale are identical with the
heaviest loadout, on the Cherry and the King, and no colliders are added.

**Leaks:** 5 cycles of wardrobe tabs, cards, stages and trophies grow nothing (listeners 106,
DOM 2,357, objects 468, textures 44, programs 123 before and after).

**Layout** (phone portrait, phone landscape, tablet; emulated): the wardrobe panel, fruit picker,
back button and coins are on screen with no overlaps; cards are at least 86 px and tabs at least
36 px; Buy is visible; Trophies fit.

**Visual review (screenshots, not automated):** I viewed every cosmetic on all six fruits from the
front and back while building them, and fixed what was wrong:
- The ninja tails went into the body.
- The headband plate was hidden inside the band.
- The laurel and little crown were too small, and the wings were edge-on and pale.
- Solid Gold read as olive, and the eyelids kept the old skin colour.
- The King's cape hid the sash.
- The wardrobe camera cut off hats.
- The confirm pulse made the button untappable for automation.

### Balance: coin economy (calculated, not playtested)

There are 3,250 coins of shop items and 1,050 coins of achievement rewards. With a typical
match paying 30–50 coins (measured: 21 coins for a short 4-fruit match, 60–120 for wins in the
screenshot runs), unlocking everything takes roughly 50–60 matches. The first cheap item comes
after about 3 matches. This needs human playtesting.

---

## 3. Performance (Phase 4 checkpoint `f1dec0c` vs Phase 5, production builds)

`perf-check --uncapped` on this Mac (1280×720, vsync off, so these are relative numbers; same
session for both builds). "P5 + cosmetics" wears the heaviest loadout: Rainbow skin, Royal Crown,
Monocle and Parrot.

| Tier | Scene | Phase 4 | Phase 5 (no cosmetics) | Phase 5 + cosmetics |
| --- | --- | --- | --- | --- |
| Low | menu | 923k tris / 234 calls / 2.25 ms | — | 957k / 259 / 2.33 ms |
| Low | plaza | 969k / 245 / 2.31 ms | — | 1,004k / 281 / 2.46 ms |
| Medium | menu | 1,063k / 252 / 5.03 ms | 1,063k / 252 / 4.98 ms | 1,098k / 278 / 4.71 ms |
| Medium | plaza | 1,235k / 282 / 4.92 ms | 1,257k / 278 / 4.74 ms | 1,305k / 299 / 4.66 ms |
| Medium | crowd of 5 Kings | 1,618k / 432 / 5.77 ms | 1,583k / 359 / 5.21 ms | 1,593k / 326 / 4.97 ms |
| High | plaza | 1,917k / 342 / 6.71 ms | 1,865k / 332 / 6.61 ms | 1,834k / 318 / 6.55 ms |
| High | crowd of 5 Kings | 2,244k / 514 / 7.28 ms | 2,261k / 522 / 7.12 ms | 2,277k / 536 / 7.14 ms |
| Phone emulation (Medium) | plaza | 1,185k / 259 / 4.29 ms | — | 1,225k / 263 / 4.41 ms |

Bot positions vary between runs, so gameplay scenes differ by ±50 draw calls on their own.

- **Cosmetics:** the heaviest loadout adds about 25–35k triangles and 20–26 draw calls (shadows
  included). The menu, where nothing else moves, shows it cleanly. Frame times stay within noise.
  Accessories were merged per material: the parrot went from over 20 meshes to 11, a hat or crown
  to 2–5.
- **Memory:** heap 68 MB (Phase 4, Medium) → 68 MB without cosmetics → 78 MB with the heavy
  loadout. Accessories are built for all six stages when worn and cached for the session. Shader
  programs +3 (the skin recolour).
- **Load to menu:** 2.2–2.8 s on all builds, unchanged.
- **Not measured:** real phones. Frame times are this Mac only.

---

## 4. Screenshots (`screenshots/phase-5/`, all reviewed; consoles clean)

- **Desktop 1600×900:**
  - `menu-coins-badges`
  - `wardrobe-skins`, `wardrobe-skin-tryon-rainbow`, `wardrobe-hats-tryon-royal-crown`
  - `wardrobe-buy-confirm`, `wardrobe-purchase-celebration`
  - `wardrobe-new-achievement-item`, `wardrobe-trophy-locked-item`
  - `wardrobe-set-pirate` (King), `-ninja` (Mango), `-royal` (Orange), `-golden` (Pineapple)
  - `wardrobe-drag-spin-back-view`
  - `trophies-achievements`, `trophies-records`
  - `gameplay-wearing-cosmetics`, `results-rewards`
- **Phone portrait and landscape:** `*-menu`, `*-wardrobe-skins`, `*-wardrobe-set`,
  `*-wardrobe-buy`, `*-trophies`, `*-results-rewards`.
- **`cosmetics-catalogue.png`:** every cosmetic on the Cherry, the Orange and King Watermelon
  (individual frames are in `catalog/`).

---

## 5. Known issues and limitations

- **No Phase 5 reference images** were supplied; the shop design follows the Phase 2 references.
- **No real-device testing, no human playtests, and the sounds were not listened to.** The coin
  pacing above is calculated.
- Phase 4 balance notes still apply: the outcome is bimodal (a lone first King wins quickly), and
  this needs playtesting.
- Ocean Breeze reads periwinkle rather than deep blue on the warm fruits. The Royal Cape is a
  bright violet; both are matters of taste to review.
- Golden Wings are mostly visible from behind and the sides, so from the front only the tips show.
- Bots don't wear cosmetics (by design: rivals stay readable and cheap to draw).
- On short phone-landscape screens the results body scrolls when many achievements unlock at
  once, and the reward chips are compact there.
- The coin count-up and reward chips use CSS and game-time animation; Reduce Motion stops the badge
  pulse and the confirm glow, but chips still fade in (briefly).

## 6. How to review

```bash
npm install
npm run dev            # http://localhost:5173
npm test               # physics 11 + touch 7 + UI 40 + gameplay 21 + match 94 + progression 68 (dev server running)
npm run shots:p5       # regenerate screenshots/phase-5/
npm run perf -- --quality medium --uncapped --cosmetics
```

Play a match to the end to earn coins (the results show the breakdown), then open the
**Wardrobe**:
- Try items on and drag the fruit to spin it.
- Preview other stages with the fruit buttons.
- Buy something (Buy → Confirm) and equip a full set.
- Open **Trophies** for achievements and records.

To reset your progress, clear the site's LocalStorage (key `kingfruit.profile.v2`).
