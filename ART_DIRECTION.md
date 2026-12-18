# King Fruit: Crown Rush — Art Direction

This document is the visual rulebook for the game. It was written after reviewing every image in
`images/`: 31 references across three folders for Phase 1 (§2), 27 UI/UX references in
`images/Phase2-images/` for Phase 2 (§8) and 14 character/effect concepts in
`images/Phase3-images/` for Phase 3 (§9), plus their `README.txt` notes. The references are
**inspiration only**: no reference image, character or layout is copied or shipped. Everything in
the game is modelled and painted procedurally in code.

---

## 1. North star

> **Premium, toy-like 3D fruit characters living in a sun-drenched storybook garden.**

The target feel is a high-end animated film still turned into a playable casual game: soft, rounded,
glossy, warm and readable at a glance on a phone screen.

Three words to test every asset against: **Juicy · Rounded · Alive**.

---

## 2. What the references taught us

### 2.1 `images/Main-character-reference/` (11 images)

The folder note (Urdu) asks for: big, shiny, expressive eyes; cute small hands and feet; glossy fruit
material; natural fruit shape and surface detail; soft shadows and beautiful lighting; cute
expressions and smooth animation.

| Observation across the references | Rule we adopted |
| --- | --- |
| The fruit body *is* the character: the silhouette stays a recognisable fruit, not a humanoid with a fruit head. | Body = the whole fruit. Limbs are small add-ons. |
| Eyes are huge (about 30–40% of face width), glossy, with **two catchlights** (large upper, small lower) and a warm brown or deep-red iris. Some designs add a lash line. | `CartoonEye`: tall oval sclera, painted iris cap, 3 unlit catchlights, body-coloured lids with a dark lash line. |
| Skin reads as wet or glossy: sharp specular plus a soft broad highlight, with a warm rim at the silhouette. | `MeshPhysicalMaterial` with clearcoat plus a Fresnel rim patch (fake subsurface). |
| Natural surface detail is subtle (cherry lenticels, orange pores, strawberry seeds). It's never noisy. | Procedural skin textures with low-contrast detail. |
| Hands are tiny mittens or rounded nubs; feet are bean-shaped shoes in a darker tone of the body colour. | Capsule arms with mitten hands; glossy bean shoes with a flat sole and toe spring. |
| Expressions are simple: open smile, tongue, raised brows, rosy cheeks. | Live-deforming mouth (open/smile/width), brows, blush patches. |
| Cherry-specific: deep crimson with darker poles, curved green stem from a dimple, one glossy leaf. | Implemented exactly that for the hero cherry. |

### 2.2 `images/environment-references/` (14 images)

The folder note asks for an environment as soft, rounded and colourful as the characters, with
no low-poly blocks or Minecraft-like graphics.

| Observation | Rule |
| --- | --- |
| Curving **cobblestone paths** lead the eye to a focal point (houses, a tree, a castle). | Paths curve and all converge on the Royal Platform. |
| **Arched wooden bridges over lily ponds** recur (Lovely Lake, Shadow of the Cherry Trees, Disney oasis). | A peanut-shaped pond with an arched plank bridge, lily pads, lotus and reeds. |
| Tree canopies are **clusters of soft rounded clumps**, lighter on top, darker underneath, often heavy with oversized fruit. | Clumped canopies with vertex-painted gradients and hanging glossy fruit. |
| Dense **flower borders** line paths and water (berry garden, spring wonderland). | Flower patches biased toward path and pond edges, plus a ring around the plaza. |
| Light is warm late-morning sun with soft blue sky fill; shadows are soft and readable, never black. | Warm directional sun, cool hemisphere fill, PCF soft shadows, ACES tone mapping. |
| Depth comes from atmospheric haze and layered rolling hills. | Distance fog plus two rings of rounded hills plus a forest ring. |
| Rounded pine trees (Lovely Lake) add vertical rhythm. | Tiered, scalloped rounded pines in the outer forest. |

