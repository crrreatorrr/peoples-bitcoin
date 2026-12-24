import { UI_SOUNDS } from '../audio/config';
import { uiSound } from '../audio/uiSound';
import { PARODY_NOTICE } from '../config/branding';
import type { Graphics } from '../render/quality';
import { graphicsButton } from './graphics';
import { type AccountButton, HUB_ITEMS_LABEL, standardButtons } from './menuOptions';
import { buildTestWorldPanel } from './testworld';
/** What the Settings tab needs to show and change the sound. */
export interface SoundControls {
  readonly volume: number;
  readonly muted: boolean;
  /** One press of the volume buttons, 0..1. */
  readonly step: number;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  onChange(listener: () => void): void;
  /**
   * Plays a sample so a change can be heard. With a channel (audio overhaul): `ui.volume_tick`
   * on that bus.
   */
  preview(channel?: SoundChannel): void;
  /** Per-channel level, 0..1 (`master` is `volume`). Optional until the audio overhaul lands. */
  level?(channel: SoundChannel): number;
  setLevel?(channel: SoundChannel, level: number): void;
}

/** The user-adjustable sound channels (docs/audio/SOUND_ARCHITECTURE.md §2.13). */
export type SoundChannel = 'master' | 'music' | 'ambience' | 'sfx' | 'voice';

/** Labels for the channel rows, in the order the menus show them. */
export const CHANNEL_LABELS: Record<SoundChannel, string> = {
  master: 'Master',
  music: 'Music',
  sfx: 'Effects',
  voice: 'Voices',
  ambience: 'Ambience',
};

/** The channels these controls can set: all of them, or only master before the audio overhaul. */
export function soundChannels(sound: SoundControls): SoundChannel[] {
  return sound.level && sound.setLevel
    ? ['master', 'music', 'sfx', 'voice', 'ambience']
    : ['master'];
}

/** A channel's level, 0..1 (`master` is `volume`). */
export function channelLevel(sound: SoundControls, channel: SoundChannel): number {
  if (channel === 'master') return sound.volume;
  return sound.level?.(channel) ?? sound.volume;
}

/**
 * One press of a channel's − or + (`direction` −1 or 1): steps the level, unmutes, and previews
 * the channel (`ui.volume_tick` on its bus). Returns false at the end of the range.
 */
export function nudgeChannel(
  sound: SoundControls,
  channel: SoundChannel,
  direction: number,
): boolean {
  const before = channelLevel(sound, channel);
  const level = Math.round(Math.min(1, Math.max(0, before + direction * sound.step)) * 100) / 100;
  if (level === before) return false;
  if (channel === 'master') sound.setVolume(level);
  else sound.setLevel?.(channel, level);
  if (sound.muted) sound.setMuted(false);
  sound.preview(channel);
  return true;
}

/** Flips mute with a toggle sound (played before muting, so it can still be heard). */
export function toggleMute(sound: SoundControls): void {
  const muting = !sound.muted;
  if (muting) uiSound('ui.toggle_off');
  sound.setMuted(muting);
  if (!muting) uiSound('ui.toggle_on');
}

/** The one-time hint for a controller player whose sound has not started (§2.13). */
export const SOUND_HINT_TEXT = 'Click or press any key to turn on sound';
/** How long into the game the hint waits for the sound to start. */
export const SOUND_HINT_DELAY_MS = UI_SOUNDS.soundHintDelayMs;

export interface SoundHintDeps {
  /** The audio context's state (`audio.debug().context`): 'running', 'suspended', 'none'... */
  contextState(): string;
  /** A gamepad is connected. */
  padConnected(): boolean;
  /** Shows the hint (a HUD banner or toast). */
  show(text: string): void;
  setTimer?(fn: () => void, ms: number): unknown;
}

/**
 * Browsers start sound only after a click or key press, and a gamepad press does not count. Call
 * once when the game starts: if after `SOUND_HINT_DELAY_MS` the sound is still not running and a
 * pad is connected, shows `SOUND_HINT_TEXT` once. Never throws.
 */
export function scheduleSoundHint(deps: SoundHintDeps, delayMs = SOUND_HINT_DELAY_MS): void {
  const check = () => {
    try {
      if (deps.contextState() !== 'running' && deps.padConnected()) deps.show(SOUND_HINT_TEXT);
    } catch {
      // A hint is best effort.
    }
  };
  try {
    (deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms)))(check, delayMs);
  } catch {
    // No timers: no hint.
  }
}

/**
 * Sound buttons (no slider, so a controller can use it): Sound on/off, then one compact
 * `− Music 60% +` row per channel.
 */
