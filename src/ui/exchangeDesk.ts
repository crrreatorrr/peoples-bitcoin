import type { Controls } from '../input/controls';
import { fullscreenButton } from './fullscreen';
import type { Overlay, OverlayStack } from './overlay';
import type { SoundControls } from './settings';

export function brassButton(label: string, run: () => void, option?: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (option) button.dataset.option = option;
  button.addEventListener('click', run);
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
  bindings(): void;
}

export class ExchangeSettings implements Overlay {
  private readonly desk = new ExchangeDesk(() => this.back());
  readonly root = this.desk.root;
  private cleanup: (() => void) | null = null;

  constructor(private readonly deps: DeskSettingsDeps) {
    this.root.classList.add('exchange-settings');
  }

  open(seal: string, more?: () => void, pause?: () => () => void): void {
    if (this.deps.overlays.has(this)) return;
    const { sound, controls, overlays } = this.deps;
    const mute = brassButton(
      '',
      () => {
        sound.setMuted(!sound.muted);
        paint();
        sound.preview();
      },
      'mute',
    );
    const volume = stepper('Volume', (step) => {
      sound.setVolume(sound.volume + step * sound.step);
      if (sound.muted) sound.setMuted(false);
      sound.preview();
      paint();
    });
    const deadzone = stepper('Stick dead zone', (step) => controls.nudgeDeadzone(step));
    const paint = () => {
      mute.textContent = sound.muted ? 'Sound · Off' : 'Sound · On';
      mute.setAttribute('aria-pressed', String(!sound.muted));
      volume.paint(sound.volume, 0, 1);
      deadzone.paint(controls.leftDeadzone, controls.deadzoneRange.min, controls.deadzoneRange.max);
    };
    paint();
    const unsubscribe = controls.onChange(paint);
    const resume = pause?.();
    this.cleanup = () => {
      unsubscribe();
      resume?.();
    };
    const tools = [
      brassButton('Controller settings', this.deps.bindings, 'controls'),
      fullscreenButton(''),
    ];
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
    this.desk.page('Settings', seal, [mute, volume.row, deadzone.row], tools);
    overlays.open(this);
    mute.focus({ preventScroll: true });
  }

  back(): void {
    this.deps.overlays.close(this);
    this.cleanup?.();
    this.cleanup = null;
  }
}

function stepper(label: string, step: (direction: number) => void) {
  const row = document.createElement('div');
  row.className = 'desk-step';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', label);
  const name = document.createElement('span');
  name.textContent = label;
  const out = document.createElement('output');
  const down = brassButton('−', () => step(-1));
  const up = brassButton('+', () => step(1));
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
