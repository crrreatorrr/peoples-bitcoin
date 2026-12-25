/**
 * The windows of the one friends list (src/hub/friends.ts), opened from Friends & Settings and never
 * by themselves: "Bring your friends", where the player picks old names who get a hub request, and the
 * friend requests that wait for the player. They follow the ways of Block and Report (blockReport.ts).
 *
 * Every name is a button, also those who cannot be asked, so that a controller and the arrow keys
 * reach the whole list and scroll it. The buttons stand above the list, one step to the side of any row.
 */
import { uiSound } from '../audio/uiSound';
import { sessionIsOver } from '../hub/account';
import { errorCode } from '../hub/bridge';
import {
  friendRefusal,
  type Asked,
  type HubFriends,
  type OldName,
  type OldNames,
} from '../hub/friends';
import { unanswered, waitText } from '../hub/social';
import { FRIENDS } from '../input/config';
import { AskWindow, element } from './blockReport';
import { brassButton } from './exchangeDesk';
import type { AccountButton } from './menuOptions';
import type { OverlayStack } from './overlay';

export const BRING_TITLE = 'Bring your friends';
export const REQUESTS_TITLE = 'Friend requests';
export const CAN_SAY_NO = 'Each person gets a request and can say no.';
export const ASKING = 'Asking the hub…';
export const PICK_SOMEBODY = 'Choose somebody first.';
export const TEN_AT_A_TIME = `${FRIENDS.perCall} at a time. Ask these first.`;
export const ALL_USED = `You have used all ${FRIENDS.inAll} requests from here. Add the others in the plaza.`;
export const NO_NAMES =
  'There is nobody to bring. A name you have just added in the game shows here after about a minute.';
export const NOBODY_LEFT = 'Nobody on your list can be asked now.';
export const GUEST_TEXT =
  'For friends in every game you need an account. The list you have in this game stays.';
const NOT_OPEN = 'Not open any more.';
export const NO_REQUESTS = 'Nobody is waiting for an answer from you.';
export const IN_THE_PLAZA = 'Friends from the hub can be removed only in the plaza.';
const NO_ANSWER = 'The hub did not answer. Try again in a moment.';
const MAYBE_ASKED =
  'The hub did not answer to the end, so some of them may have been asked. The list shows how it is.';
/** Stands in Friend requests while there is nothing else to say. */
export const EVERY_GAME = 'Whoever you accept is your friend in every game.';
const SOON_LISTED = 'New friends show on your list within a minute.';

interface HubWindowDeps {
  overlays: OverlayStack;
  /** The page's one way to sign in or to make an account: it leaves the world first. */
  account?: AccountButton;
  /** The hub said that the session is over. */
  refused(err: unknown): void;
}

/** A window with its buttons beside the title, a line that says how it stands, and a list. */
abstract class HubWindow extends AskWindow {
  protected readonly status = element('p', 'status');
  protected readonly list = element('div', 'menu-scroll');
  protected readonly exit = brassButton('Back', () => this.back(), 'back');
  protected readonly retry = brassButton('Try again', () => void this.load());
  private readonly signIn: HTMLButtonElement;

  constructor(
    private readonly hub: HubWindowDeps,
    title: string,
    intro: string[],
    more: HTMLButtonElement[],
  ) {
    super(hub.overlays, 'dialog', title);
    this.root.classList.add('friends-window');
    this.status.role = 'status';
    this.signIn = brassButton('', () => hub.account?.run());
    this.panel.append(
      element(
        'div',
        'friends-head',
        element('h2', '', title),
        element('div', 'actions', this.exit, this.retry, this.signIn, ...more),
      ),
      ...intro.map((text) => element('p', 'ask-text', text)),
      this.status,
      this.list,
    );
    hub.account?.onChange(() => this.isOpen && !this.signIn.hidden && this.offerAccount(true));
  }

  protected abstract load(): Promise<void>;

  override open(): void {
    if (this.isOpen) return;
    this.retry.hidden = true;
    this.offerAccount(false);
    super.open();
  }

