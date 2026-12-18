import { ACHIEVEMENT_BY_ID, COSMETICS, COSMETIC_BY_ID, SETS, SLOTS, type CosmeticItem, type CosmeticSlot, type Loadout } from '../progression/Catalog';
import type { ProfileStore } from '../progression/Profile';
import { STAGES } from '../gameplay/Evolution';
import type { FruitId } from '../characters/fruits';
import { fruitPortraitSvg } from './art/FruitPortraits';
import { coinArt, glyph, trophyArt } from './art/icons';
import { cosmeticArt } from './art/CosmeticArt';
import { CoinCounter } from './components';
import { button, fromHtml, h, iconButton } from './dom';

export interface WardrobeActions {
  close(): void;
  /** Show this loadout on the 3D preview (try-on; nothing is saved). */
  preview(loadout: Loadout): void;
  /** Show the preview as evolution stage `i`. */
  previewStage(i: number): void;
  /** Spin the preview by a drag of `dx` pixels. */
  rotate(dx: number): void;
  /** A purchase went through (3D celebration, sound). */
  purchased(id: string): void;
  /** An item was equipped (sound, small reaction). */
  equipped(id: string | null): void;
  /** Achievements unlocked by wardrobe actions (Fashionista, full set). */
  achievements(ids: string[]): void;
  /** A purchase failed (not enough coins). */
  denied(): void;
}

type Tab = CosmeticSlot | 'sets';

const TAB_ART: Record<Tab, string> = {
  skin: 'skin-rainbow',
  head: 'head-little-crown',
  face: 'face-monocle',
  outfit: 'outfit-royal-cape',
  sets: 'outfit-parrot',
};

const RARITY_LABEL = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' } as const;

/**
 * Wardrobe & Shop: the live 3D fruit on the left (drag to spin, pick any evolution stage to
 * preview), the shop panel on the right (bottom sheet in portrait). Built once; `open` and
 * `close` only toggle classes and rebuild the card list (its nodes are reused per tab).
 *
 * Selecting a card tries the item on immediately. Buying takes two taps (Buy → Confirm) so
 * coins are never spent by accident. Nothing here costs real money.
 */
export class Wardrobe {
  readonly root: HTMLDivElement;
  private readonly coins: CoinCounter;
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private readonly grid: HTMLDivElement;
  private readonly detailArt: HTMLDivElement;
  private readonly detailName: HTMLHeadingElement;
  private readonly detailMeta: HTMLDivElement;
  private readonly detailText: HTMLParagraphElement;
  private readonly detailActions: HTMLDivElement;
  private readonly toast: HTMLDivElement;
  private readonly stageBtns: HTMLButtonElement[] = [];
  private readonly fruitName: HTMLDivElement;
  private readonly cardPool: HTMLButtonElement[] = [];
  private tab: Tab = 'skin';
  private selected: string | null = null;
  private selectedSet: string | null = null;
  private tryOn: Loadout;
  private confirmId: string | null = null;
  private confirmLeft = 0;
  private toastLeft = 0;
  private enterLeft = 0;
  private coinShown = 0;
  private coinTarget = 0;
  private hideTimer = 0;
  private stage = 0;
  private dragging = false;
  private lastX = 0;
  /** Items unlocked while the wardrobe is open get a shine animation once. */
  private justUnlocked: string | null = null;
  /** Action buttons, built once and shown/relabelled per selection (no listener churn). */
  private readonly btn: Record<'equipped' | 'equip' | 'takeOff' | 'buy' | 'confirm' | 'cancel' | 'need' | 'wearSet' | 'wearing' | 'nothing', HTMLButtonElement>;
  private readonly note: HTMLSpanElement;
  private readonly locked: HTMLDivElement;
  private readonly lockedArt: HTMLSpanElement;
  private readonly lockedTitle: HTMLElement;
  private readonly lockedText: HTMLSpanElement;

