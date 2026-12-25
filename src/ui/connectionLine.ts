/**
 * "Connection lost. Reconnecting…" while the world is out of reach (`OnlineDriver.away`). It takes no
 * press and no focus. On a desktop it stands at the top, between the ticker and the map. On a phone
 * that room is taken, so it is the first row of the chat box, which gets that much taller
 * (connectionLine.css): nothing lies under it in either place.
 */
import './connectionLine.css';

const TEXT = 'Connection lost. Reconnecting…';

export class ConnectionLine {
  readonly el = document.createElement('p');

  constructor() {
    this.el.className = 'connection-line';
    this.el.role = 'status';
    this.el.hidden = true;
  }

  /** Call it with every frame. */
  update(away: boolean): void {
    if (away !== this.el.hidden) return;
    this.el.hidden = !away;
    // Filled in as it shows, so screen readers announce it.
    this.el.textContent = away ? TEXT : '';
    document.documentElement.classList.toggle('world-away', away);
  }
}
