# King Fruit: Crown Rush — Game Design

> Status: **living document.** Phase 1–3 sections describe what is built. Sections marked
> *(proposal)* are design intent for later phases and need owner approval before implementation.

## 1. Pitch

A cute, fast, readable 3D arena game for the browser. You play a small fruit in a sunny storybook
garden. Grow by evolving into bigger fruits, outplay AI rivals with power-ups, and be the one
holding the **Golden Crown** on the Royal Platform when time runs out. The final form is the regal
**King Watermelon**.

- **Platform:** desktop and mobile web (CrazyGames), keyboard/mouse and touch.
- **Session length:** 3–5 minute matches *(proposal)*.
- **Audience:** all ages; instantly understandable, no reading required.
- **Pillars:** *Charming characters* · *Juicy feel* · *Instant fun*.

## 2. Phase 1 scope (built)

| System | Description |
| --- | --- |
| World | **Fruit Paradise**: a ~100 m wide valley with a central plaza, curved cobblestone paths, a lily pond with an arched bridge, fruit orchards, flower beds, rocks and a forest ring framed by hills. |
| Hero | **Cherry**: playable, fully rigged procedural character with idle, blink, gaze, walk/run, hop, landing squash and expression blending. |
| Movement | Camera-relative analog movement, acceleration/deceleration, fast reversal, responsive turning, hop with coyote time and jump buffering, step-up onto platform tiers, arched bridge walking. |
| Camera | Elevated third-person follow with look-ahead, user orbit/zoom, terrain clearance, and foliage that never hides the player. (Phase 6 review: now also auto-follows the direction of travel; see §7.) |
| Collision | Trees, bushes, rocks, pedestal, bollards, banner poles, bridge rails, pond (blocked except the bridge), world boundary. |
| Objective marker | The Royal Platform with an empty velvet cushion and a floating golden halo marking where the crown will appear. |

Not in Phase 1 (by request): AI opponents, evolution, power-ups, crown gameplay, ads, shop.

## 2b. Phase 2 scope (built): presentation and flow

```
loading ──► main menu ──Play──► (camera flight) ──► playing ◄──Resume── paused
              ▲   │                                   │  Esc / P / pause button / tab hidden ▲
              │   ├─ Settings                         └──────────────────────────────────────┘
              │   ├─ Wardrobe   (coming soon)                 paused ─Restart─► (veil) ► playing
              │   └─ Trophies   (coming soon)                 paused ─Settings─► back to pause
              └────────────────────── (veil) ◄── Main Menu ── paused
```

