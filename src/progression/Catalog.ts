/**
 * Phase 5: everything the player can unlock, in one place.
 *
 * Cosmetics are purely visual: they never change size, speed, collision, pickup radius or any
 * other gameplay value (see `progression-check`). Every item is obtainable through play, either
 * with coins earned in matches or by unlocking an achievement. There are no real-money purchases.
 */

export type CosmeticSlot = 'skin' | 'head' | 'face' | 'outfit';
export type CosmeticSet = 'golden' | 'royal' | 'ninja' | 'pirate';

export interface SkinLook {
  /** Hue rotation (radians). */
  hue: number;
  /** Saturation multiplier. */
  sat: number;
  /** Brightness multiplier. */
  light: number;
  /** Luminance-preserving tint towards `tint` (0..1). */
  tintMix: number;
  tint: string;
  /** Animated hue sweep (Rainbow). */
  rainbow?: boolean;
  /** Twinkling specks (0..1). */
  sparkle?: number;
  /** Material overrides. */
  metalness?: number;
  roughness?: number;
}

export interface CosmeticItem {
  id: string;
  name: string;
  slot: CosmeticSlot;
  set?: CosmeticSet;
  /** Price in coins; omitted for achievement unlocks and free defaults. */
  price?: number;
  /** Unlocked by this achievement instead of coins. */
  achievement?: string;
  description: string;
  /** Card accent (rarity) colour. */
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  skin?: SkinLook;
}

export const SLOTS: Array<{ id: CosmeticSlot; label: string }> = [
  { id: 'skin', label: 'Skins' },
  { id: 'head', label: 'Hats' },
  { id: 'face', label: 'Faces' },
  { id: 'outfit', label: 'Outfits' },
];

/** The default skin; always owned. Other slots default to nothing. */
export const DEFAULT_SKIN = 'skin-classic';

export const COSMETICS: CosmeticItem[] = [
  /* ------------------------------ Skins ------------------------------ */
  {
    id: 'skin-classic',
    name: 'Classic',
    slot: 'skin',
    rarity: 'common',
    description: 'The fresh, natural look of every fruit.',
    skin: { hue: 0, sat: 1, light: 1, tintMix: 0, tint: '#ffffff' },
  },
  {
    id: 'skin-sunset',
    name: 'Sunset Glaze',
    slot: 'skin',
    price: 100,
    rarity: 'common',
    description: 'Warm peach and coral, like the last light over the orchard.',
    skin: { hue: 0, sat: 1.1, light: 1.1, tintMix: 0.62, tint: '#ff8a4a' },
  },
  {
    id: 'skin-ocean',
    name: 'Ocean Breeze',
    slot: 'skin',
    price: 100,
    rarity: 'common',
    description: 'A cool blue glaze for fruit that love the pond.',
    skin: { hue: 0, sat: 1.15, light: 1.08, tintMix: 0.82, tint: '#2f95ff' },
  },
  {
    id: 'skin-mint',
    name: 'Mint Frost',
    slot: 'skin',
    price: 120,
    rarity: 'rare',
    description: 'Pastel mint with a frosty sparkle.',
    skin: { hue: 0, sat: 0.9, light: 1.18, tintMix: 0.7, tint: '#7ff0c4', sparkle: 0.35 },
  },
  {
    id: 'skin-candy',
    name: 'Candy Pop',
    slot: 'skin',
    price: 120,
    rarity: 'rare',
    description: 'Bubble-gum pink, sweet as it looks.',
    skin: { hue: 0, sat: 1.05, light: 1.15, tintMix: 0.7, tint: '#ff7ac8' },
  },
  {
    id: 'skin-midnight',
    name: 'Midnight',
    slot: 'skin',
    set: 'ninja',
    price: 200,
    rarity: 'epic',
    description: 'Deep indigo with twinkling stars. Silent as a ninja.',
    skin: { hue: 0, sat: 1.1, light: 0.62, tintMix: 0.82, tint: '#5b4bd6', sparkle: 1 },
  },
  {
    id: 'skin-golden',
    name: 'Solid Gold',
    slot: 'skin',
    set: 'golden',
    achievement: 'crown-win',
    rarity: 'legendary',
    description: 'Polished gold for true crown defenders.',
    skin: { hue: 0, sat: 1, light: 1.45, tintMix: 0.92, tint: '#ffc23a', sparkle: 0.45, metalness: 0.55, roughness: 0.24 },
  },
  {
    id: 'skin-rainbow',
    name: 'Rainbow Swirl',
    slot: 'skin',
    price: 600,
    rarity: 'legendary',
    description: 'Every colour of the garden, always on the move.',
    skin: { hue: 0, sat: 1.3, light: 1.12, tintMix: 0.78, tint: '#ff6b6b', rainbow: true, sparkle: 0.4 },
  },

  /* ------------------------------ Hats ------------------------------- */
  {
    id: 'head-little-crown',
    name: 'Little Gold Crown',
    slot: 'head',
    set: 'golden',
    price: 150,
    rarity: 'rare',
    description: 'A tiny gold crown, worn at a jaunty angle.',
  },
  {
    id: 'head-laurel',
    name: 'Golden Laurel',
    slot: 'head',
    achievement: 'king',
    rarity: 'epic',
    description: 'A wreath of golden leaves for those who reached King.',
  },
  {
    id: 'head-royal-crown',
    name: 'Royal Crown',
    slot: 'head',
    set: 'royal',
    price: 400,
    rarity: 'legendary',
    description: 'Gold, pearls and amethyst on violet velvet.',
  },
  {
    id: 'head-ninja-band',
    name: 'Ninja Headband',
    slot: 'head',
    set: 'ninja',
    price: 180,
    rarity: 'rare',
    description: 'A red headband with a silver leaf plate and flowing tails.',
  },
  {
    id: 'head-pirate-hat',
    name: 'Captain Hat',
    slot: 'head',
    set: 'pirate',
    price: 250,
    rarity: 'epic',
    description: 'A tricorn hat with gold trim and a proud feather.',
  },

  /* ------------------------------ Faces ------------------------------ */
  {
    id: 'face-eye-patch',
    name: 'Eye Patch',
    slot: 'face',
    set: 'pirate',
    price: 120,
    rarity: 'common',
    description: 'Arr! A friendly pirate patch.',
  },
  {
    id: 'face-monocle',
    name: 'Royal Monocle',
    slot: 'face',
    set: 'royal',
    price: 180,
    rarity: 'rare',
    description: 'A gold monocle on a fine chain.',
  },

  /* ----------------------------- Outfits ----------------------------- */
  {
    id: 'outfit-royal-cape',
    name: 'Royal Cape',
    slot: 'outfit',
    set: 'royal',
    price: 300,
    rarity: 'epic',
    description: 'Violet velvet with an ermine collar.',
  },
  {
    id: 'outfit-ninja-sash',
    name: 'Ninja Sash',
    slot: 'outfit',
    set: 'ninja',
    price: 150,
    rarity: 'rare',
    description: 'A charcoal sash tied with a big knot.',
  },
  {
    id: 'outfit-parrot',
    name: 'Parrot Pal',
    slot: 'outfit',
    set: 'pirate',
    price: 280,
    rarity: 'epic',
    description: 'A cheerful parrot that rides on your shoulder.',
  },
  {
    id: 'outfit-golden-wings',
    name: 'Golden Wings',
    slot: 'outfit',
    set: 'golden',
    achievement: 'first-place',
    rarity: 'legendary',
    description: 'Little golden wings for match winners.',
  },
];

