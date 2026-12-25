import { PRACTICE_NOTICE } from '../game/offlineShop';
import { NET } from '../config/balance';
import { GAME_TITLE, PARODY_NOTICE } from '../config/branding';
import { sessionEndedText, sessionIsOver } from '../hub/account';
import type { WorldInfo } from '../net/transport';
import { containTab } from './overlay';
import { brassButton } from './exchangeDesk';
import { HUB_ITEMS_LABEL, standardButtons, type StandardActions } from './menuOptions';

const LAST_WORLD_KEY = 'peoples-bitcoin.lastWorld';

export type WorldChoice = { kind: 'world'; world: WorldInfo } | { kind: 'offline' };

function lastWorld(): number | null {
  try {
    const n = Number(localStorage.getItem(LAST_WORLD_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function rememberWorld(n: number): void {
  try {
    localStorage.setItem(LAST_WORLD_KEY, String(n));
  } catch {
    // a convenience only
  }
}

export function leastFull(worlds: WorldInfo[], sim: string): WorldInfo | null {
  const open = worlds.filter((w) => w.sim === sim && w.players < w.max);
  return open.sort((a, b) => a.players - b.players || a.world - b.world)[0] ?? null;
}

const PITS = 3;
type FloorActions = StandardActions & {
  settings(): void;
  hubItems?(): void;
  refused?(err: unknown): void;
  /** What to say when the hub session is over (src/hub/account.ts). */
  endedText?(): string;
};

/** Each group of three directory entries occupies the three pits painted on the exchange floor. */
export class WorldSelect {
  private readonly root = document.createElement('main');
  private readonly stage = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly utilities: HTMLButtonElement[] = [];
  private readonly pits: HTMLButtonElement[] = [];
  private readonly join: HTMLButtonElement;
  private readonly quick: HTMLButtonElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly refreshButton: HTMLButtonElement;
  private readonly page = document.createElement('span');
  private readonly offline: HTMLButtonElement;
  private resolve: ((choice: WorldChoice) => void) | null = null;
  private worlds: WorldInfo[] = [];
  private selected: WorldInfo | null = null;
  private group = 0;
  private loading = false;
  private request = 0;

  constructor(
    private readonly list: (() => Promise<WorldInfo[]>) | null,
    private readonly sim: string,
    private readonly menu?: FloorActions,
  ) {
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') containTab(this.root, e);
    });
    this.root.tabIndex = -1;
    this.root.className = 'world-select main-menu exchange-floor';
    this.root.setAttribute('aria-label', GAME_TITLE + ' · Exchange floor');
    this.stage.className = 'floor-stage';
    const title = document.createElement('h1');
    title.className = 'exchange-sr';
    title.textContent = GAME_TITLE + ' · Exchange floor';
    this.stage.append(title);
    for (let i = 0; i < PITS; i++) {
      const pit = brassButton('', () => {
        const world = this.worlds[this.group * PITS + i];
        if (!world || !this.joinable(world)) return;
        this.selected = world;
        this.paint();
      });
      pit.className = 'exchange-pit pit-' + (i + 1);
      this.pits.push(pit);
      this.stage.append(pit);
    }
    this.join = brassButton(
      '',
      () => {
        if (this.selected && this.joinable(this.selected))
          this.pick({ kind: 'world', world: this.selected });
        else if (!this.list) this.pick({ kind: 'offline' });
      },
      'join',
    );
    this.join.className = 'floor-join';
    this.offline = brassButton('Offline practice', () => this.pick({ kind: 'offline' }), 'play');
    this.offline.className = 'floor-office';
    this.offline.title = PRACTICE_NOTICE;
    this.stage.append(this.join, this.offline);
    if (menu) {
      const settings = brassButton('Settings', menu.settings, 'settings');
      settings.className = 'floor-settings';
      this.utilities.push(settings);
      this.stage.append(settings);
    }
    const rail = document.createElement('div');
    rail.className = 'exchange-tools floor-tools';
    this.previous = brassButton('‹ Previous', () => this.turn(-1));
    this.next = brassButton('Next ›', () => this.turn(1));
    this.page.setAttribute('aria-live', 'polite');
    this.quick = brassButton(
      'Quick join',
      () => {
        const world = leastFull(this.worlds, this.sim);
        if (world) this.pick({ kind: 'world', world });
      },
      'quick',
    );
    this.refreshButton = brassButton('Refresh worlds', () => void this.refresh());
    if (list) rail.append(this.previous, this.page, this.next, this.quick, this.refreshButton);
    if (menu) {
      const standard = standardButtons('main', menu);
      if (menu.hubItems) standard.unshift(brassButton(HUB_ITEMS_LABEL, menu.hubItems, 'hubItems'));
      this.utilities.push(...standard);
      rail.append(...standard);
    }
    this.status.className = 'floor-status';
    this.status.setAttribute('role', 'status');
    const notice = document.createElement('p');
    notice.className = 'floor-notice';
    notice.textContent = PARODY_NOTICE;
    this.root.append(this.stage, this.status, rail, notice);
  }

  choose(message?: string): Promise<WorldChoice> {
    document.body.append(this.root);
    const choice = new Promise<WorldChoice>((resolve) => (this.resolve = resolve));
    if (this.list) void this.refresh(message);
    else {
      this.setStatus(message ?? 'Standalone play · Offline practice');
      this.paint();
    }
    this.root.focus({ preventScroll: true });
    return choice;
  }

  setStatus(text: string): void {
    this.status.textContent = text;
    this.status.hidden = !text;
  }

  close(): void {
    this.request++;
    this.root.remove();
  }

  private joinable(world: WorldInfo): boolean {
    return world.sim === this.sim && world.players < world.max;
  }

  private pick(choice: WorldChoice): void {
    if (!this.resolve) return;
    const done = this.resolve;
    this.resolve = null;
    this.request++;
    if (choice.kind === 'world') rememberWorld(choice.world.world);
    this.paint();
    done(choice);
  }

  private turn(by: number): void {
    this.group = Math.max(0, Math.min(this.group + by, Math.ceil(this.worlds.length / PITS) - 1));
    const entries = this.worlds.slice(this.group * PITS, (this.group + 1) * PITS);
    this.selected = entries.find((w) => this.joinable(w)) ?? null;
    this.paint();
  }

  private async refresh(message?: string): Promise<void> {
    if (!this.list) return;
    const id = ++this.request;
    this.loading = true;
    this.paint();
    this.setStatus(message ?? 'Loading worlds…');
    try {
      const worlds = await this.list();
      if (id !== this.request) return;
      this.worlds = worlds;
      const last = lastWorld();
      this.selected =
        worlds.find((w) => w.matchId === this.selected?.matchId && this.joinable(w)) ??
        worlds.find((w) => w.world === last && this.joinable(w)) ??
        worlds.find((w) => this.joinable(w)) ??
        null;
      if (this.selected) this.group = Math.floor(worlds.indexOf(this.selected) / PITS);
      else this.group = Math.max(0, Math.min(this.group, Math.ceil(worlds.length / PITS) - 1));
      this.setStatus(
        message ??
          (!worlds.length
            ? 'No worlds are listed. Refresh the floor or enter offline practice.'
            : !this.selected
              ? 'No world is accepting players. Refresh the floor or enter offline practice.'
              : ''),
      );
    } catch (err) {
      if (id !== this.request) return;
      this.worlds = [];
      this.selected = null;
      this.group = 0;
      const problem = sessionIsOver(err)
        ? (this.menu?.endedText?.() ?? sessionEndedText('menu'))
        : 'Worlds are unavailable (' + (err instanceof Error ? err.message : 'offline') + ').';
      this.setStatus(message && message !== problem ? `${message} ${problem}` : problem);
      this.menu?.refused?.(err);
    }
    this.loading = false;
    this.paint();
  }

  private paint(): void {
    const busy = this.loading || !this.resolve;
    const last = lastWorld();
    this.pits.forEach((pit, i) => {
      const w = this.worlds[this.group * PITS + i];
      pit.disabled = busy || !w || !this.joinable(w);
      pit.classList.toggle('vacant', !w);
      pit.setAttribute('aria-pressed', String(!!w && this.selected?.matchId === w.matchId));
      const label = document.createElement('span');
      label.className = 'pit-sign';
      const name = document.createElement('strong');
      name.textContent = w ? 'World ' + w.world : 'Closed';
      const count = document.createElement('small');
      const availability = !w
        ? 'No listing'
        : w.sim !== this.sim
          ? 'Update needed'
          : w.players >= w.max
            ? 'Full'
            : w.players >= w.max * NET.overflowAt
              ? 'Busy'
              : 'Open';
      count.textContent = w ? w.players + '/' + w.max + ' · ' + availability : availability;
      label.append(name, count);
      pit.replaceChildren(label);
      pit.title = w && w.world === last ? 'Last world played' : '';
    });
    this.join.disabled = this.list ? busy || !this.selected : !this.resolve;
    this.join.textContent = !this.list
      ? 'Play offline'
      : this.selected
        ? 'Join world ' + this.selected.world
        : 'Floor closed';
    this.offline.disabled = !this.resolve;
    for (const button of this.utilities) button.disabled = !this.resolve;
    this.quick.disabled = busy || !leastFull(this.worlds, this.sim);
    this.refreshButton.disabled = busy;
    const pages = Math.ceil(this.worlds.length / PITS);
    this.previous.hidden = this.next.hidden = this.page.hidden = pages <= 1;
    this.previous.disabled = busy || this.group === 0;
    this.next.disabled = busy || this.group >= pages - 1;
    this.page.textContent = 'Floor ' + (this.group + 1) + ' / ' + pages;
  }
}
