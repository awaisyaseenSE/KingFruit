import { ACHIEVEMENTS, BESTS, COSMETICS, type StatKey } from '../progression/Catalog';
import type { ProfileStore } from '../progression/Profile';
import { coinArt, glyph } from './art/icons';
import { cosmeticArt, medalGlyph } from './art/CosmeticArt';
import { Modal } from './Modal';
import { button, h } from './dom';

const STAT_ROWS: Array<{ key: StatKey; label: string; time?: boolean }> = [
  { key: 'matches', label: 'Matches finished' },
  { key: 'wins', label: 'Wins' },
  { key: 'crownWins', label: 'Crown victories' },
  { key: 'timeoutWins', label: 'Time-out victories' },
  { key: 'podiums', label: 'Top 3 finishes' },
  { key: 'fruit', label: 'Fruit collected' },
  { key: 'golden', label: 'Golden fruit' },
  { key: 'evolutions', label: 'Evolutions' },
  { key: 'kings', label: 'Times crowned King' },
  { key: 'absorbs', label: 'Rivals absorbed' },
  { key: 'timesAbsorbed', label: 'Times absorbed' },
  { key: 'captures', label: 'Crowns claimed' },
  { key: 'steals', label: 'Crowns stolen' },
  { key: 'crownTime', label: 'Time holding the crown', time: true },
  { key: 'powerups', label: 'Power-ups used' },
  { key: 'coinsEarned', label: 'Coins earned' },
  { key: 'playTime', label: 'Time played', time: true },
];

const fmtTime = (s: number): string => {
  const t = Math.round(s);
  if (t < 60) return `${t}s`;
  const m = Math.floor(t / 60);
  if (m < 60) return `${m}m ${String(t % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
};
const fmt = (n: number): string => Math.floor(n).toLocaleString('en-US');

/**
 * Trophies: achievements (with progress, rewards and unlock dates) and records (personal
 * bests and lifetime statistics). Everything shown comes from the saved profile; nothing is
 * invented for empty profiles ("—" until a record exists).
 */
export class TrophiesPanel {
  readonly modal: Modal;
  private readonly tabs: HTMLButtonElement[] = [];
  private readonly summary: HTMLDivElement;
  private readonly list: HTMLDivElement;

  constructor(
    host: HTMLElement,
    private readonly profile: ProfileStore,
  ) {
    this.modal = new Modal(host, { title: 'Trophies', className: 'trophies' });
    this.modal.onDismiss = () => this.modal.close();
    const bar = h('div', 'trophies__tabs');
    for (const [id, label, icon] of [
      ['achievements', 'Achievements', 'star'],
      ['records', 'Records', 'clock'],
    ] as const) {
      const b = button({ label, icon, variant: 'cream', size: 'sm', sound: 'tick', className: 'trophies__tab', onClick: () => this.setTab(id) });
      b.dataset.tab = id;
      this.tabs.push(b);
      bar.append(b);
    }
    this.summary = h('div', 'trophies__summary');
    this.list = h('div', 'trophies__list');
    this.modal.body.append(bar, this.summary, this.list);
    this.modal.footer.append(button({ label: 'Done', variant: 'green', size: 'md', sound: 'close', onClick: () => this.modal.close() }));
  }

  open(tab: 'achievements' | 'records' = 'achievements'): void {
    this.setTab(tab);
    this.modal.open();
    this.profile.markSeen('achievements');
  }

  private setTab(t: 'achievements' | 'records'): void {
    for (const b of this.tabs) b.classList.toggle('is-active', b.dataset.tab === t);
    if (t === 'achievements') this.renderAchievements();
    else this.renderRecords();
    this.list.scrollTop = 0;
  }

  private renderAchievements(): void {
    const p = this.profile.get();
    const done = ACHIEVEMENTS.filter((a) => a.id in p.achievements).length;
    this.summary.innerHTML = `<span class="trophies__count"><b>${done}</b> / ${ACHIEVEMENTS.length} unlocked</span>
      <span class="trophies__bar"><span style="transform:scaleX(${(done / ACHIEVEMENTS.length).toFixed(3)})"></span></span>`;
    // Unlocked first (newest first), then in-progress by completion.
    const rows = ACHIEVEMENTS.map((a) => {
      const at = p.achievements[a.id];
      const prog = this.profile.progress(a.id);
      return { a, at, prog, frac: at ? 1 : prog / a.target };
    }).sort((x, y) => (x.at && y.at ? y.at - x.at : x.at ? -1 : y.at ? 1 : y.frac - x.frac));
    this.list.replaceChildren(
      ...rows.map(({ a, at, prog }, i) => {
        const unlock = COSMETICS.find((c) => c.achievement === a.id);
        const isNew = p.unseen.achievements.includes(a.id);
        const el = h('div', `tcard${at ? ' is-done' : ''}${isNew ? ' is-new' : ''}`);
        el.style.setProperty('--i', String(Math.min(i, 12)));
        el.innerHTML = `<span class="tcard__medal">${medalGlyph(a.icon)}</span>
          <span class="tcard__info">
            <b class="tcard__name">${a.name}${isNew ? '<span class="tcard__new">New</span>' : ''}</b>
            <span class="tcard__desc">${a.description}</span>
            ${
              at
                ? `<span class="tcard__date">${glyph('check')} Unlocked ${new Date(at).toLocaleDateString()}</span>`
                : a.target > 1
                  ? `<span class="tcard__prog"><span style="transform:scaleX(${(prog / a.target).toFixed(3)})"></span><i>${fmt(prog)} / ${fmt(a.target)}</i></span>`
                  : '<span class="tcard__todo">Not yet</span>'
            }
          </span>
          <span class="tcard__reward"><span class="tcard__coin">${coinArt()}</span>+${a.reward}${unlock ? `<span class="tcard__item" title="Unlocks ${unlock.name}">${cosmeticArt(unlock.id)}</span>` : ''}</span>`;
        return el;
      }),
    );
  }

  private renderRecords(): void {
    const p = this.profile.get();
    this.summary.innerHTML = p.stats.matches
      ? `<span class="trophies__count"><b>${fmt(p.stats.matches)}</b> match${p.stats.matches === 1 ? '' : 'es'} finished</span>`
      : `<span class="trophies__count">Finish a match to set your first records!</span>`;
    const bests = h('div', 'trophies__bests');
    for (const b of BESTS) {
      const v = p.bests[b.id];
      const text = v === undefined ? '—' : b.unit === 's' ? `${v.toFixed(1)}s` : b.unit === '#' ? `#${v}` : b.unit === 'xp' ? `${fmt(v)} XP` : fmt(v);
      bests.append(h('div', `tbest${v === undefined ? ' is-empty' : ''}`, h('b', 'tbest__value', text), h('span', 'tbest__label', b.label)));
    }
    const stats = h('dl', 'trophies__stats');
    for (const r of STAT_ROWS) {
      const v = p.stats[r.key];
      stats.append(h('dt', '', r.label), h('dd', '', r.time ? fmtTime(v) : fmt(v)));
    }
    this.list.replaceChildren(h('h4', 'trophies__heading', 'Personal bests'), bests, h('h4', 'trophies__heading', 'Lifetime'), stats);
  }
}
