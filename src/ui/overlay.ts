/**
 * Full-screen menus over the game (the game menu, Controller settings): a stack, topmost last.
 * Esc and the controller's B (gamepad.ts sends `PAD_BACK_EVENT` to the topmost one) call the top
 * menu's `back`. Esc while the browser is in full screen is left to the browser, which leaves full
 * screen with it; the menu stays (fullscreen.ts `escapeLeavesFullscreen`).
 */
import { PAD_BACK_EVENT } from '../input/gamepad';
import { releaseTouches } from '../input/touch';
import { escapeLeavesFullscreen } from './fullscreen';
import { playBack, playMenuClose, playMenuSound } from './menuSound';
import { coarsePointer, isTextField } from './phoneLayout';

export interface Overlay {
  readonly root: HTMLElement;
  back(): void;
}

export class OverlayStack {
  private readonly stack: Overlay[] = [];
  private listening = false;
  private readonly openers = new Map<Overlay, HTMLElement>();
  private readonly onBack = (event: Event) => {
    const top = this.stack.at(-1);
    if (top && event.currentTarget === top.root) {
      playBack();
      top.back();
    }
  };

  get isOpen(): boolean {
    return this.stack.length > 0;
  }

  has(overlay: Overlay): boolean {
    return this.stack.includes(overlay);
  }

  /** Nothing lies over it. */
  isTop(overlay: Overlay): boolean {
    return this.stack.at(-1) === overlay;
  }

  open(overlay: Overlay): void {
    if (this.has(overlay)) return;
    releaseTouches(); // a finger still on the game does nothing more
    this.listen();
    const opener = document.activeElement;
    // On a touch screen a text field is not given focus back: that would pop up the keyboard.
    if (opener instanceof HTMLElement && !(isTextField(opener) && coarsePointer()))
      this.openers.set(overlay, opener);
    overlay.root.addEventListener(PAD_BACK_EVENT, this.onBack);
    this.stack.push(overlay);
    playMenuSound('ui.menu_open');
    document.body.append(overlay.root);
    overlay.root
      .querySelector<HTMLElement>('button:not([disabled]):not([hidden])')
      ?.focus({ preventScroll: true });
  }

  close(overlay: Overlay): void {
    const at = this.stack.indexOf(overlay);
    if (at < 0) return;
    this.stack.splice(at, 1);
    playMenuClose();
    overlay.root.removeEventListener(PAD_BACK_EVENT, this.onBack);
    overlay.root.remove();
    const opener = this.openers.get(overlay);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    this.openers.delete(overlay);
  }

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    // Capture phase, so the game's own Esc (close windows, the right-click menu) never sees it.
    window.addEventListener(
      'keydown',
      (e) => {
        const top = this.stack.at(-1);
        if (!top) return;
        if (e.key === 'Tab') containTab(top.root, e);
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat && !escapeLeavesFullscreen(document)) {
          playBack();
          top.back();
        }
      },
      { capture: true },
    );
  }
}

/** Wrap native Tab navigation to keep keyboard interaction inside the active modal. */
export function containTab(root: HTMLElement, event: KeyboardEvent): void {
  const buttons = [
    ...root.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), [href], [tabindex="0"]',
    ),
  ].filter((el) => el.getClientRects().length);
  if (!buttons.length) return;
  const first = buttons[0],
    last = buttons[buttons.length - 1];
  if (
    !root.contains(document.activeElement) ||
    document.activeElement === (event.shiftKey ? first : last)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
