import type { UiTrigger } from '../audio/catalog.ui';
import type { Controls } from '../input/controls';
import type { Graphics } from '../render/quality';
import { fullscreenButton } from './fullscreen';
import { graphicsButton } from './graphics';
import { hoverSound, pressSound } from './menuSound';
import type { Overlay, OverlayStack } from './overlay';
import {
  CHANNEL_LABELS,
  channelLevel,
  nudgeChannel,
  soundChannels,
  toggleMute,
  type SoundChannel,
  type SoundControls,
} from './settings';

/**
 * A brass menu button. It plays `sound` when pressed (default `ui.button`, or `ui.back` for the
 * `back` option; `false` for none), unless the press opened or closed a menu, which has its own
 * sound. A mouse entering it ticks quietly (rate-limited, menuSound.ts).
 */
export function brassButton(
  label: string,
  run: () => void,
  option?: string,
  sound?: UiTrigger | false,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (option) button.dataset.option = option;
  const press = sound ?? (option === 'back' ? 'ui.back' : 'ui.button');
  button.addEventListener('click', () => pressSound(press, run));
  button.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && !button.disabled) hoverSound(button);
  });
  return button;
}

/** Shared carved board. The three brass strips and the back plaque register to the artwork. */
export class ExchangeDesk {
  readonly root = document.createElement('div');
  readonly stage = document.createElement('section');
  readonly title = document.createElement('h2');
  readonly seal = document.createElement('p');
  readonly strips = document.createElement('div');
  readonly tools = document.createElement('div');
  readonly note = document.createElement('p');

  constructor(back: () => void) {
    this.root.className = 'world-select menu-screen exchange-desk';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.stage.className = 'desk-stage';
    this.title.className = 'desk-title';
    this.seal.className = 'desk-seal';
    this.strips.className = 'desk-strips';
    this.tools.className = 'exchange-tools';
    this.note.className = 'desk-note';
    const exit = brassButton('Back', back, 'back');
    exit.className = 'desk-back';
    this.stage.append(this.title, this.seal, this.strips, exit);
    this.root.append(this.stage, this.tools, this.note);
  }

  page(title: string, seal: string, rows: HTMLElement[], tools: HTMLElement[], note = ''): void {
    this.root.setAttribute('aria-label', title);
    this.title.textContent = title;
    this.seal.textContent = seal;
    this.strips.replaceChildren(...rows);
    this.tools.replaceChildren(...tools);
    this.tools.hidden = !tools.length;
    this.note.textContent = note;
  }
}

interface DeskSettingsDeps {
  overlays: OverlayStack;
  sound: SoundControls;
  controls: Controls;
  /** The graphics setting, shared with the Settings tab. */
  graphics: Graphics;
  bindings(): void;
}

/**
 * The brass settings desk. The board has three strips, so sound takes two pages: the main page
 * (Sound on/off, master Volume, Stick dead zone) and, with per-channel controls, a Sound levels
 * page (Music, Effects, Ambience) that Back returns from.
 */
export class ExchangeSettings implements Overlay {
  private readonly desk = new ExchangeDesk(() => this.back());
  readonly root = this.desk.root;
  private cleanup: (() => void) | null = null;
  /** Repaints the open page; null while closed. */
  private repaint: (() => void) | null = null;
  private onLevels = false;
  private seal = '';
  private more: (() => void) | undefined;
  private readonly graphics: HTMLButtonElement;

  constructor(private readonly deps: DeskSettingsDeps) {
    this.graphics = graphicsButton(deps.graphics);
    this.root.classList.add('exchange-settings');
    // Once, not per open: SoundControls has no unsubscribe. Catches changes made elsewhere
    // (the Settings tab) while the desk is open.
    deps.sound.onChange(() => this.repaint?.());
  }

