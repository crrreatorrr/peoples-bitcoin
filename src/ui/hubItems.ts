/**
 * The Hub items window: the player's items from the other games, where each one works, and what
 * this game gives. To look at only: nothing is worn or changed here (src/hub/items.ts). Opened from
 * the main menu's rail and from the Settings tab.
 *
 * Every row is a button that opens its details, so a controller and the arrow keys reach the whole
 * list and scroll it. While the hub is asked, the last list stays up; when it does not answer, the
 * window says so and offers Try again. It never shows a list that did not load as an empty one.
 */
import { sessionEndedText } from '../hub/account';
import {
  HubItems,
  itemRows,
  leavesOutMature,
  type ItemGroup,
  type ItemRow,
  type ReadProblem,
} from '../hub/items';
import type { HubSdkNext } from '../hub/sdkNext';
import type { Content } from '../sim/content';
import { brassButton } from './exchangeDesk';
import { HUB_ITEMS_LABEL } from './menuOptions';
import type { Overlay, OverlayStack } from './overlay';

const HEADINGS: readonly [group: ItemGroup, text: string][] = [
  ['here', 'Works in this game'],
  ['earned', 'Earned in this game'],
  ['other', 'Your other items'],
];

export const LOADING = 'Asking the hub for your items…';
export const READY = 'Choose an item to see what it does.';
export const FAILED = 'Your items did not load. Nothing is lost.';
export const OLD_LIST = 'This is your list from before.';
/** Only a session that still saves gets as far as `ended`: a signed-out one is no session here. */
const ENDED = sessionEndedText('world');
const PROBLEM_TEXT: Readonly<Record<Exclude<ReadProblem, 'signed_out'>, string>> = {
  failed: 'The hub did not answer.',
  busy: 'The hub was asked too often. Wait a moment.',
  ended: ENDED,
  over: ENDED,
  unsupported: 'This hub does not share items with games yet.',
};
export const SIGN_IN = 'Sign in to see your items from the other games.';
export const ENTER_FROM_HUB = 'Enter from the hub to see your items from the other games.';
export const MATURE_LEFT_OUT =
  '18+ items are not listed until you say in the plaza that you are 18 or older.';

/** What signing in helps with. */
const SIGNS_IN: ReadonlySet<ReadProblem | null> = new Set(['signed_out', 'ended', 'over']);

/** Opens the window. `pause` holds the offline game while it is up, as for Exchange settings. */
export type OpenHubItems = (pause?: () => () => void) => void;

export interface HubItemsDeps {
  sdk: HubSdkNext;
  overlays: OverlayStack;
  content: Pick<Content, 'sprotos'>;
  /**
   * How this page signs in now: it saves the game or leaves the world first, and asks when a game
   * would be lost. Without it the window offers no Sign in. It must never be the SDK's `signIn`
   * itself, which leaves at once, nor be given in the test world, which has no account.
   */
  signIn?(): void;
}

/** What opens the window, or undefined when this SDK has no shared items: no menu offers it then. */
export function hubItemsOpener(deps: HubItemsDeps): OpenHubItems | undefined {
  const items = HubItems.from(deps.sdk);
  if (!items) return undefined;
  let screen: HubItemsWindow | null = null;
  return (pause) => (screen ??= new HubItemsWindow(items, deps)).open(pause);
}

export class HubItemsWindow implements Overlay {
  readonly root = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly list = document.createElement('div');
  private readonly retry = brassButton('Try again', () => void this.load());
  private readonly signIn: HTMLButtonElement | null;
  private readonly exit = brassButton('Back', () => this.back(), 'back');
  private readonly summons: ReadonlySet<string>;
  /** The rows' buttons by item, and which are open: both outlive a refreshed list. */
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly opened = new Set<string>();
  /** What the list shows now, so an unchanged answer does not rebuild it under the player. */
  private painted = '';
  private reading = false;
  private resume: (() => void) | undefined;

  constructor(
    private readonly items: HubItems,
    private readonly deps: HubItemsDeps,
  ) {
    this.summons = new Set(
      [...deps.content.sprotos.values()].flatMap((s) => (s.relic ? [s.relic.hubItem] : [])),
    );
    this.signIn = deps.signIn ? brassButton('Sign in', () => deps.signIn?.()) : null;

    this.root.className = 'world-select menu-screen hub-items';
    this.root.role = 'dialog';
    this.root.ariaModal = 'true';
    this.root.ariaLabel = HUB_ITEMS_LABEL;
    const title = document.createElement('h2');
    title.textContent = HUB_ITEMS_LABEL;
    this.status.className = 'status';
    this.status.role = 'status';
    this.list.className = 'menu-scroll';
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(this.retry, ...(this.signIn ? [this.signIn] : []), this.exit);
    const panel = document.createElement('div');
    panel.className = 'panel';
    // The buttons stand beside the title: a phone on its side has no height to spare, and a
    // controller reaches them from the first row instead of from the end of the list.
    const head = document.createElement('div');
    head.className = 'items-head';
    head.append(title, actions);
    panel.append(head, this.status, this.list);
    this.root.append(panel);
    // A session that begins or ends while the window is up: asked again, so what it says and
    // whether it offers Sign in are never from before.
    deps.sdk.onSessionState?.(() => {
      if (deps.overlays.has(this)) void this.load();
    });
  }