### 2.3 `images/King-Fruit-final-character/` (7 images)

The folder note says the watermelon reference is 2D, but the King must be a fully 3D character like
the other fruits.

| Observation | Rule for King Watermelon (future phase) |
| --- | --- |
| Round watermelon body with dark/light green **stripes**; some show the red flesh as a face panel. | Fully modelled round melon with procedural stripe texture; the face sits on the rind (no slice cut-away). |
| **Golden crown** (jewels, finials) and **royal cape** (red/blue with white fur trim) sell the royalty. | Metallic gold crown with ruby and emerald gems; velvet cape with a fur collar, physically animated with a cloth-like vertex wave. |
| Big glossy eyes, blush and a confident smile keep it cute rather than villainous. | Same eye rig as every fruit, plus a slightly heavier brow for authority. |
| Royal props (sceptre, round dais) appear in several references. | The Royal Platform already establishes the throne dais and crown anchor. |

---

## 3. Character rules (all fruits)

1. **Silhouette first.** Each fruit must be identifiable in silhouette at 64 px tall.
2. **Proportions.** Body ≈ 1.1 m tall in-world. Eyes ≈ 0.19 × body radius × 2. Hands and feet
   ≤ 15% of body width.
3. **Shared rig.** Every fruit uses `CartoonEye`, `CartoonMouth`, `createBlush` and `createBrow`
   from `src/characters/parts/`. A new fruit only supplies a `surface(dir)` function (its shape),
   skin material and accessories (stem, leaves, crown).
4. **Materials.** Skin: `MeshPhysicalMaterial` with `clearcoat 1`, `clearcoatRoughness ≤ 0.1`,
   roughness 0.25–0.4, plus `applyRimLight` in a lighter, warmer tone of the skin.
5. **Animation vocabulary** (already implemented for Cherry):
   - Idle breathing (volume-preserving squash), random blinks and occasional double blinks,
     eye wandering, occasional happy hop.
   - Locomotion: step bounce, alternating feet with toe lift, arm swing, forward lean and turn banking.
   - Squash and stretch with a spring (jelly overshoot) on take-off, in the air and on landing.
   - Secondary motion on stems and leaves via springs.
   - Expressions blend from parameters (`happy`, `surprised`) and never switch abruptly.

### The cast (built in Phase 3; see §9 for details)

| Fruit | Shape | Skin | Accessories | Personality |
| --- | --- | --- | --- | --- |
| **Cherry** (done) | Round with a top dimple | Deep crimson, lenticels | Curved stem plus leaf | Cheerful, bouncy |
| **Strawberry** | Rounded heart/cone | Red with embossed golden seeds | Leafy calyx crown | Sweet, shy |
| **Orange** | Sphere | Pitted peel (bump), orange gradient | Nub stem plus leaf | Energetic, loud |
| **Mango** | Kidney/teardrop | Green → yellow → red blush gradient | Short stem plus leaf | Laid-back |
| **Pineapple** | Tall ellipsoid | Diamond scale pattern (displaced) | Spiky leaf crown | Brave, sporty |
| **King Watermelon** | Large sphere | Wavy dark/light stripes | Gold crown, velvet cape with fur trim | Regal but kind |

---

## 4. Environment rules

- **No hard edges.** Rocks are lumpy spheres with flattened bases. Platforms use lathe profiles
  with bevels. Planks are rounded boxes.
- **Composition.** Every view should have a path or line leading toward the platform or the pond.
  Hero trees are hand-placed to frame the spawn view; the rest is a deterministic scatter.
- **Density where it's seen.** Grass tufts and flowers concentrate at path edges, pond banks and the
  plaza ring; open meadow stays calmer so the character reads clearly.
- **Grounding.** Every object sits in baked contact AO painted into the terrain vertex colours, and
  near the player it also casts real-time soft shadows.
- **Life.** Wind sway (grass, flowers, foliage, reeds, banners), drifting petals, pollen motes and
  butterflies. Motion is gentle; nothing jitters.

