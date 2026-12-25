/**
 * The two windows of Block and Report (src/game/blockReport.ts): the question before a block, and
 * a report with its reason. Both follow the game menu's ways: Esc and B close them, the harmless
 * button has the focus, and a press right after something changed under the finger counts for
 * nothing (src/input/fresh.ts).
 */
import { uiSound } from '../audio/uiSound';
import type { Sent } from '../game/blockReport';
import { REPORT_REASONS, type ReportReason } from '../hub/social';
import { createFresh, guardPresses, shieldGame } from '../input/fresh';
import { brassButton } from './exchangeDesk';
import type { Overlay, OverlayStack } from './overlay';

export const PICK_REASON = 'Pick a reason first.';
export const SENDING = 'Sending…';
export const SENT = 'Report sent.';
/** Private messages are kept nowhere else, so the player must know before one is sent. */
export const PRIVATE_LINE =
  'This private message is sent along with your report. No other message is.';
export const PUBLIC_LINE = 'This chat line is sent along with your report:';
export const NO_LINE = 'No chat line is sent along. To send one, report the line itself.';
export const AS_WRITTEN = 'It is sent as written, without the stars.';

/** A window over the game that asks something. Those of the friends list are bringFriends.ts. */
export abstract class AskWindow implements Overlay {
  readonly root = document.createElement('div');
  protected readonly panel = document.createElement('div');
  protected readonly fresh = createFresh();

  constructor(
    private readonly overlays: OverlayStack,
    role: 'dialog' | 'alertdialog',
    title: string,
  ) {
    this.root.className = 'world-select menu-screen ask-window';
    this.root.role = role;
    this.root.ariaModal = 'true';
    this.root.ariaLabel = title;
    this.panel.className = 'panel';
    this.root.append(this.panel);
    guardPresses(this.root, this.fresh);
  }

  open(): void {
    this.fresh.start();
    this.overlays.open(this);
  }

  back(): void {
    if (!this.overlays.has(this)) return;
    this.overlays.close(this);
    shieldGame();
  }

  protected get isOpen(): boolean {
    return this.overlays.has(this);
  }

  /** It may move the focus: that is in here or nowhere, and nothing lies above this window. */
  protected get mayFocus(): boolean {
    if (!this.overlays.isTop(this)) return false;
    const at = document.activeElement;
    if (at && at !== document.body) return this.root.contains(at);
    // The feedback window is on no stack, and a click on its ground leaves the focus nowhere.
    const over = document.elementFromPoint?.(window.innerWidth / 2, window.innerHeight / 2);
    return !over || this.root.contains(over);
  }
}

/** "Block X in every game? You can undo it in the plaza." */
export class BlockQuestion extends AskWindow {
  constructor(overlays: OverlayStack, name: string, yes: () => void) {
    const question = `Block ${name} in every game?`;
    super(overlays, 'alertdialog', question);
    this.panel.append(
      element('h2', '', question),
      element('p', 'ask-text', 'You can undo it in the plaza.'),
      element(
        'div',
        'actions',
        brassButton('Cancel', () => this.back(), 'back'),
        brassButton(
          'Block',
          () => {
            this.back();
            yes();
          },
          'block',
          'ui.confirm',
        ),
      ),
    );
  }
}

/** The line a report is about, as the player saw it. */
export interface ShownLine {
  speaker: string;
  text: string;
  private: boolean;
  /** The chat hides crude words, and here it has hidden some: they are sent as they were written. */
  masked: boolean;
}

export interface ReportDeps {
  overlays: OverlayStack;
  send(reason: ReportReason): Promise<Sent>;
  /** Says how it went when the player has closed the window meanwhile. */
  say(text: string, ok: boolean): void;
}

export class ReportWindow extends AskWindow {
  private readonly status = element('p', 'status');
  private reason: ReportReason | null = null;
  private sending = false;

  constructor(
    private readonly deps: ReportDeps,
    name: string,
    line: ShownLine | null,
  ) {
    super(deps.overlays, 'dialog', `Report ${name}`);
    const reasons = REPORT_REASONS.map(([reason, label]) => {
      const button = brassButton(
        label,
        () => {
          this.reason = reason;
          for (const other of reasons) other.ariaPressed = String(other === button);
          if (!this.sending) this.tell('');
        },
        undefined,
        'ui.select',
      );
      button.ariaPressed = 'false';
      return button;
    });
    const group = element('div', 'ask-reasons', ...reasons);
    group.role = 'group';
    group.ariaLabel = 'Reason';
    this.status.role = 'status';
    this.panel.append(
      element('h2', '', `Report ${name}`),
      element('div', 'menu-scroll', element('div', 'ask-about', ...about(line)), group),
      this.status,
      element(
        'div',
        'actions',
        brassButton('Cancel', () => this.back(), 'back'),
        brassButton('Send', () => void this.send(), 'send', 'ui.confirm'),
      ),
    );
  }

  private async send(): Promise<void> {
    if (this.sending) return;
    if (!this.reason) {
      uiSound('ui.error_soft');
      return this.tell(PICK_REASON);
    }
    this.sending = true;
    this.tell(SENDING);
    const sent = await this.deps.send(this.reason);
    this.sending = false;
    if (!this.isOpen) return this.deps.say(sent.ok ? SENT : sent.why, sent.ok);
    if (!sent.ok) return this.tell(sent.why);
    const close = brassButton('Close', () => this.back(), 'back');
    this.status.textContent = SENT;
    this.panel.replaceChildren(this.status, element('div', 'actions', close));
    this.fresh.start();
    close.focus({ preventScroll: true });
  }

  /** A longer text can move the buttons, so what is under the finger is new. */
  private tell(text: string): void {
    if (this.status.textContent === text) return;
    this.status.textContent = text;
    this.fresh.start();
  }
}

/** What goes along with the report, shown before it is sent. */
function about(line: ShownLine | null): HTMLElement[] {
  if (!line) return [element('p', 'ask-text', NO_LINE)];
  const quote = element('blockquote', 'ask-line', `${line.speaker}: ${line.text}`);
  if (line.private) quote.classList.add('private');
  const note = line.private ? PRIVATE_LINE : PUBLIC_LINE;
  return [
    element('p', 'ask-text', note),
    quote,
    ...(line.masked ? [element('p', 'ask-text', AS_WRITTEN)] : []),
  ];
}

export function element(
  tag: string,
  className: string,
  ...inside: (string | HTMLElement)[]
): HTMLElement {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...inside);
  return el;
}