  /** What is under a finger may have moved, so a press now counts for nothing. */
  protected tell(text: string): void {
    if (this.status.textContent === text) return;
    this.status.textContent = text;
    this.fresh.start();
  }

  protected offerAccount(on: boolean): void {
    const label = on ? this.hub.account?.label() : null;
    this.signIn.textContent = label ?? '';
    this.signIn.hidden = !label;
  }

  /** The hub refused, or was silent. */
  protected problem(err: unknown): string {
    if (sessionIsOver(err) || errorCode(err) === 'unauthorized') {
      this.hub.refused(err);
      this.offerAccount(true);
    } else if (errorCode(err) === 'sign_in_required') this.offerAccount(true);
    return unanswered(err) ? NO_ANSWER : friendRefusal(err);
  }
}

export interface BringFriendsDeps extends HubWindowDeps {
  friends: Pick<HubFriends, 'guest' | 'requests' | 'oldNames' | 'ask'>;
  /** Says how it went when the player has closed the window meanwhile. */
  say(text: string, ok: boolean): void;
}

export class BringFriends extends HubWindow {
  private readonly askButton: HTMLButtonElement;
  private names: OldName[] = [];
  private left = 0;
  private readonly chosen = new Set<string>();
  /** Why the hub did not take somebody, in words. */
  private readonly why = new Map<string, string>();
  private readonly rows = new Map<string, HTMLButtonElement>();
  /** Goes up each time the window opens, so that a late answer is known as one. */
  private visit = 0;
  private busy = false;

  constructor(private readonly deps: BringFriendsDeps) {
    const ask = brassButton('Ask', () => void this.ask(), 'send', 'ui.confirm');
    super(deps, BRING_TITLE, [CAN_SAY_NO], [ask]);
    this.askButton = ask;
  }

  override open(): void {
    if (this.isOpen) return;
    this.visit++;
    this.busy = false;
    this.clear();
    super.open();
    void this.load();
  }

  protected async load(note = ''): Promise<void> {
    if (this.busy) return;
    if (this.deps.friends.guest) {
      this.offerAccount(true);
      return this.tell(GUEST_TEXT);
    }
    const { visit } = this;
    this.busy = true;
    if (!note) this.tell(ASKING);
    let answer: OldNames;
    try {
      answer = await this.deps.friends.oldNames();
    } catch (err) {
      if (visit !== this.visit) return;
      this.busy = false;
      this.retry.hidden = this.deps.friends.guest;
      const text = this.problem(err);
      return this.tell(this.deps.friends.guest ? GUEST_TEXT : note || text);
    }
    if (visit !== this.visit) return;
    this.busy = false;
    this.retry.hidden = true;
    this.offerAccount(false);
    this.left = answer.left;
    // Those who can be asked come first; otherwise as on the game's list.
    const last = (one: OldName) => Number(one.state !== 'ask');
    this.names = [...answer.names].sort((a, b) => last(a) - last(b));
    for (const id of this.chosen)
      if (!this.names.some((one) => one.userId === id && one.state === 'ask'))
        this.chosen.delete(id);
    this.why.clear();
    this.rows.clear();
    this.list.replaceChildren(...this.names.map((one) => this.row(one)));
    this.paint();
    this.tell(note || this.idle());
    const at = document.activeElement;
    if (this.mayFocus && (at === this.exit || at === this.retry || !this.root.contains(at)))
      [...this.rows.values()][0]?.focus({ preventScroll: true });
  }

  private row(one: OldName): HTMLButtonElement {
    const button = brassButton('', () => this.toggle(one), undefined, false);
    button.className = 'friend-row';
    button.append(element('span', 'friend-name', one.name), element('span', 'friend-note'));
    this.rows.set(one.userId, button);
    return button;
  }

  private paint(): void {
    for (const one of this.names) {
      const button = this.rows.get(one.userId)!;
      const open = this.mayAsk(one);
      button.ariaDisabled = String(!open);
      button.ariaPressed = open ? String(this.chosen.has(one.userId)) : null;
      button.querySelector('.friend-note')!.textContent = this.noteOn(one);
    }
    const count = this.chosen.size;
    this.askButton.textContent = count ? `Ask ${count}` : 'Ask';
    this.askButton.hidden = !this.names.some((one) => this.mayAsk(one));
  }