function buildSoundRow(sound: SoundControls): HTMLElement {
  const box = document.createElement('div');
  box.className = 'settings-sound-box';
  // Inline layout keeps this self-contained (styles.css styles `.settings-sound` rows only).
  Object.assign(box.style, { display: 'flex', flexDirection: 'column', gap: '4px' });
  const row = document.createElement('div');
  row.className = 'settings-sound';
  const mute = document.createElement('button');
  mute.className = 'stone-btn';
  mute.addEventListener('click', () => {
    toggleMute(sound);
    paint();
  });
  row.append(mute);
  box.append(row);

  const levels = soundChannels(sound).map((channel) => {
    const label = CHANNEL_LABELS[channel];
    const line = document.createElement('div');
    line.className = 'settings-sound settings-level';
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', `${label} volume`);
    const down = document.createElement('button');
    down.className = 'stone-btn';
    down.textContent = '−';
    down.title = `${label} quieter`;
    down.setAttribute('aria-label', `${label} quieter`);
    const value = document.createElement('span');
    value.className = 'settings-level-value';
    Object.assign(value.style, { flex: '1', textAlign: 'center', alignSelf: 'center' });
    const up = document.createElement('button');
    up.className = 'stone-btn';
    up.textContent = '+';
    up.title = `${label} louder`;
    up.setAttribute('aria-label', `${label} louder`);
    down.style.flex = '0 0 2.4em';
    up.style.flex = '0 0 2.4em';
    const press = (direction: number) => () => {
      if (!nudgeChannel(sound, channel, direction)) uiSound('ui.error_soft');
      paint();
    };
    down.addEventListener('click', press(-1));
    up.addEventListener('click', press(1));
    line.append(down, value, up);
    box.append(line);
    return { channel, label, value, down, up };
  });

  const paint = () => {
    mute.textContent = sound.muted ? 'Sound: off' : `Sound: ${Math.round(sound.volume * 100)}%`;
    mute.title = sound.muted ? 'Turn sound on' : 'Turn sound off';
    mute.setAttribute('aria-pressed', String(!sound.muted));
    for (const l of levels) {
      const level = channelLevel(sound, l.channel);
      l.value.textContent = `${l.label} ${Math.round(level * 100)}%`;
      l.down.disabled = level <= 0;
      l.up.disabled = level >= 1;
    }
  };
  sound.onChange(paint);
  paint();
  return box;
}

/** Main menu and Controller settings, which the Settings tab offers next to Exit to Hub. */
export interface SettingsMenu {
  openDesk(): void;
  mainMenu(): void;
  controls(): void;
  account?: AccountButton;
  /** The Hub items window, where the SDK has shared items. */
  hubItems?(): void;
  /** The graphics setting, shared with the exchange settings desk. */
  graphics?: Graphics;
  /** Brings back an older save that got further; undefined when there is none. */
  restoreSave?(): void;
}

/**
 * Settings tab: manual save, the standard menu options (Exit to Hub, Main menu, Controller
 * settings, Full screen), feedback, graphics, sound, reset progress and a test world with AI players. The
 * controls list moved to Controller settings, which can also remap them.
 */
export function buildSettingsPanel(
  onSave: () => void,
  onReset: () => void,
  onExit: () => void,
  online = false,
  onFeedback?: () => void,
  sound?: SoundControls,
  menu?: SettingsMenu,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'settings';

  const save = document.createElement('button');
  save.className = 'stone-btn';
  save.textContent = 'Save now';
  save.addEventListener('click', () => {
    uiSound('ui.save');
    onSave();
  });

  const reset = document.createElement('button');
  reset.className = 'stone-btn danger';
  reset.textContent = 'Reset progress';
  // It asks with the browser's confirm(), which a controller can't answer: the pad skips it.
  reset.dataset.padSkip = '';
  reset.addEventListener('click', () => {
    if (confirm('Start a new term? All progress in this browser will be lost.')) onReset();
  });

  const standard = menu
    ? standardButtons(
        'settings',
        {
          mainMenu: menu.mainMenu,
          hub: onExit,
          controls: menu.controls,
          account: menu.account,
        },
        'stone-btn',
      )
    : [exitButton(onExit)];

  const feedback = document.createElement('button');
  feedback.className = 'stone-btn';
  feedback.textContent = 'Send feedback';
  feedback.addEventListener('click', () => {
    uiSound('ui.click');
    onFeedback?.();
  });

  const notice = document.createElement('p');
  notice.className = 'parody-notice';
  notice.textContent = PARODY_NOTICE;

  if (menu) {
    const desk = document.createElement('button');
    desk.className = 'stone-btn';
    desk.textContent = 'Exchange settings';
    desk.addEventListener('click', menu.openDesk);
    el.append(desk);
  }
  el.append(save, ...standard);
  if (menu?.hubItems) {
    const items = document.createElement('button');
    items.className = 'stone-btn';
    items.textContent = HUB_ITEMS_LABEL;
    items.addEventListener('click', menu.hubItems);
    el.append(items);
  }
  if (onFeedback) el.append(feedback);
  if (menu?.graphics) el.append(graphicsButton(menu.graphics, 'stone-btn'));
  if (sound) el.append(buildSoundRow(sound));
  const restoreSave = menu?.restoreSave;
  if (restoreSave) {
    const restore = document.createElement('button');
    restore.className = 'stone-btn';
    restore.textContent = 'Restore older save';
    restore.dataset.padSkip = ''; // confirm(), as for reset
    restore.addEventListener('click', () => {
      if (confirm('Load the older save? This game is kept in its place as the backup.'))
        restoreSave();
    });
    el.append(restore);
  }
  el.append(reset, buildTestWorldPanel(online), notice);
  return el;
}

function exitButton(onExit: () => void): HTMLButtonElement {
  const exit = document.createElement('button');
  exit.className = 'stone-btn';
  exit.textContent = 'Exit to Hub';
  exit.addEventListener('click', onExit);
  return exit;
}
