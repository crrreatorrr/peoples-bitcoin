/**
 * OSRS-style right-click menu: "Choose Option", one row per action, then Cancel. Opening plays a
 * small open, picking an option a click (unless the option makes its own sound), Cancel a small
 * close; closing by moving away is silent.
 *
 * A finger (it opens by a long press) picks a row on release, so a long menu can be scrolled, and
 * lifting it closes nothing: only a press outside does, and that press does nothing else.
 */
import { uiSound } from '../audio/uiSound';
import { swallowTouch } from '../input/touch';
import { isFinger } from '../input/touchMode';
import { pressSound } from './menuSound';
import { optionParts, span, type TargetKind, type TooltipContent } from './tooltips';

export interface MenuOption {
  action: string;
  using?: string;
  target?: string;
  targetKind?: TargetKind;
  level?: TooltipContent['level'];
  run?: () => void;
}

const MENU_ANCHOR_OFFSET_Y = 6;

export class ContextMenu {
  /** The row under a finger that is still down. */
  private touched: HTMLElement | null = null;

  constructor(private readonly el: HTMLElement) {
    // A finger "leaves" each time it lifts.
    el.addEventListener('pointerleave', (e) => !isFinger(e) && this.close());
    el.addEventListener('pointercancel', () => (this.touched = null)); // the list scrolled
    // Presses outside the menu close it. Bubble phase, so the canvas can see the
    // menu was open and swallow its own click first.
    document.addEventListener('pointerdown', (e) => {
      if (!this.isOpen || el.contains(e.target as Node)) return;
      this.close();
      if (isFinger(e)) swallowTouch();
    });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    // An option runs on press; the press must not then move focus (the "Message" option has just
    // focused the chat line, which the press's default focus change would blur again).
    el.addEventListener('mousedown', (e) => e.preventDefault());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(options: MenuOption[], x: number, y: number): void {
    const rows = [...options, { action: 'Cancel' }].map((opt) => {
      const row = document.createElement('div');
      row.className = 'menu-row';
      row.append(...optionParts(opt));
      const choose = () => {
        this.close();
        // An option whose action makes its own sound (Use's select, a refusal) skips the click.
        if (opt.run) pressSound('ui.click', opt.run);
        else uiSound('ui.menu_close_small');
      };
      // OSRS picks an option on press.
      row.addEventListener('pointerdown', (e) => {
        if (isFinger(e)) this.touched = row;
        else if (e.button === 0) choose();
      });
      row.addEventListener('touchend', (e) => {
        const { clientX, clientY } = e.changedTouches[0];
        const lifted = document.elementFromPoint(clientX, clientY);
        if (this.touched !== row || !row.contains(lifted)) return;
        e.preventDefault(); // no click or change of focus on what the menu was covering
        choose();
      });
      return row;
    });
    this.el.replaceChildren(span('menu-title', 'Choose Option'), ...rows);
    if (this.el.hidden) uiSound('ui.menu_open_small');
    this.touched = null;
    this.el.hidden = false;
    this.el.scrollTop = 0;

    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const left = Math.max(2, Math.min(x - w / 2, window.innerWidth - w - 2));
    const top = Math.max(2, Math.min(y - MENU_ANCHOR_OFFSET_Y, window.innerHeight - h - 2));
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top}px`;
  }

  close(): void {
    this.el.hidden = true;
  }
}
