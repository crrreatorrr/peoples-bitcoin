import { uiSound } from '../audio/uiSound';
import { brassButton, ExchangeDesk } from './exchangeDesk';
import { standardButtons, type StandardActions } from './menuOptions';
import type { Overlay, OverlayStack } from './overlay';

export interface PauseMenuDeps extends StandardActions {
  overlays: OverlayStack;
  world: number | null;
  leaveWarning: string | null;
  pause(): () => void;
  settings(): void;
  closed?(): void;
}

export class PauseMenu implements Overlay {
  private readonly desk = new ExchangeDesk(() => this.back());
  readonly root = this.desk.root;
  private page: 'menu' | 'destinations' | 'confirm' = 'menu';
  private release: (() => void) | null = null;
  private leave: (() => void) | null = null;
  private warning = '';

  constructor(private readonly deps: PauseMenuDeps) {
    this.root.classList.add('pause-menu');
  }

  get isOpen(): boolean {
    return this.deps.overlays.has(this);
  }

  open(): void {
    if (this.isOpen) return;
    if (this.deps.world === null) this.release = this.deps.pause();
    this.show('menu');
    this.deps.overlays.open(this);
    this.desk.strips.querySelector('button')?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.deps.overlays.close(this);
    this.release?.();
    this.release = null;
    this.deps.closed?.();
  }

  /** Runs `run` at once, or after the player agrees when leaving would lose something. */
  leaveVia(run: () => void, warning = this.deps.leaveWarning): void {
    if (!warning) return run();
    this.open();
    this.leave = run;
    this.warning = warning;
    uiSound('ui.warning');
    this.show('confirm');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  back(): void {
    if (this.page === 'confirm') this.show('destinations');
    else if (this.page === 'destinations') this.show('menu');
    else this.close();
  }

  private show(page: typeof this.page): void {
    this.page = page;
    const online = this.deps.world !== null;
    const seal = online ? 'World ' + this.deps.world + ' · Live' : 'Offline · Paused';
    const actions = standardButtons('game', {
      mainMenu: () => this.deps.mainMenu && this.leaveVia(this.deps.mainMenu),
      hub: () => this.leaveVia(this.deps.hub),
      controls: this.deps.controls,
    });
    if (page === 'menu') {
      this.desk.page(
        online ? 'World menu' : 'Paused',
        seal,
        [
          brassButton('Return to world', () => this.close(), 'resume'),
          brassButton('Settings', () => this.deps.settings(), 'settings'),
          brassButton('Leave world', () => this.show('destinations'), 'destinations', 'ui.page'),
        ],
        actions.slice(2),
        online ? 'Your world keeps running while this menu is open.' : '',
      );
    } else if (page === 'destinations') {
      this.desk.page(
        'Leave world',
        seal,
        [
          ...actions.slice(0, 2),
          brassButton('Stay in world', () => this.show('menu'), 'stay', 'ui.back'),
        ],
        [],
      );
    } else {
      this.desk.page(
        'Leave world?',
        seal,
        [
          brassButton('Stay', () => this.show('destinations'), 'stay', 'ui.back'),
          brassButton('Leave', () => this.leave?.(), 'leave', 'ui.confirm'),
        ],
        [],
        this.warning,
      );
    }
    if (this.isOpen) this.desk.strips.querySelector('button')?.focus({ preventScroll: true });
  }
}
