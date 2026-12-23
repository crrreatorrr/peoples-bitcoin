/**
 * 28-slot inventory grid. Left-click runs the top option, right-click lists
 * them all, shift-click drops, dragging swaps slots (a finger too: browsers only drag and drop
 * with a mouse, so touch has its own drag here). Options depend on context:
 * normally the item's verb (Wield/Wear/Recite/Drink/Teleport/Summon), Use, Drop,
 * Examine; with the bank open, Deposit-1/5/10/All; at the Terminal, Value and
 * Sell-1/5/10/All. "Use" selects the item; the next click uses it on something.
 * Changes go out as intents; the grid re-renders from state.
 */
import { uiSound } from '../audio/uiSound';
import { bindTouch, swallowNextClick, TouchGestures } from '../input/touch';
import type { Content } from '../sim/content';
import type { ItemDef } from '../sim/schemas';
import type { Inventory, Quantity } from '../sim/state';
import { QUANTITIES, qtyLabel } from './bank';
import type { MenuOption } from './contextmenu';
import { qtyBadge } from './format';
import type { Tooltip, TooltipContent } from './tooltips';

export type InventoryMode =
  { kind: 'normal' } | { kind: 'bank'; qty: Quantity } | { kind: 'terminal' };
export type UseKind = 'equip' | 'eat' | 'summon' | 'drink' | 'teleport';

export interface InventoryHandlers {
  examine(itemId: string): void;
  drop(slot: number): void;
  move(from: number, to: number): void;
  use(slot: number, kind: UseKind): void;
  /** OSRS "Use": select this slot (null clears) so the next click uses it on something. */
  select(slot: number | null): void;
  /** The slot selected with "Use", if any. */
  selected(): number | null;
  deposit(slot: number, qty: Quantity): void;
  sell(slot: number, qty: Quantity): void;
  /** False hides Sell. Shop goods worth 0 Tickets use this. */
  canSell(itemId: string): boolean;
  value(itemId: string): void;
  openMenu(options: MenuOption[], x: number, y: number): void;
  mode(): InventoryMode;
}

const DRAG_TYPE = 'text/x-inventory-slot';

/** The item's main action verb and what it does, if any. */
export function primaryUse(def: ItemDef | undefined): { verb: string; kind: UseKind } | null {
  if (!def) return null;
  if (def.equip)
    return {
      verb: def.weapon ? 'Wield' : def.equip.slot === 'ammo' ? 'Equip' : 'Wear',
      kind: 'equip',
    };
  if (def.food) return { verb: def.food.verb, kind: 'eat' };
  if (def.drink) return { verb: def.drink.verb, kind: 'drink' };
  if (def.teleport) return { verb: def.teleport.verb, kind: 'teleport' };
  if (def.summon) return { verb: 'Summon', kind: 'summon' };
  return null;
}

export class InventoryPanel {
  readonly el = document.createElement('div');
  private readonly slots: HTMLElement[] = [];
  private items: Inventory = [];
  private key = '';
  private shownSelected: number | null = null;
  /** The slot under the mouse and the tooltip shown for it. */
  private hovered = -1;
  private tip: TooltipContent | null = null;

