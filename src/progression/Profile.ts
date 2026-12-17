import {
  ACHIEVEMENTS,
  ACHIEVEMENT_BY_ID,
  BESTS,
  COSMETICS,
  COSMETIC_BY_ID,
  DEFAULT_LOADOUT,
  DEFAULT_SKIN,
  REWARDS,
  SETS,
  STAT_KEYS,
  type BestKey,
  type CosmeticSlot,
  type Loadout,
  type StatKey,
} from './Catalog';

/**
 * The player's saved progress (LocalStorage, versioned and validated).
 *
 * Coins, owned and equipped cosmetics, achievements, lifetime statistics and personal bests.
 * A corrupted, tampered-with or outdated save never breaks the game: every field is checked on
 * load and anything invalid falls back to its default. Version 1 (Phase 2: coins only) is
 * migrated. Storage failures (private mode, quota) are ignored; the game keeps the values in
 * memory for the session.
 *
 * Progress from a match is committed once, when the match ends (`commitMatch`); abandoned
 * matches change nothing.
 */

export type Stats = Record<StatKey, number>;
export type Bests = Partial<Record<BestKey, number>>;

export interface ProfileData {
  version: 2;
  coins: number;
  owned: string[];
  equipped: Loadout;
  /** Achievement id → unlock time (ms since epoch). */
  achievements: Record<string, number>;
  stats: Stats;
  bests: Bests;
  /** Unlocks the player hasn't looked at yet (menu badges, "New" tags). */
  unseen: { achievements: string[]; items: string[] };
}

/** What happened to the player in one finished match (built from real match events). */
export interface MatchRecord {
  rank: number;
  participants: number;
  won: boolean;
  reason: 'crown' | 'timeout';
  xp: number;
  fruit: number;
  golden: number;
  absorbs: number;
  timesAbsorbed: number;
  evolutions: number;
  /** Seconds from GO to becoming King, or -1. */
  kingAt: number;
  captures: number;
  steals: number;
  crownTime: number;
  powerups: number;
  powerupKinds: number;
  duration: number;
}

export interface CoinLine {
  label: string;
  coins: number;
}

export interface MatchRewards {
  coins: number;
  lines: CoinLine[];
  achievements: string[];
  achievementCoins: number;
  newBests: BestKey[];
  /** Cosmetics unlocked by those achievements. */
  items: string[];
}

const KEY_V2 = 'kingfruit.profile.v2';
const KEY_V1 = 'kingfruit.profile.v1';
const MAX_COINS = 10_000_000;

const int = (v: unknown, lo: number, hi: number, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback;
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
const ids = (v: unknown, valid: (id: string) => boolean): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && valid(x)))] : [];

export function emptyStats(): Stats {
  return Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Stats;
}

export function defaultProfile(): ProfileData {
  return {
    version: 2,
    coins: 0,
    owned: [DEFAULT_SKIN],
    equipped: { ...DEFAULT_LOADOUT },
    achievements: {},
    stats: emptyStats(),
    bests: {},
    unseen: { achievements: [], items: [] },
  };
}

/** Validate anything (parsed JSON, v1 data, garbage) into a well-formed profile. */
export function sanitizeProfile(raw: unknown): ProfileData {
  const d = defaultProfile();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  d.coins = int(r.coins, 0, MAX_COINS);
  d.owned = [DEFAULT_SKIN, ...ids(r.owned, (id) => COSMETIC_BY_ID.has(id) && id !== DEFAULT_SKIN)];
  const eq = (r.equipped && typeof r.equipped === 'object' ? r.equipped : {}) as Record<string, unknown>;
  for (const slot of ['skin', 'head', 'face', 'outfit'] as CosmeticSlot[]) {
    const id = eq[slot];
    const item = typeof id === 'string' ? COSMETIC_BY_ID.get(id) : undefined;
    if (item && item.slot === slot && d.owned.includes(item.id)) d.equipped[slot] = item.id;
  }
  const ach = (r.achievements && typeof r.achievements === 'object' ? r.achievements : {}) as Record<string, unknown>;
  for (const [id, t] of Object.entries(ach)) if (ACHIEVEMENT_BY_ID.has(id)) d.achievements[id] = int(t, 0, 8.64e15, 1);
  const st = (r.stats && typeof r.stats === 'object' ? r.stats : {}) as Record<string, unknown>;
  for (const k of STAT_KEYS) d.stats[k] = k === 'crownTime' || k === 'playTime' ? (num(st[k], 0, 1e9) ?? 0) : int(st[k], 0, 1e9);
  const b = (r.bests && typeof r.bests === 'object' ? r.bests : {}) as Record<string, unknown>;
  for (const { id } of BESTS) {
    const v = num(b[id], 0, 1e9);
    if (v !== undefined && !(id === 'rank' && v < 1)) d.bests[id] = v;
  }
  const un = (r.unseen && typeof r.unseen === 'object' ? r.unseen : {}) as Record<string, unknown>;
  d.unseen.achievements = ids(un.achievements, (id) => id in d.achievements);
  d.unseen.items = ids(un.items, (id) => d.owned.includes(id));
  return d;
}

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