| Screen | Behaviour |
| --- | --- |
| Loading | Real progress from the world build steps (fonts → environment → each world stage → cherry → shader compile). Rotating tips are true for the current build. |
| Main menu | The live 3D garden; the cherry stands at the foot of the red carpet facing the camera, keeps eye contact, blinks, waves every 7–12 s, hops now and then, and smiles wider while Play is hovered. Gameplay input is disabled. |
| Play | The cherry hops, turns toward the Royal Platform and the camera flies into the follow view (1.65 s). Each session starts at `WORLD.start` (south edge of the plaza). |
| HUD | Current fruit (Cherry) and a pause button. No scores, timers or XP until those systems exist. |
| Pause | Freezes the simulation and stops rendering (the last frame stays on screen). Resume, Restart (back to the start spot, same objects), Settings, Main Menu. The game also pauses automatically when the tab is hidden or the window loses focus. |
| Settings | Graphics (Auto/Low/Medium/High; a different tier applies after a reload because it sets the world's density), look sensitivity, camera distance, invert vertical look, reduce motion, music volume (no music yet), sound effects volume (procedural UI sounds). Saved in LocalStorage. |
| Coins | Balance display, 0 until coins can be earned in a later phase. |

## 2c. Phase 3 scope (built): fruit collection and evolution

**Loop:** explore Fruit Paradise → collect fruit (real movement, pickup radius around the player)
→ gain XP → evolve one stage at a time through six fruits → become King Watermelon, then keep
exploring. All numbers live in `src/gameplay/Evolution.ts`.

| Stage | Fruit | XP to reach | Scale | Max speed (m/s) | Collision r (m) | Pickup r (m) | Camera |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Cherry | 0 | 1.00 | 6.20 | 0.45 | 1.05 | ×1.00 |
| 2 | Strawberry | 50 | 1.12 | 6.45 | 0.50 | 1.20 | ×1.07 |
| 3 | Orange | 125 | 1.24 | 6.70 | 0.56 | 1.35 | ×1.14 |
| 4 | Mango | 250 | 1.36 | 6.95 | 0.61 | 1.50 | ×1.21 |
| 5 | Pineapple | 450 | 1.50 | 7.20 | 0.67 | 1.65 | ×1.29 |
| 6 | King Watermelon | 750 | 1.72 | 7.45 | 0.77 | 1.90 | ×1.40 |

Bigger fruits are a little faster and jump a little higher (they feel more powerful), accelerate a
touch more gently, turn a little slower, take longer strides, and the camera pulls back and up.

| Collectible | XP | Spawn weight |
| --- | --- | --- |
| Cherry | 5 | 30 |
| Strawberry | 8 | 24 |
| Orange | 12 | 18 |
| Mango | 16 | 13 |
| Pineapple | 22 | 9 |
| Golden fruit (rare) | 40 | 6% of spawns, at most one on the map |

- **40 fruits** are on the map at any time (the same on every quality tier, so balance never
  depends on the device). A collected fruit pops, and 4–8 s later reappears on another validated
  spawn point at least 9 m from the player.
- **Spawn points** (360, computed once at load) are checked against the same collision data the
  player uses: no trees, rocks, bushes or props, no water except the bridge deck, inside the play
  boundary, clear of the crown cushion.
- **Pacing (measured):** a bot that walks straight to the nearest fruit reached King Watermelon in
  about 2–2.5 minutes (two runs: 119 s and 151 s; Strawberry after 9–12 s). Players who explore
  will take longer (estimate 3–5 minutes). Thresholds are the initial values from the brief; only
  the fruit density and golden-fruit value were tuned.
- **Evolution:** about 1.3 s (King 2.2 s): anticipation (the fruit squashes, wobbles and glows
  while sparkles spiral in), pop into the next fruit with a sparkle burst, then a short settle. The
  player keeps control throughout (movement is slowed only during the 0.6 s anticipation). Reduce
  Motion shortens it (0.7 s, King 1.15 s) with no shake and fewer particles. The King's version
  adds the crown drop, the cape unfurling, a fanfare, confetti and the "KING FRUIT!" celebration.
- **Session:** Play and Restart start fresh (XP, stage, collectibles in their deterministic starting
  layout, counters); Main Menu also restores the cherry mascot. Pause freezes collectibles,
  evolution, effects and HUD timers.

## 2d. Phase 4 scope (built): competitive AI and the Golden Crown

All Phase 4 rules live in `src/gameplay/MatchConfig.ts`; Phase 3 numbers (stages, fruit XP) are
unchanged in `src/gameplay/Evolution.ts`.

**Match flow:** main menu → Play → camera move → **3-2-1 countdown** (nobody moves) → **5:00 of
play** → crown victory or time-out → results (Victory / Time's Up / Try Again) → Play Again
(fresh match) or Main Menu. The match controller (`gameplay/Match.ts`) has explicit states
(idle → countdown → active → ended) and ends exactly once.

**How to win:**
1. Reach **King Watermelon**. The first King anywhere in the match makes the **Golden Crown**
   appear above the Royal Platform: an announcement, a gold light beam and an edge arrow. It
   descends for **15 s** (time for other fruit to become Kings) and then lands on the cushion.
2. Only a **King** can take it, by reaching the pedestal (2.4 m). The holder carries it above their
   head (moving at 92% speed) and must keep it for **20 s in a row**.
3. Another King steals it by **staying in contact for 1.1 s** (progress shown to both). After any
   capture or steal the holder has **3.5 s of steal immunity**, and the 20 s countdown restarts.
   A Golden Shield on the holder blocks stealing. If the holder becomes invalid, the crown
   returns to the platform.
4. If nobody defends it for 20 s before the timer runs out, the **most XP** wins; ties go to the
   **longest crown possession**, then **most fruit collected**. The results screen states this rule.

**Opponents:** 10 AI fruits on Medium and High, 6 on Low (fixed for the match). They have
original names (Juicy Jo, Pip Pop, Zesty Zoe, Mango Max, Kiwi Kai, Plum Pal, Lulu Lime, Captain
Citrus, Bramble Bea, Peachy Pete, Coco Cruz, Berry Belle) and five personalities:

| Personality | Flees bigger fruit within | Hunts smaller fruit within | Fruit greed | Crown drive | Reaction |
| --- | --- | --- | --- | --- | --- |
| Collector | 7 m | 4 m | 1.3 | 0.8 | 0.25 s |
| Hunter | 6 m | 15 m | 0.8 | 1.0 | 0.15 s |
| Survivor | 13 m | none | 1.1 | 0.7 | 0.20 s |
| Opportunist | 9 m | 9 m | 1.0 | 1.0 | 0.20 s |
| Crown Hunter | 8 m | 7 m | 1.0 | 1.5 | 0.18 s |

Every personality appears in a 10-bot match. Bots use the same controller, stage stats, fruit,
XP rules, power-ups and crown rules as the player. They see within 34 m only, think a few times
per second (staggered), steer around trees, rocks and props with probes against the collision
world, route around the pond via the bridge or the shore, and have stuck detection. No hidden XP,
no teleporting (except the normal respawn), no speed bonuses.

**Absorption (nonviolent, size-based):**

| Rule | Value |
| --- | --- |
| Who can absorb | A fruit at least **1 stage bigger**; equal stages never absorb each other (they softly push apart) |
| How | **0.75 s of sustained deep contact**; breaking contact makes the progress decay (×1.6 speed) |
| Reward | 12 + 8 × the victim's stage XP to the absorber |
| Penalty | the victim loses **35% of the XP earned inside its current stage** (never its stage) |
| Respawn | after 2.5 s, at the spawn point farthest from anything bigger, with **3.5 s of spawn protection** |
| Anti-farming | the same attacker cannot absorb the same victim again for 30 s |
| Blocked by | spawn protection, Golden Shield |

Name tags are red (bigger: danger), green (smaller: prey) or cream (same stage). The player sees an
"Escape!" meter and a red vignette while being absorbed, and an "Absorbing…" meter when absorbing.

**Catch-up:** fruit XP × (1 + 0.15 per stage behind the current leader), at most ×1.6. The same rule
applies to everyone; it keeps trailing fruit in the race without touching the leader.

**Power-ups** (4 on the map, each respawning 10–16 s after pickup on a random validated point;
at most 2 different effects at once; picking the same kind again refreshes it):

| Power-up | Effect | Duration | Spawn weight |
| --- | --- | --- | --- |
| Speed Boost | top speed ×1.35 | 6 s | 30 |
| Golden Shield | cannot be absorbed; interrupts crown stealing | 7 s | 25 |
| Fruit Magnet | fruit within 6.5 m flies to you | 8 s | 25 |
| Double XP | fruit XP ×2 | 10 s | 20 |

**Fruit:** 18 + 2 per participant (40 with 10 bots, 32 with 6), the same layout rules as Phase 3,
and a fresh seeded layout each match.

**Balance (automated simulation, not human play):** `npm run sim` runs whole matches at 6× speed
with an autopilot player (an Opportunist bot). Latest run, 10 seeds (101–1010), Low quality, 10 bots:

| Measure | Result |
| --- | --- |
| Outcome | 5 crown victories, 5 time-outs |
| Match length | 155–177 s for crown wins, 300 s for time-outs; average 234 s |
| First King | 120–180 s (average 142 s) |
| First crown capture | average 157 s (the 15 s descent) |
| Absorptions per match | 6–17 |
| Crown steals per match | 0 in crown wins (one or two Kings); 4–6 in time-outs (seven Kings) |
| Autopilot player | reached King in 5 of 10, average rank 4.5, won 0 of 10 |
| Health | 0 bots stuck, 0 in water, 0 out of bounds, 0 repeat absorptions, 0 errors |

The results are bimodal: if the first King gets the crown before a second King exists, they win
about 35 s after becoming King; once several Kings exist, the crown changes hands and the match
usually goes to time. This needs human playtesting before tuning further (see PROJECT_STATUS).

## 2e. Phase 5 scope (built): progression and customisation

Everything the player can unlock lives in `src/progression/Catalog.ts`. Saved progress lives in
`src/progression/Profile.ts`.

**Coins** come from finished matches only. Abandoning a match (Restart or Main Menu from pause)
earns nothing. A match is committed to the profile once, when its results appear:

| Source | Coins |
| --- | --- |
| Finishing a match | 10 |
| Final place: 1st / 2nd / 3rd / 4th / 5th | 30 / 20 / 12 / 6 / 6 |
| Winning by crown / by time-out | +25 / +15 |
| Fruit collected | 1 per 3 fruit |
| Each rival absorbed | 3 |
| Becoming King Watermelon | 10 |
| Crown captures and steals | 5 each (at most 4) |
| Achievements | their own reward (10–150) |

Expected: roughly 30–50 coins for an average match, about 100 for a win. No real money is involved
anywhere, nothing can be bought outside the game, and there are no ads or paid services.

**Cosmetics** are purely visual. They never change size, collision, speed, jump, pickup radius or
any other gameplay value; `progression-check` verifies this for the Cherry and the King. They are
worn on every evolution stage. A hat or crown replaces King Watermelon's own crown, and the Royal
Cape or Ninja Sash replaces his cape.

| Slot | Item | Set | How to get it |
| --- | --- | --- | --- |
| Skin | Classic | — | Default |
| Skin | Sunset Glaze, Ocean Breeze | — | 100 coins each |
| Skin | Mint Frost, Candy Pop | — | 120 coins each |
| Skin | Midnight (stars) | Ninja | 200 coins |
| Skin | Rainbow Swirl (animated) | — | 600 coins |
| Skin | Solid Gold | Golden | Achievement: Crown Defender |
| Hat | Little Gold Crown | Golden | 150 coins |
| Hat | Golden Laurel | — | Achievement: Long Live the King |
| Hat | Royal Crown | Royal | 400 coins |
| Hat | Ninja Headband | Ninja | 180 coins |
| Hat | Captain Hat | Pirate | 250 coins |
| Face | Eye Patch | Pirate | 120 coins |
| Face | Royal Monocle | Royal | 180 coins |
| Outfit | Royal Cape | Royal | 300 coins |
| Outfit | Ninja Sash | Ninja | 150 coins |
| Outfit | Parrot Pal | Pirate | 280 coins |
| Outfit | Golden Wings | Golden | Achievement: Top of the Orchard |

That is 18 unlockables: 15 bought with coins (3,250 coins in total) and 3 unlocked by
achievements. Achievements pay 1,050 coins in total. At about 40 coins a match, everything takes roughly 50–60 matches. This
is an estimate from the formula, not from measured play.

**Achievements (18):**
- **Fruit:** First Bite, Fruit Basket (100 fruit), Orchard Keeper (1,000), Golden Touch (10 golden fruit).
- **Evolution:** Growing Up, Long Live the King.
- **Crown:** Crown Grabber, Sticky Fingers (steal), Crown Defender (crown win).
- **Winning and absorbing:** Top of the Orchard (win), Big Appetite, Juice Hunter (25 absorbed).
- **Within one match:** Power Player (all four power-ups), Untouchable (become King without
  being absorbed).
- **Matches finished:** Regular (10), Veteran (50).
- **Wardrobe:** Fashionista (own 5 cosmetics), Dressed to Impress (wear a complete set).

**Personal bests:** most XP, most fruit, most absorbed, longest crown hold, most coins, best
finish, fastest King.

**Lifetime statistics:** 17 counters (matches, wins, fruit, absorptions, crowns, time played, …).

**Wardrobe and Shop** (menu → Wardrobe): the live 3D fruit is on the left (bottom sheet layout
on phones).
- Drag to spin the fruit, and pick any evolution stage to preview.
- The shop has tabs for skins, hats, faces, outfits and sets.
- Selecting an item tries it on immediately. Leaving the Wardrobe reverts anything you don't own
  or didn't equip.
- Buying takes two taps (Buy → Confirm). It shows the coin cost and a "Need N more" state, and
  ends with an unlock celebration: card stamp, confetti, a cheer and a sound.

**Trophies** (menu → Trophies):
- Achievements with progress bars, rewards and unlock dates.
- Records: personal bests and lifetime statistics.
- Menu badges count unlocks you haven't seen yet.

**Saves:** LocalStorage, versioned (`kingfruit.profile.v2`), validated on load. A corrupted or
tampered save falls back safely, and Phase 2 coin balances (v1) are migrated. If storage is
unavailable, the game keeps working for the session.

## 2f. Phase 6 scope (built): polish and optimisation

Phase 6 adds feel, sound and robustness. The only rule change is the **Dash**, added during
the owner's review (below).

- **Dash (owner review request, 2026-12-18): "the other fruit absorb me and I'm slower; give
  me a way to protect myself".** Bigger stages are faster (6.2 → 7.45 m/s), so a small fruit
  could not outrun a hunter. Everyone, player and bots, now has a Dash. The numbers live in
  `DASH` (`gameplay/MatchConfig.ts`).
  - **Controls:** `Shift` on a keyboard. On touch devices, a **Dash** button sits above-left
    of Hop, or above Hop on phones narrower than 380 px.
  - **Effect:** a 0.3 s burst at 2.1× top speed that starts at full speed. Then a 5 s cooldown,
    shown as a ring on the button or on the HUD chip (bottom left on desktop).
  - **Protection:** starting a dash clears any absorb progress on you, and nobody can absorb a
    dashing fruit.
  - **Crown:** the holder can't dash. The crown is heavy, and this keeps the crown contest
    unchanged.
  - **Bots** use exactly the same rule. They dash only to escape: when absorb progress on them
    passes 30%, or when a threat is within 1.2 m while they flee.
  - **Help text:** the danger tip and the "Escape!" meter say "Shift to dash" or "Tap Dash".
    On touch screens, match tips wait until the control hints have gone, since they share the
    same space.

- **Music** (`src/audio/Music.ts`): procedural tracks for the menu, the match and the crown
  phase (the match theme, faster), plus a results loop, a victory fanfare and a defeat phrase.
  Tracks crossfade. Pause ducks the music. Music and sound effects have separate volume sliders
  (Settings); the "Coming soon" tag on Music is gone. Audio starts on the first tap or key, as
  browsers require.
- **Effects:** pickup flash and ring; an evolution light column; crown sparkles; Fruit Magnet
  motes; victory fireworks; pond ripples and splashes. See ART_DIRECTION §12.
- **Mobile:**
  - The joystick follows the thumb past its rim, so you can reverse without lifting. Its size
    scales with the screen (48–72 px of travel), and the dead zone is smaller (8%).
  - Pinch zoom (including iOS Safari gestures), double-tap zoom, long-press menus, text selection
    and page dragging are blocked. Scrollable panels still scroll.
- **Adaptive quality:** if frames average slower than ~45 fps over 2 s, the render resolution
  steps down by 10%, to 60% at most. After three smooth windows (~58 fps) it steps back up. The
  `?debug` overlay shows the current scale. This sits on top of the existing Low / Medium / High
  tiers (Settings → Quality, Auto by default).
- **There is no character selection.** The game is designed around evolving from Cherry to
  King, and every match starts as a Cherry. The Wardrobe's fruit picker previews cosmetics on
  every stage, and that is where the "character" polish went.

## 3. Core loop *(original proposal; superseded by §2d for Phase 4)*

1. **Spawn** as a Cherry at a random path entrance.
2. **Collect** fruit juice drops scattered around the map. Filling the juice meter **evolves** you
   into the next fruit.
3. **Contest** the crown: it spawns on the Royal Platform cushion. Grab it by touching it. While you
   hold it your score ticks up, but you move slightly slower and glow (visible to everyone).
4. **Steal**: bumping into the crown holder with a dash knocks the crown loose (it pops into the air
   and lands nearby).
5. **Win**: highest crown time at the end of the match. Reaching King Watermelon grants a crown-time
   multiplier.

## 4. Evolution chain *(original proposal; Phase 3 implemented the chain itself, see §2c for the real numbers; the specials below are still proposals)*

| Stage | Fruit | Size | Speed | Special |
| --- | --- | --- | --- | --- |
| 1 | Cherry | 1.0× | Fastest | Double hop |
| 2 | Strawberry | 1.15× | Fast | Short dash |
| 3 | Orange | 1.3× | Medium | Bounce-bump (knocks rivals back) |
| 4 | Mango | 1.45× | Medium | Slide |
| 5 | Pineapple | 1.6× | Slower | Spiky shield (brief steal immunity) |
| 6 | **King Watermelon** | 1.9× | Slowest | Royal stomp, crown-time multiplier |

Bigger fruits are easier to hit and slower, so smaller players keep a chance to steal.

## 5. AI opponents *(original proposal; built in Phase 4, see §2d)*

- 5–7 AI fruits per match with simple utility-based behaviour: *forage* (collect juice), *contest*
  (go for the crown), *chase* (pursue the holder), *flee* (when holding the crown).
- They navigate the same path graph and collision world as the player (`physics/Colliders.ts`), and
  use the same character rigs with distinct colours and names.
- Difficulty scales reaction time and decision noise, never speed cheats.

## 6. Power-ups *(original proposal; Phase 4 built a different set, see §2d)*

| Power-up | Effect | Visual |
| --- | --- | --- |
| Sugar Rush | +40% speed for 5 s | Sparkle trail |
| Jelly Shield | Blocks one steal | Wobbly translucent bubble |
| Magnet Leaf | Pulls nearby juice drops | Spinning leaf |
| Seed Shot | Stuns the first rival hit | Arcing seed projectile |

Power-ups spawn from floating fruit-crates along the paths.

## 7. Controls and feel

- Movement is camera-relative.
- **Auto-follow camera (Phase 6 review, owner request):** while the fruit runs, the camera eases
  round behind its direction of travel, so running "back" toward the camera turns the view and
  shows the way ahead.
  - It builds up over 0.6 s of running, so a quick step back barely moves it. A full 180° turn
    takes about 1.5 s.
  - It pauses for 1.6 s after a manual orbit (drag, Q/E), and runs at half speed with Reduce
    Motion.
  - While a sideways or backward direction is held, the movement frame stays locked. Holding
    S therefore runs in a straight line as the camera swings (no circling). Releasing the
    controls, or a large direction change, re-reads the input relative to the screen.
    Forward-ish directions steer with the camera, so W+D curves round.
  - This replaces the Phase 1 rule "the camera never auto-rotates while steering".
- Max speed 6.2 m/s. Acceleration 26 m/s² and deceleration 22 m/s², with 1.8× when reversing, so
  starts feel snappy and stops feel soft.
- Hop: 7.4 m/s impulse, 26 m/s² gravity, 0.12 s coyote time, 0.14 s input buffer.
- All tuning lives in `MOVE_TUNING` (`src/characters/CharacterController.ts`).

## 8. Map: Fruit Paradise

```
                N (-Z)
                 |  north path
        pond ~~  |
   west --bridge-+-- PLAZA + ROYAL PLATFORM -- east path
        ~~       |
                 |  south path (spawn)
                S (+Z)
```

- **Royal Platform** (origin): two walkable marble tiers (0.42 m steps), four red carpets aligned to
  the compass, eight lantern bollards and four banners. The crown anchor is above the cushion.
- **Pond** (north-west): peanut-shaped, crossed at its waist by an arched bridge on the west path.
- **Orchards**: 12 hand-placed hero trees frame the main views; about 30 more are scattered.
- All layout data lives in `src/world/WorldLayout.ts` (paths, pond SDF, bridge, platform) and
  `src/world/Placement.ts` (deterministic scatter), so a future level editor can generate it.

## 9. Monetisation and platform *(proposal, later phase)*

CrazyGames SDK integration (gameplay start/stop events, midgame ad breaks between matches only,
rewarded ad for a cosmetic). No pay-to-win. Cosmetics: hats, trails, crown skins.
