/**
 * "You earned The Gavel", once per account, for finishing The Way Out in an online world.
 *
 * The world server reports the quest and the hub grants the item (src/server/host.ts HUB_QUESTS).
 * This page only reads what the account owns, and says nothing before the hub's inventory lists
 * the item. The grant can come late, or the page can close first: the account is then marked in
 * this browser as waiting for the message, and a later visit says it.
 */
import type { HubBridge } from './bridge';
import { ownedKey } from './saveOwner';
import { announceItems, canAnnounceItems, type InitResultNext } from './sdkNext';

const ITEM_ID = 'pb_gavel';
const QUEST_ID = 'quest_way_out';
/** `waiting`: earned, not said yet. `said`: never again. */
const NEWS_KEY = 'peoples-bitcoin.gavelNews';
/** The hub needs a moment after the quest. The SDK looks a second time 4 s after this. */
const FIRST_LOOK_MS = 2_000;

type Quests = Readonly<Record<string, { complete: boolean } | undefined>>;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class GavelNews {
  private readonly init: InitResultNext | null;
  private readonly key: string | null;
  private news: 'none' | 'waiting' | 'said' = 'none';
  /** Whether the quest was complete at the last tick; null before the world's first state. */
  private complete: boolean | null = null;

  constructor(
    private readonly bridge: HubBridge,
    private readonly store: Store | null,
    private readonly say: (text: string) => void,
  ) {
    const playerId = bridge.accountId();
    this.init = playerId && canAnnounceItems(bridge.sdk) ? bridge.profile : null;
    this.key = playerId ? ownedKey(NEWS_KEY, { kind: 'account', playerId }) : null;
    try {
      const kept = this.key && store?.getItem(this.key);
      if (kept === 'waiting' || kept === 'said') this.news = kept;
    } catch {
      // Storage is blocked: the message can still come in this visit.
    }
  }

  /** After every world tick, with the character's quests. */
  tick(quests: Quests): void {
    const complete = quests[QUEST_ID]?.complete === true;
    const before = this.complete;
    this.complete = complete;
    if (!this.init || !complete || before === complete) return;
    if (this.news === 'none') {
      const owned = this.init.items;
      // Owned before this page loaded, and never waited for: no news.
      if (owned?.includes(ITEM_ID)) return;
      // Finished on an earlier visit. The hub grants the item now if it had not yet, but with an
      // empty list (never a real one) there is no telling whether it had.
      if (before === null && !owned?.length) return;
      this.note('waiting');
    }
    this.look();
  }

  /** The connection to the world came back: a look that failed meanwhile is worth another. */
  reconnected(): void {
    if (this.complete) this.look();
  }

  private look(): void {
    const init = this.init;
    if (!init || this.news !== 'waiting') return;
    // The SDK passes over what `items` lists. A waiting message is about just such an item.
    const items = init.items?.filter((id) => id !== ITEM_ID);
    setTimeout(() => {
      void announceItems(this.bridge.sdk, { ...init, items }, [ITEM_ID], ({ text }) => {
        if (this.news === 'said') return;
        this.note('said');
        this.say(text);
      });
    }, FIRST_LOOK_MS);
  }

  private note(news: 'waiting' | 'said'): void {
    this.news = news;
    try {
      if (this.key) this.store?.setItem(this.key, news);
    } catch {
      // Storage is blocked or full: as above.
    }
  }
}
