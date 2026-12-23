/**
 * Quick-chat: a phrase menu from src/data/quickchat.json. Slot phrases (your
 * level in a skill, your combat level) are filled in by the server from your
 * real state, so the menu sends only the phrase id. The sent phrase's sound is the chat
 * echo's (`ui.chat_send`, src/audio/uiTriggers.ts).
 */
import { uiSound } from '../audio/uiSound';
import quickchat from '../data/quickchat.json';
import { isFinger } from '../input/touchMode';
import type { Content } from '../sim/content';

export class QuickChatMenu {
  private menu: HTMLElement | null = null;

  constructor(
    private readonly content: Content,
    private readonly send: (phrase: string) => void,
  ) {}

  open(anchor: HTMLElement): void {
    if (!this.menu) uiSound('ui.menu_open_small');
    this.close();
    const menu = document.createElement('div');
    menu.className = 'quickchat-menu';
    const show = (items: { label: string; run: () => void; sound?: 'ui.page' | 'ui.back' }[]) => {
      menu.replaceChildren(
        ...items.map((item) => {
          const b = document.createElement('button');
          b.textContent = item.label;
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            if (item.sound) uiSound(item.sound);
            item.run();
          });
          return b;
        }),
      );
    };
    const top = () =>
      show([
        ...quickchat.groups.map((g) => ({
          label: `${g.name} ›`,
          sound: 'ui.page' as const,
          run: () =>
            show([
              { label: '‹ Back', run: top, sound: 'ui.back' },
              ...g.phrases.map((p) => ({
                label: p.text.replace(/\{(\w+)\}/g, '…'),
                sound: 'slot' in p && p.slot === 'skill' ? ('ui.page' as const) : undefined,
                run: () => ('slot' in p && p.slot === 'skill' ? skills(p.id) : this.say(p.id)),
              })),
            ]),
        })),
        { label: 'Close', run: () => this.close(), sound: 'ui.back' },
      ]);
    const skills = (id: string) =>
      show([
        { label: '‹ Back', run: top, sound: 'ui.back' },
        ...[...this.content.skills.values()].map((s) => ({
          label: s.name,
          run: () => this.say(`${id}:${s.id}`),
        })),
      ]);
    top();
    const rect = anchor.getBoundingClientRect();
    menu.style.bottom = `${Math.max(4, window.innerHeight - rect.top + 4)}px`;
    // It opens upward: no taller than the room there, so a long list scrolls from its first row.
    menu.style.maxHeight = `min(60vh, calc(${rect.top - 8}px - env(safe-area-inset-top, 0px)))`;
    document.body.append(menu);
    // On a phone the button can be near the right edge: keep the whole menu on the screen.
    const right = window.innerWidth - menu.offsetWidth - 4;
    menu.style.left = `${Math.max(4, Math.min(rect.left, right))}px`;
    this.menu = menu;
    setTimeout(() => document.addEventListener('click', this.outside), 0);
    // On the way down: the game canvas lets no press bubble up to here.
    document.addEventListener('pointerdown', this.touchOutside, { capture: true });
    window.addEventListener('keydown', this.escape);
  }

  close(): void {
    this.menu?.remove();
    this.menu = null;
    document.removeEventListener('click', this.outside);
    document.removeEventListener('pointerdown', this.touchOutside, { capture: true });
    window.removeEventListener('keydown', this.escape);
  }

  /** Esc closes the menu, like the right-click menu (main.ts then skips opening the game menu). */
  private readonly escape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close();
  };

  private readonly outside = (e: MouseEvent) => {
    if (this.menu && !this.menu.contains(e.target as Node)) this.close();
  };

  /** iOS makes no click from a tap on the game world. */
  private readonly touchOutside = (e: PointerEvent) => {
    if (isFinger(e)) this.outside(e);
  };

  private say(phrase: string): void {
    this.send(phrase);
    this.close();
  }
}
