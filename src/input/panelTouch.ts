/**
 * Touch on the panels and menus. They were built for a mouse: a tap already clicks them, so what
 * a finger lacks is the right click and the hover. A long press gives both. It sends the pressed
 * element the `contextmenu` event it listens for (the controller's X does the same), and where
 * that opens no menu it shows what a mouse would read by hovering: the element's `title`, or its
 * own hover text (a skill's XP). The click that would follow is swallowed.
 *
 * Android makes its own `contextmenu` on a long press and iOS makes none, so the browser's is
 * always dropped and only this one counts. The browser's made-up mouse moves after a tap are
 * dropped too: they would leave hover text behind with no mouse to take it away.
 */
import '../ui/touch.css';
import { Tooltip } from '../ui/tooltips';
import { words } from '../ui/touchWords';
import { TOUCH } from './config';
import { isEditable } from './hotkeys';
import { bindTouch, swallowNextClick, TouchGestures } from './touch';
import { isTouch } from './touchMode';

const PANELS = '#hud, .world-select, .quickchat-menu';
/** Rows are chosen on release (ui/contextmenu.ts) and text fields keep the browser's own menu. */
const OWN_TOUCH = '#contextmenu, input, textarea, select';

/** What the game lends once it is running (world select needs neither). */
export interface PanelTouchHooks {
  menu: { readonly isOpen: boolean };
  tooltip: { readonly isOpen: boolean; hide(): void };
}

export class PanelTouch {
  private game: PanelTouchHooks | null = null;
  private pressed: Element | null = null;
  /** Shows `title` text over any screen, the full-screen menus included. */
  private readonly tip: Tooltip;
  private lingering: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const el = document.createElement('div');
    el.className = 'touch-tip';
    el.hidden = true;
    document.body.append(el);
    this.tip = new Tooltip(el);

    // The next touch, wherever it lands, puts the info text away.
    document.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && this.hideTip(), {
      capture: true,
    });
    bindTouch(
      document,
      new TouchGestures({
        longPress: (x, y) => this.hold(x, y),
      }),
      {
        capture: true,
        accept: (e) => {
          const at = under(e);
          if (!at?.closest(PANELS) || at.closest(OWN_TOUCH)) return false;
          this.pressed = at;
          return true;
        },
      },
    );
    for (const type of ['pointerup', 'pointercancel'] as const) {
      document.addEventListener(type, (e) => e.pointerType === 'touch' && this.lifted(), {
        capture: true,
      });
    }
    document.addEventListener(
      'contextmenu',
      (e) => {
        if (!e.isTrusted || !isTouch() || isEditable(under(e))) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
    document.addEventListener(
      'mousemove',
      (e) => {
        if (e.isTrusted && isTouch()) e.stopImmediatePropagation();
      },
      { capture: true },
    );
  }

  attach(game: PanelTouchHooks): void {
    this.game = game;
  }

  private hold(x: number, y: number): void {
    // A list may have been redrawn under the finger.
    const at = this.pressed?.isConnected ? this.pressed : document.elementFromPoint(x, y);
    if (!at) return;
    const send = (type: string, button: number) =>
      at.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, button, clientX: x, clientY: y }),
      );
    const used = !send('contextmenu', 2); // a panel that acts on it cancels it
    if (!this.game?.menu.isOpen) {
      const title = at.closest<HTMLElement>('[title]')?.title;
      if (title) this.tip.show({ action: words(title) }, x, y);
      else send('mousemove', 0);
    }
    // Nothing to show: a slow press on a plain button still counts as a press.
    if (used || this.tipShown) swallowNextClick();
  }

  private get tipShown(): boolean {
    return this.tip.isOpen || this.game?.tooltip.isOpen === true;
  }

  /** The finger is up: leave the text a moment, to be read without a hand over it. */
  private lifted(): void {
    clearTimeout(this.lingering);
    if (this.tipShown) this.lingering = setTimeout(() => this.hideTip(), TOUCH.tipLingerMs);
  }

  private hideTip(): void {
    clearTimeout(this.lingering);
    this.tip.hide();
    this.game?.tooltip.hide();
  }
}

/** The innermost element of an event, inside a shadow root too (the feedback window). */
function under(e: Event): Element | null {
  const at = e.composedPath()[0];
  return at instanceof Element ? at : null;
}
