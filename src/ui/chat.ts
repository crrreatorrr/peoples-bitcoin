/**
 * Bottom-left chat box: the message log, a typing line with the player's name,
 * and filter tabs (All / Game / Public, plus Private and Trade online).
 * Messages are added as text nodes (never HTML). The dialogue box draws over
 * the log via `dialogueHost`.
 *
 * Online, clicking the active Public, Private or Trade tab cycles its filter
 * (On, Friends, Off), which the server enforces. Typing `/m name text` sends a
 * private message (a name with a space is quoted or known: src/ui/pmCommand.ts); `/r text`, or
 * Tab, answers the last one. A slash line that cannot be read is not sent: a hint shows and the
 * text stays, so a mistyped private message never goes public. A line that cannot go out because the
 * connection to the world is away stays too.
 *
 * In the phone layout (`setCompact`, phone.css) the box is a strip with the last lines; tapping it,
 * or anything that focuses the typing line, opens it. It then has a Send button, and tapping a
 * private message answers it (there is no Tab key).
 */
import { uiSound } from '../audio/uiSound';
import { CHAT, UI } from '../config/balance';
import { isTouch } from '../input/touchMode';
import type { ChatFilter, MessageKind } from '../sim/state';
import { maskProfanity } from '../server/chatfilter';
import { pmCommandFor, readChatLine } from './pmCommand';

export type ChatKind = MessageKind | 'examine' | 'private' | 'trade' | 'hint';

type Filter = 'all' | 'game' | 'public' | 'private' | 'trade';

const FILTERS: { id: Filter; label: string; online?: boolean }[] = [
  { id: 'all', label: 'All' },
  { id: 'game', label: 'Game' },
  { id: 'public', label: 'Public' },
  { id: 'private', label: 'Private', online: true },
  { id: 'trade', label: 'Trade', online: true },
];

/**
 * Online chat hooks; offline the chat box only sends public lines to the sim. The first three answer
 * with false when the message did not go out.
 */
export interface OnlineChat {
  pm(to: string, text: string): unknown;
  reply(text: string): unknown;
  /** Server-side filters changed. The caller says so when it could not be sent. */
  filters(f: { public: ChatFilter; private: ChatFilter; trade: ChatFilter }): unknown;
  quickChat(anchor: HTMLElement): void;
  /** Names an unquoted `/m` may mean: friends and players nearby. */
  knownNames(): string[];
}

const NEXT_FILTER: Record<ChatFilter, ChatFilter> = { on: 'friends', friends: 'off', off: 'on' };

const STICK_TO_BOTTOM_PX = 8;
const PLACEHOLDER = 'Press Enter or start typing to chat';
const LINE_KEPT = 'No connection to the world. Your line was not sent and is still in the box.';

export class Chat {
  /** Where the NPC dialogue box mounts, on top of the log. */
  readonly dialogueHost: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly log: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly toggle = document.createElement('button');
  private compact = false;
  private opened = false;
  /** Nobody has scrolled back in the log. */
  private atNewest = true;
  /** The log's height when it was last put at its newest line. */
  private logHeight = 0;
  /** What tapping a private message put on the line: another name may replace it. */
  private prefill = '';
  /** The strip opened or closed (phone layout). */
  onOpen: ((open: boolean) => void) | null = null;
  private online: OnlineChat | null = null;
  /** Mask crude words in player chat (a setting, default on). */
  maskProfanity = true;
  replyName: string | null = null;
  readonly serverFilters: Record<'public' | 'private' | 'trade', ChatFilter> = {
    public: 'on',
    private: 'on',
    trade: 'on',
  };

