/**
 * Client entry point. Wires the pure sim (src/sim) to the renderer, input and
 * UI. The tick loop runs here: input becomes intents, intents feed runTick, and
 * rendering reads the resulting state every frame.
 */
import * as THREE from 'three';
import {
  CAMERA,
  GODMODE,
  INVENTORY_SIZE,
  START_ZONE_ID,
  TERMINAL_SHOP_ID,
  TICK_MS,
  UI,
} from './config/balance';
import { beginHubVisit, hubVisitStarting } from '@metaverse/hub-sdk';
import { sessionEndedText } from './hub/account';
import { HUB_GAME_ID, HubBridge, hubUrl } from './hub/bridge';
import { HubFriends } from './hub/friends';
import { accountOf, HubSocial } from './hub/social';
import { GavelNews } from './hub/gavel';
import { PartyTrips } from './hub/party';
import { OpenExchangeStore } from './hub/openExchange';
import { resolveSaveOwner, SAVE_OWNER_WAIT_MS, type SaveOwner } from './hub/saveOwner';
import { claimWriter, TAKEOVER_RELOAD_MS, takeOverWriter } from './hub/singleWriter';
import { OfflineShop, PRACTICE_NOTICE } from './game/offlineShop';
import { OnlineExchange } from './game/onlineExchange';
import { GAME_TITLE, PARODY_NOTICE, PRESIDENT_NAME } from './config/branding';
import { buttonLabel, physicalFor } from './input/bindings';
import { isEditable, routeKey } from './input/hotkeys';
import { PAD } from './input/config';
import { Controls, controlsStore } from './input/controls';
import { GamepadInput, type InputDevice } from './input/gamepad';
import { BTN } from './input/padlogic';
import { Keyboard } from './input/keyboard';
import { PadWorld } from './input/padworld';
import { attachMouse, type MouseHandlers } from './input/mouse';
import { PanelTouch } from './input/panelTouch';
import { attachTouch, releaseTouches, swallowNextClick } from './input/touch';
import { isTouch, onTouchMode, watchTouchMode } from './input/touchMode';
import {
  backupWorthRestoring,
  clearSavedGame,
  type LoadResult,
  loadSavedGame,
  restoreBackup,
  saveGame,
  SaveWatch,
} from './persist';
import { dressFor, PLAYER_MODEL } from './render/actors';
import { THROW_RELEASE_MS } from './render/animate';
import { OrbitCamera } from './render/camera';
import { ChatHeads } from './render/chatheads';
import { PALETTES } from './render/effects';
import { dressKeyOf } from './render/entities';
import { AssetLoader } from './render/loader';
import { loadZoneModels, zoneModelIds } from './render/zoneAssets';
import { watchContextLoss } from './render/contextLoss';
import { eventsToShow } from './game/backlog';
import { createLowResRenderer, type Fit, fitToContainer, ViewShift } from './render/lowres';
import type { PickResult } from './render/picking';
import {
  FramePacer,
  frameSeconds,
  Graphics,
  hubLevel,
  readDevice,
  renderScale,
  viewFov,
} from './render/quality';
import { ZoneView } from './render/zoneview';
import { buildProblem, builtOption } from './sim/bunker';
import { combatLevel } from './sim/combat';
import { loadContent, type Content } from './sim/content';
import { buildGrids } from './sim/grid';
import { currentHint } from './sim/quests';
import { hasKept, KEPT_NOTICE } from './sim/save';
import {
  createGameState,
  findEntity,
  PLAYER_ID,
  type GameState,
  type Intent,
  type SimContext,
  type SimEvent,
  type Tile,
} from './sim/state';
import { buyPrice } from './sim/terminal';
import { entityActions } from './sim/tick';
import { browserEngineContext, createAudioSystem } from './audio/system';
import { buildTriggerContext, hitDelays } from './audio/triggers';
import { createFrameLoop, crashGuard, pacedStep } from './game/crash';
import { createFeedback } from './game/feedback';
import { newQuestSteps } from './game/feedbackContext';
import { BlockReport } from './game/blockReport';
import { AddFriend, RequestNews } from './game/friends';
import { FightWatch } from './game/fight';
import { LocalDriver, type GameDriver } from './game/driver';
import { LowHpWatch } from './game/hudFeedback';
import { PauseClock } from './game/pause';
import { applyGodmode, browserStorage, godmodeEnabled } from './game/godmode';
import { accountFor, chooseOnline, type OnlineSession } from './game/online';
import type { ChatOut, SocialOut } from './net/protocol';
import type { RemoteActor } from './net/replica';
import { FriendsPanel } from './ui/friends';
import { HeardSpeech } from './ui/heardSpeech';
import { Nameplates } from './ui/nameplates';
import { QuickChatMenu } from './ui/quickchat';
import { TradeWindow } from './ui/trade';
import { levelForXp } from './sim/xp';
import { BankWindow } from './ui/bank';
import { BlockQuestion, ReportWindow } from './ui/blockReport';
import { BringFriends, FriendRequests, FriendsRows } from './ui/bringFriends';
import { ExchangeWindow } from './ui/exchange';
import { BuildWindow } from './ui/build';
import { Chat } from './ui/chat';
import { pmCommandFor } from './ui/pmCommand';
import { ClickCross } from './ui/clickcross';
import { ContextMenu, type MenuOption } from './ui/contextmenu';
import { DialogueBox, type DialogueLine } from './ui/dialogue';
import { levelTag } from './ui/format';
import { Hitsplats } from './ui/hitsplats';
import { Hud } from './ui/hud';
import { InventoryPanel, type InventoryMode } from './ui/inventory';
import { Minimap } from './ui/minimap';
import { OverheadPool, OverheadText } from './ui/overhead';
import { showCrashPanel } from './ui/crashpanel';
import { ExchangeSettings } from './ui/exchangeDesk';
import { hubItemsOpener } from './ui/hubItems';
import { buildSettingsPanel, scheduleSoundHint } from './ui/settings';
import { CoverWatch } from './ui/cover';
import { PhoneScreen, worldCentre, type PhoneLayout } from './ui/phoneLayout';
import { ControlsScreen } from './ui/controlsScreen';
import { escapeLeavesFullscreen } from './ui/fullscreen';
import {
  type AccountButton,
  requestMainMenu,
  sessionStore,
  type StandardActions,
  standardButtons,
  takeMainMenuRequest,
} from './ui/menuOptions';
import { OverlayStack } from './ui/overlay';
import { PartyCard } from './ui/partyCard';
import { PauseMenu } from './ui/pausemenu';
import { choiceFromUrl } from './ui/testworld';
import { SidePanel } from './ui/sidepanel';
import { SkillGuide } from './ui/skillguide';
import { SkillsPanel } from './ui/skills';
import { QuestJournal, QuestList } from './ui/quests';
import { CombatTab, EquipmentTab, SummoningTab } from './ui/tabs';
import { TerminalWindow } from './ui/terminal';
import { Tooltip, type TargetKind } from './ui/tooltips';
import { showTouchHint } from './ui/touchHint';
import { words } from './ui/touchWords';
import { UseSelection } from './ui/useSelection';
import './styles.css';
import './ui/exchangeMenu.css';
import './ui/hubItems.css';
import './ui/blockReport.css';
import './ui/bringFriends.css';
import './ui/party.css';
import './ui/phone.css';

interface EntityInfo {
  id: string;
  name: string;
  examine: string;
  actions: string[];
  kind: TargetKind;
  /** Combat level, for monsters. */
  level?: number;
}

function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
}