  /** They have asked the player: a request makes them friends and costs none of the 50. */
  private asksMe({ userId }: OldName): boolean {
    return this.deps.friends.requests.some((one) => one.userId === userId);
  }

  private mayAsk(one: OldName): boolean {
    return one.state === 'ask' && (this.left > 0 || this.asksMe(one));
  }

  private noteOn(one: OldName): string {
    const why = this.why.get(one.userId);
    if (why) return why;
    if (one.state === 'waits') return 'Waits for an answer';
    if (one.state === 'friends') return 'You are friends already';
    if (one.state === 'no') {
      if (one.retryAt === undefined)
        return 'Cannot be asked: they play without an account, are gone, or you have blocked them';
      const wait = one.retryAt - Date.now();
      return `Can be asked again ${wait > 0 ? `in ${waitText(wait)}` : 'soon'}`;
    }
    if (this.asksMe(one)) return 'Has asked you: you become friends at once';
    return this.left > 0 ? 'Gets a request' : 'Ask them in the plaza';
  }

  private toggle(one: OldName): void {
    if (this.busy) return;
    const { chosen } = this;
    const no = this.chosen.has(one.userId) ? '' : this.whyNot(one);
    if (no !== '') {
      uiSound('ui.error_soft');
      if (no) this.status.textContent = no;
      return;
    }
    uiSound('ui.select');
    if (!chosen.delete(one.userId)) chosen.add(one.userId);
    this.paint();
    // Only the list below can move by this, where a wrong press is seen and taken back.
    this.status.textContent = this.idle();
  }

  /** Why this person cannot be chosen: '' when they can, null when their row says it. */
  private whyNot(one: OldName): string | null {
    if (one.state !== 'ask') return null;
    if (this.asksMe(one)) return this.full() ? TEN_AT_A_TIME : '';
    if (!this.left) return ALL_USED;
    if (this.full()) return TEN_AT_A_TIME;
    const cost = this.names.filter((n) => this.chosen.has(n.userId) && !this.asksMe(n)).length;
    return cost < this.left ? '' : `${this.leftText()} Add the others in the plaza.`;
  }

  private full(): boolean {
    return this.chosen.size >= FRIENDS.perCall;
  }

  private leftText(): string {
    if (!this.left) return ALL_USED;
    return `You can ask ${this.left} more.`;
  }

  private idle(): string {
    if (!this.names.length) return NO_NAMES;
    const open = this.names.filter((one) => one.state === 'ask');
    if (!open.length) return this.left ? NOBODY_LEFT : ALL_USED;
    if (!this.left) return ALL_USED;
    const rest = open.filter((one) => !this.asksMe(one)).length > this.left;
    return [
      `Choose up to ${Math.min(FRIENDS.perCall, open.length)} at a time.`,
      this.leftText(),
      ...(rest ? ['Add the others in the plaza.'] : []),
    ].join(' ');
  }

  private async ask(): Promise<void> {
    if (this.busy) return;
    const ids = this.names.map((one) => one.userId).filter((id) => this.chosen.has(id));
    if (!ids.length) {
      uiSound('ui.error_soft');
      return this.tell(PICK_SOMEBODY);
    }
    const { visit } = this;
    this.busy = true;
    this.retry.hidden = true;
    this.tell(ASKING);
    let answer: { asked: Asked[]; left: number };
    try {
      answer = await this.deps.friends.ask(ids);
    } catch (err) {
      const maybe = unanswered(err);
      if (visit !== this.visit || !this.isOpen)
        return this.deps.say(maybe ? MAYBE_ASKED : friendRefusal(err), false);
      this.busy = false;
      if (maybe) return this.load(MAYBE_ASKED);
      const text = this.problem(err);
      return this.tell(this.deps.friends.guest ? GUEST_TEXT : text);
    }
    const text = this.took(answer.asked, answer.left);
    const failed = answer.asked.some((one) => one.error);
    for (const one of answer.asked) this.chosen.delete(one.userId);
    this.paint();
    if (visit !== this.visit || !this.isOpen) return this.deps.say(text, !failed);
    this.busy = false;
    this.tell(text.includes(ALL_USED) ? text : `${text} ${this.leftText()}`.trim());
    this.fresh.start();
    if (this.askButton.hidden && this.mayFocus) this.exit.focus({ preventScroll: true });
  }