  constructor(
    private readonly root: HTMLElement,
    playerName: string,
    /** False: the line did not go out. */
    private readonly onSend: (text: string) => unknown,
  ) {
    this.dialogueHost = document.createElement('div');
    this.dialogueHost.className = 'chat-main';
    this.log = document.createElement('div');
    this.log.className = 'chat-log';
    this.log.dataset.filter = 'all';
    this.log.role = 'log';
    this.log.ariaLive = 'polite';
    this.log.ariaLabel = 'Chat';
    this.dialogueHost.append(this.log);

    const inputRow = document.createElement('label');
    inputRow.className = 'chat-input-row';
    const name = document.createElement('span');
    name.className = 'chat-input-name';
    name.textContent = `${playerName}:`;
    this.nameEl = name;
    this.input = document.createElement('input');
    this.input.className = 'chat-input';
    this.input.maxLength = CHAT.maxLength;
    this.input.placeholder = PLACEHOLDER;
    this.input.autocomplete = 'off';
    this.input.enterKeyHint = 'send';
    this.input.setAttribute('autocapitalize', 'sentences');
    this.input.addEventListener('focus', () => this.setOpen(true));
    this.input.addEventListener('keydown', (e) => {
      // Handled here; don't let the window-level shortcut refocus the input.
      if (e.key === 'Enter' || e.key === 'Escape') e.stopPropagation();
      if (e.key === 'Tab' && this.online && this.replyName) {
        e.preventDefault();
        this.input.value = pmCommandFor(this.replyName);
        return;
      }
      if (e.key === 'Enter') {
        // The Enter that picks a word in an input method is not the one that sends.
        if (!e.isComposing) this.submit();
      } else if (e.key === 'Escape') {
        this.input.blur();
      }
    });
    const send = document.createElement('button');
    send.type = 'button';
    send.className = 'chat-send';
    send.textContent = 'Send';
    // The press must not take focus first: the keyboard would close and the button move away.
    send.addEventListener('pointerdown', (e) => e.preventDefault());
    send.addEventListener('mousedown', (e) => e.preventDefault());
    send.addEventListener('click', () => this.submit());
    inputRow.append(name, this.input, send);

    const tabs = document.createElement('div');
    tabs.className = 'chat-tabs';
    this.tabs = tabs;
    for (const filter of FILTERS) {
      const btn = document.createElement('button');
      btn.className = 'chat-tab';
      btn.dataset.tab = filter.id;
      btn.hidden = filter.online === true;
      const label = document.createElement('span');
      label.textContent = filter.label;
      const state = document.createElement('small');
      state.className = 'chat-tab-filter';
      btn.append(label, state);
      btn.classList.toggle('active', filter.id === 'all');
      btn.addEventListener('click', () => {
        const key = filter.id as 'public' | 'private' | 'trade';
        if (this.online && btn.classList.contains('active') && key in this.serverFilters) {
          const next = { ...this.serverFilters, [key]: NEXT_FILTER[this.serverFilters[key]] };
          if (this.online.filters(next) !== false) this.setFilters(next);
          return;
        }
        this.log.dataset.filter = filter.id;
        for (const other of tabs.children) other.classList.toggle('active', other === btn);
        this.toNewest();
      });
      tabs.append(btn);
    }

    this.toggle.type = 'button';
    this.toggle.className = 'chat-toggle';
    this.toggle.setAttribute('aria-label', 'Open chat');
    this.toggle.addEventListener('click', () => {
      uiSound('ui.click');
      if (this.opened) this.close();
      else this.setOpen(true);
    });

    // Turning the phone, or its keyboard, resizes the log: the newest line stays in view.
    // A scroll event that comes before the resize is known is not the player reading back.
    this.log.addEventListener('scroll', () => {
      if (this.log.clientHeight === this.logHeight) this.atNewest = this.showsNewest();
    });
    new ResizeObserver(() => {
      this.logHeight = this.log.clientHeight;
      if (this.atNewest) this.log.scrollTop = this.log.scrollHeight;
    }).observe(this.log);

    root.replaceChildren(this.dialogueHost, inputRow, tabs, this.toggle);
  }

  /** Another player's words as this chat shows them. */
  playerText(text: string): string {
    return this.maskProfanity ? maskProfanity(text) : text;
  }

  /** Sends the typed line, or shows why not and leaves it to be put right. */
  private submit(): void {
    const text = this.input.value.trim();
    const known = this.online
      ? [...this.online.knownNames(), ...(this.replyName ? [this.replyName] : [])]
      : [];
    const line = readChatLine(text, this.online !== null, known);
    if (line.do === 'hint') {
      uiSound('ui.error_soft');
      this.add(line.text, 'hint');
      return; // the text stays, to be put right
    }
    let sent: unknown;
    if (line.do === 'pm') sent = this.online?.pm(line.to, line.text);
    else if (line.do === 'reply') sent = this.online?.reply(line.text);
    else if (text) sent = this.onSend(this.input.value);
    if (sent === false) {
      uiSound('ui.error_soft');
      this.add(LINE_KEPT, 'hint');
      return; // the text stays, to be sent again
    }
    this.input.value = '';
    this.input.blur();
  }

