// @metaverse/hub-sdk/touch: optional helpers for games played with fingers. Not in the root entry,
// and it imports nothing from the rest of the SDK. Importing it does nothing.
export { trackPointers } from '../touch/pointers';
export { holdButton, secondFingerTap } from '../touch/buttons';
export { isTouchFirst, onInputKind } from '../touch/device';
export { onSafeAreaChange, safeAreaInsets } from '../touch/safeArea';
export { rotatePrompt } from '../touch/rotate';
export { fullscreen } from '../touch/fullscreen';
export { keepAwake } from '../touch/keepAwake';
export { graphicsHint } from '../touch/graphicsHint';
