/**
 * Test doubles for the audio code (docs/audio/SOUND_ARCHITECTURE.md §6 P0): a fake AudioContext
 * that records what was built and scheduled, a memory store, a fake document for
 * `visibilitychange`, and a seeded random source. No real Web Audio is needed.
 */
import type { AudioLike } from '../src/audio/sfx';

export type ParamMethod =
  | 'setValueAtTime'
  | 'setTargetAtTime'
  | 'linearRampToValueAtTime'
  | 'exponentialRampToValueAtTime'
  | 'cancelScheduledValues'
  | 'cancelAndHoldAtTime';

export interface ParamEvent {
  method: ParamMethod;
  value?: number;
  time: number;
  timeConstant?: number;
}

/** An AudioParam that records its automation. `value` is only changed by direct assignment. */
export class FakeParam {
  readonly events: ParamEvent[] = [];
  constructor(
    public value = 0,
    readonly defaultValue = value,
  ) {}
  setValueAtTime(value: number, time: number): this {
    this.events.push({ method: 'setValueAtTime', value, time });
    return this;
  }
  setTargetAtTime(value: number, time: number, timeConstant: number): this {
    this.events.push({ method: 'setTargetAtTime', value, time, timeConstant });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push({ method: 'linearRampToValueAtTime', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.events.push({ method: 'exponentialRampToValueAtTime', value, time });
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.events.push({ method: 'cancelScheduledValues', time });
    return this;
  }
  cancelAndHoldAtTime(time: number): this {
    this.events.push({ method: 'cancelAndHoldAtTime', time });
    return this;
  }
  /** The value the last scheduled event heads for (or `value` when nothing is scheduled). */
  get target(): number {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const v = this.events[i].value;
      if (v !== undefined) return v;
    }
    return this.value;
  }
  /** The last event of one kind. */
  last(method: ParamMethod): ParamEvent | undefined {
    for (let i = this.events.length - 1; i >= 0; i--) {
      if (this.events[i].method === method) return this.events[i];
    }
    return undefined;
  }
}

export class FakeNode {
  readonly connections: unknown[] = [];
  disconnected = false;
  constructor(readonly ctx: FakeAudioContext) {}
  connect<T>(dest: T): T {
    this.connections.push(dest);
    return dest;
  }
  disconnect(): void {
    this.connections.length = 0;
    this.disconnected = true;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

class FakeScheduled extends FakeNode {
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  stop(when = 0): void {
    this.stoppedAt = when;
  }
  /** Test helper: fire `onended` as the browser would. */
  end(): void {
    this.onended?.();
  }
}

export class FakeOscillator extends FakeScheduled {
  type = 'sine';
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  start(when = 0): void {
    this.startedAt = when;
    this.ctx.made.started++;
  }
}

export class FakeAudioBuffer {
  readonly length: number;
  constructor(
    readonly duration: number,
    readonly numberOfChannels = 2,
    readonly sampleRate = 48000,
  ) {
    this.length = Math.round(duration * sampleRate);
  }
}

export class FakeBufferSource extends FakeScheduled {
  buffer: FakeAudioBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  readonly playbackRate = new FakeParam(1);
  readonly detune = new FakeParam(0);
  offset = 0;
  duration: number | undefined;
  start(when = 0, offset = 0, duration?: number): void {
    this.startedAt = when;
    this.offset = offset;
    this.duration = duration;
    this.ctx.made.started++;
  }
}

export class FakePanner extends FakeNode {
  panningModel: 'HRTF' | 'equalpower' = 'equalpower';
  distanceModel: 'linear' | 'inverse' | 'exponential' = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  coneInnerAngle = 360;
  coneOuterAngle = 360;
  coneOuterGain = 0;
  readonly positionX = new FakeParam(0);
  readonly positionY = new FakeParam(0);
  readonly positionZ = new FakeParam(0);
  readonly orientationX = new FakeParam(1);
  readonly orientationY = new FakeParam(0);
  readonly orientationZ = new FakeParam(0);
  readonly legacyPositions: [number, number, number][] = [];
  setPosition(x: number, y: number, z: number): void {
    this.legacyPositions.push([x, y, z]);
  }
}

export class FakeBiquad extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
  readonly gain = new FakeParam(0);
  readonly detune = new FakeParam(0);
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  readonly reduction = 0;
}

/** The modern listener (AudioParams). */
export class FakeListener {
  readonly positionX = new FakeParam(0);
  readonly positionY = new FakeParam(0);
  readonly positionZ = new FakeParam(0);
  readonly forwardX = new FakeParam(0);
  readonly forwardY = new FakeParam(0);
  readonly forwardZ = new FakeParam(-1);
  readonly upX = new FakeParam(0);
  readonly upY = new FakeParam(1);
  readonly upZ = new FakeParam(0);
  readonly legacyPositions: [number, number, number][] = [];
  readonly legacyOrientations: [number, number, number, number, number, number][] = [];
  setPosition(x: number, y: number, z: number): void {
    this.legacyPositions.push([x, y, z]);
  }
  setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    this.legacyOrientations.push([fx, fy, fz, ux, uy, uz]);
  }
}

/** The old listener API only (older Firefox and Safari): no AudioParams. */
export class FakeLegacyListener {
  readonly legacyPositions: [number, number, number][] = [];
  readonly legacyOrientations: [number, number, number, number, number, number][] = [];
  setPosition(x: number, y: number, z: number): void {
    this.legacyPositions.push([x, y, z]);
  }
  setOrientation(fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    this.legacyOrientations.push([fx, fy, fz, ux, uy, uz]);
  }
}

/** Counts of everything a fake context built. */
export interface Made {
  oscillators: number;
  /** Oscillators and buffer sources started. */
  started: number;
  gains: FakeGain[];
  oscillatorNodes: FakeOscillator[];
  sources: FakeBufferSource[];
  panners: FakePanner[];
  biquads: FakeBiquad[];
  compressors: FakeCompressor[];
  decodes: number;
}

export interface FakeContextOptions {
  /** Initial state: 'running', 'suspended' or 'interrupted' (iOS). */
  state?: string;
  /** Give the listener only setPosition/setOrientation. */
  legacyListener?: boolean;
  /** Decode result per call: a buffer, or an Error to reject with. Default: a 1 s buffer. */
  decode?: (bytes: ArrayBuffer) => FakeAudioBuffer | Error;
}

export class FakeAudioContext {
  currentTime = 0;
  state: string;
  readonly sampleRate = 48000;
  readonly destination = { kind: 'destination' };
  readonly listener: FakeListener | FakeLegacyListener;
  readonly made: Made = {
    oscillators: 0,
    started: 0,
    gains: [],
    oscillatorNodes: [],
    sources: [],
    panners: [],
    biquads: [],
    compressors: [],
    decodes: 0,
  };
  resumes = 0;
  suspends = 0;
  closed = false;
  private readonly decode: (bytes: ArrayBuffer) => FakeAudioBuffer | Error;

