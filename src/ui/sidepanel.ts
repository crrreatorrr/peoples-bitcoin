/**
 * Right-hand side panel: one fixed-size content box between two arched stone
 * tab bars (OSRS fixed-mode look). Every tab renders inside the same box
 * (overflow scrolls inside it), so switching tabs never resizes the panel.
 *
 * Only tabs with a real feature are shown: Combat, Skills, Quests and
 * Inventory on the top bar; Equipment, Summoning and Settings on the bottom
 * bar. Each bar spreads its tabs evenly (see TAB_LAYOUT and frame.py, which
 * paints the matching sockets).
 *
 * In the phone layout (phoneLayout.ts, phone.css) it is a drawer: the tabs stay on screen, a tab
 * opens the box, and the open tab puts it away again.
 */
import { uiSound } from '../audio/uiSound';

/** A tab change clicks (`ui.tab`), but not the first select or a re-select of the open tab. */
export function tabSwitchSounds(current: string, next: string): boolean {
  return current !== '' && current !== next;
}
export interface TabDef {
  id: string;
  /** Text glyph, used when there is no `image`. */
  icon: string;
  /** Pixel-art icon URL (src/assets/ui/tab_*.png). */
  image?: string | null;
  title: string;
  content: HTMLElement;
  /** Keyboard shortcut, OSRS-style (e.g. "F4"). */
  hotkey?: string;
}

/** Tabs per bar the frame art has sockets for (tools/ui-art/frame.py). */
export const TAB_LAYOUT = { top: 4, bottom: 3 } as const;

function tabIcon(image: string | null | undefined, glyph: string): HTMLElement {
  if (image) {
    const img = document.createElement('img');
    img.className = 'tab-icon tab-icon-img';
    img.src = image;
    img.alt = '';
    img.draggable = false;
    return img;
  }
  return Object.assign(document.createElement('span'), {
    className: 'tab-icon',
    textContent: glyph,
  });
}

export class SidePanel {
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly body = document.createElement('div');
  private readonly tabs: TabDef[];
  private current = '';
  private drawer = false;
  private open = true;
  /** What the drawer showed before the bank or a shop called for the inventory. */
  private before: { tab: string; open: boolean } | null = null;
  private bagNeeded = false;
  /** The tab to show again once the chat, which took the drawer's place, is put away. */
  private aside: string | null = null;
  /** The drawer opened or closed, or the panel became one. */
  onDrawer: (() => void) | null = null;
  /** Called when the open tab is left: its content goes without a mouseleave (tooltips). */
  onLeaveTab: (() => void) | null = null;

  constructor(
    private readonly root: HTMLElement,
    top: TabDef[],
    bottom: TabDef[],
  ) {
    if (top.length !== TAB_LAYOUT.top || bottom.length !== TAB_LAYOUT.bottom)
      throw new Error(`The frame art has ${TAB_LAYOUT.top} + ${TAB_LAYOUT.bottom} tab sockets`);
    this.tabs = [...top, ...bottom];
    root.classList.add('osrs-panel');
    this.body.className = 'tab-body';
    root.replaceChildren(
      this.row(top, 'tab-row-top'),
      this.body,
      this.row(bottom, 'tab-row-bottom'),
    );
    this.select(this.tabs[0].id, false);
  }

