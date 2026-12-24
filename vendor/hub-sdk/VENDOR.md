# Vendored @metaverse/hub-sdk

- repo: https://github.com/crrreatorrr/metaverse-hub
- branch: main
- sha: 3ef8171c
- package: packages/hub-sdk @ 0.17.0
- built with: `node scripts/vendor-sdk.mjs --with-mock-module`
- iife: dist/hub-sdk.iife.js (global HubSDK; classic script, not a CDN import)
- iife sha256: e00f8d989115b9421e9d7ebdd24869c24bd06a110c6425fea3603baf6a0949da
- source src/createHubSdk.ts: 1cb57a4fcc63f0d0a8e18f3af22f94b436411aa4191264430ddce28f49d7c0d0
- source src/earnRules.ts: c0ae1a0a2f6247e43d2a1adb9dcf708207c9cdfbff0b65a4c81eb4c46054286a
- source src/entry/core.ts: 4e1f7db7e64ad395f21da1292ed83c5aaaf6e00b790ee6b5dbda71dff2f2d3e0
- source src/entry/feedback.ts: 583017abb73c657612457bed30032456d56889117feb0b88ef0fcdcac6d163b0
- source src/entry/inventory.ts: 799d7011d3f7f9f90a43c3eef5235ec05c75190372fa141d023d0665d0602cbb
- source src/entry/mock-realtime.ts: 0ed39597664e464980eafbd8aeeeda4014734a01018417219a9a7c8a9e478b12
- source src/entry/mock.ts: 0b59286623d680eb70dcdd287e8735d8c3fa829ecbb020cdc0e4b48ca1f07ed1
- source src/entry/pb-shop.ts: e385a2de897bb5551104728df0bd78680f854b3e0af8fd872f9d99608a2f8f5d
- source src/entry/progress.ts: 3946f840675d32ef7fa570338b4871f066a46adf0544ac89808aa8e75eb24dfb
- source src/entry/realtime.ts: 742a6b0d9cc7fe3e925b969f9a7bba11cf5b5e97b6f95e1376a48230b3b1ce78
- source src/entry/social.ts: 3ecf4cbe7a853c20d943515f906b61d9e1393a98100a3727a8c3787c1c4f5aef
- source src/entry/touch.ts: 8ddef6d7062ba4897722f799a8ce6f29f37af17f7f1ce68d9e6493a8cbf8c6f7
- source src/env.ts: 4b40a6bfc9e432e345fd069c700c64cb536abff1256d37d601c6dc2f5ca2b8d1
- source src/errors.ts: e6c4c7258c5d11dcf0313326cc4164e5f8de72020d8d7ed92a965c3649601c45
- source src/events.ts: 3a4c23fe8aee7e9137de4cef54de9342af7da915c8c51214bacb8b9cfcd1bb09
- source src/features.ts: 1329258653a6e8320a70ad9319433ab027835fd99dd50f5d7f27f2f953164ca2
- source src/feedback.ts: e83f14f60f549f281e62364a077fee654f90c84f67d5217adffe27f2d4b589a5
- source src/index.ts: 3a409298ff8fa53183d3ba2582da3bf585690f964a4cca5bcbbe8425f995597c
- source src/inventory.ts: ebb3faca24c2aa3c42938901d46be689bc0a31c038203e0483b39a42ab6c247d
- source src/live.ts: 8efcf8ab5943833b1d3a02eae37b8c6ebf619d6ad2db11d3c15aab6bbaaa5213
- source src/liveFeatures.ts: 19b822a01cb3a5ecdecff195e9901b69134b81402dcb2047d8a8e0583ab9b8aa
- source src/mock/core.ts: 980f6e70b154a5df1284ed52ad0c2fc28216e5a64dddcd13a408f0c646aced8a
- source src/mock/hub.ts: 174c7f1a552eea5232709156e681e25d7848ea75906366e9f7bbcd05237bc90c
- source src/mock/identity.ts: 02ddb6098520683d092d89fa3dc274699e4618bd7045b42e50895fcf13251554
- source src/mock/items.gen.ts: 62ccb35014abc05c3fff90b3517a8a050cce33606ca536ab0157b1e3b5e51de8
- source src/mock/items.ts: 504113b8e4b51355e6377c43b044a40e71dc5222597db9c078fbf68922ba55e2
- source src/mock/refuse.ts: 7ae0696c69483072fe17bebde1f980e062ea7c63ca93baa201c879fa6732d77a
- source src/mock/social.ts: 1fc68a3dafbe7b6a44ddf3859fe51c3aca41a64bf7eb7221781fbe77ef373c16
- source src/mock/types.ts: 8486b8924f17ce1a4ee221353535463a7437a8a2ce82ebfae164e507363f8ed1
- source src/nakama.ts: 2d30da33e97ec945e2dd507862e31b4a313381b1dc0a54f63da0175b0c282d57
- source src/pageShot.ts: 4ab24429ab5bba0c4c4c98c70ee6873d1430ff8ba176202eb8492c23ffe245cf
- source src/pbShop.ts: 3bbeff5bcf3b6e2c724409eadce9907432e1e52b02988938ff5e6f2ebdfe0faf
- source src/progress.ts: 78f96759bb996be589cec4ca7872816d5395c208de5f915237efc36ea24735b7
- source src/progressImport.ts: 244474d5a63e8f141869fae2e677fe7e02f2dfce17acef96aeed090f0dc0a5f6
- source src/realtime/chatRules.ts: 26913facb5c4c28c0a3529a4ecb6a3a50fadfe067736c74fb571184a9aa81b0e
- source src/realtime/client.ts: e21ac24d1ca70eccc1152ea82286d39f0e03497080e4be88a798c3cd658a45d2
- source src/realtime/friends.ts: 961e61bbcc8c01ecbfa32416010a8d20d3f1dd6651db137bfd167926ea4d98ec
- source src/realtime/mock.ts: 135401c1dc596707da5907f4ff9b2cf3520658001f6335353a674b6aa98627ef
- source src/realtime/protocol.ts: 9f25c52103c82110eb518043395fed92a71f5c713f70c6e7369072ce988ea14e
- source src/realtime/types.ts: 6f046e3f278bdf9eb5c489b75eae75c4651af965dbc2ba2bbc57861e8f061aef
- source src/registry.gen.ts: 337ea79226671207f414f017296d352548e857f6ef4cac5c1578387694bb9c58
- source src/save.ts: a42acd5274896cc6e4eb4a6324e61f8f1b82befd2fa6f0ba93345dc7d7c5db20
- source src/sessionState.ts: 348ae5017e8e6e5d2b63d8a6efa9846ee31ec76e6978f7cb629c9637e14e4be9
- source src/social.ts: 663aa502201941c515b81e8312c3a23c3ffca3bfb8853731b3938484acd607d6
- source src/storage.ts: 8fdabe80ed5857386073b653e15644825f7729a1dae9b4a26a8a2dfcdcff86aa
- source src/third_party/modern-screenshot.d.ts: 22372ef230b98655ee2597c8c741d75e397405f22dbb5c2f45521e6fe9950056
- source src/third_party/modern-screenshot.js: c1d44ba7cf8a296754c7013a12c79266235550b0564d17487a76e006f8472721
- source src/ticket.ts: 4bad5152d63d7848b574c76a8ed6229a22878be2f5af4ace668ecfe8f8526477
- source src/touch/buttons.ts: cfc3d214157464d2eddaa4ee1382c49d335d71f8643ab23aba952b4746bf2ccb
- source src/touch/device.ts: 4692bd1b3459f144ce063d71314b5a5a90d1074bb64941f04f8c33933346912f
- source src/touch/dom.ts: 528b83a24d071ed17ee617677df7ab0869afb1bf778ff7484763d48c53fe0df6
- source src/touch/fullscreen.ts: 99ac415573c8da2fb0cf8f1f083ca867088838902b0b5354eecda69507055cf7
- source src/touch/graphicsHint.ts: e6fc41bcb89cfef293483d2971cb5dda50d8292330019442d53fa3d2bc975432
- source src/touch/keepAwake.ts: 1d7ee88903d6426e6976efc270044a1a4a6855b040fbaa3c1f9d705c209276ed
- source src/touch/pointers.ts: 1dd47783ff341d9040807883eea7462d1d8bc1f9e190d07783d73ce22d47ab54
- source src/touch/rotate.ts: e654176201465ae029166540af5e9d04d08812ae2519d0fd1ac001755cc5f55d
- source src/touch/safeArea.ts: 8c3b60a65ca8a39aaf49573cc8cc83a4670d14203b300a661756a1095842d02b
- source src/types.ts: 26d168174c0d5946629739136155ad88df74fbd3c70f838c8dba491211e81aef
- source src/visit.ts: 0a0f847a7fd14723ba12b6e7404dbada245ebaaabaf9e5407c78d3c7fe340f21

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

0.17.0 (hub main 3ef8171c, metaverse-hub #275) brings one hub account and the shared items:
- `src/hub/account.ts` signs in from the game (`beginHubVisit`, `signIn`) and says when a session has
  ended (`sessionState`, `onSessionState`, `SESSION_ENDED_TEXT`).
- `src/hub/items.ts` and `src/ui/hubItems.ts` show `getInventory` with the words of `ITEM_TEXT`, and
  `src/hub/gavel.ts` uses `announceEarned`.
- `rewardWaits` tells `src/game/onlineExchange.ts` which refused exchanges are not decided yet.
- The built-in mock refuses this game's Tickets and shop, as the hub does
  (`tests/shop-prices.test.ts`).
- Vendored with `--with-mock-module`: `tests/hub-account-sdk.test.ts` and `tests/hub-items.test.ts`
  run on `createMockHub`. No build contains it.

`tests/sdk-hash.test.ts` pins 0.17.0.

Re-sync this tree to hub main whenever packages/hub-sdk changes.