---

## 5. Lighting and rendering

| Element | Setting |
| --- | --- |
| Sun | `#fff0d4`, intensity 2.6, direction (0.55, 0.82, 0.42); 2048² shadow map following the player, PCF with radius 2.5 |
| Sky fill | Hemisphere `#cfe8ff` / `#4a7a30`, intensity 0.75 |
| Reflections | PMREM environment from the same gradient sky, a green ground disc and two soft light panels, so glossy fruit reflects sky above and meadow below |
| Tone mapping | ACES Filmic, exposure 1.0 (`?tm=agx` / `?tm=neutral` for comparison) |
| Post | Very gentle bloom (strength 0.16, threshold 1.25, so only true highlights glow), +8% saturation, slight warm grade, soft vignette |
| Fog | Linear `#bfe3f2`, 55 → 210 m (atmospheric depth only) |

**Avoid:** heavy bloom, pure-black shadows, high-contrast noise textures, flat unlit colours,
grey or desaturated palettes, and sharp low-poly facets.

---

## 6. Palette

| Role | Hex |
| --- | --- |
| Cherry skin (mid / dark) | `#d91b2c` / `#7d0818` |
| Leaf / stem | `#4ea52f` / `#3f7524` |
| Meadow (light / mid / dark) | `#68b03c` / `#4a9531` / `#327a28` |
| Cobblestone | `#c4b8a3` – `#a99a82` on mortar `#9e865c` |
| Water (shallow / deep) | `#56cbbf` / `#0f6f94` |
| Wood | `#b9824f`, `#a9733f`, `#c99561` |
| Royal gold | `#f0bf55` (metal), `#e6b44a` (cloth trim) |
| Royal red | `#b3142d` (carpet), `#a8102c` (velvet) |
| Marble | `#e3d6bd` / `#cdbd9e` |
| Blossom | `#ef8fb5` → `#fff0f6` |

---

## 7. UI direction (summary)

The full UI/UX direction, derived from the Phase 2 references, is in **§8**. In short: chunky,
layered "candy" components in royal gold, forest green, lime, cream and cherry red over the live
3D world; Fredoka throughout; no glassmorphism or `backdrop-filter`; the HUD stays minimal.

---

## 8. Phase 2: UI/UX direction

Written after reviewing all 27 images in `images/Phase2-images/` (14 button/UI kits, 10 main
menus, 3 loading screens) and its `README.txt`. The note (in Urdu) says the main menu must use the
existing 3D cherry and Fruit Paradise environment; the environment must not be rebuilt. As in
Phase 1, the references are inspiration only: no element, icon or layout is copied, and none of
the images are shipped.

### 8.1 What the references taught us

