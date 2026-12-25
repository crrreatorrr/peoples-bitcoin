/**
 * "Add friend" on another player, and the line in the chat about friend requests that wait
 * (src/hub/friends.ts). Where the hub does not have it, "Add friend" is the world's, as before.
 */
import { errorCode } from '../hub/bridge';
import { friendRefusal, type HubFriends } from '../hub/friends';
import { unanswered } from '../hub/social';
import { FRIENDS } from '../input/config';
import type { SocialIn } from '../net/protocol';
import type { Person } from './blockReport';

export const GUEST_HINT =
  'The list here is for this game only. For friends in every game you need an account: see Friends & Settings.';

export interface AddFriendDeps {
  friends: Pick<HubFriends, 'on' | 'guest' | 'add'>;
  /** To the world. False: it did not go out, and the caller has said so. */
  send(message: SocialIn): unknown;
  say(text: string, kind: 'game' | 'warning'): void;
}

export class AddFriend {
  private hinted = false;
  /** Requests under way, by account. Each says once, when asked, that it is. */
  private readonly asking = new Map<string, () => void>();

  constructor(private readonly deps: AddFriendDeps) {}

  async add(who: Person): Promise<void> {
    const { friends, say } = this.deps;
    const { name } = who;
    if (!friends.on) return void this.inThisGame(who);
    if (friends.guest) {
      if (!this.inThisGame(who)) return;
      if (!this.hinted) say(GUEST_HINT, 'game');
      this.hinted = true;
      return;
    }
    const underWay = this.asking.get(who.userId);
    if (underWay) return underWay();
    let told = false;
    const tell = () => {
      if (!told) say(`Asking the hub about ${name}. This takes a moment.`, 'game');
      told = true;
    };
    this.asking.set(who.userId, tell);
    const slow = setTimeout(tell, FRIENDS.slowMs);
    try {
      const now = await friends.add(who.userId);
      say(
        now === 'friends'
          ? `You and ${name} are friends.`
          : `Your friend request to ${name} waits for an answer.`,
        'game',
      );
    } catch (err) {
      if (errorCode(err) === 'unsupported') return void this.inThisGame(who);
      if (errorCode(err) === 'not_found') {
        if (!this.inThisGame(who)) return;
        return say(`${name} has no hub account, so you add them in this game only.`, 'game');
      }
      say(
        unanswered(err)
          ? `The hub did not answer, so ${name} may not have been asked. Try again in a moment.`
          : `${name} was not asked. ${friendRefusal(err)}`,
        'warning',
      );
    } finally {
      clearTimeout(slow);
      this.asking.delete(who.userId);
    }
  }

  private inThisGame({ userId, name }: Person): boolean {
    return this.deps.send({ op: 'addFriend', name, id: `p:${userId}` }) !== false;
  }
}

/** Says once that a request waits. It names nobody: a name is what a stranger would like to put there. */
export class RequestNews {
  private readonly told = new Set<string>();

  constructor(
    private readonly friends: Pick<HubFriends, 'on' | 'requests' | 'onChange'>,
    private readonly say: (text: string) => void,
    /** The player has the requests on screen. */
    private readonly looking: () => boolean,
  ) {
    friends.onChange(() => this.changed());
  }

  private changed(): void {
    const { on, requests } = this.friends;
    if (!on) return;
    const news = requests.filter((one) => !this.told.has(one.userId));
    for (const one of news) this.told.add(one.userId);
    if (!news.length || this.looking()) return;
    this.say(
      requests.length === 1
        ? 'A friend request waits for you under Friends & Settings.'
        : `${requests.length} friend requests wait for you under Friends & Settings.`,
    );
  }
}
