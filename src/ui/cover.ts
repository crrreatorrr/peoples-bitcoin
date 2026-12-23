/**
 * What lies over the world in the phone layout, for `worldCentre` (phoneLayout.ts). The browser
 * says when a panel or window changes size (opening and closing count), and only then are they
 * measured: reading positions every frame would cost a layout each time.
 */
import type { Cover, Edges } from './phoneLayout';

const WINDOWS = '#hud > div.panel:not(#xpcounter)';

export class CoverWatch {
  private stale = true;
  private readonly sizes: ResizeObserver;

  constructor(private readonly hud: HTMLElement) {
    this.sizes = new ResizeObserver(() => (this.stale = true));
    for (const id of ['mapcluster', 'chatbox', 'sidepanel']) {
      const el = this.find(`#${id}`);
      if (el) this.sizes.observe(el);
    }
    const watchWindows = () => {
      for (const el of hud.querySelectorAll(WINDOWS)) this.sizes.observe(el);
    };
    watchWindows();
    // Windows are made when first needed, or taken away (a trade).
    new MutationObserver(() => {
      watchWindows();
      this.stale = true;
    }).observe(hud, { childList: true });
  }

  /** The layout or the keyboard changed: things may have moved without changing size. */
  touch(): void {
    this.stale = true;
  }

  /** What covers a `width` × `height` screen now, or null if nothing changed since last asked. */
  read(width: number, height: number, side: boolean): Cover | null {
    if (!this.stale) return null;
    this.stale = false;
    const panel = edges(this.find('#sidepanel'));
    const chat = edges(this.find('#chatbox'));
    let window: Edges | null = null;
    for (const el of this.hud.querySelectorAll(WINDOWS)) window = edges(el) ?? window;
    return {
      side: side && panel ? panel.left : width,
      bottom: Math.min(height, chat?.top ?? height, side ? height : (panel?.top ?? height)),
      map: edges(this.find('#mapcluster')),
      window,
    };
  }

  private find(selector: string): Element | null {
    return this.hud.querySelector(selector);
  }
}

function edges(el: Element | null): Edges | null {
  const r = el?.getBoundingClientRect();
  if (!r || r.width === 0 || r.height === 0) return null;
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
}