async function boot(): Promise<void> {
  // First of all: after a sign-in this puts the query and fragment back that the player left.
  const visit = beginHubVisit(HUB_GAME_ID, { hubUrl: hubUrl() }).kind;
  document.title = GAME_TITLE;
  const content = loadContent();
  const ctx: SimContext = { content, grids: buildGrids(content) };
  // Start fetching the starting zone's models now, while the hub signs in and the player picks a
  // world, so they are usually ready by the time the game starts. The rest load after the first
  // frame (see the end of boot).
  const assets = AssetLoader.create();
  assets.ensure(zoneModelIds(content, START_ZONE_ID)).catch(() => {
    // Reported where boot awaits the zone's models.
  });

  /** Added to the browser clock; only the dev QA hook moves it. */
  let clockOffset = 0;
  let frozen = false;
  const clockNow = () => performance.now() + clockOffset;

  // The feedback window (N twice) goes in before every other key listener: its capture listener
  // then sees N first, so the game never does and a lone N does not start a chat message.
  const bridge = new HubBridge();
  // Read before init redeems the ticket: a hub visit's offline game must never use the device save.
  const visitStarting = hubVisitStarting(HUB_GAME_ID);
  // Except while a binding waits for its key: then N must reach that screen, which explains it.
  let pad: GamepadInput | null = null;
  const feedback = createFeedback(bridge.sdk, () => !pad?.capturing);
  const crumb = feedback.handle.breadcrumb;

  // Controller (and keyboard menu keys) next, so world select can be driven before the game starts.
  // Its buttons and the keyboard's follow the player's bindings (Controller settings).
  const controls = new Controls(controlsStore());
  pad = new GamepadInput(controls);
  pad.start();
  // Fingers: which wording and info text the player gets, and the long press on every panel.
  watchTouchMode();
  const panelTouch = new PanelTouch();

  // Full-screen menus (the game menu, Controller settings): Esc and B go back through these.
  const overlays = new OverlayStack();
  let controlsScreen: ControlsScreen | null = null;
  const openControls = () => {
    controlsScreen ??= new ControlsScreen({ controls, pad, overlays });
    controlsScreen.open();
  };

  // Sound (src/audio/system.ts): browsers keep it silent until the first click or key; that
  // gesture also loads the audio runtime and the sound files. Until then, synth cues play.
  const audio = createAudioSystem({
    storage: browserStorage(),
    makeContext: browserEngineContext,
    doc: document,
    // `?audiolog=1`: music transitions in `window.__audioLog` (production builds too).
    log: new URLSearchParams(location.search).get('audiolog') === '1',
  });
  // The engine listens for the unlocking gesture itself (document pointer/key/touch events, one
  // path); a controller press is polled in the frame loop (`pollGamepads`).
  const sound = audio.controls;
  // The graphics setting (render/quality.ts) and the phone layout (ui/phoneLayout.ts) are the
  // browser's own, so both are ready before world select.
  const graphics = new Graphics(browserStorage(), readDevice(), hubLevel(location.hash));
  const phone = new PhoneScreen();
  phone.start();
  const exchangeSettings = new ExchangeSettings({
    overlays,
    graphics,
    controls,
    sound,
    bindings: openControls,
  });
  // The test world runs in this page and has no account, so it offers no sign-in.
  const account = accountFor(bridge, location.href);
  account?.reloadOnReturn(window);
  /** Sign in or Create account, the same in every menu. */
  const accountButton: AccountButton | undefined = account
    ? {
        label: () => account.label(),
        onChange: (listener) => account.onChange(listener),
        run: () => account.signIn(),
      }
    : undefined;
  // The player's items from the other games, to look at only.
  const openHubItems = hubItemsOpener({
    sdk: bridge.sdk,
    overlays,
    content,
    signIn: accountButton?.run,
  });
  // The hub's friends, blocks and reports: only where the hub has them, and never in the test world.
  const social = account ? new HubSocial(bridge) : null;
  // The player's party in the plaza: its trip leads into a world, or a card offers the next one.
  const party = social ? new PartyTrips(bridge, social, visit, sessionStore()) : undefined;
  let leaveForParty = () => bridge.exit('exit_to_hub');
  const partyCard = party
    ? new PartyCard({
        party,
        leave: () => leaveForParty(),
        menuKey: () =>
          pad.lastDevice === 'pad'
            ? buttonLabel(physicalFor(controls.pad, BTN.MENU))
            : isTouch()
              ? null
              : 'Esc',
      })
    : null;
  /** In the main menu nothing else draws; the game updates the card with its frames. */
  let inMainMenu = true;
  const cardInMenu = () => inMainMenu && partyCard?.update(() => true);
  party?.onChange(cardInMenu);

  // With a hub session (or ?net=loopback), world select first; else, or "Play offline", standalone.
  // World select is the main menu; "Main menu" from the game reloads into it (offline too).
  audio.screen('menu');
  const session: OnlineSession | null = await chooseOnline(content, bridge, clockNow, {
    show: takeMainMenuRequest(sessionStore()),
    settings: () => exchangeSettings.open('Exchange floor'),
    hub: () => bridge.exit('exit_to_hub'),
    controls: openControls,
    account: accountButton,
    greeting: () => account?.greeting(visit, browserStorage()),
    onEnded: (say) => account?.onEnded((ended) => say(sessionEndedText('menu', ended))),
    refused: (err) => account?.refused(err),
    endedText: () => sessionEndedText('menu', bridge.sessionState()),
    hubItems: () => openHubItems(),
    party,
    opened: cardInMenu,
  });
  inMainMenu = false;
  const online = session?.driver ?? null;
  /** Owner godmode: standalone wallet kept at GODMODE.tickets (src/game/godmode.ts). */
  const godmode = !online && godmodeEnabled(location.search, browserStorage());
  // Offline, the save belongs to the hub account playing, or to this browser (src/hub/saveOwner.ts).
  // Online, the world server keeps the character and nothing is saved here.
  const saveOwner: SaveOwner = online
    ? { kind: 'pending' }
    : await resolveSaveOwner(bridge, visitStarting, SAVE_OWNER_WAIT_MS);
  const loaded = online ? null : loadSavedGame(content, saveOwner);
  const state: GameState =
    online?.state ?? loaded?.state ?? createGameState(content, START_ZONE_ID, Date.now() >>> 0);
  const local = online ? null : new LocalDriver(state, ctx, clockNow());
  const driver: GameDriver = online ?? local!;
  const queue = (intent: Intent) => {
    if (frozen) return;
    audio.intent(intent);
    driver.queue(intent);
  };

  const chat = new Chat($('#chatbox'), PRESIDENT_NAME, (text) => queue({ type: 'chat', text }));
  // An older save that could not be read once and can be now: Settings offers it back.
  const oldSave = !online && backupWorthRestoring(content, saveOwner);
  if (loaded) greet(chat, loaded, saveOwner, oldSave);
  else greetOnline(chat, session!, social?.on === true);
  crumb(online ? 'world_join' : 'offline_start', {
    zone: state.zone.id,
    ...(session
      ? { world: session.world }
      : { save: loaded?.status ?? 'none', owner: saveOwner.kind }),
  });
  let resetting = false;
  const tabLock = document.querySelector<HTMLElement>('#tab-lock');
  const freeze = () => {
    if (frozen) return;
    saveGame(state, saveOwner);
    frozen = true;
    if (local) local.frozen = true;
    tabLock?.removeAttribute('hidden');
  };
  // Online, the server keeps the character and one session per account.
  if (!online) claimWriter(freeze, saveOwner);
  // "Play here instead": the live tab stops and saves, then this one reloads that save.
  tabLock?.querySelector('.tab-lock-take')?.addEventListener('click', () => {
    takeOverWriter(saveOwner);
    setTimeout(() => location.reload(), TAKEOVER_RELOAD_MS);
  });
  const saveWatch = new SaveWatch((text, kind) => chat.add(text, kind));
  const persist = () => {
    if (online || resetting || frozen) return false;
    const ok = saveGame(state, saveOwner);
    // A pending owner is never saved, by design (UNSAVED_VISIT says so); anything else failing
    // is storage full or blocked, which the player must hear about.
    return saveOwner.kind === 'pending' ? ok : saveWatch.note(ok);
  };
  // Offline play is practice: it never banks, spends or reports to the hub (src/game/offlineShop.ts).
  const hub = new OfflineShop(
    state,
    ctx,
    (text, kind) => chat.add(text, kind),
    queue,
    persist,
    bridge,
  );
  if (!online && bridge.mode === 'hub') chat.add(PRACTICE_NOTICE, 'warning');
  // Play goes on when the hub session ends: a line in the chat, never a question.
  account?.onEnded((ended) => {
    // Another tab that took this game over saves it.
    const playing = online ? 'world' : frozen || persist() ? 'practice' : 'unsaved';
    chat.add(sessionEndedText(playing, ended, online?.transport.cut), 'warning');
  });
  const openShopId = () =>
    state.player.interface?.kind === 'terminal' ? state.player.interface.shopId : TERMINAL_SHOP_ID;

  // ── Rendering ──────────────────────────────────────────────────────────────
  const zoneIds = zoneModelIds(content, state.zone.id);
  if (!assets.ready(zoneIds)) {
    const loading = document.createElement('div');
    loading.className = 'loading-models';
    loading.textContent = `Loading ${content.zones.get(state.zone.id)?.name ?? 'the world'}...`;
    document.body.append(loading);
    // A failed or stalled download must not stop the game: placeholders stand in until the
    // background load below retries it (as on a zone change) or the model lands after all.
    await loadZoneModels(assets, zoneIds);
    loading.remove();
  }
  assets.warmIcons();
  const viewport = $('#viewport');
  const renderer = createLowResRenderer(viewport);
  const cam = new OrbitCamera();
  const canvas = renderer.domElement;
  let view = new ZoneView(state, content, assets, cam.camera, canvas, graphics.settings);
  // The closures read `view` when called, so they follow zone rebuilds. The listener is read
  // every frame: one object, refilled.
  const audioListener = { x: 0, z: 0, yawRad: 0 };
  audio.attach({
    state,
    content,
    positionOf: (id) => view.entities.positionOf(id),
    listener: () => {
      audioListener.x = view.entities.playerPosition.x;
      audioListener.z = view.entities.playerPosition.z;
      audioListener.yawRad = cam.yawRad;
      return audioListener;
    },
    others: () => online?.replica.others,
    meleeStrike: (id) => view.entities.meleeStrikeOf(id),
    selfId: () => online?.replica.selfId,
  });
  audio.screen('game');
  const heads = new ChatHeads(renderer, assets);
  /** Offline pause (the game menu, the feedback window); online worlds never pause. */
  const pauseClock = new PauseClock(
    () => performance.now(),
    (ms) => (clockOffset -= ms),
  );
  const lostNotice = document.createElement('div');
  lostNotice.className = `context-lost${online ? ' live' : ''}`;
  lostNotice.role = 'alert';
  lostNotice.hidden = true;
  const lostText = document.createElement('p');
  lostNotice.append(lostText);
  document.body.append(lostNotice);
  watchContextLoss(canvas, {
    hold: () => (online || frozen ? null : pauseClock.hold()),
    show: (lost) => {
      lostNotice.hidden = !lost;
      // Filled in as it shows, so screen readers announce it.
      lostText.textContent = !lost
        ? ''
        : `The picture was lost and is being restored. ${
            online ? 'The world goes on meanwhile.' : 'The game is paused until it is back.'
          } If it does not come back, reload the page.`;
    },
    restored: () => {
      if (pauseClock.paused) renderer.render(view.scene, cam.camera); // the loop draws nothing
    },
  });
  const pacer = new FramePacer();
  const shift = new ViewShift();
  const cover = new CoverWatch($('#hud'));
  const fit: Fit = {
    scale: (w, h) => renderScale(graphics.settings, w, h, phone.touch),
    fov: (aspect) => (phone.layout === 'off' ? CAMERA.fovDeg : viewFov(aspect)),
  };
  let picture = { w: 0, h: 0 };
  /** Keeps the player in the part of the screen the phone layout leaves free. */
  const frameWorld = (dt: number) => {
    const { w, h } = picture;
    if (phone.layout === 'off') shift.aim(null, w, h);
    else {
      const covered = cover.read(w, h, phone.layout === 'side');
      if (covered) shift.aim(worldCentre(w, h, covered), w, h);
    }
    shift.update(cam.camera, w, h, dt);
  };
  const resize = () => {
    picture = { w: viewport.clientWidth, h: viewport.clientHeight };
    fitToContainer(renderer, cam.camera, viewport, fit);
    cover.touch();
    frameWorld(Infinity);
    // The canvas is cleared now: draw on the very next frame, whatever the frame cap says.
    pacer.reset();
    // Paused, the loop draws nothing: redraw so a resized (cleared) canvas isn't left blank.
    if (pauseClock.paused) renderer.render(view.scene, cam.camera);
  };
  const applyGraphics = () => {
    const q = graphics.settings;
    cam.camera.far = q.far;
    view.setQuality(q);
    resize();
  };
  applyGraphics();
  graphics.onChange(applyGraphics);

  // ── Actions ────────────────────────────────────────────────────────────────
  const describe = (entityId: string) =>
    describeEntity(ctx, state, entityId) ??
    (online ? describeOther(online.replica.others.get(entityId), blockReport?.on === true) : null);
  /** Where the last left click, or the right click that opened the menu, landed (client pixels). */
  let clickAt = { x: 0, y: 0 };
  const cross = new ClickCross(document.body);
  const interact = (entityId: string, action: string) => {
    queue({ type: 'interact', targetId: entityId, action });
    cross.show(clickAt.x, clickAt.y, 'action', clockNow());
  };
  /** Where the minimap flag goes until the next tick plans the real path. */
  let pendingDestination: Tile | null = null;
  const walk = (tile: Tile, marker = true) => {
    queue({ type: 'walk', x: tile.x, y: tile.y });
    pendingDestination = tile;
    if (marker) cross.show(clickAt.x, clickAt.y, 'walk', clockNow());
  };
  const examine = (text: string) => chat.add(text, 'examine');

  /** The inventory slot picked with "Use": the next click uses it on something. */
  const picked = new UseSelection();
  const usingSlot = () => picked.slot(state.player.inventory);
  const useOptions = (slot: number, infos: EntityInfo[], tile: Tile | null): MenuOption[] => {
    const item = state.player.inventory[slot];
    const name = item ? (content.items.get(item.itemId)?.name ?? item.itemId) : '';
    const options: MenuOption[] = infos.map((info) => ({
      action: 'Use',
      using: name,
      target: info.name,
      targetKind: info.kind,
      run: () => {
        picked.clear();
        queue({ type: 'useItem', slot, targetId: info.id });
        cross.show(clickAt.x, clickAt.y, 'action', clockNow());
      },
    }));
    if (tile) {
      options.push({
        action: 'Walk here',
        run: () => {
          picked.clear();
          walk(tile);
        },
      });
    }
    return options;
  };

  /** OSRS menu order: every entity's actions, Walk here, then each Examine. */
  const menuOptions = (pick: PickResult): MenuOption[] => {
    const infos = pick.entityIds.map(describe).filter((i): i is EntityInfo => i !== null);
    const slot = usingSlot();
    if (slot !== null) return useOptions(slot, infos, pick.tile);
    const yours = combatLevel(state.player.skills);
    const options: MenuOption[] = [];
    for (const info of infos) {
      const level = info.level === undefined ? undefined : levelTag(info.level, yours);
      for (const action of info.actions) {
        options.push({
          action,
          target: info.name,
          targetKind: info.kind,
          level,
          run: () =>
            info.kind === 'player' ? playerAction(info, action) : interact(info.id, action),
        });
      }
    }
    const tile = pick.tile;
    if (tile) options.push({ action: 'Walk here', run: () => walk(tile) });
    for (const info of infos) {
      options.push({
        action: 'Examine',
        target: info.name,
        targetKind: info.kind,
        level: info.level === undefined ? undefined : levelTag(info.level, yours),
        run: () => examine(info.examine),
      });
    }
    return options;
  };

  // ── UI ─────────────────────────────────────────────────────────────────────
  const hudRoot = $('#hud');
  const tooltip = new Tooltip($('#tooltip'));
  const menu = new ContextMenu($('#contextmenu'));
  const glyph = (id: string) => assets.glyph(id);
  const tabImage = (id: string) => assets.imageUrl(id);
  const iconUrl = (id: string) => assets.iconUrl(id);
  const openMenu = (options: MenuOption[], x: number, y: number) => {
    tooltip.hide();
    menu.open(options, x, y);
  };
  /** Block and Report on players and on their chat lines, where the hub has them. */
  const blockReport =
    online && session && social
      ? new BlockReport({
          social,
          world: session.world,
          selfId: () => online.replica.selfId,
          send: (message) => online.sendSocial(message),
          say: (text, kind) => chat.add(text, kind),
          ask: (name, yes) => new BlockQuestion(overlays, name, yes).open(),
          openReport: (who, line, send) =>
            new ReportWindow(
              { overlays, send, say: (text, ok) => chat.add(text, ok ? 'game' : 'warning') },
              who.name,
              line && {
                speaker: who.name,
                text: chat.playerText(line.text),
                private: line.private,
                masked: chat.playerText(line.text) !== line.text,
              },
            ).open(),
        })
      : null;
  const itemExamine = (itemId: string) =>
    itemId
      ? examine(content.items.get(itemId)?.examine ?? '')
      : chat.add('Nothing interesting happens.');
  const closeInterface = () => queue({ type: 'closeInterface' });

  const hud = new Hud(
    $('#ticker'),
    $('#orbs'),
    $('#xpcounter'),
    $('#xpdrops'),
    $('#banner'),
    glyph,
    () => queue({ type: 'toggleRun' }),
    () => queue({ type: 'special' }),
  );
  // A controller player whose sound never started (a pad press is not a browser gesture) gets one
  // "click or press any key" banner after a few seconds.
  scheduleSoundHint({
    contextState: () => audio.contextState(),
    padConnected: () => {
      try {
        return [...(navigator.getGamepads?.() ?? [])].some((p) => p?.connected === true);
      } catch {
        return false; // a permissions policy can forbid the Gamepad API
      }
    },
    show: (text) => hud.banner(text),
  });
  const minimap = new Minimap($('#minimap'), content, assets, {
    walk: (tile) => walk(tile, false), // OSRS shows only the minimap flag
    faceNorth: () => cam.faceNorth(),
  });
  minimap.setZone(content.zones.get(state.zone.id)!);
  const overhead = new OverheadText($('#overhead'));
  const shouts = new OverheadPool($('#overheads'));
  const hitsplats = new Hitsplats($('#hitsplats'));
  const dialogue = new DialogueBox(
    chat.dialogueHost,
    () => queue({ type: 'continueDialogue' }),
    (index) => queue({ type: 'chooseOption', index }),
  );
  const bank = new BankWindow(hudRoot, content, iconUrl, tooltip, {
    withdraw: (index, qty, itemId) => queue({ type: 'withdraw', index, qty, itemId }),
    depositAll: () => queue({ type: 'depositAll' }),
    close: closeInterface,
    examine: itemExamine,
    openMenu,
  });
  const terminal = new TerminalWindow(hudRoot, content, iconUrl, tooltip, {
    buy: (itemId, packs) => hub.buy(openShopId(), itemId, packs),
    message: (text) => chat.add(text),
    close: closeInterface,
    examine: itemExamine,
    openMenu,
    priceOf: (itemId, packs) => buyPrice(state, ctx, itemId, packs),
    packSize: (itemId) =>
      content.ticketPrices.find((row) => row.shopId === openShopId() && row.itemId === itemId)
        ?.packSize ?? 1,
    levelOf: (skillId) => levelForXp(state.player.skills[skillId] ?? 0),
  });
  // Online, Tickets → Verse goes to the hub with the live session; offline practice has none.
  const onlineExchange = online
    ? new OnlineExchange(
        state,
        bridge,
        (text, kind) => chat.add(text, kind),
        () => online.refreshWallet(),
        new OpenExchangeStore(bridge, browserStorage()),
        (err) => account?.refusedInWorld(err),
      )
    : null;
  const exchange = new ExchangeWindow(
    hudRoot,
    (tickets) => (onlineExchange ? void onlineExchange.request(tickets) : hub.requestExchange()),
    closeInterface,
  );
  const buildWindow = new BuildWindow(hudRoot, content, iconUrl, {
    build: (buildId) => queue({ type: 'build', buildId }),
    close: closeInterface,
  });
  const inventoryMode = (): InventoryMode => {
    const ui = state.player.interface;
    if (ui?.kind === 'bank' && bank.isOpen) return { kind: 'bank', qty: bank.leftClickQuantity };
    if (ui?.kind === 'terminal' && terminal.isOpen) return { kind: 'terminal' };
    return { kind: 'normal' };
  };
  const inventory = new InventoryPanel(content, iconUrl, tooltip, INVENTORY_SIZE, {
    examine: itemExamine,
    drop: (slot) => queue({ type: 'dropItem', slot }),
    move: (from, to) => {
      picked.moved(from, to);
      queue({ type: 'moveItem', from, to });
    },
    use: (slot, kind) => queue({ type: kind, slot }),
    select: (slot) =>
      slot === null ? picked.clear() : picked.select(slot, state.player.inventory),
    selected: usingSlot,
    deposit: (slot, qty) => queue({ type: 'deposit', slot, qty }),
    sell: (slot, qty) => hub.sell(slot, qty),
    canSell: (itemId) => hub.canSell(itemId),
    value: (itemId) => hub.describeValue(itemId),
    openMenu,
    mode: inventoryMode,
  });
  const guide = new SkillGuide(hudRoot, content, glyph, iconUrl);
  const skills = new SkillsPanel(content, glyph, tooltip, (skillId) =>
    guide.open(skillId, levelForXp(state.player.skills[skillId] ?? 0)),
  );
  const combat = new CombatTab(ctx, {
    setStyle: (style) => queue({ type: 'setStyle', style }),
    toggleRetaliate: () => queue({ type: 'toggleRetaliate' }),
  });
  const equipment = new EquipmentTab(ctx, iconUrl, {
    unequip: (slot) => queue({ type: 'unequip', slot }),
    openMenu,
    examine: itemExamine,
  });
  const summoning = new SummoningTab(content, iconUrl, {
    summonRelic: (sprotoId) => queue({ type: 'summonRelic', sprotoId }),
    special: () => queue({ type: 'special' }),
    dismiss: () => queue({ type: 'dismiss' }),
  });
  const journal = new QuestJournal(hudRoot, content);
  const quests = new QuestList(ctx, (questId) => journal.open(questId));

  // ── Online: friends, quick-chat, trades, other players' names ─────────────
  // First in the HUD, so names pass behind the chat box, the side panel and the windows.
  const nameplateLayer = Object.assign(document.createElement('div'), { className: 'nameplates' });
  hudRoot.prepend(nameplateLayer);
  const nameplates = new Nameplates(nameplateLayer);
  const heard = new HeardSpeech();
  /** The hub's friends (src/hub/friends.ts). Without them the list and Add friend are the world's. */
  const hubFriends = online && social ? new HubFriends(bridge, social) : null;
  const friendsUi = hubFriends && hubFriendsUi(hubFriends);
  const friends = online
    ? new FriendsPanel(
        (op) => online.sendSocial(op),
        (name) => {
          chat.input.value = pmCommandFor(name);
          chat.input.focus();
        },
        friendsUi?.rows,
      )
    : null;
  const tradeWindow = online
    ? new TradeWindow(
        hudRoot,
        content,
        (msg) => online.sendTrade(msg),
        () => state.player.inventory,
      )
    : null;
  /** The frame art has no spare tab socket: online, Friends sits at the top of Settings. */
  const withFriends = (settings: HTMLElement): HTMLElement => {
    if (!friends) return settings;
    const both = document.createElement('div');
    both.append(friends.el, settings);
    return both;
  };
  if (online) {
    const myName = online.welcome?.name ?? 'You';
    let friendNames: string[] = [];
    const quick = new QuickChatMenu(content, (phrase) => online.say({ ch: 'quick', phrase }));
    chat.goOnline(
      {
        pm: (to, text) => online.say({ ch: 'pm', to, text }),
        reply: (text) => online.say({ ch: 'reply', text }),
        filters: (f) =>
          online.sendSocial({
            op: 'filters',
            public: f.public,
            private: f.private,
            trade: f.trade,
          }),
        quickChat: (anchor) => {
          // The menu opens upward from its button: put the keyboard, and the chat on it, down first.
          chat.input.blur();
          phone.update();
          quick.open(anchor);
        },
        knownNames: () => [
          ...friendNames,
          ...[...online.replica.others.values()].flatMap((o) => (o.kind === 'p' ? [o.name] : [])),
        ],
      },
      myName,
    );
    online.chat.add((c: ChatOut) => {
      if (blockReport?.heard(c)) return;
      const rows = blockReport?.menuFor(c);
      showChat(chat, c, myName, rows ? (x, y) => openMenu(rows, x, y) : undefined);
    });
    online.chat.add((c: ChatOut) => heard.hear(c));
    online.pictured.add((tick) => heard.picture(tick));
    online.chat.add((c: ChatOut) => audio.chat(c, online.replica.selfId));
    const showLists = (s: SocialOut) => {
      friendNames = s.friends.map((f) => f.name);
      friends?.update(s);
      blockReport?.listed(s.ignores);
      hubFriends?.look();
      chat.setFilters(s.filters);
    };
    online.social.add(showLists);
    if (online.lists) showLists(online.lists); // the first ones came while the models loaded
    online.transport.onRejoin(() => blockReport?.rejoined());
    online.trade.add((t) => tradeWindow?.update(t));
    let trading = false;
    online.trade.add(() => {
      const open = tradeWindow?.isOpen ?? false;
      if (open && !trading) crumb('trade_open');
      trading = open;
    });
    online.kicked.add((reason) => {
      audio.ui('ui.disconnect'); // uiTriggers.UI_DISCONNECT (kept out of the main chunk)
      blockReport?.stop();
      friendsUi?.stop();
      account?.refused(new Error(reason));
      showKick(reason, {
        mainMenu: () => {
          // The test world has no party, and a reload leads into it again.
          if (party) requestMainMenu(sessionStore());
          location.reload();
        },
        // The trip still leads there, also when the world has restarted.
        back:
          session?.withParty && bridge.sessionState().status === 'live'
            ? () => location.reload()
            : undefined,
        hub: () => bridge.exit('exit_to_hub'),
        controls: openControls,
        account: accountButton,
      });
    });
  }
  /** What shows the hub's friends: their rows above the settings, two windows, and Add friend. */
  function hubFriendsUi(friends: HubFriends) {
    const say = (text: string, kind: 'game' | 'warning') => chat.add(text, kind);
    const refused = (err: unknown) => account?.refused(err);
    const deps = { overlays, friends, account: accountButton, refused };
    const requests = new FriendRequests(deps);
    const bring = new BringFriends({
      ...deps,
      say: (text, ok) => say(text, ok ? 'game' : 'warning'),
    });
    new RequestNews(
      friends,
      (text) => say(text, 'game'),
      () => requests.shown,
    );
    return {
      rows: new FriendsRows(friends, {
        requests: () => requests.open(),
        bring: () => bring.open(),
      }),
      add: new AddFriend({ friends, say, send: (message) => online?.sendSocial(message) }),
      stop: () => {
        friends.stop();
        requests.back();
        bring.back();
      },
    };
  }
  /** Right-click actions on another player. */
  const playerAction = (info: EntityInfo, action: string) => {
    if (!online) return;
    const name = info.name;
    if (action === 'Trade with') online.sendTrade({ op: 'request', to: info.id });
    else if (action === 'Message') {
      chat.input.value = pmCommandFor(name);
      chat.input.focus();
    } else if (action === 'Add friend') {
      if (friendsUi) void friendsUi.add.add({ userId: accountOf(info.id)!, name });
      else online.sendSocial({ op: 'addFriend', name, id: info.id });
    } else if (action === 'Ignore') online.sendSocial({ op: 'addIgnore', name, id: info.id });
    else if (action === 'Block') blockReport?.block({ userId: accountOf(info.id)!, name });
    else if (action === 'Report') blockReport?.report({ userId: accountOf(info.id)!, name }, null);
  };

  // Top: Combat, Skills, Quests, Inventory. Bottom: Equipment, Summoning, Settings.
  // F-keys follow the OSRS defaults; Esc returns to Inventory.
  const sidePanel = new SidePanel(
    $('#sidepanel'),
    [
      {
        id: 'combat',
        icon: glyph('tab_combat'),
        image: tabImage('tab_combat'),
        title: 'Combat Options',
        hotkey: 'F1',
        content: combat.el,
      },
      {
        id: 'skills',
        icon: glyph('tab_skills'),
        image: tabImage('tab_skills'),
        title: 'Skills',
        hotkey: 'F2',
        content: skills.el,
      },
      {
        id: 'quests',
        icon: glyph('tab_quests'),
        image: tabImage('tab_quests'),
        title: 'Quests',
        hotkey: 'F3',
        content: quests.el,
      },
      {
        id: 'inventory',
        icon: glyph('tab_inventory'),
        image: tabImage('tab_inventory'),
        title: 'Inventory',
        content: inventory.el,
      },
    ],
    [
      {
        id: 'equipment',
        icon: glyph('tab_equipment'),
        image: tabImage('tab_equipment'),
        title: 'Worn Equipment',
        hotkey: 'F4',
        content: equipment.el,
      },
      {
        id: 'summoning',
        icon: glyph('tab_summoning'),
        image: tabImage('tab_summoning'),
        title: 'Summoning',
        hotkey: 'F6',
        content: summoning.el,
      },
      {
        id: 'settings',
        icon: glyph('tab_settings'),
        image: tabImage('tab_settings'),
        title: online ? 'Friends & Settings' : 'Settings',
        hotkey: 'F10',
        content: withFriends(
          buildSettingsPanel(
            () => {
              if (online) {
                chat.add('Your character is saved on the server.');
                return;
              }
              const wasFailing = saveWatch.failing;
              hub.checkpoint();
              if (persist()) chat.add('Game saved.');
              else if (saveOwner.kind === 'pending') chat.add(UNSAVED_VISIT, 'warning');
              // A first failure was just reported by saveWatch.
              else if (wasFailing) chat.add('Saving is unavailable in this browser.');
            },
            () => {
              if (online) {
                chat.add('Starting over is only for offline play.', 'warning');
                return;
              }
              resetting = true;
              clearSavedGame(saveOwner);
              location.reload();
            },
            () => pauseMenu.leaveVia(() => leaveFor('hub')),
            online !== null,
            () => feedback.handle.open(),
            sound,
            {
              openDesk: () =>
                exchangeSettings.open(
                  worldSeal,
                  undefined,
                  online ? undefined : () => pauseClock.hold(),
                ),
              mainMenu: () => pauseMenu.leaveVia(() => leaveFor('main')),
              controls: openControls,
              account: accountButton,
              hubItems: () => openHubItems(online ? undefined : () => pauseClock.hold()),
              graphics,
              restoreSave: oldSave
                ? () => {
                    resetting = true; // or leaving would save this game over the restored one
                    if (restoreBackup(content, saveOwner)) return location.reload();
                    resetting = false;
                    chat.add(
                      'The older save could not be restored. Nothing was changed.',
                      'warning',
                    );
                  }
                : undefined,
            },
          ),
        ),
      },
    ],
  );
  sidePanel.select('inventory', false);

  // ── Phone layout (ui/phoneLayout.ts, ui/phone.css) ─────────────────────────
  // The side panel is a drawer and the chat a strip. Upright they share the foot of the screen, so
  // one opens at a time; the drawer comes back when the chat is put away.
  sidePanel.onDrawer = () => {
    document.documentElement.classList.toggle('drawer-open', sidePanel.isOpen);
    if (sidePanel.isOpen && phone.layout === 'bottom') chat.close();
  };
  chat.onOpen = (open) => {
    if (!open) sidePanel.comeBack();
    else if (phone.layout === 'bottom') sidePanel.makeWay();
  };
  let shown = { layout: 'off' as PhoneLayout, width: 0, height: 0 };
  const applyLayout = () => {
    const { layout } = phone;
    const { width, height } = phone.size;
    sidePanel.setDrawer(layout !== 'off');
    chat.setCompact(layout !== 'off');
    if (layout === 'bottom' && chat.isOpen) sidePanel.makeWay(); // both were open sideways
    // The keyboard only moves panels; the drawing area stays as it is, so it never blinks.
    if (shown.layout !== layout || shown.width !== width || shown.height !== height) resize();
    else cover.touch();
    shown = { layout, width, height };
  };
  applyLayout();
  phone.onChange(applyLayout);

  // ── Game menu (Esc, the Menu orb, Menu on a controller) ───────────────────
  /** Main menu: save, then reload into world select (the main menu). Exit to Hub: as before. */
  function leaveFor(where: 'main' | 'hub'): void {
    if (where === 'hub') {
      online?.dispose();
      if (online) bridge.exit('exit_to_hub');
      else hub.exitToHub();
      return;
    }
    if (online) online.dispose();
    else {
      hub.checkpoint();
      persist();
    }
    requestMainMenu(sessionStore());
    location.reload();
  }
  const worldSeal = session ? 'World ' + session.world + ' · Live' : 'Offline · Paused';
  const testWorld = online !== null && choiceFromUrl(location.href) !== null;
  const pauseMenu = new PauseMenu({
    overlays,
    world: session?.world ?? null,
    leaveWarning: testWorld ? 'This test world is not saved. Leave it?' : null,
    pause: () => pauseClock.hold(),
    settings: () =>
      exchangeSettings.open(worldSeal, () => {
        pauseMenu.close();
        sidePanel.select('settings');
        if (pad.lastDevice !== 'pointer') pad.focusPanel();
      }),
    mainMenu: () => leaveFor('main'),
    hub: () => leaveFor('hub'),
    controls: openControls,
  });
  leaveForParty = () => pauseMenu.leaveVia(() => leaveFor('hub'));
  if (account)
    account.playing = {
      leaveWorld: online && (() => online.dispose()),
      takenOver: () => frozen,
      save: persist,
      ask: (run, question) => pauseMenu.leaveVia(run, question),
    };
  const menuOrb = document.createElement('button');
  menuOrb.className = 'orb orb-menu';
  menuOrb.title = 'Menu (Esc)';
  menuOrb.setAttribute('aria-label', 'Menu');
  menuOrb.textContent = '☰';
  menuOrb.addEventListener('click', () => pauseMenu.open());
  $('#orbs').prepend(menuOrb);

  // ── Mouse & keyboard ───────────────────────────────────────────────────────
  // A tap of Shift on its own toggles run (Shift = run, as in the other Sproto games). The run
  // and camera keys can be rebound in Controller settings; menus over the game stop them.
  const keyboard = new Keyboard(() => queue({ type: 'toggleRun' }), {
    keyOf: (action) => controls.keyOf(action),
    active: () => !overlays.isOpen,
  });
  let hover: { x: number; y: number } | null = null;
  // Text about the tab just left; over the world, the next frames keep their own up to date.
  sidePanel.onLeaveTab = () => {
    if (!hover) tooltip.hide();
  };

  const pointer: MouseHandlers = {
    onPress: () => {
      // A finger acts when it lifts. Until then the chat and the keyboard stay: putting them away
      // moves the view, and the finger would land on something else.
      if (!isTouch()) chat.input.blur();
      if (!menu.isOpen) return false;
      menu.close();
      return true;
    },
    onClick: (x, y) => {
      clickAt = { x, y };
      const [first] = menuOptions(view.picker.pick(x, y));
      // The closed strip can come to lie under the finger: the click that follows the tap must not
      // open it again.
      if (chat.isOpen && isTouch()) swallowNextClick();
      chat.close(); // the world gets the screen back
      first?.run?.();
    },
    onContextMenu: (x, y) => {
      clickAt = { x, y };
      const options = menuOptions(view.picker.pick(x, y));
      chat.close();
      if (options.length > 0) openMenu(options, x, y);
    },
    onHover: (x, y) => (hover = { x, y }),
    onLeave: () => {
      hover = null;
      tooltip.hide();
    },
    onDrag: (dx, dy) => cam.drag(dx, dy),
    onWheel: (dx, dy) => {
      cam.zoom(dy);
      if (dx !== 0) cam.drag(-dx, 0); // sideways trackpad swipe rotates
    },
  };
  attachMouse(canvas, pointer);
  attachTouch(canvas, pointer);
  panelTouch.attach({ menu, tooltip });
  // No browser context menu anywhere in the game (OSRS has its own), except in text fields. The
  // ones a long press sends are left alone: that is how it learns whether a panel used them.
  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted && !isEditable(e.composedPath()[0] as Element)) e.preventDefault();
  });

  chat.input.addEventListener('keydown', (e) => {
    // Space on an empty chat line still continues dialogue; 1-5 still pick options.
    if (e.key === ' ' && !chat.input.value && dialogue.isOpen) {
      e.preventDefault();
      dialogue.continue();
    } else if (/^[1-5]$/.test(e.key) && !chat.input.value && dialogue.choose(Number(e.key) - 1)) {
      e.preventDefault();
    }
  });
  /** A window (bank, Terminal, trade...) is on screen. */
  const windowOpen = () =>
    [...document.querySelectorAll<HTMLElement>('#hud > div.panel')].some(
      (el) => el.id !== 'xpcounter' && el.getClientRects().length > 0,
    );
  // The right-click and quick-chat menus close themselves on Esc before the handler below runs:
  // note here whether one was open, so that Esc closes only that menu (no window, no game menu).
  let escClosedMenu = false;
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape')
        escClosedMenu = menu.isOpen || document.querySelector('.quickchat-menu') !== null;
    },
    { capture: true },
  );
  /** Esc (and B on a controller): close windows, drop a pending "Use", back to Inventory. */
  const escapeAll = () => {
    // One Escape, one sound: a closing window plays its close sound, so the switch back to the
    // inventory tab is then silent; with no window open the tab switch keeps its click.
    const closing = windowOpen();
    picked.clear();
    bank.close();
    terminal.close();
    exchange.close();
    tradeWindow?.close();
    buildWindow.close();
    guide.close();
    journal.close();
    sidePanel.rest(!closing);
  };
  window.addEventListener('keydown', (e) => {
    if (overlays.isOpen) return; // the game menu or Controller settings has the keyboard
    const focused = document.activeElement;
    const route = routeKey({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      bound: controls.actionForKey(e.key),
      focus: focused === chat.input ? 'chat' : isEditable(focused) ? 'field' : 'game',
      dialogue: {
        open: dialogue.isOpen,
        options: dialogue.optionCount,
        canContinue: dialogue.canContinue,
        justClosed: performance.now() - dialogue.closedAt < TICK_MS,
      },
      menuClosed: escClosedMenu,
    });
    switch (route.do) {
      case 'tab':
        e.preventDefault(); // F5 must not reload
        sidePanel.select(route.tab);
        return;
      case 'escape': {
        // In browser full screen this Esc leaves full screen; the game does nothing with it.
        if (escapeLeavesFullscreen(document) || frozen) return;
        const busy = usingSlot() !== null || windowOpen() || !sidePanel.atRest;
        escapeAll();
        // Nothing left to close: Esc opens the game menu.
        if (!busy) pauseMenu.open();
        return;
      }
      case 'choose':
        e.preventDefault();
        dialogue.choose(route.index);
        return;
      case 'continue':
        e.preventDefault(); // Enter continues too; with no dialogue it opens the chat line
        dialogue.continue();
        return;
      case 'swallow':
        e.preventDefault();
        return;
      case 'chat':
        chat.input.focus(); // typing anywhere starts a chat message
        return;
      case 'none':
        return;
    }
  });

  // ── The party card (ui/partyCard.ts) waits while the player is busy ───────
  const fight = new FightWatch();
  let feedbackOpen = false;
  const busyForParty = () =>
    frozen ||
    feedbackOpen ||
    overlays.isOpen ||
    isEditable(document.activeElement) ||
    menu.isOpen ||
    dialogue.isOpen ||
    windowOpen();

  // ── Controller: the soft target stands in for the cursor in the world ─────
  let padDevice: InputDevice = 'pointer';
  /** "Press A to continue", naming the button the player bound to Act. */
  function continuePrompt(): void {
    const a = buttonLabel(physicalFor(controls.pad, BTN.A));
    dialogue.setContinuePrompt(
      padDevice === 'pad' ? `Press ${a} to continue` : words('Click to continue'),
    );
  }
  const padMarker = hudRoot.appendChild(
    Object.assign(document.createElement('div'), { className: 'pad-target' }),
  );
  /** Entities near the player that offer an action, at their footprint's centre (tile units). */
  const padTargets = () => {
    const p = state.player.pos;
    const reach = PAD.targetRangeTiles + 2;
    const near = (e: { id: string; x: number; y: number }) =>
      Math.abs(e.x - p.x) <= reach && Math.abs(e.y - p.y) <= reach;
    const ids = [
      ...state.zone.npcs,
      ...state.zone.enemies.filter((e) => e.respawnAt === null),
      ...state.zone.objects,
      ...state.zone.groundItems,
      ...(online ? [...online.replica.others.values()].filter((o) => o.kind === 'p') : []),
    ]
      .filter(near)
      .map((e) => e.id);
    return ids.flatMap((id) => {
      const info = describe(id);
      const at = info && info.actions.length > 0 ? view.entities.entityCenter(state, id) : null;
      return at ? [{ id, x: at.x - 0.5, y: at.z - 0.5 }] : [];
    });
  };
  const padScreenOf = (id: string) => {
    const at = view.entities.entityCenter(state, id);
    return at
      ? view.entities.toScreen(at, view.entities.heightOf(id) * 0.5, cam.camera, canvas)
      : null;
  };
  const zoneSize = () => content.zones.get(state.zone.id)!;
  const padWorld = new PadWorld(
    {
      playerTile: () => state.player.pos,
      candidates: padTargets,
      options: (id) => menuOptions({ entityIds: [id], tile: null }),
      screenOf: padScreenOf,
      cameraYaw: () => cam.yawRad,
      walk: (tile) => {
        const z = zoneSize();
        const x = Math.max(0, Math.min(z.width - 1, tile.x));
        const y = Math.max(0, Math.min(z.height - 1, tile.y));
        walk({ x, y }, false);
      },
      setClickAt: (x, y) => (clickAt = { x, y }),
      openMenu,
      showTooltip: (top, moreOptions) => tooltip.showFixed({ ...top, moreOptions }),
      hideTooltip: () => tooltip.hide(),
    },
    padMarker,
  );
  pad.attach({
    world: padWorld,
    escape: escapeAll,
    selectTab: (id) => sidePanel.select(id),
    cycleTab: (step) => sidePanel.cycle(step),
    currentTab: () => sidePanel.currentId,
    toggleRun: () => queue({ type: 'toggleRun' }),
    faceNorth: () => cam.faceNorth(),
    leaveDialogue: () => walk(state.player.pos, false), // walking away closes it, as in OSRS
    hideTooltip: () => tooltip.hide(),
    deviceChanged: (device) => {
      padDevice = device;
      continuePrompt();
      if (device === 'pad') hover = null; // the soft target owns the mouseover text now
    },
    openMenu: () => pauseMenu.toggle(),
  });
  controls.onChange(continuePrompt);
  onTouchMode(continuePrompt);
  continuePrompt();
  showTouchHint();

  // The mouseover text raycasts every model under the cursor. Redo it only when the cursor, the
  // camera, the tick or the view changed, or the last pick is older than HOVER_REPICK_MS
  // (entities glide between ticks).
  const HOVER_REPICK_MS = 150;
  let lastHover: {
    x: number;
    y: number;
    tick: number;
    view: ZoneView;
    cam: string;
    at: number;
  } | null = null;
  const updateHoverTooltip = (now: number) => {
    if (!hover || menu.isOpen || pad.lastDevice === 'pad') {
      lastHover = null;
      return;
    }
    const camKey = cam.camera.matrixWorld.elements.join(',');
    const h = lastHover;
    if (
      h &&
      h.x === hover.x &&
      h.y === hover.y &&
      h.tick === state.tick &&
      h.view === view &&
      h.cam === camKey &&
      now - h.at < HOVER_REPICK_MS
    )
      return;
    lastHover = { x: hover.x, y: hover.y, tick: state.tick, view, cam: camKey, at: now };
    const [top, ...rest] = menuOptions(view.picker.pick(hover.x, hover.y));
    if (top) tooltip.showFixed({ ...top, moreOptions: rest.length });
    else tooltip.hide();
  };

  const currentDialogue = (): DialogueLine | null => {
    const d = state.player.dialogue;
    if (!d) return null;
    const npc = state.zone.npcs.find((n) => n.id === d.npcId);
    const def = npc ? content.npcs.get(npc.defId) : undefined;
    const line = d.lines[d.line];
    if (!def || line === undefined) return null;
    // With the line itself: a new conversation can have as many lines as the last one.
    const key = `${d.npcId}:${d.lines.length}:${d.line}:${JSON.stringify(line)}`;
    if (typeof line === 'string') {
      return { key, speaker: def.name, text: line, portrait: heads.url(def.model) };
    }
    if ('options' in line) {
      return { key, speaker: '', text: '', options: line.options.map((o) => o.text) };
    }
    const dress = dressFor(dressKeyOf(state.player).split('|'));
    const portrait = heads.url(PLAYER_MODEL, dress, true);
    return { key, speaker: state.player.name, text: line.player, player: true, portrait };
  };

  /** The nearest instance in this zone of whatever the tutorial wants next. */
  const hintTarget = (): { pos: THREE.Vector3; height: number } | null => {
    const hint = currentHint(state, ctx);
    if (!hint) return null;
    const p = state.player.pos;
    const near = <T extends { id: string; x: number; y: number }>(list: T[]) =>
      list.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    const target =
      (hint.npc && near(state.zone.npcs.filter((n) => n.defId === hint.npc))) ||
      (hint.object && near(state.zone.objects.filter((o) => o.defId === hint.object))) ||
      (hint.enemy &&
        near(state.zone.enemies.filter((e) => e.defId === hint.enemy && e.respawnAt === null)));
    if (!target) return null;
    const pos = view.entities.entityCenter(state, target.id);
    return pos ? { pos, height: view.entities.heightOf(target.id) } : null;
  };

  // ── Sim events ─────────────────────────────────────────────────────────────
  const lowHp = new LowHpWatch();
  const skillName = (id: string) => content.skills.get(id)?.name ?? id;
  // Breadcrumbs for feedback notes: the last few things that happened, kept by the SDK.
  const questSeen = new Map<string, number>();
  newQuestSteps(questSeen, state.player.quests, true);
  // The Gavel, which the hub grants for The Way Out in an online world (hub/gavel.ts).
  const gavel =
    online && account
      ? new GavelNews(bridge, browserStorage(), (text) => chat.add(text, 'game'))
      : null;
  online?.welcomed.add(() => gavel?.reconnected());
  let crumbInterface: string | null = state.player.interface?.kind ?? null;
  const crumbTick = () => {
    for (const step of newQuestSteps(questSeen, state.player.quests)) crumb('quest_step', step);
    const open = state.player.interface?.kind ?? null;
    if (open !== crumbInterface) {
      crumbInterface = open;
      if (open) crumb('interface_open', { kind: open, zone: state.zone.id });
    }
  };
  const handleEvents = (events: SimEvent[], now: number) => {
    // Shots in flight this tick: hits on their targets (and a shell's splash) land on arrival.
    const flight = new Map<string, number>();
    let splashDelay = 0;
    // OSRS shows one XP drop per tick, with an icon for each skill.
    const xpThisTick = new Map<string, number>();
    // When each killing blow lands (melee strikes, shots, splashes): falls and bursts start then.
    let killDelays: Map<string, number> | null = null;
    const killDelay = (id: string) => {
      // Audio-side timing helper: a throw in it must never reach the game loop.
      try {
        killDelays ??= hitDelays(
          events,
          buildTriggerContext(
            {
              state,
              content,
              others: online?.replica.others,
              meleeStrike: (aid) => view.entities.meleeStrikeOf(aid),
            },
            flight,
            splashDelay,
          ),
        );
      } catch {
        killDelays = new Map();
      }
      return killDelays.get(id) ?? flight.get(id) ?? 0;
    };
    for (const e of events) {
      switch (e.type) {
        case 'message':
          chat.add(e.text, e.kind, e.speaker);
          break;
        case 'xp':
          xpThisTick.set(e.skillId, (xpThisTick.get(e.skillId) ?? 0) + e.amount);
          view.entities.playWork(state, e.skillId, now);
          break;
        case 'telegraph': {
          // Where a boss attack will land: mark the tiles until it does.
          const art = assets.entry('fx_sludge_mark');
          view.marks.mark(
            e.tiles,
            { color: art.color ?? '#b8e03a', accent: art.accent ?? '#3b4a1e' },
            now,
            Math.max(1, e.landsAtTick - state.tick) * TICK_MS,
          );
          break;
        }
        case 'levelUp':
          hud.banner(`${skillName(e.skillId)} level ${e.level}!`);
          crumb('level_up', { skill: e.skillId, level: e.level });
          view.bursts.spawn(view.entities.playerPosition, PALETTES.fireworks, now, { lift: 1.2 });
          break;
        case 'hitsplat': {
          const delay = flight.get(e.targetId) ?? splashDelay;
          hitsplats.spawn(e.targetId, e.damage, now, delay);
          view.entities.markHit(e.targetId, now + delay);
          break;
        }
        case 'attack': {
          const entities = view.entities;
          entities.playAttack(state, e.attackerId, e.style, now);
          if (e.style === 'melee') break;
          const explosive = e.style === 'explosive';
          const from = entities.positionOf(e.attackerId);
          const to = entities.positionOf(e.targetId);
          if (!from || !to) break;
          const kind = explosive
            ? 'explosive'
            : e.style === 'magic' || e.style === 'rock'
              ? e.style
              : 'shot';
          const ms = view.tracers.fire(from, to, kind, now, {
            origin: () => entities.projectileOrigin(e.attackerId, e.style),
            delayMs: kind === 'rock' ? THROW_RELEASE_MS : 0,
          });
          flight.set(e.targetId, ms);
          if (kind === 'magic') {
            view.bursts.spawn(to, PALETTES.magic, now + ms, {
              count: 16,
              speed: 1.4,
              durationMs: 450,
              lift: 0.9,
            });
          }
          if (kind === 'rock') {
            view.bursts.spawn(to, PALETTES.rock, now + ms, {
              count: 10,
              speed: 1.1,
              durationMs: 350,
              lift: 0.6,
            });
          }
          if (explosive) {
            splashDelay = ms;
            view.bursts.spawn(to, PALETTES.explosion, now + ms, {
              count: 30,
              speed: 2.6,
              durationMs: 600,
            });
          }
          break;
        }
        case 'death': {
          const delay = killDelay(e.entityId);
          view.entities.markDeath(e.entityId, now + delay);
          if (e.entityId === state.selfId) {
            crumb('death', { zone: state.zone.id, x: state.player.pos.x, y: state.player.pos.y });
          }
          const at = view.entities.positionOf(e.entityId);
          if (at && e.entityId !== PLAYER_ID) {
            view.bursts.spawn(at, PALETTES.sludge, now + delay, {
              count: 40,
              speed: 1.6,
              durationMs: 900,
              lift: 0.4,
            });
          }
          break;
        }
        case 'zoneChanged': {
          const old = view;
          view = new ZoneView(state, content, assets, cam.camera, canvas, graphics.settings);
          old.dispose();
          graphics.settle();
          // Models of the new zone not loaded yet: load them first, then redraw with them.
          const zoneIds = zoneModelIds(content, e.zoneId);
          if (!assets.ready(zoneIds)) {
            void assets
              .ensure(zoneIds)
              .catch((err: unknown) => console.warn('[assets] zone model load failed', err))
              .then(() => {
                if (state.zone.id === e.zoneId) rebuildForModels();
              });
          }
          minimap.setZone(content.zones.get(e.zoneId)!);
          hitsplats.clear();
          crumb('zone_change', { zone: e.zoneId });
          break;
        }
        case 'autosave':
          break;
      }
    }
    audio.tick(events, now, { flight, splashDelay });
    if (!online && events.some((e) => e.type === 'autosave' || e.type === 'zoneChanged'))
      hub.checkpoint();
    crumbTick();
    gavel?.tick(state.player.quests);
    if (xpThisTick.size > 0) {
      hud.xpDrop([...xpThisTick].map(([id, amount]) => ({ icon: glyph(`skill_${id}`), amount })));
    }
  };

  window.addEventListener('pagehide', () => {
    if (online) online.dispose();
    else if (!frozen) hub.checkpoint();
  });
  // pagehide left the world, so a page restored from the back/forward cache has no connection
  // (and no "disconnected" screen, since dispose dropped that listener): start again from the top.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && online) location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (!frozen && !online && document.hidden) hub.checkpoint();
  });

  if (import.meta.env.DEV) {
    // QA hook. advance(ms) steps the game clock frame by frame, even in a hidden tab.
    const advance = (ms: number) => {
      for (let t = 0; t < ms; t += 16) {
        clockOffset += 16;
        step(clockNow());
      }
    };
    Object.assign(window, {
      __game: {
        state,
        queue,
        content,
        ctx,
        view: () => view,
        advance,
        renderer,
        cam,
        feedback: feedback.handle,
        hubSdk: bridge.sdk,
        online,
        controls,
        pauseMenu,
        audio,
      },
    });
  }

  // ── Main loop: fixed 600 ms ticks (local or the server's), rendering every frame ──
  let lastFrameAt = clockNow();
  let lateCheckAt = 0;
  // Returns whether the frame counts as good for the crash guard: offline, only a frame in which a
  // tick ran cleanly does, so a tick that always throws (one frame in ~36) still trips the panel.
  const tick = (now: number): boolean => {
    const ticks = driver.advance(now);
    // Ticks that ran before a failing one keep their events; the failure ends the frame after them.
    const failure = driver.takeFailure();
    // A backlog (hidden tab, snap) plays only its newest tick's sounds and effects.
    for (const events of eventsToShow(ticks, state.tick)) {
      handleEvents(events, now);
      pendingDestination = null;
      tradeWindow?.refresh();
    }
    if (ticks.length > 0) {
      const warning = lowHp.check(state, content);
      if (warning) {
        chat.add(warning, 'warning');
        hud.pulseHp();
        audio.ui('ui.hp_low');
      }
    }
    if (godmode) applyGodmode(state);
    if (failure) throw failure.error;
    return ticks.length > 0 || !local || local.frozen;
  };
  const draw = (now: number): void => {
    const alpha = driver.alpha(now);
    const dt = frameSeconds(lastFrameAt, now);
    lastFrameAt = now;
    const p = state.player;

    view.entities.update(state, alpha, dt, now);
    const others: RemoteActor[] = online ? [...online.replica.others.values()] : [];
    if (online) {
      view.entities.updateOthers(others, alpha, dt, now);
      nameplates.update(
        others
          .filter((o) => o.kind === 'p')
          .map((o) => {
            const pos = view.entities.positionOf(o.id);
            const lift = view.entities.heightOf(o.id) + 0.3;
            return {
              id: o.id,
              name: o.name,
              say: heard.above(o.id, o.overhead, online.replica.tick),
              at: pos ? view.entities.toScreen(pos, lift, cam.camera, canvas) : null,
            };
          }),
      );
    }
    const keys = keyboard.cameraAxes();
    const stick = pad.camera();
    const both = (a: number, b: number) => Math.max(-1, Math.min(1, a + b));
    if (stick.zoom !== 0) cam.zoom(stick.zoom * PAD.zoomWheelPerSec * dt);
    cam.update(
      dt,
      { yaw: both(keys.yaw, stick.yaw), pitch: both(keys.pitch, stick.pitch) },
      view.entities.playerPosition,
    );
    frameWorld(dt);
    audio.frame(now);
    audio.pollGamepads();
    cross.update(now);
    view.bursts.update(now);
    view.tracers.update(now);
    view.marks.update(now);
    const hint = hintTarget();
    view.hint.update(hint?.pos ?? null, hint?.height ?? 0, now / 1000);
    updateHoverTooltip(now);

    const screenOf = (id: string) => {
      const pos = view.entities.positionOf(id);
      return pos
        ? view.entities.toScreen(pos, view.entities.heightOf(id) * 0.5, cam.camera, canvas)
        : null;
    };
    hitsplats.update(now, screenOf);
    overhead.update(
      p.overhead?.text ?? null,
      view.entities.toScreen(view.entities.playerPosition, UI.overheadHeight, cam.camera, canvas),
    );
    shouts.update(
      state.zone.enemies.flatMap((e) => {
        const pos = e.overhead && view.entities.positionOf(e.id);
        if (!e.overhead || !pos) return [];
        const above = view.entities.heightOf(e.id) + 0.15;
        return [
          {
            id: e.id,
            text: e.overhead.text,
            at: view.entities.toScreen(pos, above, cam.camera, canvas),
          },
        ];
      }),
    );

    // A stalled download may hold up `ensureAll` for good: swap in what did land.
    if (now - lateCheckAt > UI.lateModelsMs) {
      lateCheckAt = now;
      if (assets.hasLate) rebuildForModels();
    }
    hud.update(state);
    minimap.draw({
      playerX: view.entities.playerPosition.x,
      playerZ: view.entities.playerPosition.z,
      yaw: cam.yawRad,
      npcs: [...state.zone.npcs, ...state.zone.enemies.filter((e) => e.respawnAt === null)],
      groundItems: state.zone.groundItems,
      players: others.filter((o) => o.kind === 'p'),
      destination: pendingDestination ?? p.path.at(-1) ?? null,
    });
    // Both trade with the inventory, which the phone layout keeps in a drawer.
    sidePanel.needInventory(p.interface?.kind === 'bank' || p.interface?.kind === 'terminal');
    dialogue.update(currentDialogue());
    if (driver.settled()) dialogue.settle();
    bank.update(p.interface?.kind === 'bank', p.bank);
    terminal.update(
      p.interface?.kind === 'terminal' ? p.interface.shopId : null,
      p.currencies.tickets,
      hub.shopStatus(),
    );
    void onlineExchange?.resume();
    exchange.update(
      p.interface?.kind === 'exchange',
      p.currencies.tickets,
      onlineExchange ? onlineExchange.amounts() : hub.exchangeAmounts(),
      onlineExchange ? onlineExchange.isPending() : p.ledger.exchange !== null,
      state.hubSession.verseCapLeft,
      onlineExchange ? onlineExchange.available() : false,
      onlineExchange?.ended(),
      onlineExchange?.undecided(),
    );
    const build = buildState(content, ctx, state);
    buildWindow.update(build.name, build.choices);
    inventory.update(p.inventory);
    skills.update(p.skills, p.unlocks);
    combat.update(state);
    equipment.update(state);
    summoning.update(state);
    quests.update(state, currentHint(state, ctx));
    journal.update(state);
    view.draw(renderer, cam.camera);
  };
  // The graphics level may cap the pictures per second. Only the picture waits, never the ticks.
  const run = pacedStep({ tick, due: (now) => pacer.due(now, graphics.settings.maxFps), draw });
  const step = (now: number): boolean => {
    audio.setPaused(frozen || pauseClock.paused);
    return frozen || pauseClock.paused ? true : run(now);
  };
  // Always reschedules, even when a frame throws (game/crash.ts); a failing tick ends that frame.
  // A tab lock (frozen) is a deliberate stop.
  const frame = createFrameLoop(
    (t) => {
      graphics.frame(t);
      partyCard?.update(busyForParty, fight.check(state, performance.now()));
      return step(t + clockOffset);
    },
    { stop: () => frozen },
  );

  feedback.attach({
    state,
    mode: online ? 'online' : 'offline',
    world: session?.world ?? null,
    // An online world cannot stop. Offline the whole game holds still: no ticks and no frames,
    // and on resume the game clock is wound back by the time the window was up, so tick timing,
    // animations and effects carry on from the exact moment they stopped (game/pause.ts; the
    // game menu shares the same clock, so the two can overlap).
    pause: () => (online || frozen ? false : pauseClock.hold()),
    resume: (token) => {
      if (typeof token === 'function') (token as () => void)();
    },
    render: () => renderer.render(view.scene, cam.camera),
    inputHeld: (held) => {
      feedbackOpen = held;
      if (!held) return pad.resume();
      keyboard.release(); // a key held when the window opened never gets its keyup
      releaseTouches();
      hover = null;
      tooltip.hide();
      pad.suspend(() => feedback.handle.close());
    },
  });
  if (frozen) return;
  if (godmode) {
    applyGodmode(state);
    persist();
    chat.add(`Godmode: ${GODMODE.tickets.toLocaleString('en-US')} Tickets.`, 'game');
  }
  requestAnimationFrame(frame);
  audio.startWorld();
  // Every other zone's models, in the background. A model drawn as a placeholder meanwhile (a zone
  // entered early, or an id the zone walk missed) is swapped in by rebuilding the view once.
  void assets
    .ensureAll()
    .catch((err: unknown) => console.warn('[assets] background model load failed', err))
    .then(rebuildForModels);

  /** Redraws the view (and forgets chat-head portraits) if something was drawn as a placeholder. */
  function rebuildForModels(): void {
    if (assets.takeMissed().size === 0) return;
    const old = view;
    view = new ZoneView(state, content, assets, cam.camera, canvas, graphics.settings);
    old.dispose();
    graphics.settle();
    heads.clear();
    hitsplats.clear();
  }
}

