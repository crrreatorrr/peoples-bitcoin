export interface KeyValue {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}
export declare const DEVICE_ID_KEY = "hub:deviceId";
export declare function memoryKeyValue(): KeyValue;
/** True for the in-memory stand-in: what it holds is gone when the page navigates (0.17.0). */
export declare function isPageOnly(store: KeyValue): boolean;
export declare function browserKeyValue(kind: 'local' | 'session'): KeyValue;
/**
 * This browser's device id. With storage blocked or full it still returns the same id for the
 * whole page load (0.12.0); it used to mint a new one on every call.
 */
export declare function getOrCreateDeviceId(storage?: KeyValue): string;
export declare function readNumber(storage: KeyValue, key: string): number;
export declare function writeNumber(storage: KeyValue, key: string, value: number): void;
