/**
 * macOS sends no keyup for a key released while Cmd is down (PB-017): Cmd+Arrow must not leave the
 * camera turning. Keyboard (src/input/keyboard.ts) is driven through a stubbed window.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Listener = (e: unknown) => void;

async function setup() {
  const listeners: Record<string, Listener[]> = {};
  vi.stubGlobal('window', {
    addEventListener: (t: string, fn: Listener) => void (listeners[t] ??= []).push(fn),
  });
  vi.stubGlobal('HTMLInputElement', class {});
  const { Keyboard } = await import('../src/input/keyboard');
  const kb = new Keyboard(() => {});
  const fire = (type: string, e: Record<string, unknown>) => {
    let prevented = false;
    for (const fn of listeners[type] ?? [])
      fn({
        repeat: false,
        target: null,
        metaKey: false,
        ...e,
        preventDefault: () => (prevented = true),
      });
    return prevented;
  };
  return { kb, fire };
}

afterEach(() => vi.unstubAllGlobals());

describe('Cmd with the camera keys (PB-017)', () => {
  it('Cmd+Arrow is left to the browser and does not hold the camera key', async () => {
    const { kb, fire } = await setup();
    fire('keydown', { key: 'Meta', metaKey: true });
    const prevented = fire('keydown', { key: 'ArrowLeft', metaKey: true });
    // No ArrowLeft keyup arrives; only Meta's.
    fire('keyup', { key: 'Meta' });
    expect(prevented).toBe(false);
    expect(kb.cameraAxes()).toEqual({ yaw: 0, pitch: 0 });
  });

  it("an arrow held before Cmd and released under it stops when Cmd's keyup arrives", async () => {
    const { kb, fire } = await setup();
    fire('keydown', { key: 'ArrowRight' });
    expect(kb.cameraAxes().yaw).toBe(1);
    fire('keydown', { key: 'Meta', metaKey: true });
    // ArrowRight released while Cmd is down: no keyup. Then Cmd comes up.
    fire('keyup', { key: 'Meta' });
    expect(kb.cameraAxes()).toEqual({ yaw: 0, pitch: 0 });
  });

  it('plain arrows still turn the camera until released', async () => {
    const { kb, fire } = await setup();
    expect(fire('keydown', { key: 'ArrowUp' })).toBe(true);
    expect(kb.cameraAxes().pitch).toBe(1);
    fire('keyup', { key: 'ArrowUp' });
    expect(kb.cameraAxes().pitch).toBe(0);
  });
});