export const COSMETIC_BY_ID = new Map(COSMETICS.map((c) => [c.id, c]));

export const SETS: Array<{ id: CosmeticSet; name: string; color: string; items: string[] }> = [
  { id: 'golden', name: 'Golden', color: '#ffc83d', items: ['head-little-crown', 'skin-golden', 'outfit-golden-wings'] },
  { id: 'royal', name: 'Royal', color: '#8a4fd8', items: ['head-royal-crown', 'face-monocle', 'outfit-royal-cape'] },
  { id: 'ninja', name: 'Ninja', color: '#e83b50', items: ['head-ninja-band', 'outfit-ninja-sash', 'skin-midnight'] },
  { id: 'pirate', name: 'Pirate', color: '#2f6fd1', items: ['head-pirate-hat', 'face-eye-patch', 'outfit-parrot'] },
];

export type Loadout = Record<CosmeticSlot, string | null>;

export const DEFAULT_LOADOUT: Readonly<Loadout> = Object.freeze({ skin: DEFAULT_SKIN, head: null, face: null, outfit: null });

/* ==================================================================== */
/* Coins                                                                 */
/* ==================================================================== */

/** Coins for a finished match. Abandoned matches (Restart / Main Menu from pause) earn nothing. */
export const REWARDS = {
  finish: 10,
  /** By final rank (1st, 2nd, 3rd, 4th, 5th). */
  place: [30, 20, 12, 6, 6],
  crownWin: 25,
  timeoutWin: 15,
  /** One coin per this many fruit collected. */
  fruitPerCoin: 3,
  perAbsorb: 3,
  king: 10,
  /** Per crown capture or steal (at most `maxCrownGrabs` count). */
  perCrownGrab: 5,
  maxCrownGrabs: 4,
};

/* ==================================================================== */
/* Achievements                                                          */
/* ==================================================================== */

