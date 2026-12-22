/** QA findings in the chat box, dialogue box, inventory, tooltips and windows. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildWindow } from '../src/ui/build';
import { BankWindow } from '../src/ui/bank';
import { Chat, type OnlineChat } from '../src/ui/chat';
import { DialogueBox, type DialogueLine } from '../src/ui/dialogue';
import { InventoryPanel, type InventoryHandlers } from '../src/ui/inventory';
import { SidePanel, type TabDef } from '../src/ui/sidepanel';
import { Tooltip } from '../src/ui/tooltips';
import { UseSelection } from '../src/ui/useSelection';
import type { Inventory } from '../src/sim/state';
import { el, fake, fakeDom, type FakeEl } from './domFakes';
import { content } from './helpers';

beforeEach(fakeDom);
afterEach(() => vi.unstubAllGlobals());

describe('chat lines that start with a slash (PLAY-2)', () => {
  const setup = (online: boolean) => {
    const sent: string[] = [];
    const root = el();
    const chat = new Chat(root, 'Me', (t) => sent.push(`public:${t}`));
    if (online) {
      const hooks: OnlineChat = {
        pm: (to, text) => sent.push(`pm:${to}:${text}`),
        reply: (text) => sent.push(`reply:${text}`),
        filters: () => undefined,
        quickChat: () => undefined,
        knownNames: () => ['Bot 1'],
      };
      chat.goOnline(hooks, 'Me');
    }
    const input = fake(chat.input);
    const enter = (text: string) => {
      input.value = text;
      input.focus();
      input.fire('keydown', { key: 'Enter' });
    };
    const lines = () => fake(root).querySelectorAll('.chat-line');
    return { sent, input, enter, lines };
  };

  it.each([
    '/m "Bot 1 my secret',
    '/m Bob',
    '/m',
    '/pm "Bot 1"',
    ' /w Bob',
    '/r',
    '/m"Bot 1" my secret',
    '/msg Bob my secret',
    '/foo',
  ])('%s is never sent: a hint shows and the text stays', (line) => {
    for (const online of [true, false]) {
      const t = setup(online);
      t.enter(line);
      expect(t.sent).toEqual([]);
      expect(t.input.value).toBe(line);
      expect(t.input.focused).toBe(true);
      expect(t.lines()).toHaveLength(1);
      expect(t.lines()[0].textContent).toMatch(/^Not sent/);
      expect(t.lines()[0].textContent).not.toMatch(/secret/);
    }
  });

  it('good lines still go where they should, and clear the box', () => {
    const t = setup(true);
    t.enter('/m "Bot 1" hi');
    t.enter('/m bot 1 hi');
    t.enter('/r yes');
    t.enter('hello / there');
    expect(t.sent).toEqual(['pm:Bot 1:hi', 'pm:Bot 1:hi', 'reply:yes', 'public:hello / there']);
    expect(t.input.value).toBe('');
    expect(t.input.focused).toBe(false);
    expect(t.lines()).toHaveLength(0);
  });

  it('offline, a private message is not said out loud', () => {
    const t = setup(false);
    t.enter('/m Bob my secret');
    expect(t.sent).toEqual([]);
    expect(t.lines()[0].textContent).toMatch(/online world/);
  });
});

describe('dialogue box', () => {
  const setup = () => {
    const host = el();
    let continues = 0;
    let chosen = 0;
    const box = new DialogueBox(
      host,
      () => continues++,
      () => chosen++,
    );
    const line = (extra: Partial<DialogueLine> = {}): DialogueLine => ({
      key: 'npc:3:0',
      speaker: 'Morelight',
      text: 'First words of it. Second words of it.',
      ...extra,
    });
    const text = () => fake(host).querySelector('.dialogue-text')!.textContent;
    return { host, box, line, text, continues: () => continues, chosen: () => chosen };
  };

  it('answers again when the conversation restarted on the same line (PLAY-3)', () => {
    const t = setup();
    t.box.update(t.line());
    t.box.continue();
    expect(t.text()).toBe('Second words of it.');
    t.box.continue();
    t.box.continue();
    expect(t.continues()).toBe(1); // extra presses before the tick are ignored
    // The tick ran Continue and a new Talk-to: the same line shows, from its first page.
    t.box.update(t.line());
    t.box.settle();
    expect(t.text()).toBe('First words of it.');
    t.box.continue();
    t.box.continue();
    expect(t.continues()).toBe(2);
  });

  it('lets an option be picked again when the tick changed nothing (PLAY-3)', () => {
    const t = setup();
    t.box.update(t.line({ options: ['Yes', 'No'] }));
    expect(t.box.choose(0)).toBe(true);
    expect(t.box.choose(0)).toBe(false);
    t.box.settle();
    expect(t.box.choose(1)).toBe(true);
    expect(t.chosen()).toBe(2);
  });

  it('settling leaves a line the player is still paging through alone', () => {
    const t = setup();
    t.box.update(t.line());
    t.box.continue();
    t.box.settle();
    expect(t.text()).toBe('Second words of it.');
  });

  it('tells screen readers each page, whole and once (EDGE-5)', () => {
    const t = setup();
    const live = fake(t.host).querySelector('.sr-only')!;
    expect(live.ariaLive).toBe('polite');
    t.box.update(t.line());
    expect(live.textContent).toBe('Morelight: First words of it.');
    t.box.continue();
    expect(live.textContent).toBe('Morelight: Second words of it.');
    t.box.update(t.line({ key: 'npc:3:1', options: ['Yes', 'No'] }));
    expect(live.textContent).toBe('Select an Option: 1. Yes 2. No');
    t.box.update(null);
    expect(live.textContent).toBe('');
  });
});

describe('the item picked with "Use" (PLAY-4)', () => {
  const bag = (): Inventory => [{ itemId: 'item_a', qty: 1 }, { itemId: 'item_b', qty: 1 }, null];

  it('is dropped when its slot takes part in a drag', () => {
    const use = new UseSelection();
    use.select(0, bag());
    expect(use.slot(bag())).toBe(0);
    use.moved(1, 2);
    expect(use.slot(bag())).toBe(0);
    use.moved(0, 1);
    expect(use.slot(bag())).toBeNull();
    use.select(0, bag());
    use.moved(1, 0);
    expect(use.slot(bag())).toBeNull();
  });

  it('dropping the pick keeps the dragged items where they were put', () => {
    let selected: number | null = 0;
    const handlers = {
      selected: () => selected,
      mode: () => ({ kind: 'normal' }),
      move: () => (selected = null),
    } as unknown as InventoryHandlers;
    const panel = new InventoryPanel(content(), (id) => id, new Tooltip(el()), 2, handlers);
    const inv: Inventory = [{ itemId: 'item_rounds', qty: 1 }, null];
    panel.update(inv);
    const slot = (i: number) => fake(panel.el).children[i];
    expect(slot(0).classList.contains('selected')).toBe(true);
    fake(panel.el).fire('drop', { target: slot(1), dataTransfer: { getData: () => '0' } });
    panel.update(inv); // a frame before the tick
    expect(slot(0).classList.contains('selected')).toBe(false);
    expect([slot(0), slot(1)].map((s) => s.children.length)).toEqual([0, 1]);
  });

  it('is dropped when another item (or none) is in the slot', () => {
    const use = new UseSelection();
    const inv = bag();
    use.select(0, inv);
    [inv[0], inv[1]] = [inv[1], inv[0]];
    expect(use.slot(inv)).toBeNull();
    use.select(1, inv);
    inv[1] = null;
    expect(use.slot(inv)).toBeNull();
    use.select(0, inv);
    use.clear();
    expect(use.slot(inv)).toBeNull();
  });
});

describe('tooltips follow what they describe (PLAY-7)', () => {
  const setup = (inv: Inventory) => {
    const tipEl = el();
    const tooltip = new Tooltip(tipEl);
    tooltip.hide();
    const handlers = {
      selected: () => null,
      mode: () => ({ kind: 'normal' }),
      canSell: () => true,
    } as unknown as InventoryHandlers;
    const panel = new InventoryPanel(content(), (id) => id, tooltip, inv.length, handlers);
    panel.update(inv);
    const slot = (i: number) => fake(panel.el).children[i];
    const over = (i: number) => fake(panel.el).fire('mousemove', { target: slot(i) });
    return { tooltip, tipEl: tipEl as FakeEl, panel, over };
  };
  const hat: Inventory[number] = { itemId: 'item_campaign_hat', qty: 1 };
  const rounds: Inventory[number] = { itemId: 'item_rounds', qty: 5 };

  it('goes when the item under the mouse goes, and changes when it changes', () => {
    const t = setup([rounds, null]);
    t.over(0);
    expect(t.tipEl.textContent).toContain('Rounds');
    t.panel.update([{ itemId: 'item_scrap_hash', qty: 1 }, null]);
    expect(t.tipEl.hidden).toBe(false);
    expect(t.tipEl.textContent).toContain('Scrap Hash');
    t.panel.update([null, hat]);
    expect(t.tipEl.hidden).toBe(true);
  });

  it('never brings back or replaces a tooltip that is not its own', () => {
    const t = setup([rounds, null]);
    t.over(0);
    t.tooltip.hide();
    t.panel.update([null, null]);
    t.panel.update([rounds, null]);
    expect(t.tipEl.hidden).toBe(true);
    t.over(0);
    t.tooltip.showFixed({ action: 'Mine', target: 'Rack' });
    t.panel.update([null, null]);
    expect(t.tipEl.hidden).toBe(false);
    expect(t.tipEl.textContent).toBe('Mine Rack');
  });

  it('a tab change says so, a re-select does not', () => {
    const tab = (id: string): TabDef => ({ id, icon: '', title: id, content: el() });
    const panel = new SidePanel(el(), ['a', 'b', 'c', 'd'].map(tab), ['e', 'f', 'g'].map(tab));
    const left = vi.fn();
    panel.onLeaveTab = left;
    panel.select('a');
    expect(left).not.toHaveBeenCalled();
    panel.select('c');
    expect(left).toHaveBeenCalledTimes(1);
  });

  it('the bank hides its tooltip when the bank closes by itself', () => {
    const tipEl = el();
    const tooltip = new Tooltip(tipEl);
    const bank = new BankWindow(el(), content(), (id) => id, tooltip, {} as never);
    bank.update(true, [rounds]);
    const grid = fake(bank.el).querySelector('.bank-grid')!;
    grid.fire('mousemove', { target: grid.children[0], clientX: 1, clientY: 1 });
    expect(tipEl.hidden).toBe(false);
    bank.update(false, [rounds]);
    expect(tipEl.hidden).toBe(true);
  });
});

describe('build window (PLAY-8)', () => {
  it('stays closed until the tick confirms, then can open again', () => {
    const closed = vi.fn();
    const win = new BuildWindow(el(), content(), (id) => id, { build() {}, close: closed });
    win.update('Storage Space', []);
    expect(win.isOpen).toBe(true);
    win.close();
    win.update('Storage Space', []); // frames before the next tick
    expect(win.isOpen).toBe(false);
    win.update(null, []);
    win.update('Storage Space', []);
    expect(win.isOpen).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe('screen readers (EDGE-5)', () => {
  it('the chat log is a live log and windows are named dialogs', () => {
    const root = el();
    new Chat(root, 'Me', () => undefined);
    const log = fake(root).querySelector('.chat-log')!;
    expect([log.role, log.ariaLive, log.ariaLabel]).toEqual(['log', 'polite', 'Chat']);
    const win = new BuildWindow(el(), content(), (id) => id, { build() {}, close() {} });
    win.update('Storage Space', []);
    expect([win.el.role, win.el.ariaLabel]).toEqual(['dialog', 'Build: Storage Space']);
  });
});
