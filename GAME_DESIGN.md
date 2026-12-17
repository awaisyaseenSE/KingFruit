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
| Camera | Elevated third-person follow with look-ahead, user orbit/zoom, terrain clearance, and foliage that never hides the player. |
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

## 3. Core loop *(proposal for later phases)*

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

## 5. AI opponents *(proposal)*

- 5–7 AI fruits per match with simple utility-based behaviour: *forage* (collect juice), *contest*
  (go for the crown), *chase* (pursue the holder), *flee* (when holding the crown).
- They navigate the same path graph and collision world as the player (`physics/Colliders.ts`), and
  use the same character rigs with distinct colours and names.
- Difficulty scales reaction time and decision noise, never speed cheats.

## 6. Power-ups *(proposal)*

| Power-up | Effect | Visual |
| --- | --- | --- |
| Sugar Rush | +40% speed for 5 s | Sparkle trail |
| Jelly Shield | Blocks one steal | Wobbly translucent bubble |
| Magnet Leaf | Pulls nearby juice drops | Spinning leaf |
| Seed Shot | Stuns the first rival hit | Arcing seed projectile |

Power-ups spawn from floating fruit-crates along the paths.

## 7. Controls and feel

- Movement is camera-relative; the camera never auto-rotates while the player is steering (no
  motion sickness).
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