export type StatKey =
  | 'matches'
  | 'wins'
  | 'crownWins'
  | 'timeoutWins'
  | 'podiums'
  | 'fruit'
  | 'golden'
  | 'absorbs'
  | 'timesAbsorbed'
  | 'evolutions'
  | 'kings'
  | 'captures'
  | 'steals'
  | 'crownTime'
  | 'powerups'
  | 'coinsEarned'
  | 'playTime';

export const STAT_KEYS: StatKey[] = [
  'matches',
  'wins',
  'crownWins',
  'timeoutWins',
  'podiums',
  'fruit',
  'golden',
  'absorbs',
  'timesAbsorbed',
  'evolutions',
  'kings',
  'captures',
  'steals',
  'crownTime',
  'powerups',
  'coinsEarned',
  'playTime',
];

export type BestKey = 'xp' | 'fruit' | 'absorbs' | 'crownTime' | 'coins' | 'rank' | 'kingTime';

/** Personal bests. `lower` = smaller is better (rank, time to King). */
export const BESTS: Array<{ id: BestKey; label: string; unit?: 's' | 'xp' | '#'; lower?: boolean }> = [
  { id: 'xp', label: 'Most XP', unit: 'xp' },
  { id: 'fruit', label: 'Most fruit' },
  { id: 'absorbs', label: 'Most absorbed' },
  { id: 'crownTime', label: 'Longest crown hold', unit: 's' },
  { id: 'coins', label: 'Most coins' },
  { id: 'rank', label: 'Best finish', unit: '#', lower: true },
  { id: 'kingTime', label: 'Fastest King', unit: 's', lower: true },
];

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  reward: number;
  /** Lifetime stat to reach, or a per-match / wardrobe condition checked by `Rewards`. */
  stat?: StatKey;
  target: number;
  icon: 'fruit' | 'basket' | 'star' | 'crown' | 'trophy' | 'bolt' | 'shield' | 'clock' | 'sparkle' | 'hanger' | 'gem' | 'mouth';
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-fruit', name: 'First Bite', description: 'Collect your first fruit.', reward: 10, stat: 'fruit', target: 1, icon: 'fruit' },
  { id: 'fruit-100', name: 'Fruit Basket', description: 'Collect 100 fruit.', reward: 40, stat: 'fruit', target: 100, icon: 'basket' },
  { id: 'fruit-1000', name: 'Orchard Keeper', description: 'Collect 1,000 fruit.', reward: 150, stat: 'fruit', target: 1000, icon: 'basket' },
  { id: 'evolve', name: 'Growing Up', description: 'Evolve into a bigger fruit.', reward: 10, stat: 'evolutions', target: 1, icon: 'sparkle' },
  { id: 'king', name: 'Long Live the King', description: 'Become King Watermelon.', reward: 50, stat: 'kings', target: 1, icon: 'crown' },
  { id: 'crown-capture', name: 'Crown Grabber', description: 'Claim the Golden Crown.', reward: 40, stat: 'captures', target: 1, icon: 'crown' },
  { id: 'crown-steal', name: 'Sticky Fingers', description: 'Steal the Golden Crown from another King.', reward: 50, stat: 'steals', target: 1, icon: 'gem' },
  { id: 'crown-win', name: 'Crown Defender', description: 'Win by holding the crown for 20 seconds.', reward: 100, stat: 'crownWins', target: 1, icon: 'shield' },
  { id: 'first-place', name: 'Top of the Orchard', description: 'Win a match.', reward: 60, stat: 'wins', target: 1, icon: 'trophy' },
  { id: 'absorb-1', name: 'Big Appetite', description: 'Absorb a smaller rival.', reward: 20, stat: 'absorbs', target: 1, icon: 'mouth' },
  { id: 'absorb-25', name: 'Juice Hunter', description: 'Absorb 25 rivals.', reward: 80, stat: 'absorbs', target: 25, icon: 'mouth' },
  { id: 'power-all', name: 'Power Player', description: 'Use all four power-ups in one match.', reward: 40, target: 1, icon: 'bolt' },
  { id: 'golden-10', name: 'Golden Touch', description: 'Collect 10 golden fruit.', reward: 50, stat: 'golden', target: 10, icon: 'star' },
  { id: 'untouchable', name: 'Untouchable', description: 'Become King without being absorbed in that match.', reward: 60, target: 1, icon: 'shield' },
  { id: 'matches-10', name: 'Regular', description: 'Finish 10 matches.', reward: 50, stat: 'matches', target: 10, icon: 'clock' },
  { id: 'matches-50', name: 'Veteran', description: 'Finish 50 matches.', reward: 150, stat: 'matches', target: 50, icon: 'clock' },
  { id: 'fashion', name: 'Fashionista', description: 'Own 5 cosmetics.', reward: 40, target: 5, icon: 'hanger' },
  { id: 'full-set', name: 'Dressed to Impress', description: 'Wear a complete set.', reward: 50, target: 1, icon: 'hanger' },
];

export const ACHIEVEMENT_BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
