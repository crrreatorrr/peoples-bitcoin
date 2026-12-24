/** Just enough DOM for UI classes in tests (the repo has no jsdom): a tree of elements. */
import { vi } from 'vitest';

type Fn = (e: Record<string, unknown>) => void;

export class FakeEl {
  className = '';
  hidden = false;
  value = '';
  title = '';
  scrollTop = 0;
  offsetWidth = 10;
  offsetHeight = 10;
  focused = false;
  parent: FakeEl | null = null;
  nodes: (FakeEl | string)[] = [];
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  /** Removed elements (and their children) are not. */
  isConnected = true;
  private readonly on = new Map<string, Fn[]>();
  /** Listeners of the capture phase. `fire` runs them like the others. */
  private readonly capturing = new Set<Fn>();
  [key: string]: unknown;

  constructor(readonly tag: string) {}

  get children(): FakeEl[] {
    return this.nodes.filter((n): n is FakeEl => typeof n !== 'string');
  }
  get childElementCount(): number {
    return this.children.length;
  }
  get firstElementChild(): FakeEl | undefined {
    return this.children[0];
  }
  get textContent(): string {
    return this.nodes.map((n) => (typeof n === 'string' ? n : n.textContent)).join('');
  }
  set textContent(text: string) {
    this.nodes = text ? [text] : [];
  }
  // One line of 20 characters fits (DialogueBox pages by measuring).
  get clientHeight(): number {
    return 20;
  }
  get scrollHeight(): number {
    return this.textContent.length;
  }
  readonly classList = {
    add: (c: string) => this.classList.toggle(c, true),
    remove: (c: string) => this.classList.toggle(c, false),
    contains: (c: string) => this.className.split(' ').includes(c),
    toggle: (c: string, force = !this.classList.contains(c)) => {
      const rest = this.className.split(' ').filter((x) => x && x !== c);
      this.className = [...rest, ...(force ? [c] : [])].join(' ');
    },
  };
  append(...els: (FakeEl | string)[]): void {
    for (const el of els) if (typeof el !== 'string') el.parent = this;
    this.nodes.push(...els);
  }
  replaceChildren(...els: (FakeEl | string)[]): void {
    this.nodes = [];
    this.append(...els);
  }
  setAttribute(name: string, value: string): void {
    this[name] = value;
  }
  addEventListener(type: string, fn: Fn, opts?: boolean | { capture?: boolean }): void {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
    if (opts === true || (typeof opts === 'object' && opts.capture)) this.capturing.add(fn);
  }
  removeEventListener(type: string, fn: Fn): void {
    this.on.set(
      type,
      (this.on.get(type) ?? []).filter((f) => f !== fn),
    );
  }
  fire(type: string, e: Record<string, unknown> = {}): void {
    const event = { type, target: this, preventDefault() {}, stopPropagation() {}, ...e };
    for (const fn of this.on.get(type) ?? []) fn(event);
  }
  /**
   * Down through the parents' capture listeners and up again, until one calls
   * `stopImmediatePropagation`; false when a listener prevented the default.
   */
  dispatchEvent(e: { type: string; [key: string]: unknown }): boolean {
    let prevented = false;
    let stopped = false;
    const event = Object.assign(e, {
      target: this,
      preventDefault: () => (prevented = true),
      stopImmediatePropagation: () => (stopped = true),
    });
    const path: FakeEl[] = [this];
    for (let at = this.parent; at; at = at.parent) path.push(at);
    const visit = (at: FakeEl, capture: boolean): void => {
      for (const fn of at.on.get(e.type) ?? [])
        if (!stopped && at.capturing.has(fn) === capture) fn(event);
    };
    for (const at of [...path].reverse()) visit(at, true);
    for (const at of path) visit(at, false);
    return !prevented;
  }
  focus(): void {
    this.focused = true;
  }
  blur(): void {
    this.focused = false;
  }
  remove(): void {
    if (this.parent) this.parent.nodes = this.parent.nodes.filter((n) => n !== this);
    this.parent = null;
    for (const e of this.all()) e.isConnected = false;
  }
  contains(other: FakeEl | null): boolean {
    return other !== null && this.all().includes(other);
  }
  toggleAttribute(name: string, on: boolean): void {
    this[name] = on;
  }
  /** `.class`, `#id`, `tag` and `[title]`, alone or in a comma list. */
  matches(selector: string): boolean {
    return selector.split(',').some((part) => {
      const s = part.trim();
      if (s === '[title]') return this.title !== '';
      if (s.startsWith('#')) return this.id === s.slice(1);
      return s.startsWith('.') ? this.classList.contains(s.slice(1)) : this.tag === s;
    });
  }
  closest(selector: string): FakeEl | null {
    return this.matches(selector) ? this : (this.parent?.closest(selector) ?? null);
  }
  all(): FakeEl[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
  querySelectorAll(selector: string): FakeEl[] {
    return this.all().filter((e) => e !== this && e.classList.contains(selector.slice(1)));
  }
  querySelector(selector: string): FakeEl | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

/** Installs the fake `document`, `window` and `ResizeObserver`; undo with vi.unstubAllGlobals(). */
export function fakeDom(): void {
  vi.stubGlobal(
    'document',
    Object.assign(new FakeEl('document'), {
      createElement: (tag: string) => new FakeEl(tag),
      fonts: { addEventListener() {} },
      body: new FakeEl('body'),
      elementFromPoint: () => null,
    }),
  );
  vi.stubGlobal(
    'window',
    Object.assign(new FakeEl('window'), { innerWidth: 800, innerHeight: 600 }),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
}

/** A fake element, typed as the real thing. */
export const el = (tag = 'div') => new FakeEl(tag) as FakeEl & HTMLElement;
/** The fake behind a real-typed element. */
export const fake = (e: unknown) => e as FakeEl;