  constructor(opts: FakeContextOptions = {}) {
    this.state = opts.state ?? 'running';
    this.listener = opts.legacyListener ? new FakeLegacyListener() : new FakeListener();
    this.decode = opts.decode ?? (() => new FakeAudioBuffer(1));
  }

  /** Moves the clock forward (seconds). */
  advance(sec: number): void {
    this.currentTime += sec;
  }

  resume(): Promise<void> {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closed = true;
    this.state = 'closed';
    return Promise.resolve();
  }

  createGain(): FakeGain {
    const n = new FakeGain(this);
    this.made.gains.push(n);
    return n;
  }
  createOscillator(): FakeOscillator {
    const n = new FakeOscillator(this);
    this.made.oscillators++;
    this.made.oscillatorNodes.push(n);
    return n;
  }
  createBufferSource(): FakeBufferSource {
    const n = new FakeBufferSource(this);
    this.made.sources.push(n);
    return n;
  }
  createPanner(): FakePanner {
    const n = new FakePanner(this);
    this.made.panners.push(n);
    return n;
  }
  createBiquadFilter(): FakeBiquad {
    const n = new FakeBiquad(this);
    this.made.biquads.push(n);
    return n;
  }
  createDynamicsCompressor(): FakeCompressor {
    const n = new FakeCompressor(this);
    this.made.compressors.push(n);
    return n;
  }
  decodeAudioData(bytes: ArrayBuffer): Promise<FakeAudioBuffer> {
    this.made.decodes++;
    const out = this.decode(bytes);
    return out instanceof Error ? Promise.reject(out) : Promise.resolve(out);
  }
}

/**
 * The fake typed for today's `Sfx` (tests/audio.test.ts). `made.gains[0]` is the master gain
 * once `unlock()` has run.
 */
export function fakeContext(state = 'running') {
  const ctx = new FakeAudioContext({ state });
  return { ctx: ctx as unknown as AudioLike & { state: string }, made: ctx.made, fake: ctx };
}

/** A localStorage stand-in. */
export function memoryStore(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

/** Just enough `document` for `visibilitychange` and gesture listeners. */
export function fakeDoc(hidden = false) {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const doc = {
    hidden,
    get visibilityState(): 'hidden' | 'visible' {
      return doc.hidden ? 'hidden' : 'visible';
    },
    addEventListener(type: string, fn: (e: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
    /** Fires every listener of a type. */
    dispatch(type: string, e: unknown = { type }) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(e);
    },
    /** Sets `hidden` and fires `visibilitychange`. */
    setHidden(h: boolean) {
      doc.hidden = h;
      doc.dispatch('visibilitychange');
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
  return doc;
}

/** A deterministic `() => number` in [0, 1) (mulberry32). */
export function seededRand(seed = 1): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
