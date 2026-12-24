import type { MockHub, MockHubOptions } from './types';
/** The mock's hub address. Games are on `play.hub.test`, as they are on `play.<domain>` live. */
export declare const MOCK_HUB_URL = "https://hub.test/";
export declare function createMockHub(options?: MockHubOptions): MockHub;