| Observation | Rule we adopted |
| --- | --- |
| Buttons are **thick, layered and tactile**: an outline rim, a gradient face, a glossy highlight across the top half, and a solid darker "lip" underneath that sells depth (Cartoon game UI set, gold/green buttons, Magic Farm). | `.kf-btn`: 0.13em outline rim, three-stop gradient face, gloss pseudo-element, a 0.24em solid lip plus a soft drop shadow. On press the button moves down and the lip shrinks. |
| Primary actions are **big, warm and centred**, usually gold/orange or green pills with white outlined text (Tile Fruits, Simply Crush, Fishdom, Bloom Me). | One dominant golden **PLAY** pill with a play glyph, a gentle breathing scale and a periodic shine sweep. |
| Logos are **chunky rounded letters** with a dark outline, an extruded lower edge, a highlight band, a halo that separates them from the scene, plus fruit and leaf ornaments (Merge Gardens, Tile Fruits, Juicy Gems, Bloom Me). | Layered SVG logo: cream halo → brown extrusion → outline → deep-gold bevel → gold gradient face → gloss band; a jewelled crown tucked behind the title; "CROWN RUSH" on a curved cherry ribbon with leaf-tipped tails; a cherry pair and sparkles. |
| Panels are **framed cards**: warm frame (wood or gold), light cream/parchment interior, a ribbon or plaque title overlapping the top edge, a round red close button on the corner (Settings popups, Bird's Revenge, Magic Farm, Flat forest GUI). | `Modal`: gold rim with a brown outline and rivets, cream interior, forest-green (or cherry) stitched ribbon with folded tails, red round close button. |
| Settings use **pill toggles, chunky sliders with round knobs and segmented choices** rather than web form controls (Muhammad Naeem settings, Colorful Casual GUI options). | Custom segmented control (lime selected state), pill switch with a cream knob, range slider with a lime fill and a gold knob. |
| Currency is a **coin icon overlapping the left end of a dark pill** with a bold number (wooden kit, Interface Elements). | `CoinCounter`: embossed-crown gold coin overlapping a forest-green pill. |
| Secondary entries are **round medallions** with a coloured illustration inside, often with a small badge (Bloom Me, Fantasy UI, Bird's Revenge trophies). | Round forest-green discs with a gold rim, a multi-colour illustration (royal hat for Wardrobe, trophy for Trophies) and a tilted red **SOON** badge. |
| Main menus put the **character in the scene** and the logo in open sky, with the Play button low and central (Merge Gardens, Fishdom, Coco Loco, Juicy Match). | The menu *is* the live 3D garden: the cherry stands at the foot of the red carpet with the Royal Platform and golden halo behind it, logo top-left (landscape) or top-centre (portrait). |
| Loading screens show the **logo, a mascot, a framed progress bar with stripes and a percentage**, over an illustrated garden (Merge Gardens, Fruit Archery, FruitGame). | Illustrated sky/hills/flowers/leaf-and-cherry corners, the logo, a hopping 2D cherry mascot drawn to match the 3D hero, a gold-framed striped progress bar, a status line and rotating tips. |
| Dark "fantasy" kits (Fantasy UI Concept, Mike / Creative Mints) feel too heavy for our sunny garden. | Not used: all surfaces stay warm and light, and dark green is used only as an accent (plates, ribbons, the coin pill). |

### 8.2 Design tokens (`src/styles/tokens.css`)

| Token | Hex | Use |
| --- | --- | --- |
| Royal gold | `#FFC83D` (hi `#FFE58C`, lo `#F29F1A`, lip `#B8670C`, ink `#7A3F06`) | Primary buttons, frames, coin, Hop button, joystick knob |
| Deep forest green | `#164A35` (hi `#2B7A56`, lo `#0F3A28`, ink `#0B2A1D`) | Text, ribbons, plates, coin pill, medallions |
| Fresh lime green | `#8DD94A` (hi `#C4F37F`, lo `#5AAE2C`, ink `#285F14`) | Confirm buttons, selected states, progress fills, switches |
| Warm cream | `#FFF4D6` (hi `#FFFCF2`, lo `#F1DBA6`, well `#EAD19A`) | Panel interiors, secondary buttons, hint chips |
| Cherry red | `#E83B50` (hi `#FF8A99`, lo `#C42339`, ink `#6E0D1D`) | Close buttons, SOON badges, the logo ribbon, highlights in tips |
| Brown outline | `#6B3306` | Outlines on gold elements and the logo |

- **Type:** Fredoka 400/500/600/700 (bundled, OFL). Display text uses 700 with an 8-way outline in
  the element's ink colour plus a downward offset "depth" shadow.
- **Spacing:** 4 / 8 / 12 / 16 / 24 / 32 px. Corner radii are generous (pills, 34 px panels).
- **Edges:** all screens use the `--edge-*` variables, which include the device safe areas.

### 8.3 Components

| Component | File | Notes |
| --- | --- | --- |
| Candy button (gold, green, cream, red, forest; xl/lg/md/sm; round) | `ui/dom.ts`, `styles/ui-kit.css` | Sizes scale with `font-size` (all depths in `em`). Hover lifts, press sinks. |
| Modal panel with ribbon title and close button | `ui/Modal.ts` | Built once; `open()`/`close()` toggle classes; Esc and the scrim dismiss it. |
| Segmented control, pill switch, slider | `ui/SettingsPanel.ts` | Real `<button role=radio/switch>` and `<input type=range>` for accessibility. |
| Coin counter, current-fruit badge | `ui/components.ts` | In use. |
| XP bar, match timer, leaderboard, ability button | `ui/components.ts` | **Prepared for later phases**, styled, not shown in gameplay. Preview with `?debug&uikit`. |
| Logo, cherry mascot, icon set | `ui/art/*.ts` | Original hand-written SVG; every instance gets unique gradient ids. |

### 8.4 Layout rules

- **Landscape** (aspect > 1.05): menu column on the left (logo → Play → feature discs), centred
  vertically; the 3D cherry is pushed right with a projection view offset; coins and settings sit
  top-right. A soft forest-green gradient on the left edge keeps the UI readable.
- **Portrait:** logo at the top, cherry in the middle, Play and feature discs at the bottom.
- **Short landscape phones** (height ≤ 520 px): every size steps down, and Settings uses two
  columns with stacked segmented controls.
- **HUD:** current fruit (top-left), pause (top-right), nothing in the centre. Touch hints sit at
  the top in portrait and at the bottom centre (between joystick and Hop) in landscape.
- Panels never exceed the visible viewport (`100dvh` minus safe areas); their bodies scroll.
- Touch targets are at least 44 px; menu discs are 56–92 px; Play is about 100 px tall on phones.

### 8.5 Motion

- Entrances: the logo drops in with an overshoot, Play and the discs pop in staggered, the top bar
  slides in. Exits: the logo flies up, the actions drop, everything fades (about 0.45 s).
- Idle: the logo floats, sparkle motes twinkle around it, Play breathes and gets a shine sweep
  every few seconds. In 3D the cherry keeps eye contact, blinks, waves every 7–12 s, hops
  occasionally, and smiles wider while Play is hovered.
- Play → gameplay: the cherry hops, turns to face the throne, and the camera flies from the hero
  shot into the follow camera (1.65 s, ease-in-out). Restart and Main Menu use a short cream
  "veil" with a crown so the teleport is never seen.
- Only `transform` and `opacity` are animated in the menu (composited). Nothing animates inside
  the filtered logo SVG, which would force a repaint every frame. Reduce Motion (setting or OS
  preference) stops the decorative loops and calms the menu camera.

### 8.6 Don'ts (UI)

No emoji icons, no stock web form controls, no glassmorphism or `backdrop-filter`, no heavy bloom
behind the UI, no grey/flat buttons, no fake numbers (scores, timers, XP) before those systems exist,
and no "coming soon" feature that pretends to work.

---

## 9. Phase 3: the fruit cast, collectibles and effects

Written after reviewing all 14 PNGs in `images/Phase3-images/` (6 character panels, 6 gameplay and
effect scenes, 2 contact sheets) and its `README.txt`. The note says these are AI-generated concepts
for guidance, the approved cherry must stay as it is, the crown is a cosmetic marker of the final
evolution (not the Phase 4 objective), and none of them may ship.

### 9.1 What the references taught us

| Observation | Rule we adopted |
| --- | --- |
| All six share one face: big brown eyes with two catchlights, short brows, rosy blush, a small open smile with a tongue. | One rig (`characters/FruitCharacter.ts`) gives every fruit the same eyes, brows, blush, live mouth, mitten hands and shoes; only the body, skin and accessories differ. |
| Limbs match the fruit (red mittens on the strawberry, orange on the orange, green on the King) and the shoes are two-tone sneakers with a cream sole. | Limb and shoe colours come from each design; new fruits get a cream sole. The approved cherry keeps its Phase 1 shoes. |
| Strawberry: tapered heart, golden seeds sitting in small pits, a leafy calyx. | Heart-cone surface; seeds painted on a staggered lattice (wider toward the poles so they stay round), with a matching bump map for the pits; a two-ring calyx that stands up from a rounded top. |
| Orange: dimpled peel, stem and a single leaf. | Pore texture plus bump map, five-sepal calyx, stem and leaf. |
| Mango: asymmetric, tilted, golden-to-coral gradient. | Tilted teardrop with a soft "beak" low on one side; painted yellow → orange → coral blush. |
| Pineapple: geometric diamond scales with a mark in each, tall leafy crown. | One diamond lattice drives both the geometry displacement and the painted texture (grooves, star mark per scale); scales calm down around the face; three tiers of folded blades. |
| King Watermelon: wavy dark stripes, jewelled gold crown, red cape with white fur, gold chain with a ruby. | Painted wavy stripes; metallic crown (spikes, tip balls, ruby/emerald/sapphire), velvet cape with sheen and vertical folds, lumpy ermine trim, gold chain and ruby clasp. The cape is animated (flutter, lift in the air). |
| Collectibles are small, glossy versions of each fruit plus a shining golden one, with a soft glow underneath. | Miniatures reuse the character shapes and skin textures; a soft contact shadow and an additive glow ring under each; the golden fruit is polished metal with rising glints. |
| Pickups splash juice droplets and sparkles; evolutions are a short pink-and-gold sparkle swirl with a glow; the King's celebration has confetti. | Juice droplets in the fruit's colour plus sparkles; anticipation glow and spiralling sparkles, then a burst and a ground ring; gold and red confetti and slow golden motes around the King. |

### 9.2 Rules

- **Silhouette first:** every stage must read at HUD-portrait size and from the gameplay camera
  behind and above the fruit (checked in `screenshots/phase-3/`). Tops that matter (strawberry
  calyx, pineapple crown, King's crown) must rise above the body's shoulder line.
- **Same material language:** glossy `MeshPhysicalMaterial` with clearcoat and the warm rim patch;
  peels and scales add a bump map instead of more geometry.
- **Effects stay controlled:** the evolution glow is a soft orb that fades to nothing at its edge
  (a hard Fresnel rim read as a soap bubble and was removed); colours stay below the bloom
  threshold, so effects never wash out the screen. Particle counts scale with the quality tier and
  Reduce Motion.
- **Portraits:** each fruit has a 2D portrait (`ui/art/FruitPortraits.ts`) drawn to match its 3D
  model, using the same face as the cherry mascot. The HUD, the "next fruit" icon and the evolution
  banner use them.
- **Celebration UI** follows §8: the "KING FRUIT!" title uses the logo's layered gold lettering,
  with soft rotating rays and a cream caption. It sits above the King, never on top of him.

## 10. Phase 4: competition, power-ups, the Golden Crown and results

Written after reviewing `images/Phase4-images/` (competitive gameplay, power-ups, UI/UX and the
contact sheets) and its `README.txt`. The note says these are AI-generated concepts, the Phase 1–3
art and the Phase 2 UI system are the foundation, the objective crown must be distinct from King
Watermelon's cosmetic crown, UI numbers in the concepts are illustrative only, and none of the
images may ship. None were copied, traced or imported.

### 10.1 What the references taught us

| Observation | Rule we adopted |
| --- | --- |
| Rivals are the same glossy fruit mascots as the player, spread out with clear spacing. | Opponents reuse the six approved models (no new species); each gets an original name, a colour (name tag dot, leaderboard dot) and readable spacing at spawn. Far opponents are baked low-detail statues of the same models, so they still read as the characters. |
| The chase is playful: a bigger fruit pursuing a smaller one, no weapons, no impact effects. | Absorption is a soft "slurp": the smaller fruit shrinks into a juice-and-sparkle burst and pops back elsewhere later. Danger is communicated with colour (red name tag, red vignette, "Escape!" meter), never with blood, hits or shake. |
| Power-ups: cyan winged lightning orb, gold shield badge, red horseshoe magnet with silver tips, violet double-star charm, hovering over a soft ring. | Four procedural models (extruded shapes with bevels, glossy physical materials) built in `gameplay/PowerUps.ts`, each with its own colour, a slow spin and bob and a coloured glow ring. Active effects: a Fresnel bubble for the shield, a trail of cyan glints at the feet for speed, violet and gold stars above the head for Double XP, fruit flying in for the magnet. |
| The objective crown floats above the red cushion on the existing platform inside a vertical column of gold light. | The Golden Crown is the King's crown shape at about twice the size with a warm aura, descending slowly inside an additive gold beam over the unchanged platform. When held it floats high above the holder's head with a brighter aura, clearly separate from the King's cosmetic crown. |
| HUD concepts: portrait and XP bar top-left, a compact centred timer, a small rank panel top-right, a gold defence bar at the top centre, nothing in the middle of the screen. | The Phase 2 HUD is kept and extended: timer and crown objective pill (with a gold defence bar and seconds) in the top centre, rank plus a compact live leaderboard top-right, power-up timers under the XP bar, name tags over rivals, an edge arrow toward the crown. The play area stays clear; joystick and Hop are never covered. |
| Victory: big gold "VICTORY" banner over green, the King with confetti, two stat cards, a dominant gold Play Again and a quieter Main Menu. Defeat: friendly "TRY AGAIN", hopeful mascot, the winner shown small. | Results reuse the Phase 2 panel style: laurel banner, the winner's portrait medal (crowned), a badge for how the match was won (Crown defended / Time-out win), real stats only (rank, XP, fruit, crown time, match time), top five plus the player, the ranking rule, gold Play Again and cream Main Menu. |

### 10.2 Rules

- **One rig, many rivals:** opponents use shared geometry and materials. Near opponents are full
  animated rigs from a small pool per stage; distant ones are instanced statues with simple
  instance-matrix animation (bounce, squash, lean). There is no per-opponent renderer, scene or loop.
- **Readable at a glance:** the name tag colour says it all: red means bigger (danger), green
  means smaller (prey), cream means same stage. A gold crown icon marks the holder.
- **Glow budget:** beams, rings and auras are additive but kept below the bloom threshold except
  for the crown's small aura; nothing flashes full-screen. Reduce Motion stops the rays and pulses.
- **Results never invent anything:** every number on the results screen comes from the match.

## 11. Phase 5: cosmetics, the Wardrobe and rewards

No Phase 5 reference images were supplied (`images/` has no Phase 5 folder, and nothing was
attached to the brief). The shop follows the Phase 2 UI references and design system instead:
cream cards inside the gold-rimmed panel, the forest-green ribbon, candy buttons, and the casual
mobile-shop conventions seen in those references. Those conventions are rarity-tinted item tiles,
gold price tags, a green "Equipped" tag, a red "New" badge and a lock or trophy tag.

### 11.1 Rules

- **Cosmetics are part of the character, not stickers.** Every accessory is built procedurally
  and fitted to each fruit's own surface function. A headband hugs the cherry's round head, the
  mango's tilted top and the pineapple's barrel; the Royal Cape drapes from each body's
  shoulders; the eye patch replaces the eye it covers.
- **Same material language as the fruit:** glossy physical materials with clearcoat and the warm
  rim. Cloth uses sheen (felt, velvet, ribbon), gold is metal, glass is a faint transparent lens.
  Cloth tails, capes, wings and the parrot move with the fruit's own motion: they flutter when
  running and lift in the air.
- **Silhouette and identity:** hats sit on the head and may hide the stem or leaves (Captain Hat,
  Royal Crown). Crowns that sit beside the stem (Little Gold Crown) or around it (Golden Laurel)
  keep it. On King Watermelon a hat or crown replaces his own crown, and the Royal Cape or Ninja
  Sash replaces his cape. Size, collision and readability for gameplay never change.
- **Skins recolour, they don't repaint.** A shader patch shifts hue, saturation and brightness,
  or tints by luminance, after the painted skin is sampled. Seeds, pores, stripes and scales keep
  their detail. Eyelids follow the skin; limbs and shoes keep their own colours. Classic is the
  untouched Phase 1–4 material.
- **Sets read at a glance:** Golden (gold and pearls), Royal (violet velvet, amethyst, ermine),
  Ninja (red cloth, steel, charcoal, midnight stars), Pirate (aubergine felt, gold trim, scarlet
  parrot).
- **Item art (SVG)** follows the Phase 2 illustration style: an outlined shape, a two- or
  three-stop gradient and one soft highlight. Skins are shown as a glossy cherry swatch.
- **Celebrations stay friendly and short:** a card stamp ("Unlocked!") with a shine sweep,
  confetti and a sparkle burst on the 3D fruit, a cheer, a coin and chime sound. Results count
  coins up, and achievement chips pop in one after another. No full-screen flashes.
- **Never invented:** the shop shows real prices and the real balance. Results show the coins this
  match actually paid. Trophies show real progress and unlock dates.

## 12. Phase 6: polish, effects and audio

No new reference images were supplied for Phase 6. Everything below extends the existing
direction; no characters or environments were redesigned.

### 12.1 Effects

- **One particle system.** Every new effect uses the existing pooled particle system (two draw
  calls in total) and a small pool of 8 flat pulse rings. Counts scale with the quality tier and
  are reduced by Reduce Motion.
- **Fruit pickup:** juice droplets and sparkles, plus a quick soft flash and a ground ring in the
  fruit's colour (gold for golden fruit).
- **Evolution:** the anticipation glow and burst, plus a rising column of gold and fruit-coloured
  light and a ground wave.
- **Golden Crown:** gold stars orbit the crown once it has landed or is held, in addition to its
  aura and beam.
- **Power-ups:** the shield bubble, speed glints and Double XP stars, plus red and silver motes
  drawn inward for the Fruit Magnet.
- **Victory:** confetti plus a fireworks show for the player's win, with sparks in 7 colours. Most
  sparks are alpha-blended so the colours survive a bright daytime sky; additive glints add
  sparkle. Rockets rise behind the winner as seen from the results camera, which settles into a
  flatter, more cinematic angle with the sky in frame. The show lasts 8 s (4 s with Reduce Motion).
- **Environment:** slow ripples and an occasional fish-jump splash on the pond, added to the
  existing pollen, petals, butterflies, wind and water.
- **Guardrails:** nothing flashes the whole screen, and bloom stays restrained. All of these run
  on game time, so they freeze when the game is paused.

### 12.2 UI motion

- **Buttons:** candy buttons get a light shine sweep on hover and on keyboard focus.
- **Shop and Trophies:** cards stagger in when a tab opens (not on every tap), and Trophies rows
  stagger in.
- **Wardrobe:** the fruit picker shows the previewed fruit's name and stage.
- **Menu:** the coin counter counts up and bounces when you return with new coins.
- Reduce Motion turns all of these off.

### 12.3 Audio direction

- **Music:** original, procedural, cheerful and light. It is written as note patterns and played
  with small Web Audio synths (marimba plucks, a bell lead, a soft square lead, a warm pad,
  bouncy bass, light kit). There are no audio files and nothing is sampled or licensed.
- **Menu:** gentle, F major, 92 BPM.
- **Match:** bouncy, C major, 116 BPM. When the Golden Crown appears the same theme continues
  faster with a driving beat (128 BPM).
- **Results:** a calm loop. A brass-and-bell fanfare plays for a victory; a soft phrase that
  lifts at the end plays for a defeat.
- **Pause** muffles and softens the music.
- **Sound effects** stay short and friendly. The victory and defeat sounds are non-melodic, so
  they never clash with the music.
