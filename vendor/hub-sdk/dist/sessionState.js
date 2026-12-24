/**
 * The words every game shows when the session ends: `savesContinue ? 'saved' : atLoad ? 'loaded' : 'device'`.
 * They name no reward: not every game pays Tickets or Relics.
 */
export const SESSION_ENDED_TEXT = Object.freeze({
    saved: 'Your hub session has ended. Your progress is saved. Sign in again to keep earning rewards.',
    device: 'Your hub session has ended. Your progress is kept on this device until you sign in. Sign in again to keep earning rewards.',
    loaded: "You are signed out of the hub. Sign in to continue with your account's progress. What you do before that stays on this device.",
});
