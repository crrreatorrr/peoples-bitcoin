/**
 * Controller, keyboard and touch tunables. Client-only, like the walk glide in
 * render/stepping.ts: they live here and not in config/balance.ts because src/config feeds the sim
 * version hash, and a change there would need a world server rebuild for online play (DECISIONS.md
 * "Controller and keyboard (2026-11-09)").
 */
export const PAD = {
  /** Radial deadzone of the left stick (walking); motion is rescaled to start from 0 past it. */
  leftDeadzone: 0.2,
  /** Radial deadzone of the right stick (camera). */
  rightDeadzone: 0.15,
  /** LT / RT count as pressed past this value. */
  triggerThreshold: 0.5,
  /** Triggers zoom only past this value, so a resting finger doesn't drift the camera. */
  triggerDeadzone: 0.05,
  /** The left stick moves menu focus once pushed this far on its dominant axis. */
  menuStickThreshold: 0.5,
  /** Held direction in menus: first repeat after this long, then every `menuRepeatMs`. */
  menuFirstRepeatMs: 350,
  menuRepeatMs: 120,
  /** Stick walking aims this many tiles ahead of the player, re-aimed every tick. */
  walkLookaheadTiles: 2,
  /** Soft targeting considers entities within this many tiles. */
  targetRangeTiles: 10,
  /**
   * How much soft targeting prefers what is ahead (the camera's view, or the walk direction):
   * a target straight behind counts as (1 + weight) times as far away.
   */
  targetFacingWeight: 1,
  /** Full trigger pull zooms like this many mouse-wheel units per second. */
  zoomWheelPerSec: 900,
} as const;

export const KEYS = {
  /** A Shift press and release with nothing else in between, within this long, toggles run. */
  shiftTapMaxMs: 400,
} as const;

/** The in-game feedback window (hub SDK `installFeedback`, src/game/feedback.ts). */
export const FEEDBACK = {
  /** Longest gap between the two N presses that open the window. */
  doubleTapMs: 400,
  /** Crash-guard errors kept for a note, newest last. */
  recentErrors: 10,
} as const;

/**
 * Controller settings (src/ui/controlsScreen.ts): saved under `storageKey` in localStorage. The
 * left-stick dead zone moves in `deadzoneStep`s between `deadzoneMin` and `deadzoneMax`; its
 * default is `PAD.leftDeadzone`.
 */
export const CONTROLS = {
  storageKey: 'peoples-bitcoin.controls',
  deadzoneMin: 0.05,
  deadzoneMax: 0.5,
  deadzoneStep: 0.05,
} as const;

/**
 * Touch gestures (src/input/touch.ts). Client-only, so they stay out of config/balance.ts for the
 * reason given at the top of this file.
 */
export const TOUCH = {
  /** A finger may wobble this far (CSS px) and still be a tap or a long press; past it, a drag. */
  slopPx: 10,
  /** A finger held still this long opens the menu: just under Android's own long press (500 ms). */
  longPressMs: 450,
  /**
   * A long-press timer this late means the page was busy: it waits one more turn, so a release
   * that is already queued still counts as a tap.
   */
  lateTimerMs: 60,
  /** Long-press info text stays up this long after the finger lifts, to be read without the hand. */
  tipLingerMs: 2500,
  /** Gap between the finger and the info text above it. */
  tipGapPx: 28,
  /** A window waits this long after a finger lifts for the click the browser then makes. */
  clickWaitMs: 300,
} as const;

/** Block and Report (src/input/fresh.ts, src/game/blockReport.ts). Client-only, as above. */
export const ASK = {
  /**
   * Nobody means a button they press sooner than this after it came under the finger: it is the
   * second half of a double tap. The plaza has the same rule.
   */
  freshMs: 400,
  /** A world that has not answered a block by then: the player hears that it may not count. */
  answerMs: 8000,
} as const;

/** The connection to a world (src/game/onlineDriver.ts). Client-only, as above. */
export const CONNECTION = {
  /** A shorter break is not worth a word. What the player does meanwhile goes out after it. */
  blipMs: 1000,
  /**
   * A world speaks every 600 ms. After this much silence the way to it is broken, also when the
   * socket still counts as open: the SDK needs about 20 s to notice.
   */
  silentMs: 3000,
  /** The world has a chat line for sure once it was heard for this long after the line went out. */
  heardMs: 1000,
  /** One frame counts for no more than this: a page that stood still has not listened. */
  frameMs: 250,
} as const;

/** One friends list with the hub (src/hub/friends.ts). Client-only, as above. */
export const FRIENDS = {
  /** People in one call. The hub refuses more. */
  perCall: 10,
  /** Requests to old names, once per account. The hub counts them; this is for the words. */
  inAll: 50,
  /** The requests that wait are read at most this often: with their window closed, and open. */
  readEveryMs: 30_000,
  readOpenMs: 6_000,
  /** A hub that did not say whether it has the list is asked again after this long. */
  lookAgainMs: 60_000,
  /** Add friend says that it is under way when the hub takes longer than this. */
  slowMs: 3_000,
} as const;