  constructor(
    host: HTMLElement,
    private readonly profile: ProfileStore,
    private readonly actions: WardrobeActions,
  ) {
    this.tryOn = { ...profile.get().equipped };
    this.root = h('div', 'wardrobe');
    this.root.hidden = true;

    // Top bar: back, title, coins.
    const back = iconButton({ icon: 'back', variant: 'cream', size: 'md', ariaLabel: 'Back to menu', className: 'wardrobe__back', sound: 'close', onClick: () => actions.close() });
    this.coins = new CoinCounter(0);
    const title = h('div', 'kf-ribbon wardrobe__title', h('h2', 'kf-ribbon__text', 'Wardrobe'));
    const top = h('div', 'wardrobe__top', back, title, this.coins.el);

    // Stage: drag surface + fruit picker.
    const stage = h('div', 'wardrobe__stage');
    const hint = h('div', 'wardrobe__hint', fromHtml(glyph('restart')), 'Drag to spin');
    const fruits = h('div', 'wardrobe__fruits');
    STAGES.forEach((st, i) => {
      const b = h('button', 'wardrobe__fruit');
      b.type = 'button';
      b.dataset.sound = 'tick';
      b.setAttribute('aria-label', `Preview as ${st.name}`);
      b.title = st.name;
      b.innerHTML = fruitPortraitSvg(st.id as FruitId);
      b.addEventListener('click', () => this.setStage(i));
      this.stageBtns.push(b);
      fruits.append(b);
    });
    this.fruitName = h('div', 'wardrobe__fruit-name');
    stage.append(hint, this.fruitName, fruits);
    stage.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      stage.setPointerCapture(e.pointerId);
      hint.classList.add('is-gone');
    });
    stage.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      actions.rotate(e.clientX - this.lastX);
      this.lastX = e.clientX;
    });
    const end = () => (this.dragging = false);
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);

    // Shop panel.
    const tabBar = h('div', 'wardrobe__tabs');
    tabBar.setAttribute('role', 'tablist');
    for (const t of [...SLOTS.map((s) => s.id), 'sets'] as Tab[]) {
      const label = t === 'sets' ? 'Sets' : SLOTS.find((s) => s.id === t)!.label;
      const b = h('button', 'wardrobe__tab', fromHtml(`<span class="wardrobe__tab-art">${cosmeticArt(TAB_ART[t])}</span>`), h('span', 'wardrobe__tab-label', label));
      b.type = 'button';
      b.dataset.sound = 'tick';
      b.dataset.tab = t;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => this.setTab(t));
      this.tabs.set(t, b);
      tabBar.append(b);
    }
    this.grid = h('div', 'wardrobe__grid');
    this.detailArt = h('div', 'wardrobe__detail-art');
    this.detailName = h('h3', 'wardrobe__detail-name');
    this.detailMeta = h('div', 'wardrobe__detail-meta');
    this.detailText = h('p', 'wardrobe__detail-text');
    this.detailActions = h('div', 'wardrobe__detail-actions');
    const label = (b: HTMLButtonElement) => b.querySelector('.kf-btn__label') as HTMLSpanElement;
    this.btn = {
      equipped: button({ label: 'Equipped', icon: 'check', variant: 'green', size: 'md', className: 'is-static' }),
      equip: button({ label: 'Equip', icon: 'check', variant: 'green', size: 'md', sound: 'toggle', className: 'wardrobe__equip', onClick: () => this.onEquip() }),
      takeOff: button({ label: 'Take off', variant: 'cream', size: 'md', sound: 'toggle', className: 'wardrobe__takeoff', onClick: () => this.equip(this.tab as CosmeticSlot, null) }),
      buy: button({ label: 'Buy', variant: 'gold', size: 'md', sound: 'tap', className: 'wardrobe__buy', onClick: () => this.selected && this.askConfirm(this.selected) }),
      confirm: button({ label: 'Confirm', variant: 'gold', size: 'md', sound: 'play', className: 'wardrobe__buy is-confirm', onClick: () => this.confirmId && this.buy(this.confirmId) }),
      cancel: button({ label: 'Cancel', variant: 'cream', size: 'md', sound: 'close', onClick: () => this.cancelConfirm() }),
      need: button({ label: 'Need more', variant: 'cream', size: 'md', className: 'is-static wardrobe__need' }),
      wearSet: button({ label: 'Wear set', icon: 'check', variant: 'green', size: 'md', sound: 'toggle', onClick: () => this.wearSet() }),
      wearing: button({ label: 'Wearing', icon: 'check', variant: 'green', size: 'md', className: 'is-static' }),
      nothing: button({ label: 'Nothing worn', icon: 'check', variant: 'green', size: 'md', className: 'is-static' }),
    };
    this.btn.buy.querySelector('.kf-btn__face')!.prepend(fromHtml(`<span class="wardrobe__buy-coin">${coinArt()}</span>`));
    this.btnLabel = (k, text) => (label(this.btn[k]).textContent = text);
    this.note = h('span', 'wardrobe__note');
    this.lockedArt = h('span', 'wardrobe__locked-art');
    this.lockedArt.innerHTML = trophyArt();
    this.lockedTitle = h('b', '');
    this.lockedText = h('span', '');
    this.locked = h('div', 'wardrobe__locked', this.lockedArt, h('span', 'wardrobe__locked-text', this.lockedTitle, this.lockedText));
    const detail = h('div', 'wardrobe__detail', this.detailArt, h('div', 'wardrobe__detail-info', this.detailName, this.detailMeta, this.detailText), this.detailActions);
    const panelInner = h('div', 'wardrobe__panel-inner', tabBar, this.grid, detail);
    const panel = h('section', 'wardrobe__panel', panelInner);
    this.toast = h('div', 'wardrobe__toast');

    this.root.append(h('div', 'wardrobe__shade'), top, stage, panel, this.toast);
    host.append(this.root);
    profile.subscribe(() => {
      if (this.isOpen) this.coinTarget = this.profile.get().coins;
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden && this.root.classList.contains('is-open');
  }

  open(): void {
    window.clearTimeout(this.hideTimer);
    const p = this.profile.get();
    this.tryOn = { ...p.equipped };
    this.coinShown = this.coinTarget = p.coins;
    this.coins.set(p.coins);
    this.confirmId = null;
    this.setStage(0);
    this.root.hidden = false;
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
    this.setTab(this.tab, true);
    this.tabs.get(this.tab)?.focus({ preventScroll: true });
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.classList.remove('is-open');
    this.profile.markSeen('items');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => (this.root.hidden = true), 320);
  }

  /** Per-frame (main loop): coin count animation and timers. */
  update(dt: number): void {
    if (this.coinShown !== this.coinTarget) {
      const step = Math.max(1, Math.ceil(Math.abs(this.coinTarget - this.coinShown) * Math.min(1, dt * 8)));
      this.coinShown += Math.sign(this.coinTarget - this.coinShown) * step;
      if (Math.abs(this.coinTarget - this.coinShown) < 1) this.coinShown = this.coinTarget;
      this.coins.set(this.coinShown);
    }
    if (this.confirmLeft > 0) {
      this.confirmLeft -= dt;
      if (this.confirmLeft <= 0 && this.confirmId) {
        this.confirmId = null;
        this.renderDetail();
      }
    }
    if (this.enterLeft > 0) {
      this.enterLeft -= dt;
      if (this.enterLeft <= 0) this.grid.classList.remove('is-entering');
    }
    if (this.toastLeft > 0) {
      this.toastLeft -= dt;
      if (this.toastLeft <= 0) this.toast.classList.remove('is-on');
    }
  }

  /* ---------------------------------------------------------------- */

  private setStage(i: number): void {
    this.stage = i;
    this.stageBtns.forEach((b, k) => b.classList.toggle('is-active', k === i));
    this.fruitName.innerHTML = `${STAGES[i].name}<small>Stage ${i + 1}</small>`;
    this.fruitName.classList.remove('is-change');
    void this.fruitName.offsetWidth;
    this.fruitName.classList.add('is-change');
    this.actions.previewStage(i);
  }

  private setTab(t: Tab, keepSelection = false): void {
    this.tab = t;
    for (const [k, b] of this.tabs) {
      b.classList.toggle('is-active', k === t);
      b.setAttribute('aria-selected', String(k === t));
    }
    this.confirmId = null;
    if (t === 'sets') {
      if (!keepSelection || !this.selectedSet) this.selectedSet = SETS[0].id;
    } else if (!keepSelection || !this.selected || COSMETIC_BY_ID.get(this.selected)?.slot !== t) {
      this.selected = t === 'skin' ? this.tryOn.skin : this.tryOn[t];
    }
    this.grid.classList.add('is-entering');
    this.enterLeft = 0.8;
    this.renderGrid();
    this.renderDetail();
    this.grid.scrollTop = 0;
  }

  private items(slot: CosmeticSlot): Array<CosmeticItem | null> {
    const list: Array<CosmeticItem | null> = slot === 'skin' ? [] : [null];
    return list.concat(COSMETICS.filter((c) => c.slot === slot));
  }

  private card(i: number): HTMLButtonElement {
    while (this.cardPool.length <= i) {
      const b = h('button', 'wcard');
      b.type = 'button';
      b.dataset.sound = 'tick';
      b.addEventListener('click', () => this.onCard(b.dataset.id ?? ''));
      this.cardPool.push(b);
    }
    return this.cardPool[i];
  }

  private renderGrid(): void {
    const p = this.profile.get();
    const cards: HTMLButtonElement[] = [];
    if (this.tab === 'sets') {
      SETS.forEach((set, i) => {
        const b = this.card(i);
        const owned = set.items.filter((id) => p.owned.includes(id)).length;
        const worn = set.items.every((id) => Object.values(p.equipped).includes(id));
        b.style.setProperty('--i', String(i));
        b.className = `wcard wcard--set${this.selectedSet === set.id ? ' is-selected' : ''}${worn ? ' is-equipped' : ''}`;
        b.style.setProperty('--set', set.color);
        b.dataset.id = `set:${set.id}`;
        b.setAttribute('aria-label', `${set.name} set, ${owned} of ${set.items.length} owned`);
        b.innerHTML = `<span class="wcard__set-arts">${set.items.map((id) => `<span class="wcard__mini${p.owned.includes(id) ? '' : ' is-locked'}">${cosmeticArt(id)}</span>`).join('')}</span>
          <span class="wcard__name">${set.name} Set</span>
          <span class="wcard__tag">${worn ? `${glyph('check')} Wearing` : `${owned}/${set.items.length} owned`}</span>`;
        cards.push(b);
      });
    } else {
      this.items(this.tab).forEach((item, i) => {
        const b = this.card(i);
        const id = item?.id ?? 'none';
        const owned = !item || p.owned.includes(item.id);
        const equipped = item ? Object.values(p.equipped).includes(item.id) : !p.equipped[this.tab as CosmeticSlot];
        const isNew = item ? p.unseen.items.includes(item.id) : false;
        const sel = (this.selected ?? 'none') === id;
        b.style.setProperty('--i', String(i));
        b.className = `wcard rarity-${item?.rarity ?? 'common'}${sel ? ' is-selected' : ''}${equipped ? ' is-equipped' : ''}${owned ? ' is-owned' : ' is-locked'}${isNew ? ' is-new' : ''}${this.justUnlocked === id ? ' is-unlocking' : ''}`;
        b.style.removeProperty('--set');
        b.dataset.id = id;
        let tag: string;
        if (equipped) tag = `${glyph('check')} Equipped`;
        else if (owned) tag = item ? 'Owned' : 'None';
        else if (item?.price) tag = `<span class="wcard__coin">${coinArt()}</span>${item.price}`;
        else tag = `${glyph('lock')} Trophy`;
        b.setAttribute('aria-label', `${item?.name ?? 'Nothing'}${equipped ? ', equipped' : owned ? ', owned' : item?.price ? `, ${item.price} coins` : ', unlocked by an achievement'}`);
        b.innerHTML = `<span class="wcard__art">${cosmeticArt(item?.id ?? null)}</span>
          <span class="wcard__name">${item?.name ?? 'Nothing'}</span>
          <span class="wcard__tag">${tag}</span>${isNew ? '<span class="wcard__new">New</span>' : ''}<span class="wcard__stamp">Unlocked!</span>`;
        cards.push(b);
      });
    }
    this.grid.replaceChildren(...cards);
    this.justUnlocked = null;
  }

  private readonly btnLabel: (k: keyof Wardrobe['btn'], text: string) => void;

  private show(...els: HTMLElement[]): void {
    this.detailActions.replaceChildren(...els);
  }

  private onEquip(): void {
    if (this.selected) this.equip(this.tab as CosmeticSlot, this.selected);
  }

  private wearSet(): void {
    const set = SETS.find((s) => s.id === this.selectedSet);
    if (!set || !set.items.every((id) => this.profile.owns(id))) return;
    for (const id of set.items) this.profile.equip(COSMETIC_BY_ID.get(id)!.slot, id);
    this.actions.equipped(set.items[0]);
    this.afterChange(null);
  }

  private onCard(id: string): void {
    this.confirmId = null;
    if (id.startsWith('set:')) {
      this.selectedSet = id.slice(4);
      const set = SETS.find((s) => s.id === this.selectedSet)!;
      const l = { ...this.profile.get().equipped };
      for (const itemId of set.items) l[COSMETIC_BY_ID.get(itemId)!.slot] = itemId;
      this.tryOn = l;
    } else {
      const slot = this.tab as CosmeticSlot;
      this.selected = id === 'none' ? null : id;
      this.tryOn = { ...this.profile.get().equipped, [slot]: this.selected ?? (slot === 'skin' ? this.tryOn.skin : null) };
    }
    this.actions.preview(this.tryOn);
    this.renderGrid();
    this.renderDetail();
  }

  private renderDetail(): void {
    const p = this.profile.get();
    if (this.tab === 'sets') {
      const set = SETS.find((s) => s.id === this.selectedSet) ?? SETS[0];
      const owned = set.items.filter((id) => p.owned.includes(id));
      const worn = set.items.every((id) => Object.values(p.equipped).includes(id));
      this.detailArt.innerHTML = cosmeticArt(set.items[0]);
      this.detailArt.style.setProperty('--set', set.color);
      this.detailName.textContent = `${set.name} Set`;
      this.detailMeta.innerHTML = `<span class="wchip" style="--chip:${set.color}">${owned.length}/${set.items.length} owned</span>`;
      this.detailText.textContent = set.items.map((id) => `${COSMETIC_BY_ID.get(id)!.name}${p.owned.includes(id) ? ' ✓' : ''}`).join(' · ');
      if (worn) this.show(this.btn.wearing);
      else if (owned.length === set.items.length) this.show(this.btn.wearSet);
      else {
        this.note.textContent = 'Trying it on. Get the missing pieces in the other tabs.';
        this.show(this.note);
      }
      return;
    }

    const slot = this.tab;
    const item = this.selected ? COSMETIC_BY_ID.get(this.selected) ?? null : null;
    this.detailArt.innerHTML = cosmeticArt(item?.id ?? null);
    this.detailArt.style.removeProperty('--set');
    this.detailName.textContent = item?.name ?? 'Nothing';
    const set = item?.set ? SETS.find((s) => s.id === item.set) : undefined;
    this.detailMeta.innerHTML = item
      ? `<span class="wchip rarity-${item.rarity}">${RARITY_LABEL[item.rarity]}</span>${set ? `<span class="wchip" style="--chip:${set.color}">${set.name} Set</span>` : ''}`
      : '';
    this.detailText.textContent = item?.description ?? 'Wear nothing in this slot.';

    if (!item) {
      this.show(p.equipped[slot] ? this.btn.takeOff : this.btn.nothing);
      return;
    }
    const owned = p.owned.includes(item.id);
    if (p.equipped[slot] === item.id) {
      if (slot !== 'skin') this.show(this.btn.equipped, this.btn.takeOff);
      else this.show(this.btn.equipped);
    } else if (owned) {
      this.show(this.btn.equip);
    } else if (item.price) {
      const short = this.profile.shortfall(item.id);
      if (short > 0) {
        this.btnLabel('need', `Need ${short} more`);
        this.note.textContent = 'Earn coins by finishing matches.';
        this.show(this.btn.need, this.note);
      } else if (this.confirmId === item.id) {
        this.btnLabel('confirm', `Confirm ${item.price}`);
        this.show(this.btn.confirm, this.btn.cancel);
      } else {
        this.btnLabel('buy', `Buy ${item.price}`);
        this.show(this.btn.buy);
      }
    } else if (item.achievement) {
      const a = ACHIEVEMENT_BY_ID.get(item.achievement)!;
      const prog = this.profile.progress(a.id);
      this.lockedTitle.textContent = `Unlock: ${a.name}`;
      this.lockedText.textContent = `${a.description}${a.target > 1 ? ` (${prog}/${a.target})` : ''}`;
      this.show(this.locked);
    }
  }

  private askConfirm(id: string): void {
    this.confirmId = id;
    this.confirmLeft = 4;
    this.renderDetail();
    this.btn.confirm.focus({ preventScroll: true });
  }

  private cancelConfirm(): void {
    this.confirmId = null;
    this.renderDetail();
  }

  private buy(id: string): void {
    this.confirmId = null;
    if (!this.profile.buy(id)) {
      this.actions.denied();
      this.renderDetail();
      return;
    }
    const item = COSMETIC_BY_ID.get(id)!;
    this.profile.equip(item.slot, id);
    this.justUnlocked = id;
    this.coinTarget = this.profile.get().coins;
    this.actions.purchased(id);
    this.showToast(`<b>${item.name}</b> unlocked!`);
    this.afterChange(id);
  }

  private equip(slot: CosmeticSlot, id: string | null): void {
    this.profile.equip(slot, id);
    this.actions.equipped(id);
    this.afterChange(id);
  }

  /** Re-sync preview, cards and detail after anything changed; check wardrobe achievements. */
  private afterChange(id: string | null): void {
    const unlocked = this.profile.checkAchievements();
    if (unlocked.length) {
      this.actions.achievements(unlocked);
      const a = ACHIEVEMENT_BY_ID.get(unlocked[0])!;
      this.showToast(`Achievement: <b>${a.name}</b> <span class="plus">+${a.reward}</span>`);
      this.coinTarget = this.profile.get().coins;
    }
    this.tryOn = { ...this.profile.get().equipped };
    this.actions.preview(this.tryOn);
    if (id) this.selected = id;
    this.renderGrid();
    this.renderDetail();
  }

  private showToast(html: string): void {
    this.toast.innerHTML = html;
    this.toast.classList.remove('is-on');
    void this.toast.offsetWidth;
    this.toast.classList.add('is-on');
    this.toastLeft = 2.6;
  }

  /** Debug/test: the loadout currently shown on the preview. */
  get previewLoadout(): Readonly<Loadout> {
    return this.tryOn;
  }

  get previewStageIndex(): number {
    return this.stage;
  }
}
