/** Whether the player is in a fight, for what should not come up during one (src/ui/partyCard.ts). */
import type { GameState } from '../sim/state';

/** A fight pauses between two enemies or two swings: only after this long is it over. */
const CALM_MS = 3000;

/** The player or their Sproto attacks or is attacked, or the player lies defeated. */
export function fighting({ player, zone, selfId, sprotoId }: GameState): boolean {
  return (
    player.action?.action === 'Attack' ||
    player.dyingUntil !== null ||
    !!player.sproto?.target ||
    zone.enemies.some((e) => e.respawnAt === null && (e.target === selfId || e.target === sprotoId))
  );
}

export class FightWatch {
  private lastAt = -Infinity;

  /** `now` in ms. True during a fight and for a moment after it, if it is asked with every frame. */
  check(state: GameState, now: number): boolean {
    if (fighting(state)) this.lastAt = now;
    return now - this.lastAt < CALM_MS;
  }
}
