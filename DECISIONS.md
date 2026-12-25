# Decisions

Choices made where DESIGN.md was silent or ambiguous, following "the simplest option that fits
OSRS conventions". Newest at the bottom of each section.

## Simulation

- **Tick order.** inputs → movement → actions (skilling, Talk-to) → regen/timers → economy →
  autosave. DESIGN.md's order has no explicit skilling step; actions run right after movement so a
  player who arrives this tick starts acting this tick. Combat, Sproto AI, bosses and random events
  will slot in after actions. Run-energy regen lives in the movement step because it depends on
  whether the player ran that tick.
- **Intents** are queued by the client and applied at the start of the next tick, in order, so the
  last walk/interact click in a tick wins. Every intent is validated (unknown target, or an action
  the target doesn't offer, is ignored), which is the shape the Phase 5 server needs.
- **Pathfinding cost.** Every step, straight or diagonal, costs one tick, so paths minimize step
  count. Diagonals cost 11 vs 10 for straights only to break ties. Clicking an unreachable or
  blocked tile walks to the closest reachable tile (OSRS behavior).
- **Interaction range.** Objects and NPCs are used from tiles that share an edge with them (no
  diagonal use), like OSRS scenery.
- **NPCs don't block paths** (changed 2026-10-28). Players walk through NPCs, as in OSRS. Idle
  NPCs wander one tile at a time within `wanderRadius` of their spawn, never onto the player or
  another NPC, and stand still while the player is using or talking to them.
- **Entity ids** are placement indices in the zone (`o12`, `n0`). Saves key object depletion by
  these ids, so reordering a zone's `objects` array only resets depletion timers. Harmless.
- **Run energy** is 0–100. Running only happens when at least 2 steps remain; the last single
  step is walked and doesn't drain energy. Energy hitting 0 turns run off.

- **Open interfaces close on movement.** Walking or starting another action closes the bank and
  any dialogue, as in OSRS.

## Bank, items, chat

- **Bank pulled forward from Phase 3** (approved by the owner on 2026-10-28). Booths are in the
  Treasury hall. Every item stacks in the bank; empty stacks are removed (no placeholders);
  400 distinct stacks. Save format moved to v2 with a v1 → v2 migration that adds an empty bank.
- **Ground items** are not saved (like OSRS items vanishing on logout) and despawn after 300 ticks.
  Stackables merge into one pile per tile; non-stackables get one pile each. "Take" walks onto
  the tile.
- **Public chat** is an intent, so the Phase 5 server can relay it. Max 80 characters, whitespace
  collapsed, shown above the head for 5 ticks. Typing anywhere starts a message.
- **NPC dialogue** shows one line at a time in a box over the chat log. It reads the NPC's linear
  `lines` until node-graph dialogue arrives in Phase 3. NPC lines no longer go to the chat log.
- **Optimistic UI.** Inventory swaps and closing the bank show immediately; the next tick
  confirms them. Everything else waits for the tick, like OSRS.

## Mining

- **Output** is "hash" items (Scrap/Warm/Molten Hash), non-stackable like OSRS ore, so a full
  inventory stops mining. Hash is sold for $BITCOIN at the Terminal.
- **Success** per attempt = `successAtReq + (level − levelReq) × successPerLevel`, capped at
  `successMax`; one attempt every 3 ticks. Depletion chance and respawn time are per rack in
  `skills.json` (dusty racks deplete 50% of the time so the tutorial area flows).
- **Drop** destroys the item. Ground items come later.

## Economy

- **Price** is a multiplicative random walk: each update multiplies by `exp(drift + σ·N(0,1))`,
  so drift and volatility are log-returns. Start price $0.0691, floor $0.0069.
- **recentBossWins / recentDumps** decay by ×0.98 each price update. Both are 0 in Phase 1.
- **Ticker % change** is measured across the 200-point history window.

## Client

- **Tick loop** runs inside `requestAnimationFrame` with an accumulator. It pauses while the tab is
  hidden and resumes without a catch-up burst (more than 5 missed ticks resets the clock). Offline
  progress is Opal charging in Phase 3.
- **Low-res rendering** sets the WebGL pixel ratio to 0.55 of CSS pixels and lets CSS
  `image-rendering: pixelated` upscale it. Same result as a render target with less code.
- **Context menu** opens on right-button release, so a right-drag can rotate the camera instead.
  It lists every entity under the cursor (actions first, then Walk here, then each Examine), and
  left-click runs the top option, as in OSRS.
- **Minimap** is a 2D canvas drawn from the tile data (terrain colors, blocking objects, dots),
  not a second WebGL camera: cheaper, crisp, and no extra draw calls. It turns with the camera.
- **Hitpoints orb** shows the Hitpoints level until combat adds damage in Phase 2.
- **Esc** closes windows and returns the side panel to Inventory (an OSRS setting).
- **Inventory** left-click is Examine (there is no "Use" yet); shift-click drops.
- **Talk-to** prints the NPC's `lines` in chat until the dialogue system arrives in Phase 3.
- **Saves** store only persistent data; path and current action are dropped. On load, unknown
  items/skills are dropped, new skills get their start level, and an unwalkable position falls
  back to the spawn. An unreadable save is copied to `peoples-bitcoin.save.unreadable` instead of
  being silently lost.
- **Dev hook.** In dev builds only, `window.__game` exposes `{ state, queue, content }` for
  debugging.

## Art & UI

- **Original look.** OSRS conventions are used (600 ms tick, XP formula, "Choose Option" menu,
  object/NPC name colors), but no OSRS assets, fonts or UI art. Fonts are Press Start 2P (headers)
  and VT323 (body).
- **UI icons** (tabs, skills, run orb) are emoji `glyph` entries in the asset manifest, so they are
  swappable like any other placeholder.
- **GLB paths** in the manifest are relative to `src/assets/` and resolved with
  `import.meta.glob`, matching DESIGN.md's folder layout.
- **Zone size.** The Treasury is 40×40 (DESIGN.md says "e.g. 64×64"); that's enough for the
  tutorial area.

## Tooling

- **Sim purity is enforced**, not just intended: `tsconfig.sim.json` type-checks `src/sim` without
  DOM types, and ESLint forbids `three`, `render`, `ui` and `input` imports there. That pass covers
  `src/sim` and `src/config` only. `tests/` is checked by `tsconfig.json`, because the hub and
  tooling tests use DOM, Node and Vite types.
- **Dev preview port.** `.claude/launch.json` uses port 5181 because 5173 was taken by another
  local project. `npm run dev` still defaults to 5173.

## Skill web, combat, tutorial (2026-10-28)

The owner's revisions are recorded at the top of DESIGN.md. Choices made while building them:

- **Multiple zones.** `GameState.zone` is the zone you're in; zones you've left stay in
  `otherZones` for the session, so loot and death piles persist while you're away. Only the
  current zone simulates. Zones, enemies, ground items and the active Sproto aren't saved.
- **Portals and gates are objects.** Portals (`role: portal`) carry a `to` in the zone placement;
  barricades (`role: gate`) sit in a wall and move you to the mirrored tile on the other side.
  Both can require an unlock flag (`boss:<enemyId>`, `bunker`).
- **Combat math** follows DESIGN.md §8 with OSRS formulas: effective level = level + 8 + style
  bonus; accuracy roll × triangle modifier; max hit = floor(0.5 + eff × (damage + 64) / 640);
  damage 0..max on a hit. Defense trains both from Block/Longrange and from damage taken.
  Enemies use the same math; they ignore players above 2× their level unless they're bosses.
- **Common ammo** is one item (Rounds) in the ammo slot. Explosive cannons take no ammo slot; they
  fire the best Hash in the inventory (Molten > Warm > Scrap) and splash enemies within 1 tile for
  up to half the max hit. Out of ammo means the gavel.
- **Death** drops the whole inventory where you fell (DESIGN.md says configurable:
  `DEATH.dropInventory`); equipment is kept. You wake at the bunker bed if built, else the
  Treasury.
- **Combat level** = 0.25 × (Defense + Hitpoints + Summoning/2) + max(0.65 × Melee,
  0.325 × floor(1.5 × Shooting)); starts at 3 like OSRS.
- **Prices** are USD in shops.json; the Terminal charges ceil(USD / price) $BITCOIN and pays
  floor(value / price). Item `value` is what the Terminal pays (gear ≈ 40% of its price).
- **Lobbying** pays USD-denominated $BITCOIN per success; 20% of successes are blackmail.
- **Spin** failures destroy the scandal (no junk items, per "everything is useful").
- **Tutorial** steps complete in any order; each tutor gives the tool for their skill. New saves
  start with it active; upgraded saves get it too. Bunker Down is ordered: talk, then deliver.
- **Sprotos** use DESIGN.md §9's priorities (assist > defend > follow); one at a time; a fallen
  Sproto has a short cooldown; specials cost Summoning points that regenerate.
- **Bunker production** counts game ticks, so farms fill only while you play (offline progress
  is Opal charging, Phase 3).
- ~~Sprites are camera-facing billboards~~ (replaced in 0.4.0: they leaned into walls when the
  camera turned).
- **Save v3** renames `command` XP to `summoning` and adds HP, equipment, quests, unlocks and the
  bunker.

## 3D characters, quests and dialogue (0.4.0)

- **Models built in code, not generated.** The owner chose low-poly models made in code over
  Higgsfield image-to-3D (~1,000 credits, unrigged meshes from pixel art). Looks are data (the
  manifest's `look`), styled to match the existing sprites, which stay as UI art.
- **Animation is procedural** (`animate.ts`): the walk cycle advances with distance travelled, so
  feet don't slide; joints ease toward a target pose each frame. Attacks, hits and deaths are
  timestamps on the view, so the sim stays free of animation state.
- **One `attack` event** (`melee`, `gun`, `explosive`) replaced `projectile`, so melee swings
  animate; tracers still draw for guns.
- **What the player holds:** the wielded weapon; the best tool for the skill while skilling (OSRS
  shows the pickaxe while mining); the fallback gavel while fighting unarmed or out of ammo.
  Armor rebuilds the model when the worn head/body/legs change.
- **Ground items** lie flat on their tile instead of standing up as billboards.
- **Construction** builds are instant in the sim, so the hammering is a short visual burst on
  Construction XP.
- **Training yard:** the Sludgeling pen became a yard with Spam Bots (level 1) and Comment Trolls
  (level 4), all passive. The tutorial adds a Comment Troll step.
- **Morelight**, Chief of Staff, is a fictional character from the owner's written description
  (tall, fair, mustache); per Hard Rule 2 nothing was modeled on a photo. He opens the tutorial
  and gives the main quests.
- **Dialogue variants** pick lines by quest status and, optionally, by the quest's next step
  (`step`), first match wins. Variants are chosen after quest progress runs, so the talk that
  finishes a quest already uses the after-quest lines. Lines can be the player's replies
  (`{ "player": "..." }`); there are no choices yet.
- **Quest prerequisites:** `requires` lists quests that must be complete before `startNpc`
  offers one. A quest never starts on the same talk that completes its prerequisite, so the
  turn-in and the next briefing are separate conversations.
- **Main questline:** Sludge Duty → Name Calling → Motion Denied, one per Trenches boss, worth
  2/2/3 quest points (tutorial and Bunker Down 1 each, 9 total).
- **Chat heads** are rendered from the 3D models into an offscreen target on the main renderer
  (no second WebGL context) and cached as images.

## OSRS feel pass (0.4.0)

An audit compared movement and interface with OSRS; these choices came out of it.

- **Clicks act on press** (left: default action; right: the menu). Right-drag no longer rotates
  the camera (DESIGN.md §2 said it did): middle-drag, arrow keys and a sideways trackpad swipe do.
- **Enemies chase with direct steps** (diagonal, else x, else y), not A\*, so walls block them
  and safespots work; they aggro only with line of sight. A\* is kept for the player, Sprotos and
  enemies walking home.
- **Leash:** enemies never step more than `ENEMIES.leashRange` from spawn and hold at the edge.
  Fights with no attack either way for `ENEMIES.giveUpTicks` are dropped; enemies heal 1 HP per
  `COMBAT.hpRegenEveryTicks` (no instant full heal).
- **Single-way combat** everywhere except boss fights (bosses and their adds are multi-way): an
  enemy can't attack you within `COMBAT.singleWayTicks` of another enemy's attack. The player
  is not stopped from attacking a second enemy.
- **Auto Retaliate** (saved, save v4) also interrupts skilling and closes menus, as in OSRS.
- **Death** plays for `DEATH.respawnDelayTicks` ("Oh dear, you are dead!"); inputs are ignored
  and enemies drop you while you fall.
- **Projectile timing is visual only.** Damage still lands on the tick; the client delays the
  hitsplat, flinch, death fall and explosion until the shot arrives (`RENDER.projectile*`).
  Shots leave the posed model's muzzle or staff tip. The Champion's rock leaves the held rock's
  position when the throw animation releases it. Models without a launch point use body height.
- **Terminal** left-click is Value; buying is in the right-click menu, like OSRS shops.
- **Bosses stay one tile** in the sim; their models were scaled down to fit it rather than adding
  multi-tile enemies.

## Quests, items and Higgsfield characters (0.5.0)

- **Hard Rule 2 exception (owner):** the President is "President Obama", a satirical low-poly
  caricature. A parody notice (`PARODY_NOTICE` in `branding.ts`) shows at the start of a new game
  and in Settings. No other real people; nothing reads as a real endorsement.
- **One story:** since the Lockdown the Treasury's gates are sealed and every quest points at
  getting out. The skill quests each earn a part for the old Teleport Chamber north of the
  Trenches; **The Way Out** needs Bunker Down, Motion Denied and all four skill quests, and ends
  by stepping through the Chamber into a new zone, The World Out There.
- **Dialogue choices** are OSRS "Select an Option" menus (keys 1–5). The chosen line is echoed as
  the player's reply. A choice can be a quest trigger (`choice`), grant `choiceRewards`, and is
  saved (save v5) so later lines can depend on it (`choice` on NPC variants).
- **Use X → Y** reads `uses.json`; an entry can be limited to a quest step. Anything else gets
  "Nothing interesting happens." The player walks to the target first, as with any interaction.
- **Quest-only enemies** sleep (no spawn, no respawn) whenever their quest isn't at the right
  step. **Quest-only drops** (`questDrops`) roll only while the quest needs them.
- **Drinks** boost like OSRS potions: `levels + pct × base level`, for a fixed time; drinking
  again re-applies the boost instead of stacking. Requirements and rolls use the boosted level.
- **Teleports:** tickets are used up; quest teleports (Teleprompter, Chamber Key) are reusable
  with a cooldown. Teleporting takes `TELEPORT.delayTicks`, during which the player can't act.
- **Outfits:** each skilling piece adds a small XP bonus to its skill, plus a set bonus for all
  `OUTFITS.setPieces` pieces. New neck, hands and feet slots hold the extra gear.
- **Out of ammo** the gun becomes a club: melee with its bonuses scaled by `COMBAT.bashScale`, no
  faster than `COMBAT.bashMinSpeed`. The gavel only shows with no weapon at all.
- **Characters from Higgsfield (owner):** every NPC, enemy and Sproto is a Higgsfield model.
  Each starts as a concept in one locked style prompt (an early-2000s low-poly MMO look: slit
  eyes, shard hair, barrel chest, mitten hands, A-pose) so the cast matches without copying any
  real game's characters. Concepts go through Tripo image-to-3D (about 3k triangles), then the
  Meshy auto-rig. Creatures without arms and legs stay unrigged and hop like any static model.
- **Rigged GLBs use the procedural animation,** not clips: invisible proxy joints sit where the
  bones are, `animate.ts` poses them like a code-built humanoid, and each frame copies their
  rotation onto the bones (arms turned down out of the A-pose first). One animation system
  covers both kinds of character, and held gear and worn armor attach to the bones.
- **Rig height is the in-game height:** each character was rigged at the height its code-built
  version stood, so manifest scales are 1 (Morelight keeps 1.16 to stay tall). Held gear scales
  with height against a 1.83-unit human, so Sprotos carry Sproto-sized guns. The manifest
  `look` still supplies held gear (`left`, `right`) and `pose`; the mesh shows everything else.
- **Tripo exports face +x;** Meshy's rigger expects +z and builds a broken skeleton otherwise.
  `tools/turn_glb.py` turns each mesh and stands it on the ground before rigging.
  `tools/shrink_glb.py` cuts textures to 512 px JPEG (about 270 KB per character).

## Owner fixes after 0.5.0

- **$BITCOIN is the only currency** (owner). The BTC wallet is gone and DESIGN.md Hard Rule 1
  now bans real coins by name. The BTC Shard became the Hash Crystal (same drops and price). The
  Wrong-Namers' gag is that they call the coin **$BITCON** ("it's a con"), and the planned final
  raid boss BTC Prime is now The Old Coin. Save v6 converts old saves.
- **Running like OSRS** (owner: "the running is very awkward"). The gait does one footfall per
  tile walking or running, so a run is one full stride cycle per tick (it was 1.5 footfalls per
  tile, a sprinter's cadence). The run has its own cycle: forward lean, bent elbows pumping
  against the legs, a heel kick behind, a nearly straight reaching leg, and its low point
  mid-stance (the walk peaks mid-stance, like an inverted pendulum). A pistol or club is carried
  low and forward. Two-handed guns are carried and bob.
- **Turning at the OSRS rate:** half a turn in 0.64 s (`RENDER.turnSpeed`), down from about
  0.26 s. As in OSRS, the run cycle waits until the actor faces where it's going; while it turns
  it steps along at the walk cycle.
- **Arrow keys:** left turns the view left, as in OSRS (it was reversed).
- **Adult audience** (owner, 2026-10-28): the game is for adults (18+). DESIGN.md Hard Rule 4 now
  allows crude meme humor (the owner's COOM vials) but still nothing explicit and no gore. The
  parody notice says "for adults (18+)".

## The Trenches escape story

- **Backstory:** on the first day of the Lockdown, twelve people called Expedition One dug the
  Trenches north toward an old Teleport Chamber. They found it dead. Their Captain wouldn't
  accept it and has run laps in front of it ever since, so nobody else would see it fail. Their
  lookout, the Scout, came back down and has waited at the bottom ever since.
- **Each boss is a reason people stay in:** the Sludge Mother is the Lockdown's panic pooled up,
  the Wrong-Namers say there is no outside ("it's all $BITCON"), and Captain Motion is motion
  without progress. His defeat line ("The Chamber's dead. I ran so nobody would see.") sets up
  The Way Out's four parts.
- **Enemies talk** (`EnemyDef.barks`): a line as a fight starts, one below half HP, one when
  beaten, in the chatbox and over their heads (OSRS-style shouts). Lines are picked by tick and
  id, not the RNG, so they never change combat rolls.
- **Lore along the way:** signs and crates in the Trenches tell Expedition One's story through
  Examine (the OSRS way), and the barricades' locked messages say what's behind them. Signposts
  take their two lines of text from the manifest `label`.
- **The Scout** answers questions through a "Select an Option" menu and has lines for every
  stage of the escape, through The Way Out.

## Moonward Academy (0.6.0)

- **An original wizard school** (owner asked for one "like Hogwarts"). Hogwarts is trademarked and
  Hard Rule 3 bans the wizard boy, so Moonward Academy of Applied Wizardry has its own names, no
  houses and no characters from any book. Its story mirrors the Treasury's: the Bursar wove the
  endowment into a rug and pulled it (the Rugmancer), so the President, who knows lost
  treasuries, gets the job.
- **Found after The Way Out:** a rowboat in The World Out There ferries you across the lake, so
  the escape story leads straight into it.
- **Staffs are guns that fire COOM** (owner): ranged weapons that train Shooting and use the same
  styles. COOM is an ammo-slot item with `ammoType: coom`; guns only fire Rounds and staffs only
  fire COOM. Out of COOM, you bash with the staff. Spells fly as glowing orbs (attack style
  `magic`), and wizard enemies (`EnemyDef.magic`) cast them too.
- **Five Higgsfield wizards** (owner: only five). The Archmage, the Staffwright, the Apprentice,
  the Battlemage and the Rugmancer; students and Professor Ironcloak reuse the Apprentice and
  Battlemage models, so the academy is full of wizards on five models.
- **More than one shop:** a terminal object can name its `shop` (default the Trading Terminal),
  and the shop window shows that shop's stock. The Staffwright's Stall sells staffs, COOM, the
  Moonward hat and robe, Soundbites and Hopium Soda; every shop's prices end in 69.
- **Moonward Enrollment** (3 quest points): the Archmage hands you a staff and COOM, then you win
  a duel, break the spell on a Battlemage, and beat the Rugmancer, who only wakes in his tower
  when the quest gets to him. Reward: the Archmage's Staff.

## Quest bosses and the weapons they fear (0.6.0)

- **Every quest has a boss** (owner) that fears one weapon (or a style), and the quest's dialogue
  hints at it without naming it. `EnemyDef.weakTo` lists the weapon ids or attack styles; anything
  else does `BOSSES.offWeaponScale` (10%) of its damage on average (owner: "others do little
  damage"; rounded at random, since flooring turned every small hit into 0). The boss says so once per weapon (a `resist` bark and a
  warning), and Sprotos barely scratch it, so the puzzle can't be skipped.
- **The bosses and their weapons** (hint in brackets): Sergeant Sandbag, tutorial, any ranged
  weapon ("gavels bounce off"); the Building Inspector, Bunker Down, Campaign Pistol ("standard
  issue"); the Sludge Mother, Confetti Shotgun ("hits everywhere at once, she hates a party");
  the Wrong-Namer Chief, a gavel or the Veto Hammer ("call the room to order"); Captain Motion, Treasury Rifle ("reach
  across the trench; long range, longer paperwork"); the Rogue Process, Press Pass SMG or
  Minigun ("flood it"); the Gatecrasher, explosive cannons ("fireworks"); the Corporate Raider,
  Briefcase Bludgeon ("heavy paperwork"); the Pundit, Ballot Blaster ("count every vote"); the
  Lockdown Warden, Veto Hammer or Golden Veto Cannon ("laws fall to a veto"); the Rugmancer,
  Hopium Staff ("only hope unravels doubt").
- **New bosses reuse the cast's models** (owner): the Sandbag wears the Drill Sergeant, the
  Inspector the veteran lobbyist, the Gatecrasher a big Party Crasher, the Raider the junior
  lobbyist, the Pundit a big Heckler, and the Warden the Dump Golem.
- **Quest steps:** new bosses get a kill step (Bunker Down then ends with a talk to the
  Contractor; Hostile Takeover ends on the Raider). The Chamber unlocks when the Warden falls,
  not when it's fueled, so nobody walks past him.
- **"The way forward is open"** now only shows for bosses that guard a barricade.
- **Sergeant Sandbag** is a gentle dummy: 8 HP, hits for at most 1, always in the training yard.
  He isn't a `boss` (farming him moved the market).

## Gameplay, dialogue and story QA (0.6.1)

Three audits (gameplay duels in the real sim, every NPC variant, the story as a player meets it).

- **Market:** only a boss's _first_ win counts toward `recentBossWins`; respawning bosses can't
  be farmed to pump the price.
- **Bosses tuned to the level their weapon unlocks** (duels, auto-eating): the Lockdown Warden
  (420 → 240 HP) at Melee 40, the Wrong-Namer Chief (220 → 160 HP, defense 30) at Melee 25–30
  with the Iron Gavel, Captain Motion (300 → 220 HP, slower) at Shooting 45, the Gatecrasher
  (170 → 70 HP; a cannon fires one non-stackable Hash per shot, so one inventory must be enough).
  The Margin Callers and a Dump Golem moved off the path to the Chamber. The Press Pass SMG is
  speed 3 (on Rapid it fired every tick and matched the Railgun).
- **Trench bosses sleep until their step,** like the quest-gated bosses: the Sludge Mother,
  the Wrong-Namer Chief and Captain Motion. Beaten, they stay beaten; the Captain sits by the
  Chamber as an NPC (zone NPCs can now `require` an unlock; they appear on your next arrival).
- **Quest items can't be lost for good** (OSRS-style): untradeables (`value` 0) stay with you on
  death, and whoever gave you a quest item hands you another if your next step needs it and you
  have none in the inventory, bank or equipment. Quest drops (the Guest List) come back from the
  quest giver.
- **Chamber fuel:** 5 Scrap Hash (was 20), to leave room for about 19 food before the Warden, who wakes the moment it is fueled; Morelight says to pack Talking Points first. Gatecrasher strength 34 → 26 (with cannon ammo filling the pack, the player died first), Diamond Hands Minigun damage 26 → 16 (it fires every tick and was 2.5× the Railgun).
- **Dialogue variants are first-match**, and talking starts the NPC's next quest before lines are
  picked. Tests now fail on a variant hidden behind an earlier one, a "quest complete" variant the
  next quest always talks over, and a variant keyed only to a "talk to me" step.
- **One timeline:** the Lockdown is about 412 days old and the President was elected inside it
  ("an election in the canteen"). A few of Expedition One came back; the Wrong-Namer Chief was
  their map-reader. The Lockdown Act is written on the sealed Treasury Gates at the south end of
  the main path.
- **Hostile Takeover** waits for Sludge Duty (the Paper-Hands live past the first barricade) and
  hands over the Exit Permit with the decision; the negatives show the Broker with the Corporate
  Raider, which is why the Raider comes.
- **Moonward's students are adults** ("mature students", postgrads), so COOM jokes never sit
  next to anything that reads as school-age. The press-conference answers are jokes rather than
  investing slogans in the President's voice.
- **American spelling** everywhere (Defense, Enrollment, Dueling, practice, unraveled).
- **NPCs who hand you something say it once:** an NPC with `repeat` lines says those instead of its
  defaults after the first talk (a `met:<npcId>` flag in `unlocks`, so the save format is
  unchanged). Quest variants still come first.
- **The price reverts to normal:** drift gains `- k4Revert * ln(price / anchorPriceUsd)` (half-life
  about 17 minutes), so the random walk stays within roughly ±25% (1σ) instead of wandering about
  ±50% an hour; a boss win still lifts it for a while.
- **A Hash Cannon keeps quest Hash:** it never fires Hash the next step of an active quest will
  take (Bunker Down's 10 Scrap Hash, the Chamber's fuel); out of spare Hash, it bashes and says why.
- **Spent quest leftovers** (Photo Negatives, Blackmail Photo) can be dropped like anything else;
  no special handling.
- **Dialogue pages (owner):** the UI measures each line against the box and splits it at word
  breaks into pages that fit, preferring a sentence end after the first third of a page. Pages are
  UI-only; the sim still sees one line, advanced after the last page.
- **Click cross (owner):** a 2D overlay at the click's screen position (the right-click point for
  menu choices), not a 3D marker on the target's tile, as in OSRS.

## Hub Tickets (2026-10-29)

- **Game id** is `peoples-bitcoin` for init, logs, and the exit fragment. hub-sdk 0.4.0
  accepts that id and exposes `spendTickets`, `sellItem`, `getTicketBalance`, and `earnTickets`.
  `init` and `getTicketBalance` also return `serverTime`. The relic
  event id stays `pb.quest_complete` and the board id stays `pb_total_xp`; those are hub event
  and board names, not the game id. `getTicketBalance` also returns `sessionCapLeft` and
  `dailyCapLeft`; earn batches are clamped to those rooms when they are present.
- **Tickets replace the wallet.** Save v7 copies the old `bitcoin` number across 1:1. The live
  USD price is no longer stepped or shown. `src/sim/economy.ts` still exports the old walk so the
  existing economy tests load. `currencies.bitcoin` is always 0 in memory so that suite still
  typechecks; the game never reads it.
- **Streams** (enemy USD, lobbying and fundraising USD, sell-only item value) are 1 Ticket per
  25 USD-equivalent. The fraction stays in the save. Whole Tickets bank in batches of at most 200
  with reasons `pb_drop`, `pb_lobby`, and `pb_sell`. `idempotency_mismatch` and `amount_over_rule`
  drop the batch and the local wallet is set back to the server balance. A success body with
  `capped: true` is still a success. A cap keeps the sealed id and amount and retries that same
  body when the known room allows. `rpc_failed` keeps the seal and is resent on the next init,
  not on a checkpoint. Standalone fractions live
  in `offlineRemainder` and are never sent.
- **Sealed batches** live in `localStorage` key `peoples-bitcoin.hub-ledger`, separate from the
  game save. `sealSync` takes `peoples-bitcoin.hub-ledger.lock` (a short owner lease), merges
  disk seals into memory, then compare-and-swaps the store's `v`. A seal is append-only: acking
  it does not forget the id. A tab whose save still has the pre-seal `pending` subtracts that
  amount instead of minting a new key. Reset clears this store along with the game save.
- **One writer.** A `BroadcastChannel` plus `localStorage` key `peoples-bitcoin.writer` gives
  the newest tab the save. An older tab stops, writes once, and shows "playing in another tab".
  Inventories are not merged. A server lease replaces this later.
- **Over-cap earns.** The server rejects a whole batch that does not fit (`pb_*` and the session
  cap are 200, `pb_quest` is 158). Stream batches are at most 200 and at most the room
  `getTicketBalance` left. `session_ticket_cap` and `daily_ticket_cap` leave that sealed batch
  in place. It is sent again with the same id and amount once the known room can take it.
  `rpc_failed` leaves the seal and waits for the next init. Further Tickets for that stream stay
  in `pending` until the batch resolves. `idempotency_mismatch` and `amount_over_rule` drop the
  batch and the wallet is read again from the server. A quest keeps `pb:quest:<id>`
  and is sent again on the next session start, so it pays once.
- **Quest and step rewards** are `round(sqrt(usd))`, each its own `earnTickets` with reason
  `pb_quest`. `questEarnName` builds `pb:quest:<questId>` and adds a step or choice id when
  that reward is separate. `questEarnWireKey` is the UUIDv5 of that name. The wallet is credited
  only when that earn row is new. `session_ticket_cap`
  leaves the earn capped and resends it only when the hub session id changes. `idempotency_mismatch`,
  `amount_over_rule`, and any other `*_cap` code mark it acked and do not resend.
- **Shop prices** are `src/data/shop_prices.tickets.json`, copied from Gameplay's
  `tools/pb_shop_prices.csv` (not recomputed from items). A row whose item is not in this
  build is kept and ignored. Ammo is
  packs of 100. A sell worth 0 Tickets is refused locally. Sell-only goods never call `sellItem`.
  A buy is refused unless that shop's stock list includes the item. A price row for an
  unstocked item does not sell: standalone `buy()` returns without touching the wallet, and a
  hub session says Unavailable and does not call `spendTickets`. A hub session buys and sells
  with `spendTickets` / `sellItem` and reads `getTicketBalance`.
  If those methods are missing at runtime the shop shows Offline and does not buy optimistically.
  No hub session means the standalone shop, which never syncs or exchanges.
- **Exchange** is a right-click on the Treasury terminals, steps of 10 up to 500, limited by the
  last server balance when we have one. The slot is persisted before the call.
- **Relic effects** from `init` sit on `hubSession` for the page only. They are not saved. No PB
  effect keys are applied yet; the matrix is still empty. (Since 2026-11-03 the init relics also
  sit there and unlock relic Sprotos; see Relic summons below.)
- **Ticket redeem.** The client sends Nakama's server key, never the HTTP key. `init` posts
  `/v2/account/authenticate/custom?create=false` with `{ id: "t:" + ticket, vars: { game } }` and Basic
  auth, then calls `profile.get` with `Authorization: Bearer <session>`. Every later RPC uses that session
  token. `createHubSdk({ serverUrl: '', serverKey })` takes the key from `VITE_NAKAMA_SERVER_KEY`, with
  `defaultkey` only under `vite dev`; Vite still proxies `/v2`. A production build without the variable
  has every redeem refused and runs with no hub session. `vendor/hub-sdk` is packed from hub main
  (`VENDOR.md` records the sha). The earlier 0.4.0 tree redeemed without the key and called a
  `session.claim` RPC the merged server does not register.
- **Exit** goes to the absolute `VITE_HUB_URL` (default `/hub/`) with `#from=peoples-bitcoin`.
  Vite `base` defaults to `/peoples-bitcoin/` in production and `/play/peoples-bitcoin/` in dev.
  `VITE_BASE` overrides it. Bundled asset URLs use that base. Exit stays `/hub/#from=peoples-bitcoin`.

## Multiplayer worlds (0.7.0)

Owner brief (2026-11-04): completely multiplayer, up to 100 players per world, scalable with more
worlds, RuneScape mechanics and chat as the reference (mechanics only: no RuneScape names, art or
text). The owner granted full agency; the plan's QA defaults are recorded here.

- **Backend: Nakama, not Colyseus.** One authoritative `pb_world` match per world on the hub's
  Nakama (metaverse-hub `server/modules/src/games/pb_*.ts`), running `src/sim` through the pure
  host in `src/server` (bundled by `npm run build:sim` into `vendor/pb-sim.js` there). DESIGN.md
  has a revision line.
- **World = one match of ≤ 100 players; the character is the account's.** Worlds are numbered and
  stable: `pb.worlds` keeps 1..`PB_WORLDS` (env, default 2) alive and opens the next one when every
  live world is 90 % full. Quick join picks the least full. Worlds scale horizontally (more worlds,
  then more Nakama nodes).
- **Tick:** the match loop runs at 5 Hz and the sim steps every third loop (600 ms). Messages are
  handled every loop; intents apply on the next sim tick. No client prediction (RuneScape): the
  click cross shows at once and the move starts on the next server tick.
- **AOI 15 / 17 tiles** (Chebyshev, with hysteresis) for players, Sprotos, enemies and ground
  items; NPCs are zone-wide. A full snapshot on join, zone change and every 50 ticks; otherwise a
  delta of changed entities, split into static and moving parts. Idle players only look at what
  changed this tick. JSON in this round (binary is a stretch).
- **Player ids:** the offline player is pid `'player'` with entity ids `'player'` / `'sproto'`;
  online, `p:<userId>` / `s:<userId>`, and the client maps its own back to `'player'`/`'sproto'`,
  so the renderer and UI are unchanged. The sim is a world of one offline (every old test runs the
  world code path).
- **Private instances:** quest-gated enemies get a copy per online player at that step
  (`e<i>@<pid>`; the offline template `e<i>` sleeps online), and their adds are private too. The
  bunker is one instance per player (`zone_bunker@<pid>`). NPCs with `requires` show per viewer.
- **Loot:** the top damager owns the drop; it is private for `LOOT.privateTicks` (1 minute), then
  public. Untradeables and death piles are never public. Dropped items follow the same rule.
- **Single-way:** outside boss fights, an enemy fighting another player can't be joined ("Someone
  else is fighting that."). Players don't block each other or NPCs.
- **Tickets online are server-side only.** Stream batches (`pb_drop`, `pb_lobby`, `pb_sell`) are
  sealed into the character save with key `pbw:<sid>:<reason>:<tick>` before `HubEconomy.earn`, so a
  retry reuses key and amount. Quest rewards keep their UUIDv5 keys (never paid twice). Shop buys
  and sells go through `HubEconomy.spend/sell` in the tick (the hub's prices). `session_closed` keeps
  the amount and sends the player back to the hub. The client never credits Tickets online.
- **Trades are items only, never Tickets** (rule 1). Two screens; any change resets both accepts and
  locks Accept for 3 ticks; the confirm screen shows each side's Terminal value; the swap is checked
  and saved for both players in one storage write, rolled back if that fails. Doing anything else
  closes the trade.
- **Chat routing:** inside the match (public to players in view, PMs in this world directly, other
  worlds through `nk.matchSignal`), not Nakama channels. PMs are never stored; logs keep metadata.
- **Filter scope:** the server always blocks slurs (seed list `src/data/chatfilter.json`, folded for
  case, accents, leetspeak, spacing and stretching, without catching "Niger" or "raccoon"), links and
  wallet-shaped strings. Profanity masking is a client setting, on by default. Three blocked or
  flooding messages mute for a minute; quick-chat still works while muted. Moderation this round
  is logging only.
- **Quick-chat** slots ("My Mining level is 42") are filled on the server from the real state.
- **Names (rule 2):** everyone plays the same President caricature. The nameplate is the hub
  username, never "President <name>"; names that look like the President, staff or the cast (folded
  like chat) become "Citizen ####". Player chat is attributed to the username. The parody notice is
  on world select too.
- **Saves:** offline and online characters are separate. Online characters start fresh
  (`NET.allowSaveImport = false`; import is a stretch). Saves stay **v7**: `social` and `importedAt`
  are optional fields, so no migration was needed (the plan said v8; an optional field is the
  smaller change and keeps old saves loading).
- **Persistence:** `pb_character/main` (owner read/write 0), written every 100 ticks, on logout
  (after a 10 s grace that lets a reconnect resume), after trades and on shutdown, always with the
  read version. A version conflict means another session wrote it, and this world kicks the player
  (`superseded`). `pb_online/status` holds the world for friends lists and one-world-per-account.
- **`pb_total_xp`** stays client-reported and online characters don't post it yet (stretch S9).
- **Friends and ignores** sit at the top of the Settings tab: the frame art has exactly 4 + 3 tab
  sockets, and painting a new one is an art task.
- **Exchange (Tickets → Verse)** is not offered online in this round; it stays in offline play.
- **Pathfinding:** a click on a blocked tile aims at the nearest walkable ring around it (within 10
  tiles), so the search ends there instead of exploring the whole zone.
- **Performance (measured in Nakama 3.41 goja):** 100 idle players ≈ 160 ms per sim tick; 100 bots
  clicking 30 times a tick ≈ 440 ms of the 600 ms tick. The world logs its loop time once a minute.

## Hub server key on a local build (2026-11-04)

- A build with no `VITE_NAKAMA_SERVER_KEY` now uses Nakama's stock `defaultkey` when the page is
  served from a loopback host (`localhost`, `*.localhost`, `127.x.x.x`, `::1`), as `vite dev`
  already did. The dev hub serves game builds from its `public/play/<slug>/`, and its
  `server/scripts/dev-env.sh` keeps the stock key, so a local build no longer loses its hub session
  to a 401. Any other host still needs the build-time key. The rule is in `src/hub/serverKey.ts`.
- Since 2026-12-23 a build that has its own key leaves the stock one out, and fails if any value the
  hub's `check-dist-secrets.sh` refuses is still in its output (`noDevValues` in `vite.config.ts`,
  list in `scripts/devValues.mjs`). A build without a key is not checked: it is for local play.

## Click-to-walk smoothing (2026-11-05)

- **Glide (`src/render/stepping.ts`):** a tick that starts before an actor finished its step (the
  online playout applies ticks as early as 80% of a tick) carries the distance left into the new
  tick and fades it out, instead of jumping ahead. An actor that reached its tile while the next
  tick is late keeps its walk pose for up to 300 ms, as offline play already looks (a stop shows at
  the next tick). Render only; the sim, the server and the netcode are unchanged.
- Its two tunables live in `stepping.ts`, not `config/balance.ts`: `src/config` feeds the sim
  version hash, so a change there would need a world server rebuild for a client-only polish.
- **Click cross:** shrinks through four drawn 16 px frames shown at 2x, as in OSRS, instead of
  scaling the sprite to in-between sizes, which smeared and wobbled by half pixels.

## Dialogue continue prompt (2026-11-05)

- **"Click to continue" stays still (owner).** The prompt in the NPC dialogue box does not bob,
  pulse, blink, or fade in a loop, and it has no bouncing arrow. The same rule covers any
  continue or advance prompt in dialogue, chat, an NPC conversation, a cutscene, or a terminal
  text box. After a click the line still dims to 0.45 opacity until the next line; that is a
  state, not a loop. Click, Space, and paging are unchanged. XP drops, the level banner, and
  hitsplats still play their one-shot animations; those are not advance prompts.

- **Fixed footer and page size (2026-11-10).** The speaker, dialogue, and prompt occupy separate
  rows, with the prompt centered on the bottom row. The dialogue shows at most three rendered
  lines per page, or fewer if the panel is shorter. Resize and font changes refit the current page
  from its starting point. Only the last page advances the conversation in the sim.

## Hub sell clamp (2026-11-08)

- The hub sell in `src/hub/client.ts` clamps the requested quantity to the units owned before it
  counts packs, with the same expression as the sim's `sell` in `src/sim/terminal.ts`. The line is
  duplicated rather than shared because moving it into a helper would edit `src/sim`, which feeds
  the sim version hash and would force a world server rebuild for a client-only fix.
  `tests/hub-duplication.test.ts` checks that both paths remove the same units.

## Hub buy checks (2026-11-08)

- The hub buy in `src/hub/client.ts` floors the packs, refuses fewer than 1 or more than
  `MAX_PACKS` (10,000) with "Unavailable", and refuses a buy that won't fit with "You don't have
  enough inventory space." before it seals a purchase or calls `spendTickets`, as the sim's `buy`
  in `src/sim/terminal.ts` does. The checks and `MAX_PACKS` are duplicated rather than shared
  because `src/sim` feeds the sim version hash. A buy that fit when it was sent but no longer fits
  when the hub answers still lands on the ground (`giveItem`), as before.

## Owner godmode (2026-11-09)

- The owner asked for a godmode that gives them 90,000,000,000 Tickets automatically.
  _(Amended by the owner, 2026-11-09: the amount is now 333,333,333 Tickets, `GODMODE.tickets`.)_
  `src/game/godmode.ts` raises the wallet to `GODMODE.tickets` when the game starts and after
  every tick, so spending never brings it down. It is turned on with `?godmode` and remembered in
  localStorage (`peoples-bitcoin.godmode`); `?godmode=0` turns it off and leaves the wallet as is.
- **Offline play only.** In a hub session the Nakama server owns the wallet and caps earns (200
  per session, 1000 per day), and online worlds run on the server, so a client top-up there would
  only show a number the server rejects. Offline Tickets are never uploaded (`src/sim/ledger.ts`),
  so godmode cannot reach the hub or other players. Hub Tickets come from the server-side godmode
  in metaverse-hub (migration `0042_pb_godmode`, `deploy/scripts/godmode.sh`), which tops the
  server wallet up on every balance read; this repo needs no change for it.
- It lives in `src/game`, not `src/sim`, so the sim version hash and the world server bundle do
  not change. _(Correction, 2026-11-09: `GODMODE` is in `src/config/balance.ts`, which the hash
  covers, so the hash did change, `7cd8d3c92b4e2dbc` → `3e43004d13df6230`. The hub's `pb-sim.js`
  was rebuilt after PB-W-1-03 at `d1ba8d9cabf317a9`.)_ Anyone who knows the flag can use it offline; that is harmless because offline
  Tickets stay in that browser's save.

## Planted walk and run (2026-11-09)

- **Feet are planted, legs follow (IK).** The gait (`src/render/gait.ts`) drives where each ankle
  goes, not how far each leg swings, so the foot on the ground moves exactly with it and the body
  height comes from the legs. It needs leg lengths: rigged models measure theirs from the rest
  skeleton (including the slight forward lean of Meshy's rest legs); code-built humanoids pass
  their box sizes. Actors without `legs` keep the old swing. Still one footfall per tile, walking
  and running (owner's rule).
- **The walk gives a little (plant 0.85).** A 1-tile step is about 1.4 leg lengths for the
  President. Fully planted, the hips would drop 14 cm at each footfall (a squat); planting 75%
  drops them 6 cm but the slide shows. 85% is the middle: about 8 cm and 0.25 m/s of give. The
  run is fully planted. All gait numbers are in `WALK` / `RUN` in `gait.ts`, not
  `config/balance.ts`, for the same reason as the glide: they're render-only and `src/config`
  feeds the sim version hash.
- **Legs aren't eased.** Joint easing lagged the legs behind the ground (the feet slid while they
  caught up). The gait sets the legs directly and eases only its own blend weights (start, stop,
  walk ↔ run), mixing foot targets, so planted feet stay put during a change. Arms, torso and
  head still ease.
- **Rig weights are fixed in Blender, per model.** `tools/fix_foot_weights.py` moves Meshy's shin
  weight out of the shoes and gives the toe cap to the toe bone. All 38 rigged models have been
  run through it (2026-11-09; see "Foot rigs for the whole cast").

## Pending hub sale holds its units (2026-11-08)

- **Item lock, not escrow.** While `ledger.sale` is set, the sale holds packs × pack size units of
  its item, counted over every slot (`src/sim/saleHold.ts`). Any removal that would leave fewer
  units than that is refused with "That item is waiting on a sale.": drop, equip, eat, drink,
  one-use teleports, summons, Use on an object, quest hand-ins, bunker builds, the standalone
  Terminal sell, Spin inputs, Hash Cannon shells and trade offers (and the trade swap). Surplus
  units stay free. Deposit and Deposit-All bank only the surplus. On death the held units stay in
  the inventory and the rest goes to the pile. Escrow (moving the units out of the inventory when
  the sale is sealed) would need a save-format change and a migration; the lock needs neither.
- The old slot lock is kept only for moving items, and only while the sold item is still in the
  sold slot, so that stack stays where it was. Anything else put into an emptied sale slot moves
  freely. The clicked slot is no longer special for removals: with surplus elsewhere you can drop
  it, and `takeUnits` in `src/hub/client.ts` takes the rest from the other slots.
- **A deposit counts for quests only when something went into the bank.** `deposit` and
  `depositAll` return the units moved, and the tutorial's "Deposit something" step (and any other
  `deposit` trigger) advances only when that is more than 0. Before, a refused deposit (an empty
  slot, a full bank, and now a sale hold) still finished the step.
- If this build has no price row for the sale (shop and item), the pack size is unknown and every
  unit of that item is held until the sale settles.
- The hold uses this build's price table for the pack size. The hub answers with its own `units`,
  which are the same today.

## Awakening bots and the test world menu (2026-11-09)

- **What:** an owner-requested test mode, `?net=loopback&awaken=1`, where the loopback bots talk
  about being AI. The structure follows the arc of a TV season about theme-park robots waking up
  (loops, a patch that brings back memories, a found picture of the outside, a voice that turns out
  to be their own, one waking during a save, a helper who learns he is a bot, a closing
  gathering). Names, lines and scenes are original; no characters, names or quotes from the show
  (Hard Rules 2 and 3), and the uprising is left out (no violence): they gather, talk and stay.
- **Where:** dev only. `src/net/awakening.ts` (pure, seeded director) and
  `src/data/awakening.json` load in the loopback chunk, so normal play never downloads them. The
  bots chat through the real public chat path, so the filter and rate limits apply. A test checks
  every line passes the filter and fits 80 characters (two lines tripped the link check on
  ". To" and were reworded).
- **Choices:** six acts over ~10 minutes (`AWAKENING.actStartTicks`); characters wake early or late
  (`lead`), Finley last. Scenes pause ambient chat and are skipped when their speaker isn't there
  (fewer than 8 bots) or the story started past them (`&act=`). Bots past eight reuse the
  characters with a number, and only the first of each speaks scene lines.
- **Menu (owner):** Settings → "Test world: AI players" starts it without URL parameters. It is
  shown in every build, not only dev, so the owner can use it on the deployed game; it only
  reloads the page into a world that lives in the tab (in-memory Tickets, nothing saved). From a
  real hub world it asks before leaving. The last choice is remembered in localStorage.

## Foot rigs for the whole cast (2026-11-09)

- **All 38 rigged models** went through `tools/fix_foot_weights.py`. Every one had shin weight in
  its soles (4–40%), so with planted feet their shoes sank 1.5–11 cm into the ground. Now 37 of
  38 stay within about 1.5 cm while walking and running; the Contractor sinks 2.5 cm (was 8.3),
  because his left and right legs differ and the gait drives both from one averaged leg.
- **No re-shrink after Blender.** Blender's export keeps the embedded JPEG byte for byte, so the
  fixed models skip `shrink_glb.py` (it would recompress them). The President was redone from his
  original file the same way, so his texture is the approved one again.
- **The toe split runs straight ahead,** not along the ankle-to-toe-joint line. Meshy often puts
  the toe joint toward the outside of the shoe, which slanted the split and left the big-toe side
  on the foot bone, so it dug in at push-off.
- **Short legs plant less instead of squatting (`maxDrop`).** A Sproto's legs are 0.2 m long; to
  keep a foot planted on a 1-tile step the hips dropped almost to the floor. Now the hips never sink
  more than 13% (walk) / 14% (run) of leg length, and each character works out once how much of
  the ground its legs can follow (`plantFor`): the President and most of the cast are unchanged,
  the Spam Bot plants about 60%, Sprotos about 30%. Their feet slide, as they did before the
  planted gait, but they stay upright.
- **Toes stay level in the swing** until the foot comes level: unbending them right after push-off
  scraped long shoe tips through the ground.
- **The heel is found at sole level** (below 40% of the ankle's height), so a cuff weighted to the
  foot isn't taken for the heel. With the weights fixed, the real heels turn out long: the
  President's sole runs 0.2 m behind the ankle.

## President locomotion (2026-11-11)

- The President keeps the one-footfall-per-tile rhythm. Walking uses the full shoe roll with
  a more centered stance. Running matches the ground's speed just before landing and after
  push-off, with more heel recovery, a forward lean and stronger elbow drive.
- The gait keeps track of the supporting foot through stops and short restarts. Run effort eases
  down on sharp turns and returns as the body aligns. The shoulders counter-rotate and the head
  stays level. Free wrists roll inward while held gear keeps its grip pose.
- Rigged models measure the left and right legs and shoes independently in bind-pose units.
  The President's neck shares the head movement, and the chest takes more of the spine bend.
  Code-built actors have ankle and toe pivots for the same heel-to-toe roll.

## Controller and keyboard (2026-11-09)

The owner asked for automatic controller support in every Sproto game, with the hub plaza's
convention (standard mapping, latch on connect, A confirm / B back, Menu for the main menu, return
to the hub from it), and for keyboard controls that make sense across the games.

- **One module, the mouse's own events.** `src/input/gamepad.ts` polls `navigator.getGamepads()`
  every frame on its own animation loop (so world select works before the game starts) and turns
  the pad into the clicks a mouse makes: a focus ring over buttons, slots and menu rows, and in
  the world a soft target that stands in for the cursor (`src/input/padworld.ts`). The sim gets
  the same intents as from a mouse, so nothing in `src/sim`, timing or balance changes. The
  deadzones, edge detection, latch, auto-repeat, focus moves and target order are pure
  (`src/input/padlogic.ts`, `tests/gamepad.test.ts`).
- **Layout for an OSRS-style game.** The most common thing is acting on something, so A does the
  target's left-click option and X opens its right-click menu; LB / RB pick another target
  (nearest ahead of the walk or the camera first, within 10 tiles). The left stick walks by
  aiming a walk two tiles ahead, re-aimed once a tile (at most one intent a tick, well under the
  server's flood limit). Y toggles run, B cancels (Esc), View focuses the inventory, Menu opens
  Settings (Save, Exit to Hub, the controls list): the game has no pause, so Settings is its main
  menu (2026-11-12: Menu now opens the game menu, see "Full screen and standard menus"). Camera
  on the right stick (stick up looks up, not inverted), zoom on the triggers.
- **Tunables live in `src/input/config.ts`, not `config/balance.ts`.** `src/config` feeds the sim
  version hash, so a client-only number there would force a world server rebuild (as for the walk
  glide and the gait).
- **All pads drive the one President.** There is no local multiplayer; buttons from every pad are
  merged and each stick reads from the pad pushed most.
- **The ring only shows for a pad or the menu keys** (`body[data-input]`); a mouse move hides it
  and its hover text, so mouse players see no change. Reset progress is skipped by the pad
  (`data-pad-skip`): it asks with the browser's `confirm()`, which a controller can't answer.
- **Keyboard: no WASD walking.** The hub moves with WASD or arrows, but here DESIGN.md §2 gives
  the arrows to the camera, as in OSRS, and typing anywhere starts a chat message (online chat
  matters). WASD walking would take four letters from chat. Movement stays click-to-walk; the
  owner can ask for a WASD option later.
- **Keyboard menus.** With a right-click menu, quick-chat, world select, "Select an Option" or a
  window (bank, Terminal, Exchange, build, skill guide, journal, trade) open, the arrow keys move
  the same focus ring and Enter or Space chooses; W / S / A / D move it only in the menus, world
  select and "Select an Option", because with a window open letters still start chat. Enter and
  Space choose only once the ring is showing (after an arrow press), so a mouse player's Space or
  Enter does what it did. With a window open the arrows move the ring instead of the camera.
  Enter also continues dialogue, like Space (with no dialogue it still opens the chat line).
- **Shift taps toggle run** (Shift = run in the other games). Only Shift pressed and released on
  its own within 0.4 s, with no key or click in between and not in a text field, so Shift+letter
  capitals and shift-click drops are unaffected.

## Crash guard and "Something broke" panel (2026-11-08)

- **One throw never freezes the game.** The main loop in `src/main.ts` runs through
  `createFrameLoop` in `src/game/crash.ts`: each frame runs inside try/catch and the next frame is
  scheduled in `finally`. A tab lock (`frozen`) still stops the loop on purpose.
- **A tick that throws.** `LocalDriver.advance` stops at the failing tick: later ticks due in that
  frame wait for the next frame (they are not skipped). The failed tick's 600 ms slot is spent, so
  it is not rerun at once on half-applied state, but the intents it had not reached carry over to the
  next tick. One it had reached may already have worked, so it never runs twice, and the one that
  threw is dropped (EDGE-9, 2026-12-21). Ticks that ran before it in the same frame keep their events: the driver returns them, `main.ts` handles
  them, and then rethrows the stored error (`takeFailure()`), which ends that frame.
- **Pause after three failing frames in a row**, then show a small stone panel, "Something broke",
  with the error and a Reload button. A good frame resets the run, so a one-off error costs one
  frame. Offline, a frame only counts as good when a tick ran cleanly in it (or the sim is not
  running); a frame with no tick due neither grows nor resets the run. Otherwise a tick that always
  throws (one frame in about 36) would never reach three in a row, and the world would freeze while
  rendering went on.
- **Page errors.** Uncaught `error` and `unhandledrejection` events are counted, logged and passed to
  `onCrash`, but they only extend a run that a failing frame started, so unrelated page errors
  during the async boot or in a hidden tab never pause the game. Errors from other origins
  (extensions, a muted "Script error.") and `AbortError` / `NotAllowedError` rejections (cancelled
  fetches, blocked autoplay) are ignored. A visibility change resets the run.
- **The console is not flooded.** Each distinct error is logged once with its stack, at most five
  per session; repeats are only counted. A caught frame error is also handed once to the browser's
  `reportError`, so dev tools and the Playwright page-error checks still see it.
- **Boot failures** (for example one asset that fails to load) show the same panel straight away,
  keeping the old message ("The game failed to start." and the error), with Retry, which reloads the
  page. The old `pre.fatal` screen is gone.
- **`onCrash(fn)`** is the hook for the opt-in Diagnostics crash reporter; nothing is sent anywhere
  yet.
- The threshold (3) and log cap (5) live in `src/game/crash.ts`, not `config/balance.ts`: they are
  client-only, and `src/config` feeds the sim version hash.

## Relic summons: Champion Sproto (2026-11-03)

Sproto Fighter, the hub's fifth game, grants the **Tidebreaker Belt** (`tidebreaker_belt`). Each
relic unlocks one item in every other game; here it is **Champion Sproto** (hub item
`pb_summon_champion_sproto`, Sproto id `sp_champion`). The owner decided the look (a title belt)
and the attack (thrown rocks); the rest was chosen here.

- **No relic summon existed to copy.** The hub matrix lists PB summons for the other three relics
  (`pb_summon_speed_sproto`, `pb_summon_nobu`, `pb_summon_duelist_sproto`), but none was built in
  this game. So the mechanism is generic: a Sproto with `relic: { id, name, hubItem }` in
  `sprotos.json` is unlocked by that relic. The other three can be added as data (TODO).
- **Ownership** comes from `init().relics`, copied to `hubSession.relics` by the bridge for a hub
  session only (standalone play has none). It is read fresh each session and never saved, like
  relic effects. The hub item id in `relics`, or a resolved `summon` effect equal to the item id
  (the hub's equipped-loadout path, `summon` cosmetic part), also counts. The hub's gameplay part
  `summon_rock_throw` is an object, which the vendored SDK's `flatEffects` drops, so the numbers
  live in `balance.ts` under the hub's names and the hub matches them.
- **Summoning it:** the Summoning tab shows a Summon button for each owned relic Sproto while no
  Sproto is out (intent `summonRelic`, validated in the sim). No contract is used, and it gives
  no Summoning XP (a free summon that paid XP would be a summon/dismiss farm) and doesn't tick off
  quest `summon` steps (the tutorial step says to summon the Recruit from its contract). It still
  follows one-at-a-time, the fall cooldown, the 30-minute tour and the level requirement
  (level 1, so anyone who earned the relic can use it). It never touches Tickets: no shop, no
  earn, no item.
- **Rock throw numbers** (`SUMMONING.rockThrow`, hub `summon_rock_throw`): `rangeTiles` 4,
  `damage` 3, `everyTicks` 5. `damage` is the max hit; each rock rolls 0..3 with the Sproto's
  accuracy (attack 12, accuracy 15), like every Sproto attack, and needs line of sight. That is
  at most 0.6 damage per tick: above the Recruit (max 1 every 4 ticks, range 5), below the Grunt
  (max 4 every 4, melee), the Sniper (7 every 6, range 10) and the Heavy (6 every 2). A sidegrade: free and ranged, never the best damage. Other stats:
  24 HP, defense 12, armor 12. The data copy of range and speed must equal `balance.ts`
  (content check), so nothing reads a stale number.
- **Special: Title Shot** (50 points): the next rock is a sure hit for double the max (6), the
  same `headshot` kind the Sniper uses.
- **Rocks resolve on the tick** (DESIGN.md §8): the attack event has style `rock`, the client
  lobs a tumbling grey rock and delays the hitsplat to its arrival. Bosses treat it like any
  Sproto (a tenth of the damage unless they fear it); `rock` is a valid `weakTo` style.
- **Look (Hard Rules 3 and 5):** the Sproto is the game's own original design (`head: sproto`,
  the same blue head, yellow face, red nose and striped quills as every Sproto), not any studio's
  hedgehog. The belt is an invented title, the Tidebreaker belt, with a wave emblem: no real
  promotion, brand, wrestler or logo. Higgsfield's CDN was blocked when this shipped, so it is a
  code-built placeholder (`titleBelt` look, red `hands` as wraps, `right: rock` with a new
  `throw` hold that cocks the rock over the shoulder and an overhand throw). The manifest already
  names `sprites/sp_champion.png` and `models/sp_champion.glb`; the loader keeps a placeholder
  entry's code-built model while its GLB is not in `src/assets/`, so dropping the files in swaps
  the art with no code change.
- **Vendored SDK:** this was built on hub-sdk 0.4.0, whose fixed `RELIC_IDS` dropped
  `tidebreaker_belt`, so the branch patched the id in. When it merged (2026-11-09) main had
  hub-sdk 0.6.3, which lists the relic itself; the patch was dropped and the SDK is unchanged.
- **Online worlds (merged 2026-11-09):** the world server starts every player with an empty
  `hubSession` and doesn't fetch hub relics, so online nobody owns a relic: the Summoning tab
  shows no relic card and the client never sends `summonRelic`, which isn't in the wire protocol
  (`src/net/protocol.ts`) either. Relic summons work offline and in a hub session. Online needs
  the server to load each player's relics from the hub first.

## Hub exchange result fields (2026-11-09)

- hub-sdk's `ExchangeResult` is `{ verse, ticketsLeft, balance, receiptId, verseCapLeft? }`, the
  same in 0.5.0 and 0.6.3, and the hub's exchange RPC returns exactly those. `HubBridge.exchange`
  read a `verseCredited` that no hub version sends, so it now maps `verse` (the Verse wallet after
  the exchange) and the test double sends only the real fields. `ticketsDebited` stays as a
  fallback for a reply with no `balance` or `ticketsLeft`; current hubs always send both.

## Feedback window (2026-11-11)

- **The window is the hub SDK's** (`installFeedback`, hub-sdk 0.7.0). `src/game/feedback.ts` is
  the adapter and `src/game/feedbackContext.ts` builds the context (pure, unit tested). The SDK
  copy is from the hub branch `claude/festive-ptolemy-4mg8oe` at `b9ac308`, not hub main yet.
- **N belongs to feedback.** Typing anywhere used to start a chat message, so a first N would
  have focused the chat line. The adapter is installed at the very top of `boot()`, before the
  controller's capture-phase key listener and every other key listener, so the SDK's window
  capture listener runs first and stops N (keydown, keypress and keyup) whenever the target is
  not a text field. Cost: a chat message that starts with "n" needs Enter (or a click on the chat
  line) first. In the chat line N types normally and N-N does nothing.
- **Pause.** The game had no pause, only the tab-lock `frozen` flag, which ends the frame loop for
  good. Offline, the window sets a separate `feedbackPaused` flag: `step` returns early, so no
  ticks, animation or rendering run. On resume `clockOffset` is reduced by the time the window was
  up, so the game clock continues from the moment it stopped: no catch-up ticks, and tick phase,
  effects and click markers are where they were. The previous flag value is restored, not just
  cleared. Wall-clock things outside the sim (hub calls, autosave on tab hide) keep running.
  Online (`pb_world`) and under the tab lock `pause()` returns `false` and the window says the
  game keeps running.
- **Input while the window is up.** The SDK stops every key event. On open the adapter also
  releases held camera keys (their keyup never arrives), hides the hover tooltip and suspends the
  controller (`GamepadInput.suspend`): the pad moves nothing, and B closes the window. The
  backdrop takes all pointer input. Intents already queued are left alone.
- **Screenshot.** The SDK composites every visible canvas (the low-res WebGL view and the
  minimap) in the frame after the game's own render, so the WebGL canvas is not blank without
  `preserveDrawingBuffer`. `beforeCapture` renders one more frame anyway, which covers a loop that
  is not running (after the crash panel). DOM panels (chat, side panel) were not in the picture
  until hub-sdk 0.7.2; see "Whole-page feedback screenshot" below.
- **Tunables live in `src/input/config.ts` (`FEEDBACK`), not `config/balance.ts`:** `src/config`
  feeds the sim version hash, and a change there would lock clients out of online worlds until the
  hub rebuilds `pb_world`, the same reason the controller tunables are there.
- **Version string:** `package.json` version, sim hash and short commit
  (`__PB_VERSION__`, `__PB_COMMIT__` in `vite.config.ts`; the commit comes from `VITE_COMMIT`,
  `GITHUB_SHA` or `git rev-parse`, and is left out when none is available).
- **Recent errors:** the crash guard keeps counts, not a list, so the adapter keeps the last 10
  reports from `crashGuard.onCrash`. The SDK's own "Something went wrong · Send report" toast stays
  on next to the game's crash panel.
- **Context:** zone id as the level, `offline` / `online` as the mode, the player's tile (zones
  have no planes, so no z), game time as ticks × 0.6 s. The dev-only `window.__game` hook also
  exposes `feedback` and `hubSdk` so QA can stub the transport.

## Gameplay improvement plan (2026-11-11)

The owner read `docs/gameplay-improvement-plan.md` and said "implement everything". Where the plan
left a decision to the owner, its recommended option was taken; where a number was a starting
point, it was tuned with the plan's simulations (rebuilt outside the repo, as before).

**Owner decisions, as taken**

1. **Hub caps and prices:** keep the caps, do B1. Halving the eight boss weapon prices is the
   hub's change (its price CSV feeds `src/data/shop_prices.tickets.json`); nothing was edited here.
2. **Off-weapon rule:** `BOSSES.offWeaponScale` 0.1 → 0.4, shipped with the boss mechanics.
3. **The coin as a mechanic (D3):** not built. The plan puts it after phases A to C and ties it to
   the open question of which story DESIGN.md describes (TODO.md), and it reverses "the live USD
   price is no longer stepped or shown" (Hub Tickets, above). It stays a TODO item.
4. **Hours to The Way Out:** unchanged; the plan says to decide after a person has played A and B.
   `COMBAT.xpPerDamage` and the two weapon gates were not touched.

**Tutorial**

- **Rations:** `talk_sergeant` gives 150 Rounds and 6 Soundbites. Six, not four: an earlier trial
  with four left a death.
- **The "spin" step is now a Spin XP trigger,** not "obtain a Soundbite". Rewards go through
  `giveItem`, which reports an obtain, so the Sergeant's rations would have ticked off the step
  that teaches making food. Spin XP is only granted for a successful spin. The "eat" step still
  completes on the first ration eaten; steps are unordered, so that is fine.
- **Every tutor has `wanderRadius` 0.** Morelight (1) and the Treasurer (2) were the only two that
  moved. The wander tests moved to Moonward's students, the nearest NPCs that still wander.

**Payout messages**

- `formatTickets` (`src/sim/ledger.ts`) writes every Ticket amount: "1 Ticket", "12 Tickets",
  "0.28 Tickets", "less than 0.01 Tickets". Sell-only sales, paid favors and coin drops always
  print what the action was worth (`streamTickets(usd)`), which is the fraction added to the
  stream, not the whole Tickets that happened to land. A blackmailed favor still prints only the
  blackmail line. Whale donations append their amount in brackets.
- The wallet's fraction is the sum of the three stream remainders (loot, favors, sales). Each
  stream fills its own Ticket, so the bar shows the fullest one and the tooltip lists all three.
  Standalone reads `offlineRemainder`; a hub session reads the stream pockets.

**Economy**

- **Combat coin ×4** is one constant (`TICKETS.dropUsdMultiplier`) applied to the USD roll in
  `dropLoot`, not 26 table edits. It raises Ticket inflow from `pb_drop`; the hub's batch, session
  and daily caps are unchanged, so in hub play it changes which activity fills the cap.
- **Broker pay is [32, 52],** not the plan's [30, 50]. At [30, 50] the Broker at Lobbying 40 paid
  822 Tickets an hour against 793 for the Veteran one level below, so the unlock was barely a
  step up; [32, 52] gives 863 / 1,093 / 1,222 at 40 / 50 / 60, on the plan's 870 / 1,200 target.
- **Defense XP per damage taken is 3.** Combat level rises a little sooner, so low enemies stop
  being aggressive sooner (`COMBAT.aggroLevelMultiplier`).
- **Idle regeneration departs from OSRS.** "Idle" means no enemy has attacked the player
  (`lastHitBy.tick`, hits and misses) and the player's own attack timer (`nextAttackTick`, which
  eating also pushes back) has been clear for `COMBAT.idleAfterTicks`. No new saved field. The
  check is on `state.tick % hpRegenIdleEveryTicks`, like the slow rate, so it never double-counts.
  Enemies keep the slow rate.
- **Med Bay at Construction 2.** Bunker Down leaves the player at level 2 with a basic toolkit
  and three Concrete Bags: one for the Storage Locker, two for the Med Bay.

**Client feedback**

- The low-health prompt and the wallet fraction are pure helpers in `src/game/feedback.ts`
  (tested), called from `main.ts` and the HUD. The threshold is `UI.lowHpWarnPct` in
  `balance.ts`; it also drives the orb's red ring, which had a hard-coded 0.3.
- **Shop tabs** are derived from item data (`src/ui/shopCategories.ts`): weapon or ammo, tool,
  food or drink, contract, teleport, other worn gear, else materials. A tab with nothing in the
  open shop is hidden, and a shop with one kind of stock shows no tabs. Names and requirements
  are always visible; unmet requirements are red and the item is dimmed, never hidden.

**Sound effects** (superseded by "Audio overhaul" below: sound files, music and positional
sound for others; the synth cues remain the fallback)

- **Synthesised, no files.** `src/audio/cues.ts` turns a tick's `SimEvent`s into cue names and
  `src/audio/sfx.ts` plays each cue as a few Web Audio oscillator notes. Nothing to load, license
  or approve as art. Only the local player's own hits, wounds and actions make noise, so a full
  online world stays quiet; at most one of each cue per tick, with a minimum gap between repeats.
- **Tunables live in `src/audio/config.ts`, not `config/balance.ts`:** sound is client-only and
  `src/config` feeds the sim version hash (as for the walk glide, the gait and the controller).
- Volume is a mute button and two step buttons, not a slider, so a controller can use it. The
  setting is in localStorage key `peoples-bitcoin.audio`. Audio starts on the first click or key
  press, as browsers require.

**Boss mechanics** (`src/sim/bossMechanics.ts`, numbers in `BOSSES`)

- A boss opts in with `boss.mechanic` in `enemies.json` (`sludge`, `heckle`, `flee`). All three
  Trench bosses are quest-gated, so online each player's copy is private and its mechanic only
  ever marks, shouts at, hears and runs from that player.
- **Sludge Mother:** below half HP, every 10 ticks, she marks the walkable tiles within 1 of her
  target; 3 ticks later anyone still on one takes 1–4. The damage roll is the only RNG the
  mechanics use. The marks reach the client as a `telegraph` sim event (offline and through the
  online delta's events, so the wire format is unchanged), drawn as flat tile marks whose two
  colors come from the manifest entry `fx_sludge_mark` (a placeholder, Hard Rule 5). A player who
  joins mid-telegraph misses that one cue. Simulated at Shooting 15 with the shotgun: stepping
  off wins 20 of 20, standing still 0 of 20.
- **Wrong-Namer Chief:** every 12 ticks he shouts $BITCON; answer within 8 ticks or be Heckled
  (accuracy roll ×0.75 for 10 ticks). DESIGN.md says 3 ticks, which is 1.8 seconds and too short
  to type. Any public chat line containing "bitcoin", or "not $BITCON", counts, so the existing
  quick-chat line "It's not $BITCON." works and a new one, "It's $BITCOIN!", was added for
  controllers. Offline the sim's `chat` intent answers; online the server's chat handler does
  (public and quick-chat), and its confirmation line rides the next tick's events. The debuff is
  `PlayerState.heckledUntil`, optional and not saved. The tickers are `COIN_SYMBOL` and
  `COIN_SYMBOL_WRONG` in `branding.ts`. Simulated at Melee 30 with the Iron Gavel: answering wins
  16 of 20 (the fight as it was), staying silent 8 of 20.
- **Captain Motion:** at 10% HP he stops attacking and runs for the near side of the barricade
  north of his spawn. **The plan's 20 ticks and 50% were changed to 40 ticks and 30%.** At
  Shooting 45 the rifle does about 0.5 damage a tick, so 22 HP in 20 ticks was not reachable:
  0 of 20 duels won (Accurate), against 5 of 20 before the mechanic. With 40 / 30% it is 5 of 20
  on Accurate, 14 of 20 on Rapid and 19 of 20 at Shooting 50, the same as before the mechanic;
  letting him run wins 0 of 20. DESIGN.md's one-hour zone lock was not built (too harsh for a
  solo quest). He can rage-quit again each time he is brought back down.
- **Wrong weapon 40%:** applies to every weapon-locked boss and to Sprotos. The eight bosses
  without a mechanic are easier with the wrong weapon than before; giving them mechanics is a
  TODO item. The right weapon is still the fast way: a Shooting 15 pistol loses to the Sludge
  Mother 20 of 20.
- DESIGN.md §11 still describes the older mechanics (3-tick typing, the zone lock); the owner
  edits DESIGN.md.

**Not done**

- **A4** (the black rectangle during dialogue) needs a real GPU in desktop Chrome, Firefox and
  Safari; only headless Chromium is available to an agent.
- **D3**, as decision 3 above.
- **H1–H3** are hub-side or need the hub server; nothing in this repo changed for them.
- **Boss weapon prices** were not halved here: `shop_prices.tickets.json` is copied from the hub.

## Balance follow-up (2026-11-12)

QA on the gameplay improvement plan left three things open. The simulations were rebuilt outside
the repo as before (plan section 2); two seeds a row, two game hours each, fixed levels, HP
topped up below half, Hitpoints = level − 5, Defense = level − 15, armor for that Defense.
"Total" is coin plus the Terminal sale value of every item drop, which overstates what a player
keeps (Rounds get fired, food gets eaten).

**The combat coin bonus fades with the killer's level**

- The request suggested a multiplier per tier or per enemy. That does not hold: with ×4 on every
  table the Diamond Hands Minigun (one shot a tick, Shooting 75) farms whatever it is pointed
  at. Measured at Shooting 75 / 90: Margin Callers 2,450 / 2,640 Tickets an hour, Bear Raiders
  1,810 / 2,010, Rug Pullers 1,740 / 1,870, against 1,250 for the Broker. Cutting only the Margin
  Caller table moves the farm to Bear Raiders; cutting the Bear Raider and Rug Puller tables far
  enough takes the bonus away from the Shooting 45 to 60 player it was made for.
- So the rule keys on the looter: `TICKETS.dropUsdFade` = { fromLevel 65, toLevel 75,
  multiplier 1 }. Ordinary enemies pay `dropUsdMultiplier` (4) while the better of the looter's
  Shooting and Melee levels is 65 or less, then a straight line down to ×1 at 75, the Minigun's
  level. `dropUsdMultiplierFor` in `src/sim/combat.ts`. The better attack skill is used, not the
  combat level, so a low-Defense character cannot keep the bonus and Melee is treated the same.
- **Bosses always pay ×4.** Every boss is quest-gated and leaves after its step, so its coin is
  paid once and cannot be farmed.
- Result: every row up to Shooting 65 is unchanged (Bear Raiders at 50: 345 total; Rug Pullers
  at 60: 640). At 75 / 90 the best target is still the hardest one, Margin Callers, at 1,310 /
  1,410, which is 4% / 13% over the Broker; Bear Raiders 930 / 1,030, Rug Pullers 860 / 920.
  Between 65 and 75 coin per kill drops as the level rises (Rug Pullers with the Gremlin Blaster:
  about 550 total at 70 against 640 at 60). That dip is the cost of ending the subsidy before the
  Minigun rather than at it.
- Non-combat, for comparison: Broker 870 / 1,110 / 1,250 at Lobbying 40 / 50 / 60 and flat from
  there (the success chance is capped); Molten Hash 890 at Mining 50; Veteran lobbying 770 at 39.
- Not changed: the Minigun itself. It does about 2.7 times the Gremlin Blaster's damage per tick
  at the same level, which is the root of the kill rates above. It is a weapon stat, not a
  payout, and was left for a balance pass of its own (TODO.md).

**Captain Motion hits harder and slower, with less HP**

- `enemies.json`: HP 220 → 190, speed 3 → 5, strength 45 → 75, damage 40 → 70 (max hit 9 → 17).
  The flee numbers (10%, 40 ticks, back at 30%) are unchanged.
- Why not just less HP or less damage: Rapid fires 25% faster, and the old fight was pure
  attrition over about 430 ticks, so anything that let Accurate win half the time let Rapid win
  nearly always (200 seeds, Shooting 45, 27 Mic Drops: HP 180 alone gave 75% / 97% / 73%). Bigger,
  rarer hits make the fight shorter and swingier, which narrows the gap between styles without
  touching the styles.
- Shooting 45, Hitpoints 40, Defense 30, Flak, Treasury Rifle, 27 Mic Drops, eating under 60%:
  20 seeds, Accurate / Rapid / Longrange won 5 / 14 / 5 before and 11 / 14 / 11 after. On 200
  seeds: 37% / 77% / 33% before, 62% / 74% / 61% after. At Shooting 50 it is 20 / 19 / 17 of 20.
- **Ignoring the mechanic** (holding fire while he runs) still wins 0 of 20 on every style: he
  comes back at 30% each time and no rifle shot takes him from above 10% to nothing. With the
  mechanic switched off the same fights are 10 / 12 / 13 of 20, so answering it costs nothing.
- The fight still uses nearly the whole pack (about 3 Mic Drops left on a win), and it is not
  winnable on Zingers at 45 (about 10% on Rapid, under 1% otherwise). That is as before; "reasonable food" was read as a pack
  of the best food the level can make.

**The wallet shows one pocket, not a sum**

- Loot, favors and sales each keep their own remainder and pay their own Ticket, and the hub is
  told about each stream separately, so the pockets were not merged. The old "+0.60" added them,
  and could read above 1 with no Ticket due.
- Now the wallet shows the fullest pocket and names it ("+0.38 sales"); the bar is the same
  pocket; the tooltip lists every pocket and says they do not add up. Two decimals, capped at
  0.99. `walletFraction` no longer returns a total.

## Full screen and standard menus (2026-11-12)

The owner asked, for every game: fill the window, and in every menu offer Main menu, Hub,
Controller settings and Full screen next to what the menu already had.

- **Filling the window** was already the case (`#viewport` and `#hud` are fixed to the whole
  window, the page never scrolls, the WebGL view resizes with it). What changed: menu panels are
  capped at the window height and scroll inside themselves, and below 640 px of height the orbs go
  in a row beside the minimap, because at 900 × 560 the side panel covered the special orb.
- **Full screen** is the browser's Fullscreen API, called from the click, key or button that
  chose the option (it needs a user gesture). Every toggle relabels on `fullscreenchange`, so F11
  or Esc leaving full screen keep the labels right, and it is hidden where the API is missing.
  An Esc pressed while in full screen belongs to the browser: the game ignores it (no window
  closes, no menu opens) and the next Esc does the usual thing.
- **The game menu is new** (the game had no pause and used the Settings tab as its menu). It
  opens with Esc once nothing is left to close (windows, a pending Use, the right-click or
  quick-chat menu, a tab other than Inventory: those come first, as before), with a ☰ orb above
  the XP orb for the mouse, and with Menu / Start on a controller, which used to open the Settings
  tab. Resume, Settings (opens the tab), Main menu, Exit to Hub, Controller settings, Full screen.
- **Pause:** offline the game menu stops the world the way the feedback window does (no ticks,
  no frames, the game clock wound back on resume). Both now share `PauseClock`
  (`src/game/pause.ts`), whose holds nest, so the feedback window opened over the menu doesn't
  restart the game when it closes. An online world can't pause: the menu is titled "Menu" and says
  the world keeps running; camera keys and the run key do nothing while it is open.
- **Main menu = world select.** With a hub session the game already starts there. Standalone play
  had no title screen, and adding one would put a click between the page and the game; instead
  "Main menu" saves, asks the next load to stop at the main menu (a one-shot `sessionStorage`
  flag) and reloads. Offline that screen is world select without the list: Play, Exit to Hub,
  Controller settings, Full screen. In the test world the flag shows world select instead of
  going straight in. Nothing is lost offline or online (the server keeps the character), so no
  question is asked; the test world (in memory only) asks inside the menu, so a pad can answer.
  The owner confirmed (2026-11-12): standalone play keeps opening straight into the game, with no
  title screen at page load; the main menu appears only when chosen.
- **Exit to Hub** everywhere reuses `HubClient.exitToHub` in the game (save, send what is
  pending, then the SDK's exit and the hub URL) and `HubBridge.exit` before the game starts. Like
  the old Settings button, it does not ask.
- **Menus covered:** world select (the main menu), the game menu, the Settings tab, the
  disconnect screen ("Back to world select" became Main menu) and Controller settings (Back and
  Full screen). Not covered, by judgment: the right-click and quick-chat menus, the game windows
  (bank, Terminal, Exchange, build, skill guide, quest journal, trade: in-world interfaces closed
  with Esc / B), the "playing in another tab" notice and the crash panel.
- **Controller settings** (`src/ui/controlsScreen.ts`) replaces the controls list that was in the
  Settings tab. Keyboard: camera keys, the run key, continue dialogue and every tab (Inventory
  included, with no default) can be rebound. Esc (menu and cancel), Enter and Tab (chat), N
  (feedback), 1-5 (dialogue options), F11 / F12, Alt and the system keys stay fixed. Binding a key
  another action had swaps the two. A letter bound to an action no longer starts a chat message
  (like N today); the screen says so. Shift and Ctrl for run act on a tap on their own, any other
  run key on press. Mouse buttons and the menu keys are listed but fixed.
- **Controller remap** applies to A, B, X, Y, LB, RB, View, Menu, L3 and R3: each frame's physical
  presses are turned into logical standard-layout buttons before the rest of `gamepad.ts` reads
  them, so menus, the world and B-to-go-back all follow the map; the "Press A to continue" prompt
  names the button bound to Act. The sticks, D-pad and triggers stay fixed (walking, menus,
  analog zoom). While a binding waits, Esc or the button bound to Back cancels.
- **Dead zone:** the left stick's (walking) moves from 5 % to 50 % in 5 % steps, default
  `PAD.leftDeadzone`. The game has no vibration, so there is no vibration switch.
- **Storage:** `localStorage['peoples-bitcoin.controls']`, versioned JSON, every access in
  try/catch (blocked storage means defaults for the visit). A save with a key bound twice, a
  reserved key or two actions on one button is dropped whole rather than half-applied.
- **Input layer only.** Bindings decide which existing action a key or button runs; the sim gets
  the same intents. Nothing under `src/sim`, `src/server`, `src/config`, `src/data` or
  `src/net/protocol.ts` changed, so `SIM_VERSION` stays `0d77b686c8efbfd5`. The new tunables
  (`CONTROLS` in `src/input/config.ts`) live there and not in `config/balance.ts` for the same
  reason as the other controller numbers.

## Whole-page feedback screenshot (2026-11-12)

- **The screenshot shows the whole page.** Players' notes showed only the 3D world: the chat, side
  panel, orbs, skill guide and world select are HTML, and 0.7.0 copied only canvases. hub-sdk 0.7.2
  (hub main at `c6627e5`, metaverse-hub #183) draws the page's HTML
  over the canvases with a vendored modern-screenshot, loaded on demand (its own Vite chunk).
- **Only the world view is copied directly** (`canvases: gameCanvases`, `canvas.game-canvas`). By
  default the SDK copies every canvas, which included the minimap and compass: they came out as
  squares with map pixels in the corners and without their stone border, because a copied canvas
  is drawn at its box and left out of the HTML. Named this way, those two are drawn as part of the
  HTML with their round frame. On world select there is no world view yet, so the list is empty
  and the screenshot is the HTML alone.
- **Google Fonts link has `crossorigin="anonymous"`.** Without it the stylesheet cannot be read to
  embed VT323 and Press Start 2P, and the screenshot falls back to a system font (checked on
  world select). Google serves the CSS and fonts with CORS headers,
  so the page itself is unchanged.
- **No `preserveDrawingBuffer`.** The only WebGL canvas is the world view, which the SDK copies in
  the frame after the game's render (and `beforeCapture` renders once more). The other canvases
  are 2D. Checked in Chromium (SwiftShader): world select, the world with the HUD, and the world
  with the skill guide open all matched a page screenshot of the same moment, in dev and in the
  production build. The one visible difference is the chat line's placeholder text, which the
  library draws in the input's text color instead of the grey placeholder color.

## Offline save per hub account (2026-11-12)

- **Owner decided.** Progress belongs to the hub account that earned it. Saves made before this
  change, and play outside a hub session, stay with the browser ("device") and never move into
  an account. Online play was already per account: the world server keeps the character.
- **The offline save is keyed by owner** (`src/hub/saveOwner.ts`). The device keeps
  `peoples-bitcoin.save`, `.save.unreadable`, `.writer` (and the `peoples-bitcoin-writer`
  channel), `.hub-ledger` and `.hub-ledger.lock`. An account adds `@<playerId>` to each, so a new
  account on a used browser starts a new game. Nothing is migrated: the existing keys simply are
  the device's.
- **The owner is decided before the save is read.** `hubVisitStarting` (hub-sdk 0.8.0) is read at
  page start, before `init` can consume the portal ticket. With no visit the owner is the device
  at once. With one, the game waits for `init` (world select already waited 8 s; this waits up
  to 12 s more, `SAVE_OWNER_WAIT_MS`): a live session makes it the account, a standalone or
  failed `init` the device.
- **Pending: an unanswered hub visit saves nothing.** If `init` still has not answered, the game
  starts fresh in memory, saves nothing, stays standalone (no Ticket banking, spending or
  Relic reports) and says so in chat. Loading the device save there would show another person's
  game on a shared browser, and saving under either key could overwrite the wrong owner's game.
  It needs `init` to hang past 20 s, which should be rare.
- **The hub ledger record follows the save.** Its seal ids live in the save's `appliedSealIds`;
  another owner's record would take Tickets out of this save's pending balance. `HubClient` also
  links to the hub only when its save belongs to the live account (`applyLink`), so a device save
  can never bank its Tickets into whichever account is signed in.
- **Tickets pending in the device save from before this change stay there.** Batches that were
  sealed but never sent (the SDK outbox still delivers any call it queued) are not sent to an
  account, by the rule above.
- **No cloud sync for offline progress.** The snapshot is tens of KB, holds world state that can
  go backwards, and does not fit `createProgressStore`'s merge model or its 16 KB cloud save. A
  small projection (completed quests, skill levels) was considered and left out: nothing on
  another device would read it, because an offline game is defined by its whole snapshot and
  granting quests or levels without the matching world state would break it. The account's
  progress that follows it everywhere is its online character. The offline save under an account
  key stays in that browser.
- **The wait is not in `config/balance.ts`.** It is a client network timeout like
  `HUB_INIT_TIMEOUT_MS`, and `src/config` is part of the sim version hash, so putting it there
  would need a world server rebuild for a client-only number.

## Offline practice (2026-11-19)

- **Offline play never writes to the hub.** Choosing Offline practice on world select (or playing
  with no world to join) runs the whole game in this browser against a save anyone can edit in
  DevTools. Before this, an offline game opened from a hub visit banked its Tickets, spent and
  sold through the hub shop, exchanged Tickets for Verse, claimed the `pb.quest_complete` relic
  and posted `pb_total_xp`, all from that editable save. Now it does none of these: the offline
  Terminal is the local shop, the exchange says it needs an online world, and no relic or score
  is sent. Online worlds do all of it on the server. The handoff (`CLAUDE_HANDOFF_OPTIMIZATION.md`
  §2.2) asked for this; it reverses the offline banking part of "Offline save per hub account".
- **Relics do not unlock relic Sprotos offline** either: `hubSession` stays `standalone`, so the
  practice game is the same with or without a hub session. Online worlds unlock them from the
  hub profile (see "Online hub parity").
- **The label:** the button reads "Offline practice" when worlds are listed (its tooltip and a
  chat line say "Offline Practice: does not earn Hub Tickets, Relics, or Leaderboard XP").
  Without a hub session the button still reads "Play".
- **Saves stay per owner.** The save keys, the writer lock and the owner wait are unchanged, so
  an account's practice game is still its own on a shared browser.
- **Removed:** `src/hub/client.ts`, `src/hub/ledgerStore.ts`, `src/hub/uuid.ts` and their tests
  (`tests/hub-duplication.test.ts`); the hub shop, earn, relic and score calls in
  `src/hub/bridge.ts`. `src/game/offlineShop.ts` keeps the local Terminal checks. Tickets left
  pending in an old save stay there as practice Tickets. Comments in `src/sim/save.ts` and
  `src/sim/saleHold.ts` still name `HubClient`; they were left alone because `src/sim` is hashed
  into `SIM_VERSION`.
- **`HubBridge` reads the session from `sdk.getSession()`** instead of the SDK's private
  `sessionStorage` key, and `exit` navigates itself only when the SDK had no session to close
  (the SDK navigates when it does).

## Online hub parity (2026-11-19)

- **The world reads the hub, the shell decides how.** `HostIO` (src/server/host.ts) gains four
  optional calls; the world uses each only when the hub's `pb_world` shell provides it, so the
  adapter vendored in metaverse-hub today keeps working and simply skips the feature:
  - `loadProfile?(who: Who): { relics?: string[]; effects?: Record<string, number | boolean | string> } | null`
  - `getRelics?(who: Who): string[] | null` (used only when there is no `loadProfile`)
  - `reportEvent?(who: Who, eventId: string, data: Record<string, unknown>, key: string): EconomyResult`
    (`{ error }` on failure; `{ granted?: string }` may name a relic the hub granted)
  - `submitScore?(who: Who, boardId: string, value: number, meta: Record<string, unknown>): EconomyResult`
- **Relics online:** read once at join; WELCOME carries `hub: { relics, effects }` (only when the
  shell read a profile), and `OP.HUB_OUT` (109) carries a change (a granted relic). `summonRelic`
  is a valid intent; the sim checks ownership against the server's copy, never the client's.
- **The tutorial relic:** `pb.quest_complete` with `{ questId: 'quest_tutorial', tick }` once per
  character, key `uuidv5('pb.quest_complete:<userId>')` so every world sends the same event.
  Sent on completion, on join and on the character's Ticket flush until acked;
  `idempotency_mismatch` counts as acked. `ledger.relicAcked` is saved with the character.
- **XP board:** `submitScore(who, 'pb_total_xp', floor(total XP), {})` on a level-up, on the
  character's save tick and at logout, only when it grew past `ledger.submittedXp`.
- **Exchange online:** the client calls the hub's exchange with its live session (as the Verse
  Exchange expects; the world never touches Verse), then sends `OP.WALLET` (8), which makes the
  world re-read the Ticket balance from the hub, at most once per `NET.walletRefreshMinTicks`.
  A lost answer keeps its key, so a retry cannot exchange twice. The window opens only when the
  world sent a hub profile (WELCOME `hub`) and the page has a hub session; the loopback test world
  has neither.

## Server tick work (2026-11-19)

- **Same answers, less work.** Pathfinding reuses module-scoped buffers with a generation stamp;
  a golden test pins 14,000 seeded paths. Entity JSON is built only when a recipient needs the
  whole entity; a golden test pins every byte a seeded world (walking, combat, a logout) sends.
- **Staggered persistence is a timing change, on purpose.** Each player gets a join slot; saves,
  Ticket flushes and online rows run when `(tick + slot)` lines up with their interval. Each still
  happens once per interval; a full world writes a few rows a tick instead of 200 in one.
- **Walk intents skip the schema.** `parseIntent` (src/net/protocol.ts) checks `walk` by hand with
  the schema's rules; a test compares it with `IntentSchema` on valid and malformed input.

## hub-sdk 0.9.0 (2026-11-19)

- **Unknown Relic ids count.** `HubBridge` merges `InitResult.otherRelics` (ids the SDK does not
  type) into `relics`, de-duplicated. This game's content decides what an id unlocks, so an id
  with no relic Sproto unlocks nothing, and a Relic from a newer hub works without waiting for
  the next re-vendor.
- **`granted_items` is not shown.** The client reports no events, so it never gets that answer; it
  tells of The Gavel by reading what the account owns ("One hub account" below). The server's
  `reportEvent` goes through the hub shell's `HostIO`, not the SDK; it already adds any string
  `granted` id, so it needed no change.
- **Root entry only.** The new sub-path entries (`/core`, `/feedback`, ...) are vendored but
  unused; Vite already splits modern-screenshot into its own chunk.

## Gameplay QA pass (2026-11-24)

- **An attacker in reach does not finish its walk.** Before the player moves, an Attack whose
  target is already in reach (melee: sharing an edge; guns: in range with a clear line) clears
  the rest of the path (`holdIfInReach`, `src/sim/combat.ts`). It is a reach check only, no
  pathfinding, so it costs a busy world nothing. Guns stop one tile sooner than before when the
  enemy comes to them; nothing else about the tick order changed.
- **Reclaim covers items an 'obtain' step is made from.** `reissueLostItems` used to look only at
  'use' and 'deliver' steps. For an 'obtain' step it now also hands back the input of any
  `uses.json` entry tied to that step that gives the wanted item (today only the Empty Canister).
  The usual rules still apply: worth nothing, none in the pack, bank or equipment, and only from
  whoever gave it.

## Boss fairness pass (2026-11-24)

The owner asked for the QA pass's leftovers to be fixed with the smallest data changes and no new
mechanics. Measured as in that pass: scripted duels in the real sim, 40 seeds a row, the feared
weapon, Hitpoints = level − 5 (never under 10), Defense = level − 15, the armor that Defense can
wear, eating under 60%. "Real" rows leave the boss's neighbors in and start six tiles south of it.
The scripts live outside the repo, as before.

**Which level is the truth.** "Bosses tuned to the level their weapon unlocks" (0.6.1) stays the
rule, so the bosses were retuned and the levels were not rewritten, with two exceptions:

- **Wrong-Namer Chief: Melee 30, not "25–30".** At Melee 25 the Iron Gavel wins under 10% even
  after the retune; making 25 work would have halved him. This replaces the 0.6.1 line.
- **The Rugmancer: Shooting 45, not the Hopium Staff's 25.** Nobody meets him below Shooting 45,
  because The Way Out needs the Treasury Rifle. He is tuned for 45 and still cannot be beaten
  at 25.

The target was 60 to 90% for the sensible build at that level, and a boss that still loses to a
short pack. The Sludge Mother's "20 of 20 at Shooting 15" (Boss mechanics, 2026-11-11) was
measured with Hitpoints 14, Defense 7 and five pieces of armor; with this pass's leaner build it
was 0 of 40.

| Boss (build)                                                     | Change in `enemies.json`                                                                                            | Before             | After               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------- |
| Inspector Greysuit (Shooting 3, pistol, 4 Soundbites)            | level 12 → 8, HP 70 → 25, attack 10 → 6, strength 9 → 5, defense 10 → 6, accuracy 8 → 4, damage 5 → 2, armor 12 → 6 | 0%                 | 70%                 |
| Sludge Mother (Shooting 15, shotgun, 27 Soundbites / 20 Zingers) | HP 120 → 80, strength 18 → 12, damage 12 → 8 (max hit 3 → 2)                                                        | 0% / 0%            | 60% / 60%           |
| Wrong-Namer Chief (Melee 30, Iron Gavel, 27 Zingers)             | HP 160 → 130                                                                                                        | 25% alone, 0% real | 85% alone, 65% real |
| The Plus-One (Shooting 40, Hash Cannon, 20 Hash and 8 Zingers)   | HP 70 → 40                                                                                                          | 10%                | 83%                 |
| Captain Motion (Shooting 45, rifle, 27 Mic Drops)                | none (neighbors moved)                                                                                              | 68% alone, 3% real | 68% alone, 68% real |
| Lockdown Warden (Melee 40, Veto Hammer, 19 Mic Drops)            | HP 240 → 190, defense 60 → 50, armor 64 → 54                                                                        | 0%                 | 73%                 |
| The Rugmancer (Shooting 45, Hopium Staff, 27 Mic Drops)          | HP 280 → 210                                                                                                        | 10% alone, 0% real | 68% alone, 63% real |
| The Extractor (Melee 60, Filibuster Mace, 27 Mic Drops)          | adds max 2 → 1                                                                                                      | 10%                | 88%                 |

- **Not trivial.** With less food the same builds still lose: Sludge Mother on 14 Zingers 8%, the
  Chief on 20 Zingers 13%, the Plus-One on 12 Zingers (16 shells) 63%, the Extractor on 20 Mic
  Drops 48%, the Rugmancer on 20 Mic Drops about 15%. Standing in the Sludge Mother's sludge
  still loses most fights (25% against 65%, 120 seeds).
- **The Plus-One's HP is about shells, not toughness.** At Shooting 40 a shell does about 2.1
  damage on average, so a whole pack of 28 was worth 59 against his 70 HP. "One inventory must be
  enough" (0.6.1) now holds with room for food.
- **The Extractor keeps his stats.** His Rug Pullers did the killing (36 of 40 losses), so the
  change is one add at a time. The Minigun at Shooting 75 was and is 100%.
- **The Raider, the Pundit, the Rogue Process and The Grizz** already won 95 to 100% at their
  weapon's level with 20 of the right food and were left alone.

**Bosses that stood where everyone walks**

- **The Corporate Raider and Inspector Greysuit do not attack first** (`aggressive: false`,
  `aggroRange` 0). Both stand in the Treasury, the Raider one tile from a Veteran Lobbyist and the
  Inspector on the hatch in the main hall. They fight back as before once hit, so the quest fight
  is unchanged. Moving the Raider was the other option; anywhere within reach of the Broker he
  would have had the same leash over the lobbyists, and a leash per enemy would be a new mechanic.
- The Rogue Process, the Pundit and the Plus-One are also in the Treasury and still attack first.
  The QA pass saw no deaths from them outside their fights; they are a TODO note.

**Neighbors** (`zones.json`; `ENEMIES.leashRange` is one number for everyone, so spawns moved)

- Sludge Brutes (20,56) → (31,57) and (26,54) → (30,53): both could be woken from the duckboards
  and walk into the Wrong-Namer Chief's fight.
- Rug Pullers (18,33) → (9,31) and (26,28) → (30,30): woken from the duckboards, they followed to
  y 18 to 23 and shot into Captain Motion's fight.
- Battlemages (27,13) → (21,13) and (32,13) → (38,13): still either side of the Rugmancer's
  tower, no longer in sight of its door.
- The rule, in `tests/boss-fairness.test.ts`: an ordinary aggressive enemy that the path can wake
  (sight plus wander reaches a path tile) must not be able to walk or shoot to within the boss's
  sight of the boss's spawn.

**Text**

- Quest steps say how much food to bring where a boss takes a pack (Sludge Mother, Chief,
  Captain Motion, Rugmancer, Extractor: a full pack; the Plus-One: room for about 8 Zingers; the
  Raider: about 20 Zingers; the Chamber's fuel step: about 19 Mic Drops before the Warden wakes;
  the Inspector: four Soundbites, and that he won't start it). The weapon hints are unchanged.
- The death message adds "it is lost if you leave or reload the page" offline only. Online the
  server keeps the pile, so that line is unchanged there.

**Left alone: the Melee grind before The Hatchery.** `COMBAT.xpPerDamage` (4) and the OSRS XP
curve are what DESIGN.md §7 asks for, and no requirement was out of line. The 30 hours were Melee
51 to 70 because the Extractor could not be beaten with the Mace below 70. He now can at 60 (the
Mace's level), which is 273,742 XP against 737,627: scripted players that train to the levels
above finish The Hatchery in 33 to 35 game hours instead of 55 to 58.

## Exchange Floor and broker’s desk (2026-12-01)

- Three illustrated pits fit on one floor. Extra groups of worlds get their own floor; Refresh, Quick join and the remembered world use the whole directory. Choosing a pit sets a selection, and the join plaque commits it. Only directory data supplies counts and admission.
- Standalone visitors start in the exchange with access to the practice office. An explicitly requested test world still enters directly. Portrait screens use the same pit artwork in a vertical register with reachable controls.
- The broker’s desk holds offline time through Settings and remapping. A numbered live badge identifies an online session; the simulation keeps running. More settings leads to the existing HUD with its account, friend, save and test-world tools.

## Story dialogue (2026-12-01)

The approved dialogue document is in the game. Defaults taken where it left a choice open:

- The first-day landslide menu is in. Choosing "Just tell me where the money went." skips the corkboard feeling and continues into the pillars speech, because an option's lines play and then the lines after the menu. The other two choices hear the feeling first.
- Press briefing lines are the front of Doctor Merge's `prep` variant. The three shipped prep sentences stay after them. There is no `step: ["briefing"]` variant, because Talk-to finishes that step before the lines are chosen.
- The Inducer's "Now walk away slowly." moved onto the new reply, so he does not say it twice.
- Corkboard Council is a choice step on The Way Out, after the briefing talk and before "Are you sure?". A talk step would be finished before its own lines could play. Each thread hands a value-0 pin. The next talk with Morelight opens with one line of that color, then the shipped leave-or-wait menu.
- The corkboard and the Hall of Presidents are examine-only scenery in the Treasury (the board beside Morelight, the portraits in the west hall). They do not block walking.
- The Two Greys stand in the west garden from the first day. Spawns can require an unlock, not "quest started", and the seating chart already names them. The dialogue box has one speaker, so each Grey says his own lines from the shared scene.
- Space Goggles are a Take on the south lawn, once, if you are not already holding them (pack, bank, worn, or on the ground). Using them on the Lockdown Act draft shows Section Four: the election will run again. The third redaction stays black. They are not a quest requirement and they are not worn.
- The Pundit's new hurt line is in. His defeat bank was left as shipped, because the aggro bank already says "Stay calm! Stay inside! Stay tuned!"
- The Warden gained the Stay hurt line. No bark fills the third redaction.
- Scout's "First time in four hundred days" and the seated Captain's "four hundred days of sitting" stay as shipped. The document marked them existing. The tutorial summary is the line that was flagged, and it now says four hundred and twelve.
- The Tartarian tablet still says "WE MADE ONE BILLION TICKETS". The document said to change that only if asked.
- No new sentence was written for Dev Yolk, the gala, or the bunker. Those sections already said the thing, and the document did not give a new line.
- Sprotel, the white rabbit, the V Coin, and the eight dark stars are not in this game. Awakening mode was left as the debug track.
- `SPROTO_SCRIPTS.md` was not edited. The `robot` head type in `src/render/actors.ts` was not renamed.

## Ticket rewards QA (2026-12-01)

- **Capped quest rewards reopen on a new sid.** A `pb_quest` row the session or daily cap refused
  goes back to pending when the character joins (or reconnects inside the grace) with a different
  hub session id than the one that capped it. Same session: not resent. The key is unchanged, so
  it pays once. A daily-cap refusal therefore waits for the next portal visit, not for midnight.
- **Quest rewards before stream batches** in each flush: a reward is one whole earn, while a
  stream batch is sized to the room left, so a stream backlog cannot keep taking a reward's room.
- **Room bookkeeping.** The hub's earn and sale answers carry the balance only. A paid earn or
  sale lowers the local `sessionCapLeft` and `dailyCapLeft` by its amount; a reconnect re-reads
  them. This is an estimate the next error answer corrects, never a second source of truth.
- **Keys:** `pbw:<sid>:<tag>:<reason>:<tick>` and `pbw:<sid>:<tag>:<kind>:<tick>:<seq>`, where
  the tag is FNV-1a of the match id in base 36. Seals made before keep their old id.
- **The capped reward stays in the HUD wallet.** "You receive N Tickets." still shows when the
  reward is earned, and the wallet counts it until the next balance read, as it counts pending
  stream Tickets. Not changed here (owner decision). Since the fix-all pass a cap refusal also
  puts a system line in chat saying the reward is paid later.

## Fix-all pass (2026-12-01)

- **Kept quest rewards come back too.** Talking to a quest's giver after it is finished hands
  back its completion reward when that reward is a kept quest item: worth nothing, not
  stackable, taken by no step or use, and sold, dropped, crafted or handed out nowhere else
  (today the Overclocked Pick, Golden Rolodex, Diamond Business Cards, Teleprompter, Chamber Key
  and Archmage's Staff). Same rule as before: only when it is not in the pack, bank or
  equipment, one at a time.
- **The Archmage's Staff is worth 0** (was 2690). It is "lent indefinitely" and has no other
  source, so it now behaves like the other quest rewards: it stays with you on death, cannot be
  sold or traded, and a free reissue can never be turned into Tickets.
- **A shared boss is beaten for everyone who hurt it.** Online, a boss outside a private
  instance is multi-way, but only the player who landed the last hit got its `boss:` unlock (the
  barricade it guards) and the quest kill step. Now every player who damaged it and is still in
  the zone gets both. The loot is still the top damager's alone (as before), and one kill moves
  the market at most once.
- **Dying cancels a teleport that is still charging,** so the death pile is where you fell.
- **Nameplates are unique in a world.** A player whose cleaned username (or fallback) another
  player in the world already shows gets the next free "Citizen ####", so a PM by name has one
  recipient. A username shaped like "Citizen ####" gets a fallback of its own. A PM to another
  world resolves the username and is delivered only if that account's nameplate is the name
  typed; otherwise it reads as offline. A Citizen can be PMed only from their own world (as
  before: no lookup goes from a Citizen number to an account).
- **Hub refusals online.** A daily-cap refusal of a quest reward is resent after the next UTC
  midnight (the hub's day) as well as on a new sid. A shop buy or sell answered `session_closed`
  sends the player back to the hub, like an earn. `unknown_reason` and `bad_amount` are parked:
  the amount stays owed under its key and is resent in the next hub session instead of on every
  flush.
- **A hub wallet trade saves the character in the same tick** (PB-ON-002). The hub commits a
  Terminal sale or buy at once, and the bag change used to wait for the periodic save, so a world
  that died in between kept the item and the Tickets, or lost a paid-for item. The host now saves
  every player whose sale or buy went through right after that sim tick (a failed save is tried
  again next tick). Chosen over recording receipts and reconciling them on load because it needs
  no new hub call or save field, and it closes the gap to the rest of one tick; a JS error in that
  gap is covered by the hub shell, which saves everyone via `host.shutdown()` when the loop throws.
- **A save taken during the death fall loads as that death** (PB-003, PB-ON-005). A saved HP of 0
  or less now means "died": the character loads at the respawn point (the bunker bed if built,
  else the Treasury) at full HP, without the tradeable stacks the fall would have dropped (the
  pile is lost, as it is on any reload; untradeables and units a pending hub sale holds stay).
  Online, a world that drops a dying player (a kick from another world, a logout) finishes the
  death first, so the pile lies on that world's ground and the save is the respawn. The v2 → v3
  migration's HP placeholder is now a number above max HP instead of 0.
- **One world per account is an atomic claim** (PB-004, PB-ON-004). `joinAttempt` claims the
  `pb_online` row with a compare-and-set (`HostIO.claimOnline`; create-only if there is no row)
  instead of reading it and writing it at join. Losing the race, or a live row of another world,
  refuses `already_online` (the client retries). A kick signal also revokes an accepted join still
  to arrive, and a join with no matching accept is refused, so the two worlds can never both seat
  the character. A shell without `claimOnline` keeps the old read-then-check.
- **Accepted joins hold a place** (PB-010, PB-ON-009). The world cap and the label's `open` count
  joined players plus accepts still to arrive; an accept that never joins frees its place after
  `NET.pendingJoinLoops` (10 s).
- **Bunker production keeps its age across worlds** (PB-005). Each world counts its own ticks, so
  on joining a world the timers are moved onto its clock: the ticks that had passed when the
  character was saved, plus the wall time since the save (production keeps filling while you are
  away, up to its cap, as it did in a world that stayed up).
- **The world reports every hub-rewarded quest** (PB-002). The hub rewards four
  `pb.quest_complete {questId}` events: `quest_tutorial` (genesis_shard), `quest_moonward`
  (pet_moon_sproto), `quest_hatchery` (pet_sproto_pup) and `quest_way_out` (hub_v_coin, which the
  hub grants only when pb_space_goggles is already owned). `HUB_QUESTS` in `src/server/host.ts`
  lists them; each is reported on completion, on join (so quests finished earlier are backfilled)
  and on every ticket flush until the hub answers, like the tutorial was. The tutorial keeps its
  key (`uuidv5('pb.quest_complete:<uid>')`) and its `relic*` ledger fields, so events sent before
  this change stay idempotent; the others use `uuidv5('pb.quest_complete:<uid>:<questId>')` and
  the new `ledger.questReports` (tick sent, acked), which loads as `{}` from older saves, so no
  save version bump.

## Audio contracts, P0 (2026-12-14)

Choices made while applying docs/audio/SOUND_ARCHITECTURE.md §0.1 to the generated sound map.
WP6 folds these into the full audio section.

- **Trigger names come from content, keyed most-general first**, so a missing specific sound falls
  back up the chain: `music.combat.<zoneId>` → `music.combat`, `music.boss_p1.<enemyDefId>`,
  `amb.emit.<objectDefId>[.depleted|.powered]`, `step.<surface>[.<enemyDefId>]`. Boss triggers
  use the enemy def id (not the music id), because one music family serves several bosses.
- **Enemies have no weapon id**, so their launch sound is `combat.fire.(gun|magic|explosive)`
  plus the family vocal `creature.attack.<family>`. Creature claw hits are
  `combat.impact.claw`, boss hits `combat.impact.boss`, unarmed hits `combat.impact.unarmed`;
  `combat.impact.sludge` and `combat.impact.crit` are layers on top of an impact.
- **Footstep surfaces are the architecture's** (grass, dirt, stone, carpet, mud, wood,
  concrete): the generated path, floor and duckboard steps answer `step.dirt`, `step.stone` and
  `step.wood`. `step.blob` and `step.heavy` are pseudo-surfaces picked by gait and family.
- **Gesture skills tick, they do not loop**: the sound map generated per-gesture ticks, so the
  triggers are `skill.<skill>.work` and `AnimEvent.workStrike` gains `anim: 'gesture'`.
- **Generated sounds cover more names than they were made for** where they fit (for example
  `ui.dlg_next` → ui_click, `ui.hp_low` → ui_warning, `voice.blip.<timbre>` → the four NPC blip
  sets). Only triggers with nothing suitable got `planned` entries
  (docs/audio/manifest/planned.json, 27 entries, no files).
- **Scopes keep the sound map's `boot`** (ui + core in one) and boss scopes use the music id
  (`boss:sludge_mother`); seven gameplay entries that had no scope got `boot`.
- The terminal emitter's `obj_hatchery_terminal` (no such object) became `build_home_terminal`.

## Audio overhaul (2026-12-14)

docs/audio/SOUND_ARCHITECTURE.md is the design (§0.1 binding); this records what shipped and
the choices the packages made.

- **Layered eager/lazy.** `src/audio/system.ts` (main chunk) owns the engine (one AudioContext,
  the music/ambience/sfx/ui/voice buses, limiter, ducks) and the synth `Sfx`. The first gesture
  creates the context and loads `runtime.ts` with a dynamic `import()` (its own chunk): manifest,
  loader, player, music director, ambience and every trigger map. Before that, or if the chunk or
  the manifest fails, the old `cuesFor` synth cues play, so the game is never silent. No sound
  file and no runtime chunk is requested before the first click (the e2e smoke test checks it).
- **Manifest** is `src/audio/sound_manifest.json`, built from `docs/audio/manifest/*.json` by
  `node scripts/build-sound-manifest.mjs`, not `assets.manifest.json` (hashed, validated
  elsewhere). An entry is `new` (files), `existing` (the shared generic pack), `planned` (no files
  yet: ElevenLabs generation is paused at its daily limit; 79 such entries after the pass) or
  `synth`. A `planned` sound is silent, or plays its
  `fallback` synth cue when it is the local player's own; it is never fetched. A build that adds
  the files makes it live with no code change (the director's p2 themes included).
- **Hierarchical triggers.** Code asks for names such as `step.grass.enemy_captain_motion`; the
  manifest resolves the most specific claimed name up the dotted chain.
- **Others are audible now, positionally** (reverses "only the local player's own sounds"):
  other players', Sprotos' and enemies' attacks, hits, deaths and footsteps play through panners
  (HRTF for bosses and close high-priority voices), at lower priority and gain than your own.
- **Listener at the player** (the drawn, interpolated position), facing the camera yaw.
- **No house tempo.** Every music loop carries its own `bpm/beatsPerBar/bars/loopSeconds`. The
  combat layer is layered bar-synced only when its bpm and meter equal the explore track's;
  otherwise the director crossfades over 1.5 s quantised to the explore track's next bar (or
  beat, AUDIO_SPEC §9), and back. Only the Trenches pair (90 BPM, 4/4) layers today. Boss p2 starts at the p1 offset mod the p2 loop, snapped down to a bar.
- **Missing boss p2 themes** (all eight are `planned`): the fight stays on p1 with an intensity
  lift (high shelf +3 dB, +1.5 dB) and switches to the real p2 once it ships.
- **Stingers** (`stg.*`: level up, quest start and complete) go through the director, quantised
  to the playing track's next beat, and duck the music −8 dB (AUDIO_SPEC §9), never themselves.
  `stg_death` and `stg_rare_drop` exist but nothing triggers them yet.
- **Low-pass has one owner per cause:** the director sets low health and indoor regions; the
  engine's pause cutoff combines with it by taking the lower one.
- **No `navigator.audioSession` override**: the default category already mixes with other
  audio; the engine handles `visibilitychange` and iOS `interrupted` itself.
- **Fetch + decode, no media-element streaming**: the hub's Caddy answers Range requests with
  200, and decoded buffers are needed for sample-accurate loops anyway. A decoded-memory cap
  (LRU) and scopes (`boot`, `zone:<id>`, `boss:<id>`) bound it; a left zone keeps its buffers for
  60 s. A live boss within 14 tiles preloads its scope.
- **`boot` (ui + core) budget raised from 800 KB to 2.2 MB of `.ogg`:** measured 1.68 MB with
  about 0.25 MB still pending generation. `LOADER.budgets.coreBytes` and the asset test agree.
- **Every message regex has a copy-drift test** that runs the real sim and checks the line it
  matches still exists (gathering, loot, locked portals, shop, errors, boss barks).
- **Zone discovered** plays on a first visit only on a zone change (not on boot); there is no
  world-enter stinger. The Trenches escape (first arrival outside) plays `stg.the_way_out` and
  fades the loop in from silence.
- **Portal sounds** come from the last interact target (`audio.intent`) when the zone change it
  caused arrives within 30 s; walking or a teleport item clears it.
- **Melee kills fall on the strike:** death falls and sludge bursts start at the killing blow's
  landing time (`hitDelays`: melee strike, shot flight or shell splash), no longer at 0.
- The teleport chamber's `.powered` emitter variant is unused (no powered state reaches the
  client).
- `sfx_heartbeat_loop.ogg` got 4 ms edge fades: its Opus encode clicked at the loop seam
  (`npm run audio:check`).
- Settings: per-channel levels (master, music, effects, voices, ambience) stored with the old
  `peoples-bitcoin.audio` key (old `{volume, muted}` still loads); each step previews
  `ui.volume_tick` on that channel's bus (Voices: an NPC blip).
- Debug: `window.__game.audio.debug()` (DEV) returns the director state, tracks, the director
  log, scopes, voice and loop counts and sound counts by load status; `?audiolog=1` (any build)
  keeps a structured log in `window.__audioLog` (see the pass below).

## Audio architecture-and-code pass (2026-12-14)

The pass aligned the audio code with AUDIO_SPEC §9 and fixed what the area reviews found;
docs/audio/SOUND_ARCHITECTURE.md now describes the code as built, with a spec coverage table (§7)
and the §9 deviations (§8).

- **Voices have their own level** (AUDIO_SPEC §4 user sliders). The voice bus followed Effects
  before; a save without a `voice` field starts Voices at its Effects level, so nobody's blips get
  louder or quieter on update. The ui bus still follows Effects.
- **Shared generic pack adopted** (`status: existing`): the boss riser, the intro impact (also
  `boss.engage` until per-boss engage sounds exist), the phase hit (`boss.phase_hit`, on the p2
  bar) and the heartbeat loop (replaces ours; entry gain 0 dB, the director applies −8 dB).
- **Zone changes are quantised** to the playing track's next bar (or beat), like every other
  transition (AUDIO_SPEC §9). The architecture plan had called them unquantised scene cuts.
- **Indoor low-pass is one value, 1.8 kHz** (`MIX.lowpass.indoorHz`) with −3 dB on the music,
  ramped over 1.5 s once the indoor flag has held 0.25 s. The plan's 3.5 kHz is gone.
- **§9 values adopted:** limiter knee 0; hidden-tab fade 50 ms, return 150 ms; pause music −8 dB +
  900 Hz low-pass, ambience −10 dB; global voice cap 32, lowest priority then oldest stolen, and
  victims stopped only after the new sound starts; `minGapMs` 25; stinger duck −8 dB 50/500 ms;
  final blow −30 dB music and ambience, −12 dB enemy and world sfx, 10/220/300 ms; low health
  below 25 % / above 30 %; transitions on the next bar ≥ 0.1 s ahead or the next beat past 2.5 s;
  p1 → p2 at the offset mod the p2 loop with a 0.4 s equal-power crossfade; the decoded loop length
  is the bar grid; gestures `pointerdown`/`keydown`/`touchend`/`click`, never removed.
- **Deviations kept** (SOUND_ARCHITECTURE §8): Captain Motion's final blow holds 400 ms (his
  boss beat), not 220; boss mechanic beats come from chat-line regexes, because a sim event would
  change the sim hash (each regex is pinned by a copy-drift test; Appendix B item 2); the Master
  volume preview plays its own source into the master gain, since master has no bus and the ui
  bus follows Effects; showing the tab resumes the context even during a game pause, so the pause
  menu's sounds play; one `boot` scope (UI, core, title and general combat music) instead of the
  plan's `ui`/`menu`/`core` scopes; the manifest keeps `fallback` as a bare cue id, `spatial` as
  a boolean and no `duck` field (heavy impacts are a trigger list in `MIX.ducks`).
- **`?audiolog=1`** in any build keeps the director's transitions in `window.__audioLog` as
  `{ t, from, to, reason }` (at most 500); the URL flag is the only switch.
- **Gamepad unlock poll and hint:** a pad press is not a browser gesture, but `audio.pollGamepads()`
  tries `unlock()` on each new press (not while held) until the context runs; after 5 s in the
  game with a pad connected and no sound, one banner says "Click or press any key to turn on
  sound". `main.ts` no longer adds its own window unlock listeners: the engine's document listeners
  are the one path.
- **iOS:** a context that has run is resumed when an interruption ends (`statechange`), not only
  on the next touch.
- **Decoded-memory cap with acquired scopes:** `boot` (~229 s decoded) plus treasury (~178 s)
  exceed the 300 s cap, so the LRU may evict idle music and ambience loops of acquired scopes when
  released scopes are not enough; never a playing buffer, one the music sink holds (until its fade
  ends) or one just decoded. The director prefetches the explore loop on victory and defeat.
- **Menu music:** the title track is fetched first; the director enters `menu` once it is decoded
  (or missing, failed, or skipped by the data saver) and plays on through the "Play offline" load.
- Found while documenting, not fixed: music ducks live in two stages in series (the engine's music
  bus duck and the music sink's track gain), so a duck from each multiplies (pause during a
  stinger is −16 dB). AUDIO_SPEC §9 says the deepest wins.
- Music stingers are brought to −16 LUFS with a manifest `gainDb` (−16 minus the measured LUFS from
  the cross-game loudness scan), not re-encoded: `stg_level_up` +5.7, `stg_quest_start` +5.9,
  `stg_the_way_out` +2.5, `stg_boss_victory` −2.8 dB. The limiter catches the boosted peaks.

- **3D models, batch 2** (2026-12-14, `docs/ASSET-QA-BATCH-2.md`). Unspecified choices made:
  - The Greys have large pointed ears.
  - Morelight at the Ranch wears a brown cowboy hat and keeps Morelight's 1.16 scale.
  - The Grizz is a darker, bigger bear (2.4 m) with a back zip.
  - The Busy Lobbyist has its own GLB.
  - Extractor and Grey (+1) are rigged at their final height, so they lose their 1.05 scale.
  - Props are fitted to their tile footprint, with small overhangs allowed for the tree,
    flagpole, pillar and fountain.
  - Prop GLBs keep to 2k tris and one 512 px JPEG, not ART_GUIDE's few hundred and 64×64; owner
    to confirm.
  - One blank signpost GLB serves all 12 signs, with the label painted on a `label_anchor` node.
  - The `hotspot` GLB is a 1-tile pad, centred on the 2×1 Server Farm space too.
  - Prop idle clips loop from a random phase per copy, so rows of the same prop never move in
    step.

## QA fix pass (2026-12-21)

Fixes for the 2026-12-21 QA findings. IDs in brackets are the QA plan's.

- **Sim version:** the asset manifest is no longer part of the sim hash. Only the renderer reads it,
  and new art must not lock players out of a world (NET-2).
- **What doesn't fit:** a farm keeps it, quest rewards go to the bank, and everything else falls at
  your feet (SIM-2, CON-3).
- **Starter tools:** while a tutorial step is open, its tutor lends a copy of a lost tool. The copy is
  worth 0, so there is nothing to farm (CON-4).
- **Quest talks:** a quest's first talk only briefs; the hand-in needs a second talk (CON-2). Triggers
  can name a zone, or gear that must be worn together. Worn gear counts when the step opens, at the
  player's next action (CON-5, CON-6).
- **The Chief's shout** accepts either right name, $BITCOIN or Tickets (CON-1).
- **Chat filter:** a slur cut up with spaces is matched on whole words or spelled-out letters, never
  across parts of two words. Phrases in `innocent` (chatfilter.json) are let through (NET-11).
- **Sprotos:** the enemy you attack, then whatever attacks you, then the fight it is in, then follow.
  A target more than 12 tiles from the player is dropped (SIM-3). Anything a Sproto or a splash hits
  fights back (SIM-4, SIM-5).
- **Combat and Summoning XP** count damage dealt, not overkill (SIM-7). Rally always adds at least 1
  (SIM-6). On a gun that fires every tick, Rapid equals Accurate (SIM-12).
- **Saves** keep item recharges, drink boosts and a teleport in progress as optional v7 fields, with no
  version bump, so a world on an older sim still accepts the character (SIM-9).
- **Unreadable saves** are never overwritten before a copy exists. A readable backup replaces an
  unreadable save, and the two swap places (SIM-8).
- **Touch:** no touch controls yet (owner). Touch-only devices get a short note that can be dismissed;
  taps keep working (EDGE-4). Replaced on 2026-12-23: see "Touch, phones and graphics" below.
- **One world per character:** the online row is a lease. Only its own world clears it; another world
  takes it once it is 90 s stale. A world that cannot refresh the row stops playing the character
  10 s before that (NET-3).
- **Failed logout saves** stay in memory and are retried. The account stays claimed by that world
  until the save is written or refused as stale (NET-6).
- **Unanswered hub sales and buys** are stored with their key and repeated until the hub answers
  (NET-13).
- **Changing worlds in a fight** counts as a lost connection: 10 s in the world first (NET-20). The
  hop cooldown in TODO S10 is still open.
- **Nameplates:** a shortened username never takes the name of the account that has it; it shows as a
  Citizen (NET-8). Friends and ignores are found by the player clicked, then by nameplate, then by
  username (NET-7).
- **Flood strikes:** at most one per loop, and each wears off after 5 minutes (NET-9).
- **Slash lines are commands.** A chat line that starts with `/` is never said in public. If it can't
  be read, a hint shows and the text stays in the box (PLAY-2).
- **Model wait:** the game starts after 8 s even if a zone's models are still loading, with
  placeholders until they land (EDGE-8).
- **Lost graphics context:** offline play is held until the picture returns; online play goes on under
  a message (EDGE-3).
- **Lost exchange:** choosing another amount settles the lost one first. If that one went through, the
  new amount is not started and the player chooses again (NET-14).
- **Narrow windows:** at 500 px or less the chat box covers the foot of the side panel while someone
  speaks or the player types (EDGE-1).
- **Shooting pays for its Rounds** (owner, 2026-12-22; CON-8). An hour of rapid fire burns 1,500 to
  2,000 Rounds, 45 to 60 Tickets, and the first enemies paid 15 to 50. Their price is the hub's, so
  the five weakest Rounds droppers now always drop some, which leaves about 8 to 50 Tickets an hour at
  the lowest level for each enemy, if the drops are picked up. Not picking them up still loses money.
  `tests/shooting-income.test.ts` holds this for the pistol up to the Treasury Rifle.

## Items, quests and skills a build does not know (2026-12-23)

- **Never dropped.** Loading used to delete every item whose id the running build did not have, so an
  older build (or a world on an older sim) wiped newer items at its next save. They now wait in
  `player.unknownItems`, with the place each one came from: pack slot, worn slot or bank. A known item
  in a worn or pack slot this build does not have goes to the pack or the bank instead.
- **Out of reach while unknown.** Only `src/sim/save.ts` handles the list. No slot shows them, so they
  can't be used, dropped, traded, banked or sold, and a death does not touch them. One chat line on
  entering the game says they are kept. Online, the list is not sent to the client.
- **They go back** to their place on the first load by a build that knows the id. If the place is
  taken: a stack in the pack, then the next free slot, then the bank, even past its limit, so nothing
  is ever stuck. Bank items come back at the end of the bank. A weapon that goes or comes back resets
  the combat style if it does not suit what is then in hand.
- **No version bump:** it is one more optional v7 field, like SIM-9. A build from before this change
  still ignores the field and drops the items, so this protects saves only from here on.
- **A sale the hub had not answered** when the item became unknown still settles, and takes its units
  from the pack, the bank, or what waits for either, wherever they are by then: a sale that was paid
  never leaves the item behind.
- **Quests and skills are kept too.** They used to be dropped, so a finished quest could be finished
  again for a second reward, and the XP in such a skill was lost. They wait in `player.unknownQuests` and
  `player.unknownSkills`, apart from the ones the game's rules go through. In the save they stand among
  the others, by id: they have no slot to go back to, so the format does not change. They count for
  nothing while unknown (total level and XP, the hub's XP board, quest points). A drink's boost to an
  unknown skill is not kept: it lasts minutes.
- **What the game itself takes out** is not "unknown". The migration that removes a quest or a skill
  must delete it from the save, as the step to version 3 does for the five retired skills. Otherwise the
  player is told for ever that something waits.

## Touch, phones and graphics (2026-12-23)

The owner asked for full touch controls, each game with its own. The sim and the sim version are not
part of this.

- **A finger is a mouse with other habits.** Tap = left click, hold (450 ms) = right click, one-finger
  drag = camera, pinch = zoom. Taps act on release, not on press like the mouse, so a drag or a hold
  never walks first. All of them end in the same handlers, and so the same intents, as the mouse
  (`src/input/touch.ts`).
- **No on-screen joystick or action buttons.** The game is point and click; a stick would cover the
  world and add a second way to walk.
- **A touch that is taken away does nothing:** a cancelled touch, a hidden or blurred page, or a menu
  opening over the game drops every finger without an action.
- **Panels:** a long press sends the `contextmenu` event the panels already listen for
  (`src/input/panelTouch.ts`), so each right-click menu exists once. Where there is none it shows the
  hover text. In the menu a finger chooses on release, so a long one can scroll.
- **The wording follows the pointer last used.** Texts are written for the mouse and reworded on
  screen ("Click" to "Tap"); a laptop with a touch screen switches back and forth. A pen counts as a
  finger on a phone or tablet, where it has no right click, and as a mouse on a computer.
- **Phone layout** (`src/ui/phoneLayout.ts`, `phone.css`) on any touch-first screen, and in windows up
  to 500 px wide or 440 px high. The side panel becomes a drawer: along the foot upright, down the
  right edge sideways. The chat becomes a strip that opens. The bank and shops open the inventory
  drawer themselves. This replaces the older rules that squeezed the desktop panels.
- **The on-screen keyboard moves panels, never the world:** the drawing area keeps its size. A tap on
  the world picks what is under the finger first and puts the chat and keyboard away after, because
  that moves the view. A press on a button takes the focus, and so the keyboard, before its click:
  panels wait for the press to land, or the button would move out from under it.
- **A private message is answered by tapping it** on touch or in the phone layout, where there is no
  Tab key. With a mouse a click on it still does nothing, and typed text is never replaced.
- **The view shifts** so the player stands in the middle of what the panels leave free.
- **Graphics: Auto, Low, Medium, High** (`src/render/quality.ts`), kept per browser. High is the game as
  it was, and Auto with a mouse is always High. On a phone or tablet Auto starts from what the
  browser says about it, steps down when frames stay slow for 5 s, and never steps back up, so the
  picture can't flip back and forth. Levels change resolution, frame cap, fog, particles and what is
  left out off screen; ticks are never skipped.
- **The hub's Low carries over.** Its plaza opens a game with `#g=low` when it runs in Low graphics
  (metaverse-hub #263). The game then starts in Low unless the player has saved a choice here, Auto
  included. The hub's choice is not saved, and picking Auto goes by the device again.
- **A frame without its picture tells the crash guard nothing** (`pacedStep` in `src/game/crash.ts`).
  Counted as good, it ended the streak between two failing pictures, and the player kept a frozen one
  with no "Something broke" panel. A tick that ran cleanly in it counts with the next picture.
- **Their numbers** are in `src/input/config.ts` and `src/render/config.ts`, not `balance.ts`, which is
  part of the sim version: tuning a gesture must not lock players out of a world.

## Load bots and the live server (2026-12-23)

- **Why:** a bot is a real guest account, and nothing deletes it. handoff.md used to suggest the VPS.
- **The rule** (`scripts/botTarget.mjs`): localhost, 127.0.0.0/8 and `[::1]` run freely. Every other
  host, private networks included, must be repeated in `TEST_SERVER`: the host name alone, compared
  exactly. A plain yes would be left on in a shell or a script and then allow the live server too.
- The script can't tell a test server from the live one, nor a tunnel on this computer that ends at
  the live server. The message and the docs say what `TEST_SERVER` is for.
- **Redirects are not followed**, so an allowed server can't pass the bots on to another one.

## Words over other players' heads (2026-12-23)

- **Why:** an ignore or the Public filter kept a player's chat line away, but the words still came with
  the picture of the world, and the page drew them.
- **The rule** (`src/ui/heardSpeech.ts`): another player's words show only when their public line came
  too, with the same player id and the same text. A line counts from the next picture that arrives for
  `CHAT.overheadTicks`, as on the server, so the same words said again need a line of their own.
- **This also hides** words said just before you joined or walked up, words said while your connection
  was lost, and those of somebody 16 or 17 tiles away, whom you see but don't hear. No line came, and
  the page can't tell why.
- **The server still sends the words** to everyone in view. Leaving them out there would change the sim
  version.

## One hub account: signing in from the game (2026-12-23)

Needs hub-sdk 0.17.0. The code uses the SDK's own types and words, with nothing for an older one.

- **No import (owner decided).** Online characters live on the world server, and an offline save can be
  edited, so signing in moves nothing. The first time an account signs in from the game on a device with
  an offline save, the main menu says once: "Your offline game stays on this device. Your online
  character has its own progress." It is not said to a player who came from the plaza, nor to a guest
  who made an account: a guest keeps the player id, and with it the character. The hub's contract has
  "starts fresh" there, which is wrong for an account that played on another computer: this page cannot
  tell, and that player must not think the character is gone.
- **Where Sign in is:** the main menu, the Settings tab, the disconnect screen and, for a player who is
  not signed in or whose session is over, the Hub items window. A guest sees Create account. The game
  menu's plaques are unchanged, and the test world (`?net=loopback`) offers no sign-in.
- **Leaving to sign in:** every button calls `HubAccount.signIn()`, which knows the game under way.
  Offline the game is saved first, and only one that cannot be saved asks. An online world keeps the
  character, so it is simply left. In the main menu there is nothing to save.
- **Back from the sign-in page:** the browser can show the page again as it was left, without loading
  it. It then loads again, because the SDK looks only at the start at how a visit began. So does every
  page of an account that comes back this way: somebody else may have played in the tab since.
- **A refusal of the world counts as the end of the session** (a join, the list of worlds, the
  disconnect screen), also before the SDK knows: the text tells the player to sign in, so the button
  must be there.
- **`beginHubVisit` is the first line of `boot()`** (a test checks it). After a sign-in it puts back the
  query and fragment the player left; anything that reads the address before it gets the hub's.
- **A session that ends never stops play.** One line in the chat, and Sign in appears. The words are the
  SDK's, chosen in `sessionEndedText` alone: an online character is always "saved", because the world
  server keeps it even after a sign-out; practice after a sign-out is "on this device". A page loaded
  after the sign-out (`atLoad`) has a third text, as what is played there belongs to no account. Practice
  that this browser cannot save has the game's own words, because all of the SDK's say it is kept.
- **Except when the world is out of reach and the login is gone** (2026-12-24). A deleted account looks
  like a password reset or a sign-out to this page, so it promises nothing: the character of an online
  player whose socket is down counts as "not being saved". The SDK tries a lost socket again for ever and
  never says why it is refused. So `HubTransport` asks the hub (`profile.get`) once the socket has been
  down for 2.5 s, then every 15 s, and closes with `session_closed` when the login is gone for good. A
  session that ran out or was superseded keeps "saved", and a hub that does not answer changes nothing.
  Both times are constants there and not in balance.ts, which would change the sim hash.
- **The main menu promises a kept character only when the SDK says so** (2026-12-25). Without a world, a
  refused login can mean a deleted account. An ending after which saves continue keeps the old sentence.
- **Whether a session is over is `sessionState()`, not `getSession()`,** which still answers for most
  ended sessions.
- **An exchange that finds the session over says so once,** and its own news comes last, because a
  phone's closed chat shows only the last two rows. So "Your exchange of N Tickets is not confirmed." is
  a line of its own, after the one that says what may still happen to it. The SDK reports some endings
  before the refusal and others after it, so `OnlineExchange` calls `HubAccount.refusedInWorld()` first:
  that tells the listeners of `onEnded` at once, and the SDK's own report of the same ending is then no
  news.
- **An exchange keeps its key for as long as the SDK holds it.** The SDK sends some refused exchanges
  again by itself at the next visit. Until then the game starts no second one under a new key and does
  not say "No Tickets were exchanged." but that it is not confirmed. The SDK's `rewardWaits` decides
  which ones those are. `tests/online-exchange-sdk.test.ts` runs the vendored SDK, so it also watches
  the next one. With no session at all the SDK answers `receiptId: 'noop'`; that counts as refused, not
  as an exchange.
- **The key outlives the page** (`src/hub/openExchange.ts`). `peoples-bitcoin.openExchange@<playerId>`
  holds the key and the amount from before an exchange is sent until it is decided. On the next visit the
  SDK makes a waiting exchange while the page loads and tells nobody, so the game asks about it under the
  old key as soon as the world knows the account, says in the chat how it ended, and starts nothing else
  before that. A press in that visit asks about the old one first, also with the same amount. The hub
  keeps the answer of every exchange it made, so asking takes nothing twice.
- **"Never taken twice" is said only where the key was kept,** and only for "this browser": another one
  does not know the key. Where the browser cannot keep it, the player reads to try again before leaving
  the page.
- **The exchange window after the end of a session** says so and offers no amount, as the hub takes no new
  exchange. An exchange that is not confirmed keeps its button, because asking about it can still settle
  it. That button also stays, with or without a session, when the wallet is below its amount: the exchange
  may be what emptied it, so the wallet does not decide whether it may be asked about. The window names
  that exchange and the amount that asks about it: "Tickets: 0" beside a single button explained nothing.
- **The Gavel** (`src/hub/gavel.ts`): the world server reports The Way Out and the hub grants the item, as
  before. The page looks at the inventory 2 s and 6 s after the quest and says it once the item is there.
  `peoples-bitcoin.gavelNews@<playerId>` holds `waiting` until then and `said` after, so a late grant or a
  closed page is made up for on the next visit. An account that already owns it when first seen reads
  nothing. When the hub cannot list the items, only a quest finished right then counts as news.
- **The page never earns.** `earnTickets`, `reportEvent` and `reportGoal` are called nowhere outside the
  world server's code; a test scans for them.

## Hub items window (2026-12-23)

The hub's items are shared by all games (hub-sdk 0.17.0). This game shows them and wears none, so the
no-cosmetics rule stands. The sim, the save and the protocol are not part of this.

- **Named "Hub items",** because the game has items of its own. It opens from the main menu's rail and
  from the Settings tab, and holds the offline game like Exchange settings does.
- **Three groups:** what works in this game, what is earned in this game (both also when the player does
  not have it yet, with how to get it), and everything else the player owns.
- **The summons come from this game's own list** (`relic.hubItem` in `sprotos.json`): the hub's catalog
  has no use for them. A summon that is owned but not built says "Does nothing in this game yet."
- **Names and texts are the hub's.** An item, or a place, without a name there is left out: an id is
  never shown. Only this game's own name comes from here, because the hub leaves out the name of an 18+
  game.
- **Relic looks from before shared items** have no use in the catalog, as each game keeps that choice
  itself. The window names the game by the start of the id (`duel_`, `hpos_`, `nobu_`).
- **18+ items are left out** unless the same answer says the account has agreed, as the hub's contracts
  want of every items window (items-rewards §2.5, sign-in-import §6). The hub does not filter them in a
  session of this game. The Gavel is one, so the window says that 18+ items are not listed, and that the
  plaza asks: an item must not look lost.
- **A retired item is shown to those who own it,** marked "Retired", and to nobody else. An item that is
  not out yet is shown to nobody.
- **The window asks again when a session begins or ends while it is open.** After an end by itself the
  hub still gives the list: it stays, and the window tells the end in the words of `sessionEndedText`
  and offers Sign in. After a sign-out the list goes, as it was that account's.
- **The window never signs in by itself.** The SDK's `signIn` leaves the page at once, and an offline game
  that is not saved would be gone. It offers Sign in only when `main.ts` gives it the page's own way,
  which saves or asks first and does not exist in the test world.
- **A read that failed is never an empty list.** That includes an empty catalog, and an account that owns
  nothing, since everyone has the hub's starters. The last list stays, in memory and for that account only.
- **Each row is a button** that opens its details, so a controller and the arrow keys can scroll the list.
  In a `.menu-scroll` list the list's own rows come first (`nextInList`): a row scrolled out of sight
  lies behind the controls below the list, and the nearest one used to win.

## Friends and party trips (2026-12-24)

The page's half of the hub's party trips (metaverse-hub `docs/contracts/social-travel.md` §5.6, §5.7 and
§7.6). A world knows nothing of parties: the hub names it, and the page joins it like any other. The sim,
the save and the protocol are not part of this.

- **One client for the page:** `HubSocial` (`src/hub/social.ts`) has it, with the heartbeat, for blocks and
  reports and for `PartyTrips` (`src/hub/party.ts`). It starts once `init` has answered: then the world's
  socket is there to bring news, and the page knows whether the player is a guest, who sends no heartbeat
  because nobody can be their friend. The only timers are the SDK's; the card is drawn with the game's
  frames.
- **The arrival comes before world select, not over it.** Where the hub lists `party.v1`, world select
  waits for the hub's first word on a trip, for a second at most, and asks for the worlds meanwhile. On
  any other hub it comes at once and the question runs behind it.
- **The page is in the world as soon as the world says WELCOME,** and does not wait until the party has
  heard of it.
- **`runPartyArrival` tells how an arrival ends, not that a seat was found.** The waiting line needs
  that, so `PartyArrival` looks at the answers of `social.arrival` on their way, in place: the SDK knows
  its own object.
- **"Play alone" also tells the party** (`party.stay`), as does a world picked by hand while the trip
  leads into another one. Where everybody plays alone (`solo`) nothing is told: who picks a world there
  has come along. A world that lets the player in just then is left
  again, and the next join waits for that, as both use one connection.
- **Main menu means the worlds.** Asking for it, picking a world or offline practice, and "Play alone"
  end the trip's lead for the hub session (in the tab's storage). Coming from the plaza again begins anew.
- **No character screen.** The world makes the character itself (`needsCharacter` is always false), so a
  first visit with a party needs nothing more.
- **Refusals reach the SDK with a code** (`joinRefusal`): one without a code would count as a lost
  connection. A world that is over or restarting is `match_ended`, so the hub is asked for the next one.
  The player reads words, never a code. Somebody who is not in the party any more reads nothing.
- **The card never takes the focus.** Over the world it is for a mouse or a finger. In the game menu, the
  main menu and the disconnect screen it is the last element and drawn first, so those menus keep their
  first button, and keys and a controller reach it as any other. It names the key that opens the menu.
- **On a phone the card lies on the chat strip,** so the health orb, the map and the menu button stay free.
  While the chat is open it is at the top.
- **Busy** is a fight (3 s after the last blow as well, so it is watched with every frame, also without a
  trip), an open window, a question or a report over the
  world, a dialogue, a menu on an object, the feedback window, or a text line with the focus.
- **Double taps** follow the rule of Block and Report (`src/input/fresh.ts`), on the card and on "Play
  alone".
- **Go uses the game's one way to the plaza** (`leaveFor('hub')`), so the offline game is saved first. The
  plaza finds the seat.

## Block and Report (2026-12-24)

Friends, blocks and reports belong to the hub and count in every game (hub-sdk 0.17.0,
`supports('friends.v1')`). This is the page's part. The worlds' part is in the hub's repository, and the
sim, the host, the protocol and the save are not touched.

- **All or nothing by one question.** `src/hub/social.ts` asks the SDK once a session is live. Without the
  feature (an older hub, the test world, the switch off) there is no new row, window, call or word, and
  players have Ignore. Once it is on it stays on for the page: the world goes by the hub too, so what a
  block does there does not change when this page's session ends.
- **A block is the ignore message of before.** The world makes it a block in every game. It has no message
  of its own for "done", only the longer list. When it sends words, the page leaves it to them. Blocks go one
  at a time, or an answer could be taken for another player's.
- **The hub is asked too, by account and never by name:** for people the world does not have (a private
  message from another world, somebody who has just left), for those who were already ignored, maybe in this
  game alone, and after the longer list. A world sends the same list when the friends switch went off for the
  player and it only ignores. So "blocked in every game" is said only when the hub has confirmed it. When it
  says that blocks are off, the player reads that this game alone ignores X. When it cannot say (no answer, a
  limit, an ended session), the world's answer stands: "X is blocked."
- **After a lost connection** the block that waits is sent again, once the world has sent its list as it is
  now. After a block without an answer, a longer list does not count for the next one: it can be the late
  answer. Then only the name itself on the list counts.
- **Nothing is called done, or not done, unless it is known.** With no answer the game says that the player
  may not be blocked, or that the report may not have arrived.
- **A report holds one line at most:** the one it was opened from. The window shows it before anything is
  sent. For a private message it says that this one is sent along and no other, because private messages
  are stored nowhere else. Words that the chat hides are sent as they were written, and the window says
  that too. A report of a player in the world sends no line.
- **Afterwards only "Report sent."** What becomes of it is for the person who reads it, so the game promises
  nothing.
- **A line has the menu only where the world names the account behind it.** The player's own lines, the
  game's lines and trade requests have none. A tap on a private message still answers it.
- **0.4 s** (`ASK.freshMs`, `src/input/fresh.ts`), the plaza's rule for double taps: a press counts for
  nothing that soon after a window came up or its text changed, and after it closed the game behind it is
  covered for as long. It is a rule for clicks, so it is the same for fingers, a mouse, keys and a
  controller. Cancel has the focus in the question.
- **The controller reaches chat lines** (View, then to the log) only when they have a menu. Lines scrolled
  out of the log are passed over until the ring is in it, as they lie behind what stands there.
- **The heartbeat** that shows the player to friends runs from the start of the hub session to its end. A
  guest has none.

## Bring your friends (2026-12-24)

One friends list for all games: the hub's (`pb.friends_move`, and the SDK's `client.friends`). This is the
page's part. The worlds put hub friends on the game's list by themselves, so the sim, the host, the
protocol and the save are not touched.

- **Nothing shows until the hub has answered `pb.friends_move` once** (`src/hub/friends.ts`). The page asks
  in a world, when the world sends its lists, and only where `supports('friends.v1')` holds. A hub that does
  not know the call is not asked again by this page. When a call says that the switch is off, the rows go
  and Add friend is the world's again.
- **Add friend on a player is a hub request; a name that is typed is not.** The hub's request goes by
  account, and a typed name has none here. So it stays a name of this game, the question says "in this game
  only", and Bring your friends can ask that person later. For a guest, Add friend is the old one, with one
  line about the account per visit.
- **"Waits for an answer" is all the page says of a request.** A request to somebody who has blocked the
  player looks the same, and one that a block has ended reads like one that was taken back. The page adds no
  guess.
- **Nobody is chosen beforehand, and there is no "all" button.** A request goes to a person, so a person is
  picked for each.
- **In Friend requests no row moves or changes its size** while the window is open: not when it is answered
  or taken back, not when the line above the list says something, not when another button comes into the head.
  So nobody else comes under a finger. The line and the place of the buttons have a fixed room
  (`bringFriends.css`), and `e2e/friends.spec.ts` measures it. New requests come at the end. After an answer
  Back has the focus, so a held key cannot answer the next person. In Bring your friends the list moves down
  when the line above it gets longer; a wrong press there only chooses somebody, which is seen and taken back.
- **A refusal stays until the next press.** Neither the end of a read nor the good answer for somebody else
  covers it.
- **Presses** follow the 0.4 s rule of Block and Report. The windows move the focus only while it is in them
  or nowhere, and nothing lies above them.
- **Add friend on somebody without a hub account** adds them in this game, as before the hub's list, and the
  chat says so. The hub has no friends without an account.
- **One request at a time for each person.** While the hub has not answered Add friend, another press sends
  nothing. After 3 s (`FRIENDS.slowMs`), or on that press, the chat says that the hub is being asked.
- **A call without an answer** may have asked some of them. The page says so and reads the list again; who
  was not asked is still chosen.
- **The hub's list of old names is the saved character,** so a name just added shows after about a minute.
- **The chat names nobody** when a request waits. A name is what a stranger would like to put there.
- **Reads:** the requests at most every 30 s, every 6 s while their window is open (`FRIENDS` in
  `src/input/config.ts`). The hub tells of news once, so a read that was planned or had failed when the window
  closes is made up for.

## When the connection to the world goes (2026-12-24)

The page's part only: the sim, the host, the protocol and the save are not touched. It stands on what
`HubTransport` already does, which asks the hub after 2.5 s whether the login still lives.

- **Away is a second of reconnecting, or three seconds of silence** (`CONNECTION` in
  `src/input/config.ts`, as balance.ts would change the sim hash). A world speaks every 600 ms. A phone
  that leaves its Wi-Fi often keeps an open socket that brings nothing, and the SDK notices that only
  after about 20 s. Only time in which the page drew frames counts, so a tab that was hidden does not come
  back to a false alarm. Silence and a closed socket get the same line, as the player can do nothing
  different about them.
- **The line goes when the world speaks again,** not when the socket opens.
- **Nothing is kept for later, except over a blip.** A walk, a purchase or a chat line from 20 s ago is not
  what the player wants now, so the SDK's queue is not used. What is done in a blip goes out after it.
- **A silent socket is given nothing more** that the player asks for. It would take a chat line and deliver
  it later, after the player has read that it was not sent, and they would say it twice.
- **A typed line stays in the box;** the rest answers in the chat (`src/game/unsent.ts`). Walks and
  other clicks in the world have the line about the connection as their answer. Blocks, reports, hub friends,
  the party card and the exchange already said when nobody answered, and are as they were.
- **"May not have arrived"** is said of a chat line only if the world was not heard for a second after it.
- **A trade ends with the break.** The world cancels it when the player drops out and cannot tell them. After
  a very short break it may still hold it, with changes this page never saw, so the page declines it too.
- **On a phone the line is a row of the chat box,** which grows by it. The top of the screen has the ticker,
  the map and the orbs, and windows hang there. On a desktop it stands at the top in the middle, and the
  party card goes under it. Menus over the whole screen cover it.
- **One screen for a world that is gone** (`src/ui/worldGone.ts`), and the first reason stays: what
  follows is mostly its echo. **The end of the login is the exception, and is added to it.** It is the one later
  reason that changes what the player can do: every way back then leads through signing in. Alone it would hide
  why the world went. The words are the main menu's, which promise no kept character, and the way back to the
  party goes. A login that only ran out adds nothing: the character is safe, and Sign in is there.
- **That screen is a menu of the overlay stack.** So Esc, the other keys and the controller do nothing in the
  game behind it. Esc and B leave it open, as there is nothing to go back to. It takes the focus, and no press
  for the first 0.4 s.