  open(pause?: () => () => void): void {
    if (this.deps.overlays.has(this)) return;
    this.resume = pause?.();
    this.opened.clear();
    this.painted = '';
    this.retry.hidden = true;
    if (this.signIn) this.signIn.hidden = true;
    this.paintList();
    this.deps.overlays.open(this);
    this.firstRow()?.focus({ preventScroll: true });
    void this.load();
  }

  back(): void {
    this.deps.overlays.close(this);
    this.list.replaceChildren(); // a long list is not kept while nobody looks at it
    this.buttons.clear();
    this.resume?.();
    this.resume = undefined;
  }

  private async load(): Promise<void> {
    this.status.textContent = LOADING;
    if (this.reading) return; // asked already; that answer is on its way
    this.reading = true;
    const problem = await this.items.read();
    this.reading = false;
    if (this.deps.overlays.has(this)) this.paint(problem);
  }

  private paint(problem: ReadProblem | null): void {
    const focused = document.activeElement;
    const item = [...this.buttons].find(([, button]) => button === focused)?.[0];
    const wasEmpty = this.buttons.size === 0;
    this.paintList();
    this.retry.hidden = problem !== 'failed' && problem !== 'busy';
    if (this.signIn) this.signIn.hidden = !SIGNS_IN.has(problem);
    this.status.textContent = this.statusText(problem);

    // The same item keeps the focus. The first row (or what there is to press) gets it when its
    // control is gone, and when the list has just come in with the focus still on Back.
    const controls = [this.retry, this.signIn, this.exit].filter((b) => b && !b.hidden);
    const stays = controls.find((b) => b === focused);
    if (stays && !(stays === this.exit && wasEmpty)) return;
    const row = (item && this.buttons.get(item)) || this.firstRow();
    (row ?? controls[0])?.focus({ preventScroll: true });
  }

  private firstRow(): HTMLButtonElement | undefined {
    return [...this.buttons.values()][0];
  }

  private statusText(problem: ReadProblem | null): string {
    if (!problem) return READY;
    if (problem === 'signed_out') return this.signIn ? SIGN_IN : ENTER_FROM_HUB;
    if (problem === 'unsupported' || problem === 'over') return PROBLEM_TEXT[problem];
    const rest = this.items.last ? OLD_LIST : FAILED;
    return `${PROBLEM_TEXT[problem]} ${rest}`;
  }

  /** Draws the last good list. No list yet: nothing, and the status line says why. */
  private paintList(): void {
    const inventory = this.items.last;
    const rows = inventory ? itemRows(inventory, this.summons) : [];
    const mature = inventory !== null && leavesOutMature(inventory, this.summons);
    const next = JSON.stringify([mature, rows]);
    if (next === this.painted) return;
    this.painted = next;
    this.buttons.clear();
    const at = this.list.scrollTop;
    this.list.replaceChildren(
      ...(mature ? [line('p', 'items-mature', MATURE_LEFT_OUT)] : []),
      ...HEADINGS.flatMap(([group, text]) => {
        const own = rows.filter((row) => row.group === group);
        if (!own.length) return [];
        const heading = document.createElement('h3');
        heading.textContent = text;
        return [heading, ...own.map((row) => this.row(row))];
      }),
    );
    this.list.scrollTop = at;
  }

  private row(row: ItemRow): HTMLElement {
    const box = document.createElement('div');
    box.className = 'item-box';
    const more = document.createElement('div');
    more.className = 'item-more';
    more.append(...row.details.map((text) => line('p', '', text)));
    const button = brassButton(
      '',
      () => {
        const open = !this.opened.has(row.id);
        if (open) this.opened.add(row.id);
        else this.opened.delete(row.id);
        show(open);
        if (open) box.scrollIntoView({ block: 'nearest' });
      },
      undefined,
      'ui.click',
    );
    const show = (open: boolean) => {
      more.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    };
    show(this.opened.has(row.id));
    button.className = row.owned ? 'item-row' : 'item-row locked';
    const name = line('strong', 'item-name', row.name);
    const note = !row.owned ? 'Not yours yet' : row.worn ? 'Worn' : row.retired ? 'Retired' : '';
    button.append(
      ...(note ? [name, line('span', 'item-note', note)] : [name]),
      line('span', 'item-where', row.where),
    );
    this.buttons.set(row.id, button);
    box.append(button, more);
    return box;
  }
}

function line(tag: 'p' | 'span' | 'strong', className: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text;
  return el;
}
