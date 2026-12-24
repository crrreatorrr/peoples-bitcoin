/**
 * Ticket → Verse window. Amounts are steps of 10 up to 500, limited by the
 * server balance when we know it. An unacked exchange blocks new amounts, and one that is not
 * confirmed is named, with the amount that asks about it: it may be what emptied the wallet.
 * Open and close sounds come from the state diff (src/audio/uiTriggers.ts); the result's sound
 * from the exchange itself (src/game/onlineExchange.ts).
 */
import { uiSound } from '../audio/uiSound';
import { span } from './tooltips';

export class ExchangeWindow {
  readonly el = document.createElement('div');
  private readonly amounts = document.createElement('div');
  private readonly status = span('exchange-status', '');
  private readonly wallet = span('terminal-wallet', '');
  private closing = false;
  private key = '';

  constructor(
    root: HTMLElement,
    private readonly onExchange: (tickets: number) => void,
    private readonly onClose: () => void,
  ) {
    this.el.className = 'terminal-window panel exchange-window';
    this.el.hidden = true;
    this.el.role = 'dialog';
    this.el.ariaLabel = 'Exchange';
    const header = document.createElement('div');
    header.className = 'window-header';
    const title = document.createElement('h2');
    title.textContent = 'Exchange';
    const close = document.createElement('button');
    close.className = 'window-close';
    close.textContent = '✕';
    close.addEventListener('click', () => this.close());
    header.append(title, this.wallet, close);
    this.amounts.className = 'exchange-amounts';
    const footer = document.createElement('div');
    footer.className = 'terminal-footer';
    footer.append(this.status, span('terminal-hint', '10 Tickets become 1 Verse.'));
    this.el.append(header, this.amounts, footer);
    root.append(this.el);
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  close(): void {
    if (!this.isOpen) return;
    this.closing = true;
    this.el.hidden = true;
    this.onClose();
  }

  update(
    open: boolean,
    wallet: number,
    amounts: number[],
    pending: boolean,
    verseLeft: number | null,
    hub: boolean,
    /** The hub session is over: said in place of what to choose. */
    ended?: string,
    /** The Tickets of an exchange that is not confirmed; `amounts` has it. */
    undecided?: number,
  ): void {
    if (!open) this.closing = false;
    this.el.hidden = !open || this.closing;
    if (!open || this.el.hidden) return;
    const key = `${wallet}|${amounts.join(',')}|${pending}|${verseLeft}|${hub}|${ended}|${undecided}`;
    if (key === this.key) return;
    this.key = key;
    this.wallet.textContent = `Tickets: ${wallet.toLocaleString('en-US')}`;
    this.amounts.replaceChildren();
    if (!hub) {
      this.status.textContent = 'The exchange needs the hub.';
      return;
    }
    if (pending) {
      this.status.textContent = 'Exchange pending';
      return;
    }
    const parts = ended ? [ended] : [];
    if (undecided !== undefined) parts.push(undecidedText(undecided));
    else if (!ended) parts.push('Choose an amount.');
    if (verseLeft != null && !ended) parts.push(`Verse left today: ${verseLeft}`);
    this.status.textContent = parts.join(' ');
    for (const amount of amounts) {
      const button = document.createElement('button');
      button.className = 'stone-btn';
      button.textContent = amount.toLocaleString('en-US');
      button.addEventListener('click', () => {
        uiSound('ui.click');
        this.onExchange(amount);
      });
      this.amounts.append(button);
    }
    if (amounts.length === 0 && !ended) this.status.textContent = 'Not enough Tickets.';
  }
}

function undecidedText(tickets: number): string {
  const amount = tickets.toLocaleString('en-US');
  return `Your exchange of ${amount} Tickets is not confirmed. Choose ${amount} to ask about it.`;
}