  private row(tabs: TabDef[], cls: string): HTMLElement {
    const bar = document.createElement('div');
    bar.className = `tab-row ${cls}`;
    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.className = 'tab-btn';
      btn.title = tab.hotkey ? `${tab.title} (${tab.hotkey})` : tab.title;
      btn.setAttribute('aria-label', tab.title);
      btn.append(tabIcon(tab.image, tab.icon));
      btn.addEventListener('click', () => this.press(tab.id));
      this.buttons.set(tab.id, btn);
      bar.append(btn);
    }
    return bar;
  }

  /** Selects the tab bound to a key like "F4"; returns false if none is. */
  selectByHotkey(key: string): boolean {
    const tab = this.tabs.find((t) => t.hotkey === key);
    if (tab) this.select(tab.id);
    return tab !== undefined;
  }

  /** The open tab's id. */
  get currentId(): string {
    return this.current;
  }

  /** Opens the tab `step` places along (top bar, then bottom bar), wrapping. For LB / RB. */
  cycle(step: number): void {
    const at = this.tabs.findIndex((t) => t.id === this.current);
    const n = this.tabs.length;
    this.select(this.tabs[(((at + step) % n) + n) % n].id);
  }

  /** Whether the box is on screen (always, unless it is a closed drawer). */
  get isOpen(): boolean {
    return !this.drawer || this.open;
  }

  /** Nothing here for Esc to put away. */
  get atRest(): boolean {
    return this.drawer ? !this.open : this.current === 'inventory';
  }

  /** Esc: back to the inventory; a drawer closes. */
  rest(sound = true): void {
    if (this.drawer) this.setOpen(false, sound);
    else this.select('inventory', sound);
  }

  /** Turns the panel into a drawer (closed) or back into the always-open desktop panel. */
  setDrawer(on: boolean): void {
    if (on === this.drawer) return;
    this.drawer = on;
    this.bagNeeded = false; // an open bank or shop asks again, and gets the drawer
    this.before = null;
    this.aside = null;
    this.open = !on;
    this.root.classList.toggle('closed', on);
    this.onDrawer?.();
  }

  /**
   * The bank or a shop is open: its other half is the inventory, so the drawer shows it, and goes
   * back to what it was afterwards unless the player has moved it since.
   */
  needInventory(needed: boolean): void {
    if (needed === this.bagNeeded) return;
    this.bagNeeded = needed;
    if (needed) {
      if (!this.drawer) return;
      this.before = { tab: this.aside ?? this.current, open: this.open || this.aside !== null };
      this.select('inventory', false);
      return;
    }
    const before = this.before;
    this.before = null;
    if (!before || !this.drawer || this.current !== 'inventory') return;
    if (this.aside !== null) this.aside = before.open ? before.tab : null;
    else if (!this.open) return;
    else if (before.open) this.select(before.tab, false);
    else this.setOpen(false, false);
  }

  /** The chat needs the foot of the screen: an open drawer closes until `comeBack`. */
  makeWay(): void {
    if (!this.drawer || !this.open) return;
    this.setOpen(false, false);
    this.aside = this.current;
  }

  /** The chat is put away: the drawer it closed opens again. */
  comeBack(): void {
    if (this.aside !== null) this.select(this.aside, false);
  }

  private press(id: string): void {
    if (this.drawer && this.open && id === this.current) this.setOpen(false);
    else this.select(id);
  }

  private setOpen(open: boolean, sound = true): void {
    if (open === this.open) return;
    this.open = open;
    this.aside = null;
    this.root.classList.toggle('closed', !open);
    if (sound) uiSound('ui.tab');
    if (!open) this.onLeaveTab?.();
    this.onDrawer?.();
  }

  /** Opens a tab; `sound: false` for a switch the player didn't ask for (boot, auto-switches). */
  select(id: string, sound = true): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    for (const [tabId, btn] of this.buttons) btn.classList.toggle('active', tabId === id);
    if (this.drawer) this.setOpen(true, sound && this.current === id);
    if (this.current === id) return;
    if (sound && tabSwitchSounds(this.current, id)) uiSound('ui.tab');
    this.current = id;
    this.onLeaveTab?.();
    this.body.dataset.tab = id;
    this.body.setAttribute('aria-label', tab.title);
    this.body.replaceChildren(tab.content);
    this.body.scrollTop = 0;
  }
}

/** A tab body holding a short message, for features that land in later phases. */
export function comingSoon(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'coming-soon';
  p.textContent = text;
  return p;
}
