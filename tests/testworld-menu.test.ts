import { afterEach, describe, expect, it, vi } from 'vitest';
import { AWAKENING } from '../src/config/balance';
import {
  buildTestWorldPanel,
  choiceFromUrl,
  leaveTestWorldUrl,
  testWorldUrl,
} from '../src/ui/testworld';
import { fakeDom, type FakeEl } from './domFakes';

const base = 'http://localhost:5173/play/peoples-bitcoin/?hub=1';

describe('test world menu URLs', () => {
  it('builds the loopback URL for each mode and keeps other parameters', () => {
    const awaken = new URL(testWorldUrl(base, { bots: 12, mode: 'awaken', pace: 5 }));
    expect(Object.fromEntries(awaken.searchParams)).toEqual({
      hub: '1',
      net: 'loopback',
      bots: '12',
      awaken: '1',
      pace: '5',
    });
    const silent = new URL(testWorldUrl(base, { bots: 4, mode: 'silent', pace: 5 }));
    expect(silent.searchParams.get('chat')).toBe('0');
    expect(silent.searchParams.has('awaken')).toBe(false);
    expect(silent.searchParams.has('pace')).toBe(false);
    const quick = new URL(testWorldUrl(base, { bots: 3, mode: 'quick', pace: 1 }));
    expect([...quick.searchParams.keys()].sort()).toEqual(['bots', 'hub', 'net']);
  });

  it('clamps the number of AI players to 0–99', () => {
    const at = (n: number) =>
      new URL(testWorldUrl(base, { bots: n, mode: 'quick', pace: 1 })).searchParams.get('bots');
    expect(at(500)).toBe('99');
    expect(at(-3)).toBe('0');
    expect(at(Number.NaN)).toBe('0');
  });

  it('reads the choice back from the URL, and leaving drops every test parameter', () => {
    const url = testWorldUrl(base, { bots: 20, mode: 'awaken', pace: 2 });
    expect(choiceFromUrl(url)).toEqual({ bots: 20, mode: 'awaken', pace: 2 });
    expect(choiceFromUrl(`${base}&net=loopback&awaken=1`)?.bots).toBe(AWAKENING.defaultBots);
    expect(choiceFromUrl(`${base}&net=loopback&chat=0`)?.mode).toBe('silent');
    expect(choiceFromUrl(base)).toBeNull();
    expect(leaveTestWorldUrl(`${url}&act=4`)).toBe(base);
  });
});

describe('test world buttons', () => {
  /** What a launch from the hub's plaza leaves in the address in Low graphics. */
  const here = 'http://localhost:5173/play/peoples-bitcoin/?net=loopback&bots=3#g=low';

  /** The panel on a page at `href`, and how that page was told to load. */
  function open(href: string) {
    fakeDom();
    const loads: string[] = [];
    vi.stubGlobal('location', {
      href,
      // A browser only jumps within the page when nothing but the fragment could differ.
      assign: (url: string) => loads.push(url === href ? 'jump within the page' : url),
      reload: () => loads.push('reload'),
    });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
    const panel = buildTestWorldPanel(false) as unknown as FakeEl;
    const parts = panel.all();
    const [mode, pace] = parts.filter((e) => e.tag === 'select');
    mode.value = 'quick';
    pace.value = '1';
    const count = parts.find((e) => e.tag === 'input')!;
    const press = (text: string) => parts.find((e) => e.textContent === text)!.fire('click');
    return { loads, count, press };
  }
  afterEach(() => void vi.unstubAllGlobals());

  it('restarts with the same choices from an address that ends in a fragment', () => {
    const { loads, press } = open(here);
    press('Restart test world');
    expect(loads).toEqual(['reload']);
  });

  it('goes to the new address when a choice changed', () => {
    const { loads, count, press } = open(here);
    count.value = '7';
    press('Restart test world');
    expect(loads).toEqual([here.replace('bots=3', 'bots=7')]);
  });

  it('leaves for an address without the test world, so that always loads', () => {
    const { loads, press } = open(here);
    press('Leave test world');
    expect(loads).toEqual(['http://localhost:5173/play/peoples-bitcoin/#g=low']);
  });
});