type Listener = (p: Readonly<ProfileData>) => void;

export class ProfileStore {
  private value: ProfileData;
  private readonly listeners = new Set<Listener>();
  /** False if the last write failed (storage unavailable). */
  saved = true;

  constructor() {
    const v2 = read(KEY_V2);
    if (v2) this.value = sanitizeProfile(v2);
    else {
      // Phase 2 saves only had a coin balance.
      const v1 = read(KEY_V1) as { coins?: unknown } | null;
      this.value = sanitizeProfile(v1 ? { coins: v1.coins } : null);
      if (v1) this.save();
    }
  }

  get(): Readonly<ProfileData> {
    return this.value;
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  owns(id: string): boolean {
    return this.value.owned.includes(id);
  }

  /** Coins still needed to afford `id` (0 = affordable or not for sale). */
  shortfall(id: string): number {
    const price = COSMETIC_BY_ID.get(id)?.price;
    return price ? Math.max(0, price - this.value.coins) : 0;
  }

  /** Buy a cosmetic with coins. Returns false if it isn't for sale, already owned or unaffordable. */
  buy(id: string): boolean {
    const item = COSMETIC_BY_ID.get(id);
    if (!item || !item.price || this.owns(id) || this.value.coins < item.price) return false;
    this.value.coins -= item.price;
    this.value.owned.push(id);
    this.save();
    return true;
  }

  /** Equip an owned cosmetic (or clear a non-skin slot with null). */
  equip(slot: CosmeticSlot, id: string | null): boolean {
    if (id === null) {
      if (slot === 'skin') return false;
      this.value.equipped[slot] = null;
    } else {
      const item = COSMETIC_BY_ID.get(id);
      if (!item || item.slot !== slot || !this.owns(id)) return false;
      this.value.equipped[slot] = id;
    }
    this.save();
    return true;
  }

  markSeen(kind: 'achievements' | 'items', idsSeen?: string[]): void {
    const list = this.value.unseen[kind];
    const next = idsSeen ? list.filter((x) => !idsSeen.includes(x)) : [];
    if (next.length === list.length) return;
    this.value.unseen[kind] = next;
    this.save();
  }

  /** Progress towards an achievement (0..target). */
  progress(id: string): number {
    const a = ACHIEVEMENT_BY_ID.get(id);
    if (!a) return 0;
    if (id in this.value.achievements) return a.target;
    if (a.stat) return Math.min(a.target, Math.floor(this.value.stats[a.stat]));
    if (id === 'fashion') return Math.min(a.target, this.value.owned.length - 1);
    return 0;
  }

  /**
   * Check achievements whose conditions are met (lifetime stats, cosmetics owned, a full set
   * worn, plus the per-match ones passed in). Unlocks them, pays their reward and grants any
   * cosmetic they unlock. Returns the ids unlocked now.
   */
  checkAchievements(matchFlags: string[] = []): string[] {
    const now = Date.now();
    const unlocked: string[] = [];
    const eq = this.value.equipped;
    const fullSet = SETS.some((s) => s.items.every((id) => Object.values(eq).includes(id)));
    for (const a of ACHIEVEMENTS) {
      if (a.id in this.value.achievements) continue;
      let met = false;
      if (a.stat) met = this.value.stats[a.stat] >= a.target;
      else if (a.id === 'fashion') met = this.value.owned.length - 1 >= a.target;
      else if (a.id === 'full-set') met = fullSet;
      else met = matchFlags.includes(a.id);
      if (!met) continue;
      this.value.achievements[a.id] = now;
      this.value.coins = Math.min(MAX_COINS, this.value.coins + a.reward);
      this.value.stats.coinsEarned += a.reward;
      this.value.unseen.achievements.push(a.id);
      unlocked.push(a.id);
      for (const item of COSMETICS) {
        if (item.achievement === a.id && !this.owns(item.id)) {
          this.value.owned.push(item.id);
          this.value.unseen.items.push(item.id);
        }
      }
    }
    if (unlocked.length) {
      // Owning more items can itself complete "Fashionista".
      unlocked.push(...this.checkAchievements(matchFlags));
      this.save();
    }
    return unlocked;
  }

  /**
   * Commit a finished match: coins, lifetime stats, personal bests and achievements.
   * Called exactly once per match by the game when the results appear.
   */
  commitMatch(m: MatchRecord): MatchRewards {
    const lines = matchCoins(m);
    const coins = lines.reduce((a, l) => a + l.coins, 0);
    const p = this.value;
    p.coins = Math.min(MAX_COINS, p.coins + coins);

    const s = p.stats;
    s.matches++;
    if (m.won) s.wins++;
    if (m.won && m.reason === 'crown') s.crownWins++;
    if (m.won && m.reason === 'timeout') s.timeoutWins++;
    if (m.rank <= 3) s.podiums++;
    s.fruit += m.fruit;
    s.golden += m.golden;
    s.absorbs += m.absorbs;
    s.timesAbsorbed += m.timesAbsorbed;
    s.evolutions += m.evolutions;
    if (m.kingAt >= 0) s.kings++;
    s.captures += m.captures;
    s.steals += m.steals;
    s.crownTime += m.crownTime;
    s.powerups += m.powerups;
    s.coinsEarned += coins;
    s.playTime += m.duration;

    const newBests: BestKey[] = [];
    const values: Partial<Record<BestKey, number>> = {
      xp: m.xp,
      fruit: m.fruit,
      absorbs: m.absorbs,
      crownTime: Math.round(m.crownTime * 10) / 10,
      coins,
      rank: m.rank,
      kingTime: m.kingAt >= 0 ? Math.round(m.kingAt * 10) / 10 : undefined,
    };
    for (const b of BESTS) {
      const v = values[b.id];
      if (v === undefined || (!b.lower && v <= 0)) continue;
      const old = p.bests[b.id];
      if (old === undefined || (b.lower ? v < old : v > old)) {
        p.bests[b.id] = v;
        newBests.push(b.id);
      }
    }

    const flags: string[] = [];
    if (m.powerupKinds >= 4) flags.push('power-all');
    if (m.kingAt >= 0 && m.timesAbsorbed === 0) flags.push('untouchable');
    const before = new Set(p.owned);
    const achievements = this.checkAchievements(flags);
    const achievementCoins = achievements.reduce((a, id) => a + (ACHIEVEMENT_BY_ID.get(id)?.reward ?? 0), 0);
    this.save();
    return { coins, lines, achievements, achievementCoins, newBests, items: p.owned.filter((id) => !before.has(id)) };
  }

  /** Debug/test helper (`?debug` only): replace the whole profile (validated). */
  debugReplace(raw: unknown): void {
    this.value = sanitizeProfile(raw);
    this.save();
  }

  private save(): void {
    try {
      window.localStorage.setItem(KEY_V2, JSON.stringify(this.value));
      this.saved = true;
    } catch {
      this.saved = false;
    }
    for (const l of this.listeners) l(this.value);
  }
}

/** The coin breakdown for a finished match (`REWARDS` in Catalog.ts). */
export function matchCoins(m: MatchRecord): CoinLine[] {
  const R = REWARDS;
  const lines: CoinLine[] = [{ label: 'Match finished', coins: R.finish }];
  const place = R.place[m.rank - 1];
  if (place) lines.push({ label: `${ordinal(m.rank)} place`, coins: place });
  if (m.won) lines.push({ label: m.reason === 'crown' ? 'Crown victory' : 'Time-out victory', coins: m.reason === 'crown' ? R.crownWin : R.timeoutWin });
  const fruitCoins = Math.floor(m.fruit / R.fruitPerCoin);
  if (fruitCoins > 0) lines.push({ label: `${m.fruit} fruit collected`, coins: fruitCoins });
  if (m.absorbs > 0) lines.push({ label: `${m.absorbs} rival${m.absorbs === 1 ? '' : 's'} absorbed`, coins: m.absorbs * R.perAbsorb });
  if (m.kingAt >= 0) lines.push({ label: 'Became King', coins: R.king });
  const grabs = Math.min(R.maxCrownGrabs, m.captures + m.steals);
  if (grabs > 0) lines.push({ label: `Crown grabbed ×${grabs}`, coins: grabs * R.perCrownGrab });
  return lines;
}

export const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};