/** The build window's title and choices for the open hotspot, if any. */
function buildState(content: Content, ctx: SimContext, state: GameState) {
  const ui = state.player.interface;
  const ref = ui?.kind === 'build' ? findEntity(state, ui.targetId) : null;
  if (ref?.kind !== 'object') return { name: null, choices: [] };
  const def = content.objects.get(ref.instance.defId)!;
  const built = builtOption(state, def, ref.instance);
  return {
    name: def.name,
    choices: def.builds.map((option) => ({
      option,
      problem: buildProblem(state, ctx, option),
      built: built?.id === option.id,
    })),
  };
}

function describeEntity(ctx: SimContext, state: GameState, entityId: string): EntityInfo | null {
  const ref = findEntity(state, entityId);
  if (!ref) return null;
  const content = ctx.content;
  const id = entityId;
  const actions = entityActions(state, ctx, ref);
  switch (ref.kind) {
    case 'npc': {
      const def = content.npcs.get(ref.instance.defId);
      return def ? { id, name: def.name, examine: def.examine, actions, kind: 'npc' } : null;
    }
    case 'enemy': {
      const def = content.enemies.get(ref.instance.defId);
      return def
        ? {
            id,
            name: def.name,
            examine: def.examine,
            actions,
            kind: 'npc',
            level: def.level,
          }
        : null;
    }
    case 'ground': {
      const item = content.items.get(ref.instance.itemId);
      if (!item) return null;
      const qty = ref.instance.qty > 1 ? ` (${ref.instance.qty})` : '';
      return { id, name: `${item.name}${qty}`, examine: item.examine, actions, kind: 'item' };
    }
    case 'object': {
      const def = content.objects.get(ref.instance.defId);
      if (!def) return null;
      const built = def.role === 'hotspot' ? builtOption(state, def, ref.instance) : null;
      const look =
        ref.instance.depletedUntil !== null && def.depleted ? def.depleted : (built ?? def);
      return { id, name: look.name, examine: look.examine, actions, kind: 'object' };
    }
  }
}