  /** Notes the hub's answer for each person, and says it in one line. */
  private took(asked: Asked[], left: number): string {
    this.left = left;
    const nameOf = (id: string) => this.names.find((one) => one.userId === id);
    for (const { userId, state, error, retryAt } of asked) {
      const one = nameOf(userId);
      if (!one) continue;
      this.why.delete(userId);
      if (state) one.state = state;
      if (!error) continue;
      if (retryAt) Object.assign(one, { state: 'no', retryAt });
      else if (error !== 'rate_limited') {
        if (['not_found', 'self', 'blocked_by_you'].includes(error)) one.state = 'no';
        this.why.set(userId, friendRefusal({ code: error }));
      }
    }
    const waits = asked.filter((one) => one.state === 'waits').length;
    const friends = asked.filter((one) => one.state === 'friends');
    const not = asked.filter((one) => one.error);
    const who = (some: Asked[]) =>
      some.length === 1 ? (nameOf(some[0].userId)?.name ?? '1 person') : `${some.length} people`;
    const reasons = new Set(not.map(reasonOf));
    const was = not.length === 1 ? 'was' : 'were';
    return [
      waits === 1
        ? '1 request waits for an answer.'
        : waits && `${waits} requests wait for an answer.`,
      friends.length === 1 && `You and ${who(friends)} are friends now.`,
      friends.length > 1 && `You are friends now with ${who(friends)}.`,
      not.length > 0 &&
        `${who(not)} ${was} not asked${reasons.size > 1 ? ': the list says why.' : `. ${[...reasons][0]}`}`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  private clear(): void {
    this.names = [];
    this.chosen.clear();
    this.why.clear();
    this.rows.clear();
    this.list.replaceChildren();
    this.askButton.hidden = true;
    this.status.textContent = '';
  }
}

/** A refusal for want of requests has no time in it: they do not come back. */
function reasonOf({ error, retryAt }: Asked): string {
  return error === 'rate_limited' && !retryAt ? ALL_USED : friendRefusal({ code: error, retryAt });
}

export interface FriendRequestsDeps extends HubWindowDeps {
  friends: Pick<HubFriends, 'guest' | 'requests' | 'onChange' | 'watch' | 'read' | 'answer'>;
}

interface RequestRow {
  name: string;
  el: HTMLElement;
  /** Accept and Decline, or what came of it. */
  end: HTMLElement;
  /** `asked`: the hub has not answered yet. `over`: nothing more to press. */
  state: 'open' | 'asked' | 'over';
}

/**
 * While it is open no row goes away, moves or changes its size, so that nobody else comes under the
 * finger: the line above the list and the place of the buttons keep their room (bringFriends.css).
 */
export class FriendRequests extends HubWindow {
  private readonly rows = new Map<string, RequestRow>();
  private reading = false;
  /** The line says why an answer did not go through. It stays until the player presses again. */
  private refused = false;

  constructor(private readonly deps: FriendRequestsDeps) {
    super(deps, REQUESTS_TITLE, [], []);
    this.root.classList.add('requests-window');
    deps.friends.onChange(() => this.isOpen && this.paint());
  }

  get shown(): boolean {
    return this.isOpen;
  }

  override open(): void {
    if (this.isOpen) return;
    this.rows.clear();
    this.list.replaceChildren();
    this.refused = false;
    this.status.textContent = this.deps.friends.requests.length ? EVERY_GAME : ASKING;
    this.deps.friends.watch(true);
    super.open();
    this.paint();
    void this.load();
  }

  override back(): void {
    if (this.isOpen) this.deps.friends.watch(false);
    super.back();
  }

  protected async load(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    if (!this.retry.hidden) {
      this.refused = false;
      this.tell(ASKING);
    }
    try {
      await this.deps.friends.read();
      if (!this.isOpen) return;
      this.retry.hidden = true;
      this.paint();
      if (this.status.textContent === ASKING) this.tell(this.rows.size ? EVERY_GAME : NO_REQUESTS);
    } catch (err) {
      if (!this.isOpen) return;
      this.retry.hidden = false;
      const text = this.problem(err);
      if (!this.refused) this.tell(text);
    } finally {
      this.reading = false;
    }
  }

  private paint(): void {
    const { requests } = this.deps.friends;
    for (const [id, row] of this.rows)
      if (row.state === 'open' && !requests.some((one) => one.userId === id))
        this.end(row, NOT_OPEN);
    for (const { userId, name } of requests) {
      if (this.rows.has(userId)) continue;
      const row: RequestRow = {
        name,
        el: element('div', 'request-row', element('span', 'friend-name', name)),
        end: element('div', 'request-buttons'),
        state: 'open',
      };
      row.end.append(
        this.button('Accept', name, () => void this.answer(userId, row, true)),
        this.button('Decline', name, () => void this.answer(userId, row, false)),
      );
      row.el.append(row.end);
      this.rows.set(userId, row);
      this.list.append(row.el);
      if (this.status.textContent === NO_REQUESTS) this.tell(EVERY_GAME);
    }
  }

  private button(label: string, name: string, run: () => void): HTMLButtonElement {
    const button = brassButton(
      label,
      run,
      undefined,
      label === 'Accept' ? 'ui.confirm' : 'ui.click',
    );
    button.ariaLabel = `${label}: ${name}`;
    return button;
  }

  private async answer(userId: string, row: RequestRow, yes: boolean): Promise<void> {
    if (row.state !== 'open') return;
    this.refused = false;
    this.status.textContent = EVERY_GAME;
    row.state = 'asked';
    row.el.ariaBusy = 'true';
    try {
      const done = await this.deps.friends.answer(userId, yes);
      this.end(
        row,
        done === 'friends' ? 'You are friends now.' : done === 'declined' ? 'Declined.' : NOT_OPEN,
      );
      if (!this.isOpen || this.refused) return;
      if (done === 'friends') this.tell(SOON_LISTED);
      if (done === 'gone')
        this.tell(
          `That request was not open any more. Now ${row.name} may have to say yes to you.`,
        );
    } catch (err) {
      row.state = 'open';
      if (!this.isOpen) return;
      this.refused = true;
      this.tell(this.problem(err));
    } finally {
      row.el.ariaBusy = null;
    }
  }

  /** What came of a request stands where its buttons were. */
  private end(row: RequestRow, text: string): void {
    const held = row.el.contains(document.activeElement);
    row.state = 'over';
    row.end.replaceChildren(element('span', 'friend-note', text));
    this.fresh.start();
    // The harmless button gets the focus: a key that is held down must not answer the next person.
    if (held && this.mayFocus) this.exit.focus({ preventScroll: true });
  }
}

/** The hub's part of the friends list in Friends & Settings. Nothing of it shows before `on`. */
export class FriendsRows {
  readonly el = element('div', 'friends-hub');
  private readonly requests: HTMLButtonElement;

  constructor(
    private readonly friends: Pick<HubFriends, 'on' | 'guest' | 'requests' | 'onChange'>,
    open: { requests(): void; bring(): void },
  ) {
    this.requests = brassButton(REQUESTS_TITLE, () => open.requests());
    this.el.append(
      element(
        'div',
        'row',
        this.requests,
        brassButton(BRING_TITLE, () => open.bring()),
      ),
      element('p', 'friends-note', IN_THE_PLAZA),
    );
    friends.onChange(() => this.paint());
    this.paint();
  }

  get on(): boolean {
    return this.friends.on;
  }

  private paint(): void {
    const { on, guest, requests } = this.friends;
    this.el.hidden = !on;
    this.requests.hidden = guest;
    this.requests.textContent = REQUESTS_TITLE + (requests.length ? ` (${requests.length})` : '');
  }
}
