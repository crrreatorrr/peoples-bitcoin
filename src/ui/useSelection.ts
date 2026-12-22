/**
 * The inventory item picked with "Use": the next click uses it on something. The pick is dropped
 * when its slot takes part in a drag or holds another item, so a click never uses the wrong one.
 */
import type { Inventory } from '../sim/state';

export class UseSelection {
  private picked: { slot: number; itemId: string } | null = null;

  select(slot: number, inventory: Inventory): void {
    const item = inventory[slot];
    this.picked = item ? { slot, itemId: item.itemId } : null;
  }

  clear(): void {
    this.picked = null;
  }

  /** The player dragged `from` onto `to`. */
  moved(from: number, to: number): void {
    if (this.picked?.slot === from || this.picked?.slot === to) this.picked = null;
  }

  /** The picked slot, or null when nothing (or no longer that item) is picked. */
  slot(inventory: Inventory): number | null {
    if (this.picked && inventory[this.picked.slot]?.itemId !== this.picked.itemId)
      this.picked = null;
    return this.picked?.slot ?? null;
  }
}
