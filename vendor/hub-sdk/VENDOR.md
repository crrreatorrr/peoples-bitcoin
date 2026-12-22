# Vendored @metaverse/hub-sdk

- repo: https://github.com/crrreatorrr/metaverse-hub
- branch: main
- sha: b67ac08
- package: packages/hub-sdk @ 0.16.1
- built with: `node scripts/vendor-sdk.mjs`
- iife: dist/hub-sdk.iife.js (global HubSDK; classic script, not a CDN import)
- iife sha256: 20816f2b4334afbe63f46001575270cd7f8ce20c89f5bd84369d98b6343fe9d2
- source src/createHubSdk.ts: 1ef46a916adc7d0f1f3d931096ed38c67e5aa58b29ffcbde07d419c15532d008
- source src/entry/core.ts: 5e2eb6a22940fa7b08d5140b737fc56149c553eaacd2589ce4a1a140e2b69ee9
- source src/entry/feedback.ts: 583017abb73c657612457bed30032456d56889117feb0b88ef0fcdcac6d163b0
- source src/entry/mock.ts: 5fd227082dbd49d8fca1aed953f716668960c65ac42ac3ae0a6ebb170f2c494e
- source src/entry/pb-shop.ts: e385a2de897bb5551104728df0bd78680f854b3e0af8fd872f9d99608a2f8f5d
- source src/entry/progress.ts: c56d8661876320cda53d91809be0c0bcf12a9abc9aa15f137ebe64abfea2b9a9
- source src/entry/realtime.ts: 742a6b0d9cc7fe3e925b969f9a7bba11cf5b5e97b6f95e1376a48230b3b1ce78
- source src/env.ts: cd559713b22b8a5659d5f96b0dfbf7ad1d6c1b5cd30d57d0d3dc6b78e256ea4f
- source src/errors.ts: 8561014ae22d55d7a076d543805ce8cfee921aca8ab4fe0dcb36a8bc4885fd57
- source src/events.ts: a5553a48955390e8bece80e71d8f5d9429c71dbedb5784b9cf21130ff5669a1c
- source src/feedback.ts: 58382fd951381849d244d98a0c4f85dd9e9dbeedaa4fee73c7383bb130403c50
- source src/index.ts: 724cb5fa2edc0ad45a91ac44421e8442c6c7d50a76c6886d120af24fc00a9030
- source src/live.ts: 34df8e07e4ece2d7b565eaaffe0c8ffd04bef541b22037ee18e745f2e60a3813
- source src/nakama.ts: 7acbdf376c1af2dbb211529f1bc5957f61fd3286e29a0fdb82ef5030f46a4e12
- source src/pageShot.ts: 8e562aa07991d5b716d9f83aa2f659dbd43782b5b6e063d411895f52dfc84af9
- source src/pbShop.ts: 3bbeff5bcf3b6e2c724409eadce9907432e1e52b02988938ff5e6f2ebdfe0faf
- source src/progress.ts: d2806b4bdeb2044639ec8a163e791470d6f990a77b0c1387f4e46398f4473b98
- source src/realtime/chatRules.ts: 26913facb5c4c28c0a3529a4ecb6a3a50fadfe067736c74fb571184a9aa81b0e
- source src/realtime/client.ts: 879dca412b6ae848a1d7d07094408e954310cfce04d692afba14f5a83a993b5a
- source src/realtime/friends.ts: d2b309fca509ab6e46def7d4be20e470d7d932f6eacef63287ce7697225f86ef
- source src/realtime/mock.ts: e476f22d8c78c0b1e0dc5cb0e7fc553bfd3534dd22d45920aeb903c8dfa049a7
- source src/realtime/protocol.ts: 9f25c52103c82110eb518043395fed92a71f5c713f70c6e7369072ce988ea14e
- source src/realtime/types.ts: 6f046e3f278bdf9eb5c489b75eae75c4651af965dbc2ba2bbc57861e8f061aef
- source src/save.ts: a42acd5274896cc6e4eb4a6324e61f8f1b82befd2fa6f0ba93345dc7d7c5db20
- source src/storage.ts: b7166f7c52bf726a24fdedfe712b869099bce10056344dd8a28f989f93904003
- source src/third_party/modern-screenshot.d.ts: 22372ef230b98655ee2597c8c741d75e397405f22dbb5c2f45521e6fe9950056
- source src/third_party/modern-screenshot.js: c1d44ba7cf8a296754c7013a12c79266235550b0564d17487a76e006f8472721
- source src/ticket.ts: 128e8025aced3a644f717350c0bac413a28c979c4e38754db3d0093a59ce0a6f
- source src/types.ts: d4fe03ccc789d5066f87ccef23aa2350a2a124f18e7b147ce620dd396dc72095

