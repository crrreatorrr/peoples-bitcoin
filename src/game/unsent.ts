/**
 * What the player asks the world for by name (friends, the ignore list, chat filters, trades,
 * quick chat) answers with a line in the chat when it could not be sent. A typed line stays in the
 * chat box instead (src/ui/chat.ts), and a block says itself how it went (src/game/blockReport.ts).
 */
import type { SocialIn, TradeIn } from '../net/protocol';
import type { OnlineDriver } from './onlineDriver';

const AWAY = 'No connection to the world.';

/** The connection broke right after a chat line went out (`OnlineDriver.unsure`). */
export const LINE_UNSURE = 'The connection broke. Your last chat line may not have arrived.';

/** The connection broke during a trade (`TradeWindow.rejoined`). */
export const TRADE_BROKEN = 'The connection broke, so the trade was closed.';

function socialText(msg: SocialIn): string {
  switch (msg.op) {
    case 'addFriend':
      return `${msg.name} was not added to your friends.`;
    case 'delFriend':
      return `${msg.name} was not removed from your friends.`;
    case 'addIgnore':
      return `${msg.name} was not added to your ignore list.`;
    case 'delIgnore':
      return `${msg.name} was not removed from your ignore list.`;
    case 'filters':
      return 'Your chat filter was not changed.';
  }
}

/** The driver's calls, each with a line in the chat when it was not sent. They answer as it does. */
export function askWorld(
  online: Pick<OnlineDriver, 'say' | 'sendSocial' | 'sendTrade'>,
  tell: (text: string) => void,
) {
  const orTell = (sent: boolean, text: string) => {
    if (!sent) tell(`${AWAY} ${text}`);
    return sent;
  };
  return {
    quickChat: (phrase: string) =>
      orTell(online.say({ ch: 'quick', phrase }), 'Your quick chat was not sent.'),
    social: (msg: SocialIn) => orTell(online.sendSocial(msg), socialText(msg)),
    trade: (msg: TradeIn) => {
      const sent = online.sendTrade(msg);
      // The window closes: that is the answer.
      if (msg.op === 'decline') return sent;
      return orTell(
        sent,
        msg.op === 'request' ? 'Your trade request was not sent.' : 'The trade was not changed.',
      );
    },
  };
}