  open(seal: string, more?: () => void, pause?: () => () => void): void {
    if (this.deps.overlays.has(this)) return;
    this.seal = seal;
    this.more = more;
    const unsubscribe = this.deps.controls.onChange(() => this.repaint?.());
    const resume = pause?.();
    this.cleanup = () => {
      unsubscribe();
      resume?.();
      this.repaint = null;
    };
    this.showMain();
    this.deps.overlays.open(this);
    this.desk.strips.querySelector('button')?.focus({ preventScroll: true });
  }

  back(): void {
    if (this.onLevels) {
      this.showMain();
      this.desk.strips.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    this.deps.overlays.close(this);
    this.cleanup?.();
    this.cleanup = null;
  }

  private showMain(): void {
    this.onLevels = false;
    const { sound, controls } = this.deps;
    const mute = brassButton(
      '',
      () => {
        toggleMute(sound);
        paint();
      },
      'mute',
      false,
    );
    const volume = levelStepper(sound, 'master', 'Volume', () => paint());
    const deadzone = stepper('Stick dead zone', (step) => controls.nudgeDeadzone(step));
    const paint = () => {
      mute.textContent = sound.muted ? 'Sound · Off' : 'Sound · On';
      mute.setAttribute('aria-pressed', String(!sound.muted));
      volume.paint();
      deadzone.paint(controls.leftDeadzone, controls.deadzoneRange.min, controls.deadzoneRange.max);
    };
    paint();
    this.repaint = paint;
    const tools: HTMLButtonElement[] = [];
    if (soundChannels(sound).length > 1)
      tools.push(brassButton('Sound levels', () => this.showLevels(), 'levels'));
    tools.push(
      brassButton('Controller settings', this.deps.bindings, 'controls'),
      fullscreenButton(''),
      this.graphics,
    );
    const more = this.more;
    if (more)
      tools.push(
        brassButton(
          'More settings',
          () => {
            this.back();
            more();
          },
          'more',
        ),
      );
    this.desk.page('Settings', this.seal, [mute, volume.row, deadzone.row], tools);
  }

  /** Music, Effects and Ambience, one strip each. */
  private showLevels(): void {
    this.onLevels = true;
    const { sound } = this.deps;
    const rows = (['music', 'sfx', 'ambience'] as const).map((channel) =>
      levelStepper(sound, channel, CHANNEL_LABELS[channel], () => paint()),
    );
    const paint = () => {
      for (const r of rows) r.paint();
    };
    paint();
    this.repaint = paint;
    this.desk.page(
      'Sound levels',
      this.seal,
      rows.map((r) => r.row),
      [],
    );
    this.desk.strips.querySelector('button')?.focus({ preventScroll: true });
  }
}

/** A − NN% + strip for one sound channel; each press previews the channel (`ui.volume_tick`). */
function levelStepper(
  sound: SoundControls,
  channel: SoundChannel,
  label: string,
  changed: () => void,
) {
  const s = stepper(
    label,
    (step) => {
      nudgeChannel(sound, channel, step);
      changed();
    },
    false,
  );
  return { row: s.row, paint: () => s.paint(channelLevel(sound, channel), 0, 1) };
}

/** `sound`: what − and + play (`false` when the step previews its own sound). */
function stepper(
  label: string,
  step: (direction: number) => void,
  sound: UiTrigger | false = 'ui.click',
) {
  const row = document.createElement('div');
  row.className = 'desk-step';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  const name = document.createElement('span');
  name.textContent = label;
  const out = document.createElement('output');
  const down = brassButton('−', () => step(-1), undefined, sound);
  const up = brassButton('+', () => step(1), undefined, sound);
  down.setAttribute('aria-label', 'Decrease ' + label.toLowerCase());
  up.setAttribute('aria-label', 'Increase ' + label.toLowerCase());
  row.append(name, down, out, up);
  return {
    row,
    paint(value: number, min: number, max: number) {
      out.textContent = Math.round(value * 100) + '%';
      down.disabled = value <= min;
      up.disabled = value >= max;
    },
  };
}