/**
 * Another player or their Sproto in the right-click menu and tooltip. `blocks`: the hub has blocks
 * and reports, so an ignore is a block in every game and is called that.
 */
function describeOther(o: RemoteActor | undefined, blocks: boolean): EntityInfo | null {
  if (!o) return null;
  if (o.kind === 's') {
    return {
      id: o.id,
      name: 'Sproto',
      examine: "Someone else's Sproto.",
      actions: [],
      kind: 'npc',
    };
  }
  return {
    id: o.id,
    name: o.name,
    examine: `${o.name}, a fellow President. Everyone here is the same President, in their own gear.`,
    actions: [
      'Trade with',
      'Message',
      'Add friend',
      ...(blocks ? ['Block', 'Report'] : ['Ignore']),
    ],
    kind: 'player',
    level: o.combatLevel,
  };
}

function showChat(chat: Chat, c: ChatOut, me: string, menu?: (x: number, y: number) => void): void {
  switch (c.ch) {
    case 'public':
      chat.add(c.text, 'public', c.from || me, c.quick, undefined, menu);
      return;
    case 'pm_in':
      chat.add(
        c.text,
        'private',
        `From ${c.from}${c.world ? ` (world ${c.world})` : ''}`,
        c.quick,
        c.from,
        menu,
      );
      chat.replyName = c.from;
      return;
    case 'pm_out':
      chat.add(c.text, 'private', `To ${c.to}`, c.quick, c.to);
      return;
    case 'trade':
      chat.add(c.text, 'trade');
      return;
    case 'system':
      chat.add(c.text, 'game');
      return;
  }
}

