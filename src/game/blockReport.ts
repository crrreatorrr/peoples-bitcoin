/**
 * Block and Report on another player and on a chat line, online and only where the hub has
 * friends and blocks (src/hub/social.ts). Elsewhere players have Ignore, as before.
 *
 * A block goes to the world as the same message as an ignore, and the world makes it one in every
 * game. It says when that did not work, or only sends the longer list. The world can take only
 * somebody who is in it now. For everybody else (a private message from another world, somebody who
 * has just left) the hub is asked directly, by account: by name it could be another player. It is
 * also asked after a longer list, because a world without the hub's blocks sends the same one.
 */
import { errorCode } from '../hub/bridge';
import { ASK } from '../input/config';
import {
  accountOf,
  refusalText,
  unanswered,
  type HubSocial,
  type Report,
  type ReportReason,
} from '../hub/social';
import type { ChatOut, SocialIn } from '../net/protocol';
import type { MenuOption } from '../ui/contextmenu';

export interface Person {
  /** The hub account. */
  userId: string;
  name: string;
}

export interface Line {
  /** As it was written: what is sent. */
  text: string;
  /** Only the player saw it. */
  private: boolean;
}

/** What came of sending a report. */
export type Sent = { ok: true } | { ok: false; why: string };

export const REPORT_UNANSWERED =
  'The hub did not answer, so your report may not have arrived. Try again in a moment.';

export interface BlockReportDeps {
  social: Pick<HubSocial, 'on' | 'block' | 'report'>;
  /** The number of the world the player is in. */
  world: number;
  /** The player's own id in the world. */
  selfId(): string;
  send(message: SocialIn): void;
  /** A line in the chat. `warning`: it did not work. */
  say(text: string, kind: 'game' | 'warning'): void;
  /** Asks before a block; `yes` runs once the player has agreed. */
  ask(name: string, yes: () => void): void;
  /** Opens the report window. */
  openReport(who: Person, line: Line | null, send: (reason: ReportReason) => Promise<Sent>): void;
}

/** What the world answers to an ignore, besides the longer list (src/server/host.ts, the hub). */
const LEFT = /^Unable to add .+ - they have left this world\.$/;
const LISTED = / is already on your list\.$/;
const REFUSED =
  /^Unable to add |^You're doing that too quickly\.$|^You can't add yourself\.$|^Your ignore list is full\.$/;
/** These come before the longer list and say more than it does. */
const TOLD = / could not be blocked in the hub\. | is now blocked in every game, /;

