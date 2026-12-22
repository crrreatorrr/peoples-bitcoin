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
  private readonly on = new Map<string, Fn[]>();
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
  addEventListener(type: string, fn: Fn): void {
    this.on.set(type, [...(this.on.get(type) ?? []), fn]);
  }
  fire(type: string, e: Record<string, unknown> = {}): void {
    const event = { target: this, preventDefault() {}, stopPropagation() {}, ...e };
    for (const fn of this.on.get(type) ?? []) fn(event);
  }
  focus(): void {
    this.focused = true;
  }
  blur(): void {
    this.focused = false;
  }
  closest(selector: string): FakeEl | null {
    if (this.classList.contains(selector.slice(1))) return this;
    return this.parent?.closest(selector) ?? null;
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
  vi.stubGlobal('document', {
    createElement: (tag: string) => new FakeEl(tag),
    fonts: { addEventListener() {} },
  });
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
