/**
 * The phone layout: which arrangement a screen gets, how much of it the on-screen keyboard hides,
 * and where the player stands so no panel covers them. The looks are in phone.css, which reads what
 * `PhoneScreen` puts on <html>: the classes `phone` + `phone-bottom` (a drawer along the foot of an
 * upright phone) or `phone-side` (a drawer down the right of a phone on its side, or a tablet),
 * `typing`, and `--kb`, the height of the on-screen keyboard.
 */

export type PhoneLayout = 'off' | 'bottom' | 'side';

/** Windows this small get the phone layout with a mouse too: the desktop panels do not fit. */
const SMALL_W = 500;
const SMALL_H = 440;
/** Narrower than this (and upright), the drawer runs along the foot of the screen. */
const BOTTOM_MAX_W = 600;

export function layoutFor(width: number, height: number, coarse: boolean): PhoneLayout {
  if (!coarse && width > SMALL_W && height > SMALL_H) return 'off';
  return width < BOTTOM_MAX_W && height > width ? 'bottom' : 'side';
}

export interface Size {
  width: number;
  height: number;
}

/** The parts of window.visualViewport this uses. */
export interface VisibleArea {
  height: number;
  offsetTop: number;
  scale: number;
}

/** CSS pixels the on-screen keyboard hides at the foot of a page `pageHeight` tall. */
export function keyboardInset(
  pageHeight: number,
  area: VisibleArea | null,
  typing: boolean,
): number {
  if (!area || !typing || area.scale > 1.05) return 0;
  return Math.max(0, Math.round(pageHeight - area.height - area.offsetTop));
}

/** An address bar comes and goes in less than this; a keyboard takes more. */
const KEYBOARD_MIN_PX = 120;

/** Whether the page shrank because a keyboard opened (some browsers do that), not a turned phone. */
export function isKeyboardResize(before: Size, after: Size, typing: boolean): boolean {
  return typing && after.width === before.width && before.height - after.height >= KEYBOARD_MIN_PX;
}

export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** What lies over the world, in CSS pixels. */
export interface Cover {
  /** Where the side panel starts (the screen's width if it is not at the side). */
  side: number;
  /** Where the panels along the foot start (the screen's height if there are none). */
  bottom: number;
  /** The minimap and orbs. */
  map: Edges | null;
  /** An open window (bank, journal...). */
  window: Edges | null;
}

/** Half the room the player needs around them, and the least worth moving a window's way for. */
const PLAYER_HALF_W = 40;
const MIN_BAND = 96;

/** The middle of the part of the world still in view: the player is drawn there. */
export function worldCentre(width: number, height: number, c: Cover): { x: number; y: number } {
  let left = 0;
  let top = 0;
  const right = Math.min(width, c.side);
  const bottom = Math.min(height, c.bottom);
  const w = c.window;
  if (w) {
    if (right - w.right >= MIN_BAND * 1.5) left = w.right;
    else if (bottom - w.bottom >= MIN_BAND) top = w.bottom;
  }
  const x = (left + right) / 2;
  // The map hangs from the top right corner: below it, if it reaches over the player.
  if (c.map && c.map.left < x + PLAYER_HALF_W && c.map.right > x - PLAYER_HALF_W)
    top = Math.max(top, c.map.bottom);
  if (bottom - top < MIN_BAND / 2) top = 0;
  return { x, y: (top + bottom) / 2 };
}

/** Whether fingers are the main way to point here (a phone or tablet). */
export function coarsePointer(): boolean {
  return globalThis.matchMedia?.('(pointer: coarse)').matches === true;
}

const TEXT_INPUTS = new Set(['text', 'search', 'number', 'email', 'url', 'tel', 'password', '']);

/** A field that brings up the on-screen keyboard. */
export function isTextField(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TEXT_INPUTS.has((el as HTMLInputElement).type);
}

/** The focused element, looking into the feedback window's shadow root too. */
function focusedField(): HTMLElement | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return isTextField(el) ? el : null;
}

/** The feedback window (hub-sdk) keeps its styles in a shadow root; custom properties get through. */
function fitFeedbackWindow(node: Node): void {
  if (!(node instanceof HTMLElement) || !node.hasAttribute('data-hub-feedback')) return;
  const style = document.createElement('style');
  // Text under 16px makes iOS zoom the page in when the field gets focus.
  style.textContent =
    '.root { bottom: var(--kb, 0px) } textarea { font-size: 16px } button { min-height: 40px }';
  node.shadowRoot?.append(style);
}

/** A phone settles its size a moment after it says it was turned. */
const TURN_SETTLE_MS = [120, 400];

/** Watches the screen, and keeps <html>'s classes and `--kb` right for phone.css. */
export class PhoneScreen {
  layout: PhoneLayout = 'off';
  /** The page's size with no keyboard up. */
  size: Size = { width: 0, height: 0 };
  private keyboard = 0;
  private readonly root = document.documentElement;
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private readonly listeners = new Set<() => void>();

  /** Fingers, not a mouse. */
  get touch(): boolean {
    return this.coarse.matches;
  }

  /** The layout, the size or the keyboard changed. */
  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  start(): void {
    const update = () => this.update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', () => {
      for (const ms of TURN_SETTLE_MS) setTimeout(update, ms);
    });
    this.coarse.addEventListener('change', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    // Look once the press that moved the focus has landed. Android gives a pressed button the focus
    // before its click: if the panel dropped with the keyboard in between, the click would miss it.
    for (const type of ['focusin', 'focusout'])
      document.addEventListener(type, () => setTimeout(update));
    document.addEventListener('visibilitychange', () => {
      // The keyboard goes with the page, but its field would keep the panels up for it.
      if (document.hidden && this.coarse.matches) focusedField()?.blur();
      update();
    });
    window.addEventListener('pageshow', update);
    const added = new MutationObserver((changes) => {
      if (this.layout === 'off') return;
      for (const c of changes) c.addedNodes.forEach(fitFeedbackWindow);
    });
    added.observe(document.body, { childList: true });
    added.observe(this.root, { childList: true }); // where it goes in full screen
    update();
  }

  /** The drawing area's size: the page's, or what it was before a keyboard shrank it. */
  update(): void {
    const now = { width: this.root.clientWidth, height: this.root.clientHeight };
    const field = focusedField();
    const typing = field !== null && this.coarse.matches;
    const shrunk = isKeyboardResize(this.size, now, typing);
    if (!shrunk) this.size = now;
    this.layout = layoutFor(this.size.width, this.size.height, this.coarse.matches);
    const keyboard = keyboardInset(now.height, window.visualViewport ?? null, typing);

    const cls = this.root.classList;
    cls.toggle('phone', this.layout !== 'off');
    cls.toggle('phone-bottom', this.layout === 'bottom');
    cls.toggle('phone-side', this.layout === 'side');
    cls.toggle('typing', typing && (keyboard > 0 || shrunk));
    this.root.style.setProperty('--kb', `${keyboard}px`);
    // The page as it stands without a keyboard: the world keeps this size while one is up.
    this.root.style.setProperty('--page-h', shrunk ? `${this.size.height}px` : '100%');
    if (keyboard !== this.keyboard) {
      this.keyboard = keyboard;
      if (keyboard > 0) field?.scrollIntoView({ block: 'nearest' });
    }
    // iOS slides the whole page up to show the field; the panels have moved instead.
    if (typing && window.scrollY !== 0) window.scrollTo(0, 0);
    for (const fn of [...this.listeners]) fn();
  }
}