export class BlockReport {
  /** Blocks that wait for the world, the first of them sent: one at a time, so answers are clear. */
  private readonly waiting: Person[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The ignore list as the world last sent it (null: not known), and as it was before the block. */
  private ignores: readonly string[] | null = null;
  private before: readonly string[] | null = null;
  /** The connection was lost and is back: no block goes out before the list as it is now. */
  private rejoining = false;
  /** The world has said in words how the first one went. */
  private told = false;

  constructor(private readonly deps: BlockReportDeps) {}

  get on(): boolean {
    return this.deps.social.on;
  }

  /** The menu rows for a line that somebody else wrote and whose account the world names. */
  menuFor(c: ChatOut): MenuOption[] | null {
    if (!this.on || (c.ch !== 'public' && c.ch !== 'pm_in')) return null;
    const userId = accountOf((c as { id?: unknown }).id);
    if (!userId || !c.from || userId === accountOf(this.deps.selfId())) return null;
    const who = { userId, name: c.from };
    const row = (action: string, run: () => void): MenuOption => ({
      action,
      target: c.from,
      targetKind: 'player',
      run,
    });
    return [
      row('Block', () => this.block(who)),
      row('Report', () => this.report(who, { text: c.text, private: c.ch === 'pm_in' })),
    ];
  }

  block(who: Person): void {
    this.deps.ask(who.name, () => {
      this.waiting.push(who);
      if (this.waiting.length === 1) this.sendFirst();
    });
  }

  report(who: Person, line: Line | null): void {
    this.deps.openReport(who, line, (reason) => this.send(who, line, reason));
  }

  /** The world sent the lists. */
  listed(ignores: readonly string[]): void {
    this.ignores = ignores;
    const back = this.rejoining;
    this.rejoining = false;
    const [who] = this.waiting;
    if (!who) return;
    const longer = this.before !== null && ignores.length > this.before.length;
    if (longer || (ignores.includes(who.name) && !this.before?.includes(who.name))) {
      // Without a list from before, they may have been on it already.
      if (!this.told) void this.blockInHub(who, this.before ? 'added' : 'listed');
      this.next();
    } else if (back) this.sendFirst();
  }

  /** The connection to the world was lost and is back. What was sent in between never arrived. */
  rejoined(): void {
    this.rejoining = true;
    this.sendFirst();
  }

  /** A line from the world. True when it is not to be shown: this file says how it went instead. */
  heard(c: ChatOut): boolean {
    const [who] = this.waiting;
    if (!who || c.ch !== 'system') return false;
    if (LEFT.test(c.text) || LISTED.test(c.text)) {
      void this.blockInHub(who, LEFT.test(c.text) ? 'left' : 'listed');
      this.next();
      return true;
    }
    // Otherwise the world's own words say it.
    if (REFUSED.test(c.text)) this.next();
    else if (TOLD.test(c.text)) this.told = true;
    return false;
  }

  /** The world is gone. */
  stop(): void {
    this.waiting.length = 0;
    clearTimeout(this.timer);
  }

  private sendFirst(): void {
    clearTimeout(this.timer);
    const [who] = this.waiting;
    if (!who) return;
    this.before = this.rejoining ? null : this.ignores;
    this.told = false;
    if (!this.rejoining) this.deps.send({ op: 'addIgnore', name: who.name, id: `p:${who.userId}` });
    this.timer = setTimeout(() => {
      if (!this.told)
        this.deps.say(
          `The world did not answer, so ${who.name} may not be blocked. Try again in a moment.`,
          'warning',
        );
      // The answer can still come, and the list that is longer by it is not the next one's answer.
      this.ignores = null;
      this.next();
    }, ASK.answerMs);
  }

  private next(): void {
    this.waiting.shift();
    this.sendFirst();
  }

  /**
   * `left`: the world does not have them. `listed`: they are on its list, maybe for this game alone.
   * `added`: they are new on it, and the world has said nothing against a block in every game.
   */
  private async blockInHub(
    { userId, name }: Person,
    inWorld: 'left' | 'listed' | 'added',
  ): Promise<void> {
    const left = inWorld === 'left';
    try {
      await this.deps.social.block(userId);
      const soon = left ? ' It can take half a minute to count in this world.' : '';
      this.deps.say(`${name} is blocked in every game.${soon}`, 'game');
    } catch (err) {
      // Only with the hub's switch off does a world keep quiet about a block in this game alone.
      if (inWorld === 'added' && errorCode(err) !== 'unsupported') {
        this.deps.say(`${name} is blocked.`, 'game');
        return;
      }
      const here = left ? '' : `You ignore ${name} in this game. `;
      const where = left ? '' : ' in the others';
      const what = unanswered(err)
        ? `The hub did not answer, so ${name} may not be blocked${where}. Try again in a moment.`
        : `${name} ${left ? 'is not' : 'may not be'} blocked${where}. ${refusalText(err)}`;
      this.deps.say(here + what, 'warning');
    }
  }

  private async send(who: Person, line: Line | null, reason: ReportReason): Promise<Sent> {
    const report: Report = {
      userId: who.userId,
      reason,
      channelId: `world:${this.deps.world}`,
      ...(line ? { text: line.text } : {}),
    };
    try {
      await this.deps.social.report(report);
      return { ok: true };
    } catch (err) {
      const why = unanswered(err)
        ? REPORT_UNANSWERED
        : `The report was not sent. ${refusalText(err)}`;
      return { ok: false, why };
    }
  }
}
