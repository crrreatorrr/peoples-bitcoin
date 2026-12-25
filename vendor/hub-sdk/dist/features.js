/** The features this SDK has code for. */
export const HUB_FEATURES = ['identity.v1', 'import.v1', 'items.v1', 'rewards.v1', 'friends.v1', 'party.v1', 'ghosts.v1'];
/** Reads the `features` field of `profile.get`. Absent or malformed reads as an older server: none. */
export function readFeatures(value) {
    if (!Array.isArray(value))
        return [];
    return value.filter((name) => typeof name === 'string' && /^[a-z0-9_.-]{1,40}$/.test(name));
}