Layout: `package.json`, `README.md`, `SOURCE.pin.json`, `dist/*.js`, `dist/*.d.ts`, and `dist/hub-sdk.iife.js`. No source maps are included, and `sourceMappingURL` lines are stripped.

Ticket redeem is `authenticateCustom` (`t:` + ticket, create=false) with the Nakama server key as Basic auth, then `profile.get`. Later calls send only the session token.

The previous vendor tracked hub #25 at 947ed4c, which redeemed without the server key. The merged hub server requires it, so every redeem failed and the game ran with no hub session.

0.5.0 added the realtime API (`realtimeFromSdk`, `MatchHandle`), which online play uses through
`src/net/hubTransport.ts` (Contract C9), including the early-message fix for match data that
arrives before the join reply. 0.6.4 (hub main at 2a82e9e, PR #117) added the `marina_anchor` and
`dragon_scale` relic ids and the `coop.stage_clear` and `shooter.wave_clear` events.

0.7.0 added the in-game feedback window (`installFeedback`, `feedbackTransportFromSdk`,
`sdk.feedbackAccess`, `sdk.submitFeedback`), which `src/game/feedback.ts` uses. 0.7.1 added the
optional `tickets` field to `reportEvent`'s result (this game's events pay none).

This copy is package 0.9.0 from hub main at a3d94f9 (metaverse-hub #196). 0.9.0 makes the live
`reportEvent` return `granted_items`, passes Relic ids the SDK does not know through
(`otherRelics` on `init`, `grantedOther` on `reportEvent`) instead of dropping them, adds
`writeSave(data, { keepalive })` and `ProgressStore.flushKeepalive()`, and adds lean sub-path
entries (`dist/entry/*`: `/core`, `/realtime`, `/mock`, `/feedback`, `/progress`, `/pb-shop`).
`src/hub/bridge.ts` merges `otherRelics` into its relic list; this game reports no events from
the client and grants no items, and it still imports only the root entry.

0.8.0 (hub main at b7921f2, metaverse-hub #187) added `createProgressStore` and `hubVisitStarting` and raises the cloud save limit to
16384 bytes. This game uses only `hubVisitStarting` (src/main.ts): its offline save is a world
snapshot kept per owner (src/hub/saveOwner.ts), not a progress store. Run `vendor-sdk.mjs` with the
hub worktree as the current directory: esbuild writes cwd-relative module paths into the IIFE's
comments, so a run from elsewhere gives an IIFE that no longer matches `SOURCE.pin.json`.

0.7.2 (hub main at c6627e5, metaverse-hub #183) makes the feedback screenshot show the whole page: the SDK draws the HTML
(HUD, panels, dialogs, world select) over the canvases with modern-screenshot (MIT,
`dist/third_party/modern-screenshot.js`, loaded on demand; Vite splits it into its own chunk).
The adapter names only the WebGL world view in `canvases`, so the minimap and compass canvases
are drawn with the HTML. The Google Fonts `<link>` in `index.html` carries
`crossorigin="anonymous"` so the screenshot can embed the fonts. Shop, session and realtime calls
stay the same. `tests/sdk-hash.test.ts` pins the version and hashes: update it with each
re-vendor.

0.13.0 (hub main acb0ffb, metaverse-hub #229) is backward compatible; this is a re-sync with no
game code change. The game saves through `src/persist.ts` on the device only, so the SDK's save
compare-and-set does not apply here. Game RPCs refresh the session before the token lapses, and
the outbox is scoped per player and game.

0.16.1 (hub main b67ac08, metaverse-hub #257) is a jump from 0.13.0 with no game code change:
- A redeem without an answer puts `#t=` back in the address, so a reload signs in after all.
  `src/main.ts` reads `hubVisitStarting` before `init`, so whose save is used does not change.
- `exit()` also goes back to the hub when the session ended mid-visit. `src/hub/bridge.ts` already
  did that itself. `onBeforeExit` is not needed: there is no progress store.
- The realtime client pings after 10 s of silence and reconnects a dead socket. `HubTransport`
  already handles the rejoin.
- 0.14.0 removed Sproto Shooter's id and event, which this game never named.
- The mock refuses invented earn reasons, so `tests/shop-prices.test.ts` earns with `pb_quest`.

`tests/sdk-hash.test.ts` pins 0.16.1.

Re-sync this tree to hub main whenever packages/hub-sdk changes.