  /** Phone layout: a strip with the last lines until it is opened. */
  setCompact(on: boolean): void {
    if (on === this.compact) return;
    this.compact = on;
    this.root.classList.toggle('compact', on);
    this.input.placeholder = on ? 'Tap to chat' : PLACEHOLDER;
    if (!on) this.setOpen(false);
    this.toNewest();
  }

  /** Back to the strip (phone layout). */
  close(): void {
    this.input.blur();
    this.setOpen(false);
  }

  /**
   * Says so itself: when the log also gets another height, as when the strip opens or closes, the
   * scroll event of that frame does not count.
   */
  private toNewest(): void {
    this.atNewest = true;
    this.log.scrollTop = this.log.scrollHeight;
  }

  private showsNewest(): boolean {
    const { scrollTop, clientHeight, scrollHeight } = this.log;
    return scrollTop + clientHeight >= scrollHeight - STICK_TO_BOTTOM_PX;
  }

  /** The strip is open (phone layout). */
  get isOpen(): boolean {
    return this.opened;
  }

  private setOpen(open: boolean): void {
    if (open === this.opened || (open && !this.compact)) return;
    this.opened = open;
    this.root.classList.toggle('open', open);
    this.toggle.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
    this.toNewest();
    this.onOpen?.(open);
  }

  /** Turns on the online tabs, quick-chat and PM commands. */
  goOnline(online: OnlineChat, name: string): void {
    this.online = online;
    this.nameEl.textContent = `${name}:`;
    this.input.maxLength = CHAT.maxLength + 40;
    for (const btn of this.tabs.querySelectorAll<HTMLElement>('.chat-tab')) btn.hidden = false;
    const quick = document.createElement('button');
    quick.className = 'chat-tab chat-quick';
    quick.textContent = 'Quick';
    quick.title = 'Quick chat';
    quick.addEventListener('click', () => online.quickChat(quick));
    this.tabs.append(quick);
    this.showFilters();
  }

  setFilters(f: { public: ChatFilter; private: ChatFilter; trade: ChatFilter }): void {
    Object.assign(this.serverFilters, f);
    this.showFilters();
  }

  private showFilters(): void {
    for (const btn of this.tabs.querySelectorAll<HTMLElement>('.chat-tab')) {
      const key = btn.dataset.tab as 'public' | 'private' | 'trade' | undefined;
      const small = btn.querySelector('.chat-tab-filter');
      if (!small || !key || !(key in this.serverFilters) || !this.online) continue;
      const f = this.serverFilters[key];
      small.textContent = f === 'on' ? 'On' : f === 'friends' ? 'Friends' : 'Off';
      small.className = `chat-tab-filter filter-${f}`;
    }
  }

  /**
   * `replyTo`: whom a tap on the line answers (private messages, phone layout).
   * `menu`: opens the line's own right-click menu at this point of the page.
   */
  add(
    text: string,
    kind: ChatKind = 'game',
    speaker?: string,
    quick = false,
    replyTo?: string,
    menu?: (x: number, y: number) => void,
  ): void {
    const line = document.createElement('div');
    line.className = `chat-line chat-${kind}`;
    if (replyTo) {
      line.classList.add('chat-answerable');
      line.addEventListener('click', (e) => {
        if (menu && !e.isTrusted) return; // see below
        if (!this.compact && !isTouch()) return; // a keyboard has Tab for it
        const typed = this.input.value;
        if (!typed.trim() || typed === this.prefill)
          this.input.value = this.prefill = pmCommandFor(replyTo);
        this.input.focus();
      });
    }
    if (menu) {
      line.classList.add('chat-menu');
      line.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        menu(e.clientX, e.clientY);
      });
      // The controller's Act and the menu keys (gamepad.ts): a click has nothing else to do there.
      line.addEventListener('click', (e) => e.isTrusted || menu(e.clientX, e.clientY));
    }
    if (quick) {
      const icon = document.createElement('span');
      icon.className = 'chat-quick-icon';
      icon.textContent = '[Q] ';
      icon.title = 'Quick chat';
      line.append(icon);
    }
    if (speaker) {
      const name = document.createElement('span');
      name.className = 'chat-speaker';
      name.textContent = `${speaker}: `;
      line.append(name);
    }
    line.append(kind === 'public' || kind === 'private' ? this.playerText(text) : text);

    const log = this.log;
    const atBottom = this.showsNewest();
    log.append(line);
    while (log.childElementCount > UI.chatMaxLines) log.firstElementChild?.remove();
    // A hint answers what was just typed: always in view.
    if (atBottom || kind === 'hint') this.toNewest();
  }
}