const KICK_TEXT: Record<string, string> = {
  sim_mismatch: 'This world runs a newer version of the game. Reload to update.',
  flood: 'You were disconnected for sending too much, too fast.',
  superseded: 'You logged in somewhere else.',
  already_online: 'You logged in on another world.',
  world_full: 'That world is full.',
  shutdown: 'The world is restarting.',
  connection_lost: 'The connection to the world was lost.',
  load_failed: 'Your character could not be loaded, so it was left as it is. Try again later.',
};

/**
 * The world is gone: say why, and offer the way back (to who came with their party), signing in
 * (when that helps), the main menu (world select), the hub, Controller settings and Full screen.
 */
function showKick(reason: string, menu: StandardActions & { back?(): void }): void {
  const box = document.createElement('div');
  box.className = 'world-select menu-screen kicked';
  const panel = document.createElement('div');
  panel.className = 'panel';
  box.role = 'alertdialog';
  box.ariaModal = 'true';
  const text = document.createElement('p');
  // The world can notice the end of the session before the SDK does, and it keeps the character then.
  // 'session_closed' is this page's own (HubTransport): the hub refused the login for good.
  const ended = reason === 'session_expired' || reason === 'session_closed';
  text.textContent = ended
    ? sessionEndedText(reason === 'session_closed' ? 'unsaved' : 'world')
    : (KICK_TEXT[reason] ?? `Disconnected (${reason}).`);
  const options = document.createElement('div');
  options.className = 'menu-options';
  if (menu.back && !ended) {
    const back = document.createElement('button');
    back.dataset.option = 'back-to-party';
    back.textContent = "Back to your party's world";
    back.addEventListener('click', menu.back);
    options.append(back);
  }
  options.append(...standardButtons('disconnected', menu));
  panel.append(text, options);
  box.append(panel);
  box.ariaLabel = text.textContent;
  document.body.append(box);
}