  constructor(
    private readonly content: Content,
    private readonly iconUrl: (modelId: string) => string,
    private readonly tooltip: Tooltip,
    size: number,
    private readonly h: InventoryHandlers,
  ) {
    this.el.className = 'inventory';
    for (let i = 0; i < size; i++) {
      const slot = document.createElement('div');
      slot.className = 'inv-slot';
      slot.dataset.slot = String(i);
      this.slots.push(slot);
    }
    this.el.append(...this.slots);

    this.el.addEventListener('click', (e) => {
      const index = this.slotOf(e);
      if (index === null) return;
      const selected = this.h.selected();
      if (selected !== null) {
        // Item-on-item uses aren't a thing yet.
        this.h.select(null);
        if (selected !== index) this.h.examine('');
        return;
      }
      if (e.shiftKey && this.h.mode().kind === 'normal') this.h.drop(index);
      else this.options(index)[0].run?.();
    });
    this.el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const index = this.slotOf(e);
      if (index !== null) this.h.openMenu(this.options(index), e.clientX, e.clientY);
    });
    this.el.addEventListener('mousemove', (e) => {
      const index = this.slotOf(e);
      if (index === null) return this.tooltip.hide();
      this.hovered = index;
      this.showTip();
    });
    this.el.addEventListener('mouseleave', () => this.tooltip.hide());

    // Drag to rearrange (swap), shown immediately and confirmed on the next tick.
    this.el.addEventListener('dragstart', (e) => {
      const index = this.slotOf(e);
      if (index === null || !e.dataTransfer) return;
      uiSound('ui.item_lift');
      e.dataTransfer.setData(DRAG_TYPE, String(index));
      e.dataTransfer.effectAllowed = 'move';
      this.tooltip.hide();
    });
    this.el.addEventListener('dragover', (e) => {
      if (e.dataTransfer?.types.includes(DRAG_TYPE)) e.preventDefault();
    });
    this.el.addEventListener('drop', (e) => {
      const from = Number(e.dataTransfer?.getData(DRAG_TYPE));
      const target = (e.target as HTMLElement).closest<HTMLElement>('.inv-slot');
      if (!target || !Number.isInteger(from)) return;
      e.preventDefault();
      this.swap(from, Number(target.dataset.slot));
    });
    this.dragByTouch();
  }

  /** Swaps two slots, shown at once. */
  private swap(from: number, to: number): void {
    if (from === to) return;
    uiSound('ui.item_place');
    this.h.move(from, to);
    const preview = [...this.items];
    [preview[from], preview[to]] = [preview[to], preview[from]];
    this.render(preview);
  }

  /** The same drag with a finger: the item follows it, and lifting off a slot puts it back. */
  private dragByTouch(): void {
    /** The drag under way: the slot it came from, the picture under the finger, the slot aimed at. */
    let drag: { from: number; ghost: HTMLElement; over: HTMLElement | null } | null = null;
    const slotAt = (x: number, y: number) => {
      const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>('.inv-slot');
      return slot && this.slots.includes(slot) ? slot : null;
    };
    const end = () => {
      if (!drag) return;
      drag.over?.classList.remove('drag-over');
      drag.ghost.remove();
      this.slots[drag.from].classList.remove('dragged');
      drag = null;
      swallowNextClick(); // a short drag can still count as a tap for the browser
    };
    bindTouch(
      this.el,
      new TouchGestures({
        dragStart: (x, y) => {
          const from = Number(slotAt(x, y)?.dataset.slot ?? -1);
          const item = this.items[from];
          if (!item) return;
          uiSound('ui.item_lift');
          this.slots[from].classList.add('dragged');
          const ghost = document.createElement('img');
          ghost.src = this.iconUrl(this.content.items.get(item.itemId)?.model ?? '');
          ghost.alt = '';
          ghost.className = 'touch-ghost';
          document.body.append(ghost);
          drag = { from, ghost, over: null };
        },
        drag: (_dx, _dy, x, y) => {
          if (!drag) return;
          drag.ghost.style.transform = `translate(${x}px, ${y}px)`;
          drag.over?.classList.remove('drag-over');
          drag.over = slotAt(x, y);
          drag.over?.classList.add('drag-over');
        },
        dragEnd: () => {
          if (!drag) return;
          const { from, over } = drag;
          end();
          if (over) this.swap(from, Number(over.dataset.slot));
        },
        dragCancel: end,
      }),
      { accept: (e) => this.slotOf(e) !== null },
    );
  }

  update(inventory: Inventory): void {
    const selected = this.h.selected();
    const key = JSON.stringify(inventory);
    if (key === this.key && selected === this.shownSelected) return;
    // A changed selection alone must not undo the preview of a drag the tick has yet to run.
    if (key !== this.key) this.render(inventory);
    this.key = key;
    this.shownSelected = selected;
    this.slots.forEach((slot, i) => slot.classList.toggle('selected', i === selected));
    // The mouse may not have moved: the text must still describe what is under it.
    if (!this.tooltip.isShowing(this.tip)) return;
    if (this.items[this.hovered]) this.showTip();
    else this.tooltip.hide();
  }

  /** The mouseover text for the slot under the mouse. */
  private showTip(): void {
    const selected = this.h.selected();
    if (selected !== null && this.items[selected]) {
      const using = this.content.items.get(this.items[selected]!.itemId)?.name ?? '';
      const target = this.content.items.get(this.items[this.hovered]!.itemId)?.name ?? '';
      // OSRS mouseover text sits top-left: white action, orange items.
      this.tip = { action: 'Use', using, target, targetKind: 'item' };
    } else {
      const [top, ...rest] = this.options(this.hovered);
      this.tip = { ...top, moreOptions: rest.length };
    }
    this.tooltip.showFixed(this.tip);
  }

  private render(inventory: Inventory): void {
    this.items = inventory;
    inventory.forEach((item, i) => {
      const slot = this.slots[i];
      slot.replaceChildren();
      if (!item) return;
      const def = this.content.items.get(item.itemId);
      const img = document.createElement('img');
      img.src = this.iconUrl(def?.model ?? '');
      img.alt = def?.name ?? item.itemId;
      img.draggable = true;
      slot.append(img);
      if (item.qty > 1) slot.append(qtyBadge(item.qty));
    });
  }

  /** Menu options for a slot, default (left-click) option first. */
  private options(index: number): MenuOption[] {
    const item = this.items[index]!;
    const def = this.content.items.get(item.itemId);
    const name = def?.name ?? item.itemId;
    const opt = (action: string, run: () => void): MenuOption => ({
      action,
      target: name,
      targetKind: 'item',
      run,
    });
    const examine = opt('Examine', () => this.h.examine(item.itemId));
    const mode = this.h.mode();
    if (mode.kind === 'bank') {
      const deposit = (q: Quantity) =>
        opt(`Deposit-${qtyLabel(q)}`, () => this.h.deposit(index, q));
      return [deposit(mode.qty), ...QUANTITIES.filter((q) => q !== mode.qty).map(deposit), examine];
    }
    if (mode.kind === 'terminal') {
      const sells = this.h.canSell(item.itemId)
        ? QUANTITIES.map((q) => opt(`Sell-${qtyLabel(q)}`, () => this.h.sell(index, q)))
        : [];
      return [opt('Value', () => this.h.value(item.itemId)), ...sells, examine];
    }
    const main = primaryUse(def);
    const use = opt('Use', () => {
      uiSound('ui.select');
      this.h.select(index);
    });
    const drop = opt('Drop', () => this.h.drop(index));
    return main
      ? [opt(main.verb, () => this.h.use(index, main.kind)), use, drop, examine]
      : [use, drop, examine];
  }

  private slotOf(e: MouseEvent): number | null {
    const slot = (e.target as HTMLElement).closest<HTMLElement>('.inv-slot');
    const index = slot ? Number(slot.dataset.slot) : -1;
    return this.items[index] ? index : null;
  }
}
