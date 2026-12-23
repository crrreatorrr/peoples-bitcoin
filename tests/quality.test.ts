/** The graphics setting: what Auto picks, when it steps down, and what is kept. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMERA, RENDER } from '../src/config/balance';
import { AUTO_QUALITY, GRAPHICS_STORAGE_KEY, QUALITY } from '../src/render/config';
import {
  AutoStepper,
  type DeviceInfo,
  FramePacer,
  Graphics,
  hubLevel,
  pickLevel,
  readDevice,
  renderScale,
  viewFov,
} from '../src/render/quality';

const desktop: DeviceInfo = { touchFirst: false, width: 1280, height: 720, dpr: 1, cores: 8 };
const iphone: DeviceInfo = { touchFirst: true, width: 390, height: 844, dpr: 3, cores: 6 };
const flagship: DeviceInfo = { ...iphone, dpr: 2.625, cores: 8, memory: 8 };
const budget: DeviceInfo = {
  touchFirst: true,
  width: 360,
  height: 640,
  dpr: 1.5,
  cores: 4,
  memory: 2,
};

class Store {
  readonly map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
}
const blocked = {
  getItem(): string {
    throw new Error('blocked');
  },
  setItem(): void {
    throw new Error('blocked');
  },
};

describe('what counts as a touch device', () => {
  afterEach(() => vi.unstubAllGlobals());
  const touchFirst = (...matching: string[]) => {
    vi.stubGlobal('window', {
      matchMedia: (q: string) => ({ matches: matching.includes(q) }),
      screen: { width: 390, height: 844 },
      devicePixelRatio: 3,
    });
    return readDevice().touchFirst;
  };
  it('is one whose main pointer is a finger, with or without a stylus', () => {
    expect(touchFirst('(pointer: coarse)', '(any-pointer: coarse)')).toBe(true);
    const stylus = ['(pointer: coarse)', '(any-pointer: coarse)', '(any-pointer: fine)'];
    expect(touchFirst(...stylus)).toBe(true);
    expect(touchFirst('(any-pointer: coarse)', '(any-pointer: fine)')).toBe(false); // a laptop
    expect(touchFirst('(any-pointer: fine)')).toBe(false);
  });
});

describe('what Auto starts at', () => {
  it('is High on anything with a mouse, however weak', () => {
    expect(pickLevel(desktop)).toBe('high');
    expect(pickLevel({ ...desktop, cores: 2, memory: 1 })).toBe('high');
    expect(pickLevel({ ...desktop, width: 390, height: 844 })).toBe('high');
  });

  it('follows the hardware on a touch-first device', () => {
    expect(pickLevel(flagship)).toBe('high');
    expect(pickLevel(iphone)).toBe('medium'); // Safari does not say how much memory there is
    expect(pickLevel(budget)).toBe('low');
    // Many pixels to fill, and nothing known about the rest: not High.
    expect(pickLevel({ touchFirst: true, width: 1024, height: 1366, dpr: 2, cores: 8 })).toBe(
      'medium',
    );
    expect(pickLevel({ touchFirst: true, width: 390, height: 844, dpr: 3 })).toBe('medium');
  });
});

describe('the levels', () => {
  it('High on a computer is the game as it was', () => {
    expect(QUALITY.high).toMatchObject({
      resolution: RENDER.resolutionScale,
      maxFps: 0,
      particles: 1,
      fogNear: RENDER.fogNear,
      fogFar: RENDER.fogFar,
      far: CAMERA.far,
      cull: false,
    });
    for (const [w, h] of [
      [1280, 720],
      [2560, 1440],
      [500, 300],
    ])
      expect(renderScale(QUALITY.high, w, h, false)).toBe(RENDER.resolutionScale);
  });

  it('a phone gets enough pixels at every level, never more than one per CSS pixel', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [360, 640],
      [320, 568],
      [768, 1024],
    ]) {
      const lines = (['low', 'medium', 'high'] as const).map(
        (l) => renderScale(QUALITY[l], w, h, true) * Math.min(w, h),
      );
      expect(lines[0]).toBeGreaterThanOrEqual(249);
      expect(lines[1]).toBeGreaterThanOrEqual(lines[0]);
      expect(lines[2]).toBeGreaterThanOrEqual(lines[1]);
      expect(lines[2]).toBeLessThanOrEqual(Math.max(Math.min(w, h), 396));
      expect(renderScale(QUALITY.high, w, h, true)).toBeLessThanOrEqual(1);
    }
    expect(renderScale(QUALITY.high, 0, 0, true)).toBeLessThanOrEqual(1);
  });

  it('each level costs less than the one above', () => {
    const { low, medium, high } = QUALITY;
    for (const key of ['resolution', 'touchLines', 'particles'] as const) {
      expect(low[key]).toBeLessThan(medium[key]);
      expect(medium[key]).toBeLessThan(high[key]);
    }
    expect(low.far).toBeLessThan(medium.far);
    expect(medium.far).toBeLessThan(high.far);
    // Zoomed all the way out, the player still stands clear of the fog's end.
    for (const q of [low, medium, high]) expect(q.fogFar).toBeGreaterThan(CAMERA.maxDistance + 8);
  });
});

describe('Auto stepping down', () => {
  const run = (auto: AutoStepper, ms: number, frame: number, from: number): [number, boolean] => {
    let now = from;
    let stepped = false;
    while (now - from < ms) stepped = auto.frame((now += frame)) || stepped;
    return [now, stepped];
  };

  it('steps after several slow seconds, not after one hitch', () => {
    const auto = new AutoStepper();
    let [now, stepped] = run(auto, 20_000, 17, 0);
    expect(stepped).toBe(false);
    // One half-second hitch among good frames.
    expect(auto.frame((now += 500))).toBe(false);
    [now, stepped] = run(auto, 20_000, 17, now);
    expect(stepped).toBe(false);
    [now, stepped] = run(auto, AUTO_QUALITY.stretchMs - 1000, 60, now);
    expect(stepped).toBe(false);
    expect(run(auto, AUTO_QUALITY.stretchMs * 2, 60, now)[1]).toBe(true);
  });

  it('30 frames a second (battery saver) is not slow', () => {
    expect(run(new AutoStepper(), 60_000, 33.4, 0)[1]).toBe(false);
  });

  it('ignores the first seconds, and gaps', () => {
    const auto = new AutoStepper();
    let [now, stepped] = run(auto, AUTO_QUALITY.settleMs - 100, 90, 0);
    expect(stepped).toBe(false);
    [now, stepped] = run(auto, 20_000, 17, now);
    expect(stepped).toBe(false);
    for (let i = 0; i < 10; i++) stepped = auto.frame((now += 60_000)) || stepped;
    expect(stepped).toBe(false);
  });

  it('very slow frames count too', () => {
    expect(run(new AutoStepper(), 20_000, 700, 0)[1]).toBe(true);
  });
});

describe('the frame cap', () => {
  const drawn = (fps: number, screenHz: number) => {
    const pacer = new FramePacer();
    let n = 0;
    for (let i = 0; i < screenHz * 10; i++) if (pacer.due((i * 1000) / screenHz, fps)) n++;
    return n / 10;
  };
  it('holds the rate on any screen, and 0 means every frame', () => {
    expect(drawn(0, 120)).toBe(120);
    expect(drawn(60, 60)).toBeCloseTo(60, 0);
    expect(drawn(60, 120)).toBeCloseTo(60, 0);
    expect(drawn(60, 90)).toBeCloseTo(60, 0);
    expect(drawn(30, 60)).toBeCloseTo(30, 0);
    expect(drawn(30, 30)).toBeCloseTo(30, 0);
  });
  it('drops nothing on a jittery 60 Hz screen', () => {
    const pacer = new FramePacer();
    let n = 0;
    for (let i = 0; i < 600; i++) if (pacer.due(i * 16.667 + (i % 2 ? 2 : -2), 60)) n++;
    expect(n).toBeGreaterThan(590);
  });
  it('draws at once after a long stop', () => {
    const pacer = new FramePacer();
    pacer.due(0, 30);
    expect(pacer.due(10_000, 30)).toBe(true);
    expect(pacer.due(10_010, 30)).toBe(false);
  });
});

describe('the setting', () => {
  it('starts at Auto, keeps a choice, and applies it at once', () => {
    const store = new Store();
    const g = new Graphics(store, iphone);
    const seen: string[] = [];
    g.onChange(() => seen.push(`${g.choice}/${g.level}`));
    expect([g.choice, g.level]).toEqual(['auto', 'medium']);
    g.set('low');
    expect(g.settings).toBe(QUALITY.low);
    expect(seen).toEqual(['low/low']);
    expect(new Graphics(store, iphone).choice).toBe('low');
    g.set('auto');
    expect(g.level).toBe('medium');
    expect(new Graphics(store, iphone).choice).toBe('auto');
  });

  it('works for the visit when storage is blocked or holds nonsense', () => {
    for (const store of [null, blocked]) {
      const g = new Graphics(store, desktop);
      expect(g.level).toBe('high');
      g.set('low');
      expect(g.level).toBe('low');
    }
    const store = new Store();
    store.setItem(GRAPHICS_STORAGE_KEY, 'ultra');
    expect(new Graphics(store, desktop).choice).toBe('auto');
  });

  it('starts in Low when the hub says so, until the player chooses', () => {
    for (const device of [desktop, flagship]) {
      const store = new Store();
      const g = new Graphics(store, device, 'low');
      expect([g.choice, g.level]).toEqual(['low', 'low']);
      expect(store.map.size).toBe(0); // the hub's choice, not the player's: nothing is kept
      expect(new Graphics(store, device).choice).toBe('auto');
      // Auto still means what this device can do.
      g.set('auto');
      expect(g.level).toBe('high');
      expect(new Graphics(store, device, 'low').choice).toBe('auto');
    }
  });

  it('a saved choice always wins over the hub', () => {
    for (const choice of ['auto', 'medium', 'high'] as const) {
      const store = new Store();
      store.setItem(GRAPHICS_STORAGE_KEY, choice);
      expect(new Graphics(store, desktop, 'low').choice).toBe(choice);
    }
    const store = new Store();
    store.setItem(GRAPHICS_STORAGE_KEY, 'ultra'); // no choice at all
    expect(new Graphics(store, desktop, 'low').choice).toBe('low');
    expect(new Graphics(blocked, desktop, 'low').choice).toBe('low');
  });

  it('reads the hub from the address, before and after the ticket is taken out', () => {
    for (const hash of ['#g=low', '#t=abc.def&g=low', '#g=low&t=abc.def'])
      expect(hubLevel(hash), hash).toBe('low');
    for (const hash of ['', '#', '#t=abc.def', '#g=', '#g=LOW', '#g=high', '#from=g=low'])
      expect(hubLevel(hash), hash).toBeNull();
  });

  const slow = (g: Graphics, ms: number, from = 0) => {
    for (let now = from; now < from + ms; now += 80) g.frame(now);
    return from + ms;
  };

  it('Auto steps down on a slow phone, one level at a time, and never back up', () => {
    const g = new Graphics(new Store(), flagship);
    const levels: string[] = [];
    g.onChange(() => levels.push(g.level));
    const now = slow(g, 60_000);
    expect(levels).toEqual(['medium', 'low']);
    for (let t = now; t < now + 60_000; t += 17) g.frame(t);
    expect(g.level).toBe('low');
    // Choosing Auto again keeps what this visit has learnt.
    g.set('high');
    g.set('auto');
    expect(g.level).toBe('low');
  });

  it('a level the player chose is never changed', () => {
    const g = new Graphics(new Store(), flagship);
    g.set('high');
    slow(g, 60_000);
    expect(g.level).toBe('high');
  });

  it('Auto on a computer stays as the game always looked', () => {
    const g = new Graphics(new Store(), desktop);
    slow(g, 60_000);
    expect(g.level).toBe('high');
  });
});

describe('the lens on a tall screen', () => {
  it('is unchanged when the screen is wide, and opens for a phone held upright', () => {
    expect(viewFov(16 / 9)).toBe(CAMERA.fovDeg);
    expect(viewFov(1)).toBe(CAMERA.fovDeg);
    const phone = viewFov(390 / 844);
    expect(phone).toBeGreaterThan(CAMERA.fovDeg + 8);
    expect(phone).toBeLessThanOrEqual(66);
  });
});