function greetOnline(chat: Chat, session: OnlineSession, blocks: boolean): void {
  chat.add(PARODY_NOTICE, 'examine');
  chat.add(`Welcome to world ${session.world}, ${session.driver.welcome?.name ?? PRESIDENT_NAME}.`);
  const [talk, reply] = isTouch()
    ? ['tap the chat line to talk', 'tap a message to reply']
    : ['Enter to talk', 'Tab to reply'];
  chat.add(
    `Chat: ${talk}, /m name text for a private message (a name with a space goes in quotes), ${reply}. ${words('Right-click a player to trade, message or add them as a friend.')}`,
  );
  if (blocks) chat.add(words('Right-click a player or their chat line to block or report them.'));
}

const UNSAVED_VISIT =
  'The hub did not answer, so this game is not being saved. Return to the hub to play your own save.';

const OLD_SAVE = 'An older save with more progress was found. Settings can restore it.';

function greet(chat: Chat, load: LoadResult, owner: SaveOwner, oldSave: boolean): void {
  const { status } = load;
  if (owner.kind === 'pending') chat.add(UNSAVED_VISIT, 'warning');
  if (status === 'loaded') {
    chat.add(`Welcome back, ${PRESIDENT_NAME}. Your progress has been restored.`);
    if (load.restored)
      chat.add('Your last save could not be read, so an older one was loaded.', 'warning');
    if (load.state && hasKept(load.state.player)) chat.add(KEPT_NOTICE, 'warning');
    if (oldSave) chat.add(OLD_SAVE, 'warning');
    return;
  }
  if (status === 'unreadable') {
    chat.add(
      'Your save could not be read, so a new term has begun. (The old save was kept as a backup.)',
      'warning',
    );
  }
  if (oldSave) chat.add(OLD_SAVE, 'warning');
  chat.add(PARODY_NOTICE, 'examine');
  chat.add(`Welcome to The Treasury, ${PRESIDENT_NAME}.`);
  chat.add(
    'ATTENTION ATTENTION: Follow the yellow arrow and the Quests tab. Morelight, your Chief of Staff, is waiting by the main path.',
  );
}

// Uncaught errors and rejections share the loop's counter; the panel opens once the game pauses.
crashGuard.install(window, document);
crashGuard.onFatal((report) => showCrashPanel(report));

// A failed boot (for example one asset that will not load) shows the same panel, with the error
// and a Retry button.
boot().catch((err: unknown) => crashGuard.report(err, 'boot'));
