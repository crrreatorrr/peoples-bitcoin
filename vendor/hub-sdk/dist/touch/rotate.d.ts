export interface RotatePromptOptions {
    want: 'landscape' | 'portrait';
    /** The game's words and language. */
    text: string;
    /** Draw your own message instead of the plain full-screen one. */
    render?: (show: boolean) => void;
    /** The place to pause. Called when `blocked` changes, and at once if it starts out true. */
    onChange?: (blocked: boolean) => void;
    /** Also prompt on devices that aren't touch-first, such as a tall desktop window. Default false. */
    always?: boolean;
}
/**
 * Asks the player to turn the device while it is held the wrong way. `dispose` removes the message
 * without calling onChange.
 */
export declare function rotatePrompt(opts: RotatePromptOptions): {
    readonly blocked: boolean;
    dispose(): void;
};
