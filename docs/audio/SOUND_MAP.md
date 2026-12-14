# Sound map — The People's Bitcoin

Every sound id, its bus, group, variants, loop, priority, scope and the triggers that fire it. Source of truth: `docs/audio/manifest/*.json` (merged into `src/audio/sound_manifest.json` by `node scripts/build-sound-manifest.mjs`). Prompts and generation settings: `docs/audio/prompts.json`. Region rectangles: `docs/audio/manifest/regions.json`.

Status: `new` = generated with ElevenLabs; `synth` = code fallback only. All entries below are `new`; the legacy synth cues in `src/audio/config.ts` remain as fallbacks.

Totals: 276 sound ids, 465 files (×2 formats).

## UI and economy

| id | bus/group | var | loop | prio | scope | 3D | triggers |
|---|---|---|---|---|---|---|---|
| `ui_click` | ui/ui | 1 |  | 20 | boot |  | ui.click |
| `ui_hover` | ui/ui | 1 |  | 20 | boot |  | ui.hover |
| `ui_confirm` | ui/ui | 1 |  | 20 | boot |  | ui.confirm |
| `ui_back` | ui/ui | 1 |  | 20 | boot |  | ui.back |
| `ui_error` | ui/ui | 1 |  | 20 | boot |  | ui.error |
| `ui_error_soft` | ui/ui | 1 |  | 20 | boot |  | ui.error_soft |
| `ui_warning` | ui/ui | 1 |  | 20 | boot |  | ui.warning |
| `ui_tab` | ui/ui | 1 |  | 20 | boot |  | ui.tab |
| `ui_select` | ui/ui | 1 |  | 20 | boot |  | ui.select |
| `ui_page` | ui/ui | 1 |  | 20 | boot |  | ui.page |
| `ui_toggle_on` | ui/ui | 1 |  | 20 | boot |  | ui.toggle_on |
| `ui_toggle_off` | ui/ui | 1 |  | 20 | boot |  | ui.toggle_off |
| `ui_menu_open` | ui/ui | 1 |  | 20 | boot |  | ui.menu_open |
| `ui_menu_close` | ui/ui | 1 |  | 20 | boot |  | ui.menu_close |
| `ui_menu_open_small` | ui/ui | 1 |  | 20 | boot |  | ui.menu_open_small |
| `ui_menu_close_small` | ui/ui | 1 |  | 20 | boot |  | ui.menu_close_small |
| `ui_book_open` | ui/ui | 1 |  | 20 | boot |  | ui.book_open |
| `ui_book_close` | ui/ui | 1 |  | 20 | boot |  | ui.book_close |
| `ui_bank_open` | ui/ui | 1 |  | 20 | boot |  | ui.bank_open |
| `ui_bank_close` | ui/ui | 1 |  | 20 | boot |  | ui.bank_close |
| `ui_bank_deposit` | ui/ui | 1 |  | 20 | boot |  | ui.bank_deposit |
| `ui_bank_withdraw` | ui/ui | 1 |  | 20 | boot |  | ui.bank_withdraw |
| `ui_bank_deposit_all` | ui/ui | 1 |  | 20 | boot |  | ui.bank_deposit_all |
| `ui_shop_open` | ui/ui | 1 |  | 20 | boot |  | ui.shop_open |
| `ui_shop_close` | ui/ui | 1 |  | 20 | boot |  | ui.shop_close |
| `shop_buy` | ui/ui | 1 |  | 20 | boot |  | ui.shop_buy |
| `shop_sell` | ui/ui | 1 |  | 20 | boot |  | ui.shop_sell |
| `shop_denied` | ui/ui | 1 |  | 20 | boot |  | ui.shop_denied |
| `ui_trade_open` | ui/ui | 1 |  | 20 | boot |  | ui.trade_open |
| `ui_trade_complete` | ui/ui | 1 |  | 20 | boot |  | ui.trade_complete |
| `ui_exchange_open` | ui/ui | 1 |  | 20 | boot |  | ui.exchange_open |
| `ui_build_open` | ui/ui | 1 |  | 20 | boot |  | ui.build_open |
| `ui_pm_receive` | ui/ui | 1 |  | 20 | boot |  | ui.pm_receive |
| `ui_disconnect` | ui/ui | 1 |  | 20 | boot |  | ui.disconnect |
| `ui_volume_tick` | ui/ui | 1 |  | 20 | boot |  | ui.volume_tick |
| `ui_notice` | ui/ui | 1 |  | 20 | boot |  | ui.notice |
| `ui_click_walk` | ui/ui | 1 |  | 20 | boot |  | ui.click_walk |
| `ui_click_action` | ui/ui | 1 |  | 20 | boot |  | ui.click_action |

## Gameplay: player, combat, skilling, creatures, bosses

| id | bus/group | var | loop | prio | scope | 3D | triggers |
|---|---|---|---|---|---|---|---|
| `sfx_gun_pistol` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_campaign_pistol, sim.attack.launch.gun:enemy, sim.attack.launch.gun:sproto_recruit |
| `sfx_gun_rifle` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_treasury_rifle, sim.attack.launch.gun:sproto_sniper |
| `sfx_gun_shotgun` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_confetti_shotgun |
| `sfx_gun_smg` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_press_pass_smg |
| `sfx_gun_minigun` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_diamond_minigun |
| `sfx_gun_blaster` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.gun:gun_gremlin_blaster, sim.attack.launch.gun:gun_ballot_blaster |
| `sfx_gun_railgun` | sfx/player | 3 |  | 70 | boot | yes | sim.attack.launch.gun:gun_flippening_railgun |
| `sfx_cannon_launch` | sfx/player | 3 |  | 70 | boot | yes | sim.attack.launch.explosive:gun_hash_cannon, sim.attack.launch.explosive:gun_golden_veto |
| `sfx_cannon_explode` | sfx/player | 4 |  | 70 | boot | yes | tracer.arrive.explosive, sim.hitsplat.splash |
| `sfx_melee_swing` | sfx/player | 4 |  | 70 | boot | yes | anim.attack.melee.windup:k0.35, sim.attack.launch.melee |
| `sfx_melee_swing_heavy` | sfx/player | 4 |  | 70 | boot | yes | anim.attack.melee.windup:item_veto_hammer, anim.attack.melee.windup:item_filibuster_mace, anim.attack.melee.windup:boss |
| `sfx_melee_hit_blunt` | sfx/player | 4 |  | 70 | boot | yes | anim.attack.melee.impact:k0.55, sim.hitsplat.melee.hit |
| `sfx_melee_hit_slash` | sfx/enemy | 4 |  | 50 | undefined | yes | anim.attack.melee.impact:claw, sim.hitsplat.melee.hit:creature |
| `sfx_melee_hit_punch` | sfx/player | 4 |  | 70 | boot | yes | anim.attack.unarmed.impact:k0.3 |
| `sfx_magic_cast` | sfx/player | 4 |  | 70 | boot | yes | sim.attack.launch.magic:staff_*, sim.attack.launch.magic:enemy |
| `sfx_magic_impact` | sfx/player | 4 |  | 70 | boot | yes | tracer.arrive.magic |
| `sfx_hit_bullet` | sfx/player | 4 |  | 70 | boot | yes | tracer.arrive.gun.hit, sim.hitsplat.ranged.hit |
| `sfx_hit_slime` | sfx/enemy | 4 |  | 50 | undefined | yes | sim.hitsplat.hit:sludge_family, tracer.arrive.hit:sludge_family |
| `sfx_rock_throw` | sfx/player | 1 |  | 70 | boot | yes | anim.attack.rock.release:208ms |
| `sfx_rock_hit` | sfx/player | 4 |  | 70 | boot | yes | tracer.arrive.rock |
| `sfx_miss_whiff` | sfx/player | 2 |  | 70 | boot | yes | sim.hitsplat.miss.melee |
| `sfx_miss_ricochet` | sfx/player | 2 |  | 70 | boot | yes | sim.hitsplat.miss.ranged, tracer.arrive.miss |
| `sfx_block_shield` | sfx/enemy | 2 |  | 50 | undefined | yes | sim.hitsplat.miss:enemy_type_shield |
| `sfx_hit_armor` | sfx/player | 4 |  | 70 | boot | yes | sim.hitsplat.player.zero, sim.hitsplat.hit:armored |
| `sfx_hit_crit` | sfx/player | 2 |  | 70 | boot | yes | sim.hitsplat.big:damage>=0.8*maxHit, sim.hitsplat.max |
| `sfx_gun_dry_fire` | sfx/player | 1 |  | 70 | boot |  | sim.message.warning:out_of_ammo |
| `sfx_gun_reload` | sfx/player | 1 |  | 70 | boot |  | state.equipment.ammo:restocked, client.equip.gun |
| `sfx_resist_tink` | sfx/player | 1 |  | 70 | boot | yes | sim.message.warning:resisted |
| `sfx_death_poof` | sfx/enemy | 4 |  | 50 | undefined | yes | sim.death.enemy, render.burst.sludge |
| `sfx_body_fall` | sfx/enemy | 2 |  | 50 | undefined | yes | anim.death.fall:450ms |
| `sfx_player_hurt` | sfx/player | 4 |  | 70 | boot | yes | sim.hitsplat.player.hit, sim.hitsplat.other_player.hit |
| `sfx_player_hurt_heavy` | sfx/player | 2 |  | 70 | boot | yes | sim.hitsplat.player.hit:damage>=0.2*maxHp |
| `sfx_player_death_fall` | sfx/player | 1 |  | 70 | boot | yes | anim.death.fall:player:450ms, sim.death.player |
| `sfx_player_respawn` | sfx/player | 1 |  | 70 | boot |  | state.player.dyingUntil:cleared |
| `sfx_teleport_out` | sfx/player | 1 |  | 70 | boot |  | sim.teleport |
| `sfx_teleport_in` | sfx/player | 1 |  | 70 | boot | yes | sim.zoneChanged:after_teleport, render.actor.snap>=2.5tiles |
| `sfx_eat` | sfx/player | 3 |  | 70 | boot |  | sim.message.game:You recite, state.inventory.food:consumed |
| `sfx_heal` | sfx/player | 1 |  | 70 | boot |  | sim.message.game:+HP, sproto.medic.heal |
| `sfx_drink` | sfx/player | 2 |  | 70 | boot |  | sim.message.game:You drink, state.inventory.drink:consumed |
| `sfx_drink_can` | sfx/player | 1 |  | 70 | boot |  | sim.message.game:soda |
| `sfx_pop_mint` | sfx/player | 1 |  | 70 | boot |  | sim.message.game:You pop |
| `sfx_step_grass` | sfx/player | 5 |  | 70 | boot | yes | anim.step.grass |
| `sfx_step_path` | sfx/player | 5 |  | 70 | boot | yes | anim.step.path |
| `sfx_step_floor` | sfx/player | 5 |  | 70 | boot | yes | anim.step.floor |
| `sfx_step_carpet` | sfx/player | 5 |  | 70 | boot | yes | anim.step.carpet |
| `sfx_step_mud` | sfx/player | 5 |  | 70 | boot | yes | anim.step.mud |
| `sfx_step_duckboard` | sfx/player | 5 |  | 70 | boot | yes | anim.step.duckboard |
| `sfx_step_concrete` | sfx/player | 5 |  | 70 | boot | yes | anim.step.concrete |
| `sfx_item_pickup` | sfx/player | 3 |  | 70 | boot |  | state.ground.item:taken, state.inventory.add:pickup |
| `sfx_item_drop` | sfx/player | 3 |  | 70 | boot | yes | client.intent.drop, render.groundItem.spawn, sim.lootDrop |
| `sfx_equip_gun` | sfx/player | 1 |  | 70 | boot |  | state.equipment.weapon:gun |
| `sfx_equip_melee` | sfx/player | 1 |  | 70 | boot |  | state.equipment.weapon:melee |
| `sfx_equip_staff` | sfx/player | 1 |  | 70 | boot |  | state.equipment.weapon:staff |
| `sfx_equip_cloth` | sfx/player | 1 |  | 70 | boot |  | state.equipment.armor:cloth |
| `sfx_equip_metal` | sfx/player | 1 |  | 70 | boot |  | state.equipment.armor:metal |
| `sfx_unequip` | sfx/player | 1 |  | 70 | boot |  | state.equipment:removed |
| `sfx_coins` | sfx/player | 2 |  | 70 | boot |  | sim.message.game:You loot N Tickets, state.wallet:gain_small, sim.questEarn |
| `sfx_coins_big` | sfx/player | 1 |  | 70 | boot |  | state.wallet:gain_large |
| `sfx_mine_strike` | sfx/player | 5 |  | 70 | boot |  | anim.work.swing.strike:u0.78 |
| `sfx_mine_ore` | sfx/player | 4 |  | 70 | boot |  | sim.xp.mining |
| `sfx_mine_rare` | sfx/player | 1 |  | 70 | boot |  | sim.message.levelup:Hash Crystal, sim.message.levelup:whale |
| `sfx_fundraise_work` | sfx/player | 5 |  | 70 | boot |  | anim.work.gesture.tick:fundraising |
| `sfx_fundraise_success` | sfx/player | 3 |  | 70 | boot |  | sim.xp.fundraising |
| `sfx_lobby_work` | sfx/player | 5 |  | 70 | boot |  | anim.work.gesture.tick:lobbying |
| `sfx_lobby_paid` | sfx/player | 3 |  | 70 | boot |  | sim.xp.lobbying |
| `sfx_lobby_unpaid` | sfx/player | 1 |  | 70 | boot |  | sim.message.warning:unpaid |
| `sfx_spin_work` | sfx/player | 5 |  | 70 | boot |  | anim.work.gesture.tick:spin |
| `sfx_spin_success` | sfx/player | 3 |  | 70 | boot |  | sim.xp.spin |
| `sfx_spin_fail` | sfx/player | 2 |  | 70 | boot |  | sim.message.game:blows up in your face |
| `sfx_build_hammer` | sfx/player | 5 |  | 70 | boot |  | anim.work.hammer.strike:frac0.75 |
| `sfx_build_saw` | sfx/player | 4 |  | 70 | boot |  | client.build.start, anim.work.hammer:alt |
| `sfx_build_complete` | sfx/player | 2 |  | 70 | boot |  | sim.xp.construction, sim.message.game:You build |
| `sfx_summon_contract` | sfx/player | 1 |  | 70 | boot |  | client.intent.summon, sim.message.game:reports for duty |
| `sfx_sproto_appear` | sfx/player | 2 |  | 70 | boot | yes | state.sproto:spawned |
| `sfx_sproto_dismiss` | sfx/player | 1 |  | 70 | boot | yes | state.sproto:removed, sim.message.game:tour ends |
| `sfx_sproto_attack` | sfx/player | 3 |  | 70 | boot | yes | sim.attack.launch:sproto |
| `sfx_sproto_hurt` | sfx/player | 3 |  | 70 | boot | yes | sim.hitsplat.sproto.hit |
| `sfx_sproto_death` | sfx/player | 1 |  | 70 | boot | yes | sim.death.sproto |
| `sfx_step_hop` | sfx/enemy | 3 |  | 50 | undefined | yes | anim.hop.land |
| `sfx_step_heavy` | sfx/enemy | 3 |  | 50 | undefined | yes | anim.step.heavy:golem, anim.step.heavy:bear |
| `sfx_cr_sludge_idle` | sfx/enemy | 1 |  | 50 | boot | yes | client.creature.idle:sludge |
| `sfx_cr_sludge_aggro` | sfx/enemy | 1 |  | 50 | boot | yes | state.enemy.target:set:sludge, sim.message.npc:aggro:sludge |
| `sfx_cr_sludge_attack` | sfx/enemy | 1 |  | 50 | boot | yes | sim.attack.launch:sludge |
| `sfx_cr_sludge_hurt` | sfx/enemy | 3 |  | 50 | boot | yes | sim.hitsplat.enemy.hit:sludge |
| `sfx_cr_sludge_death` | sfx/enemy | 1 |  | 50 | boot | yes | sim.death.enemy:sludge |
| `sfx_cr_robot_idle` | sfx/enemy | 1 |  | 50 | zone:zone_treasury | yes | client.creature.idle:robot |
| `sfx_cr_robot_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_treasury | yes | state.enemy.target:set:robot, sim.message.npc:aggro:robot |
| `sfx_cr_robot_attack` | sfx/enemy | 1 |  | 50 | zone:zone_treasury | yes | sim.attack.launch:robot |
| `sfx_cr_robot_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_treasury | yes | sim.hitsplat.enemy.hit:robot |
| `sfx_cr_robot_death` | sfx/enemy | 1 |  | 50 | zone:zone_treasury | yes | sim.death.enemy:robot |
| `sfx_cr_goblin_idle` | sfx/enemy | 1 |  | 50 | boot | yes | client.creature.idle:goblin |
| `sfx_cr_goblin_aggro` | sfx/enemy | 1 |  | 50 | boot | yes | state.enemy.target:set:goblin, sim.message.npc:aggro:goblin |
| `sfx_cr_goblin_attack` | sfx/enemy | 1 |  | 50 | boot | yes | sim.attack.launch:goblin |
| `sfx_cr_goblin_hurt` | sfx/enemy | 3 |  | 50 | boot | yes | sim.hitsplat.enemy.hit:goblin |
| `sfx_cr_goblin_death` | sfx/enemy | 1 |  | 50 | boot | yes | sim.death.enemy:goblin |
| `sfx_cr_shouter_idle` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | client.creature.idle:shouter |
| `sfx_cr_shouter_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | state.enemy.target:set:shouter, sim.message.npc:aggro:shouter |
| `sfx_cr_shouter_attack` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.attack.launch:shouter |
| `sfx_cr_shouter_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_trenches | yes | sim.hitsplat.enemy.hit:shouter |
| `sfx_cr_shouter_death` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.death.enemy:shouter |
| `sfx_cr_puppet_idle` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | client.creature.idle:puppet |
| `sfx_cr_puppet_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | state.enemy.target:set:puppet, sim.message.npc:aggro:puppet |
| `sfx_cr_puppet_attack` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.attack.launch:puppet |
| `sfx_cr_puppet_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_trenches | yes | sim.hitsplat.enemy.hit:puppet |
| `sfx_cr_puppet_death` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.death.enemy:puppet |
| `sfx_cr_wraith_idle` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | client.creature.idle:wraith |
| `sfx_cr_wraith_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | state.enemy.target:set:wraith, sim.message.npc:aggro:wraith |
| `sfx_cr_wraith_attack` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.attack.launch:wraith |
| `sfx_cr_wraith_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_trenches | yes | sim.hitsplat.enemy.hit:wraith |
| `sfx_cr_wraith_death` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.death.enemy:wraith |
| `sfx_cr_bear_idle` | sfx/enemy | 1 |  | 50 | boot | yes | client.creature.idle:bear |
| `sfx_cr_bear_aggro` | sfx/enemy | 1 |  | 50 | boot | yes | state.enemy.target:set:bear, sim.message.npc:aggro:bear |
| `sfx_cr_bear_attack` | sfx/enemy | 1 |  | 50 | boot | yes | sim.attack.launch:bear |
| `sfx_cr_bear_hurt` | sfx/enemy | 3 |  | 50 | boot | yes | sim.hitsplat.enemy.hit:bear |
| `sfx_cr_bear_death` | sfx/enemy | 1 |  | 50 | boot | yes | sim.death.enemy:bear |
| `sfx_cr_thug_idle` | sfx/enemy | 1 |  | 50 | boot | yes | client.creature.idle:thug |
| `sfx_cr_thug_aggro` | sfx/enemy | 1 |  | 50 | boot | yes | state.enemy.target:set:thug, sim.message.npc:aggro:thug |
| `sfx_cr_thug_attack` | sfx/enemy | 1 |  | 50 | boot | yes | sim.attack.launch:thug |
| `sfx_cr_thug_hurt` | sfx/enemy | 3 |  | 50 | boot | yes | sim.hitsplat.enemy.hit:thug |
| `sfx_cr_thug_death` | sfx/enemy | 1 |  | 50 | boot | yes | sim.death.enemy:thug |
| `sfx_cr_golem_idle` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | client.creature.idle:golem |
| `sfx_cr_golem_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | state.enemy.target:set:golem, sim.message.npc:aggro:golem |
| `sfx_cr_golem_attack` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.attack.launch:golem |
| `sfx_cr_golem_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_trenches | yes | sim.hitsplat.enemy.hit:golem |
| `sfx_cr_golem_death` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.death.enemy:golem |
| `sfx_cr_phone_idle` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | client.creature.idle:phone |
| `sfx_cr_phone_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | state.enemy.target:set:phone, sim.message.npc:aggro:phone |
| `sfx_cr_phone_attack` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.attack.launch:phone |
| `sfx_cr_phone_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_trenches | yes | sim.hitsplat.enemy.hit:phone |
| `sfx_cr_phone_death` | sfx/enemy | 1 |  | 50 | zone:zone_trenches | yes | sim.death.enemy:phone |
| `sfx_cr_wizard_idle` | sfx/enemy | 1 |  | 50 | zone:zone_academy | yes | client.creature.idle:wizard |
| `sfx_cr_wizard_aggro` | sfx/enemy | 1 |  | 50 | zone:zone_academy | yes | state.enemy.target:set:wizard, sim.message.npc:aggro:wizard |
| `sfx_cr_wizard_attack` | sfx/enemy | 1 |  | 50 | zone:zone_academy | yes | sim.attack.launch:wizard |
| `sfx_cr_wizard_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_academy | yes | sim.hitsplat.enemy.hit:wizard |
| `sfx_cr_wizard_death` | sfx/enemy | 1 |  | 50 | zone:zone_academy | yes | sim.death.enemy:wizard |
| `sfx_cr_bureau_idle` | sfx/enemy | 1 |  | 50 | boot | yes | client.creature.idle:bureau |
| `sfx_cr_bureau_aggro` | sfx/enemy | 1 |  | 50 | boot | yes | state.enemy.target:set:bureau, sim.message.npc:aggro:bureau |
| `sfx_cr_bureau_attack` | sfx/enemy | 1 |  | 50 | boot | yes | sim.attack.launch:bureau |
| `sfx_cr_bureau_hurt` | sfx/enemy | 3 |  | 50 | boot | yes | sim.hitsplat.enemy.hit:bureau |
| `sfx_cr_bureau_death` | sfx/enemy | 1 |  | 50 | boot | yes | sim.death.enemy:bureau |
| `sfx_cr_dummy_hurt` | sfx/enemy | 3 |  | 50 | zone:zone_treasury | yes | sim.hitsplat.enemy.hit:dummy |
| `sfx_cr_dummy_death` | sfx/enemy | 1 |  | 50 | zone:zone_treasury | yes | sim.death.enemy:dummy |
| `sfx_boss_sludge_telegraph` | sfx/boss | 1 |  | 90 | boss:enemy_sludge_mother | yes | sim.telegraph.sludge |
| `sfx_boss_sludge_land` | sfx/boss | 2 |  | 90 | boss:enemy_sludge_mother | yes | client.telegraph.land:landsAtTick |
| `sfx_boss_sludge_add` | sfx/boss | 1 |  | 90 | boss:enemy_sludge_mother | yes | sim.message.warning:Sludge Mother calls for backup |
| `sfx_boss_sludge_phase` | sfx/boss | 1 |  | 90 | boss:enemy_sludge_mother | yes | sim.message.npc:hurt:Sludge Mother |
| `sfx_boss_sludge_death` | sfx/boss | 1 |  | 90 | boss:enemy_sludge_mother | yes | sim.death.enemy:enemy_sludge_mother |
| `sfx_boss_chief_shout` | sfx/boss | 2 |  | 90 | boss:enemy_wrongnamer_chief | yes | sim.message.npc:SAY IT WITH ME |
| `sfx_boss_chief_answer_ok` | sfx/boss | 1 |  | 90 | boss:enemy_wrongnamer_chief |  | sim.message.game:You call it by its name |
| `sfx_boss_chief_answer_wrong` | sfx/boss | 1 |  | 90 | boss:enemy_wrongnamer_chief |  | sim.message.warning:You let the wrong name stand |
| `sfx_boss_chief_debuff` | sfx/boss | 1 |  | 90 | boss:enemy_wrongnamer_chief |  | state.player.heckledUntil:set |
| `sfx_boss_chief_add` | sfx/boss | 1 |  | 90 | boss:enemy_wrongnamer_chief | yes | sim.message.warning:Chief calls for backup |
| `sfx_boss_chief_death` | sfx/boss | 1 |  | 90 | boss:enemy_wrongnamer_chief | yes | sim.death.enemy:enemy_wrongnamer_chief |
| `sfx_boss_captain_dash` | sfx/boss | 2 |  | 90 | boss:enemy_captain_motion | yes | sim.attack.launch:enemy_captain_motion |
| `sfx_boss_captain_root` | sfx/boss | 1 |  | 90 | boss:enemy_captain_motion |  | sim.message.warning:no motion, state.player.run:disabled |
| `sfx_boss_captain_flip` | sfx/boss | 1 |  | 90 | boss:enemy_captain_motion | yes | sim.message.npc:I quit |
| `sfx_boss_captain_flee` | sfx/boss | 1 |  | 90 | boss:enemy_captain_motion | yes | sim.message.warning:rage-quits and runs |
| `sfx_boss_captain_recover` | sfx/boss | 1 |  | 90 | boss:enemy_captain_motion | yes | sim.message.npc:Second wind |
| `sfx_boss_captain_death` | sfx/boss | 1 |  | 90 | boss:enemy_captain_motion | yes | sim.death.enemy:enemy_captain_motion |
| `sfx_boss_intro` | sfx/boss | 1 |  | 90 | boot |  | state.enemy.target:set:boss, sim.message.npc:aggro:boss |
| `sfx_boss_riser` | sfx/boss | 1 |  | 90 | boot |  | sim.message.npc:hurt:boss, director.boss_p2 |
| `sfx_boss_slam` | sfx/boss | 2 |  | 90 | boot | yes | anim.attack.melee.impact:boss, sim.hitsplat.player.hit:boss |
| `sfx_boss_adds` | sfx/boss | 1 |  | 90 | boot | yes | sim.message.warning:calls for backup |
| `sfx_boss_final_blow` | sfx/boss | 1 |  | 90 | boot | yes | sim.hitsplat.enemy.kill:boss |
| `sfx_boss_death` | sfx/boss | 1 |  | 90 | boot | yes | sim.death.enemy:boss |
| `sfx_heartbeat_loop` | sfx/boss | 1 | yes | 90 | boot |  | client.lowhp:start, director.low_health |

## World: music, stingers, ambience, emitters, NPC blips

| id | bus/group | var | loop | prio | scope | 3D | triggers |
|---|---|---|---|---|---|---|---|
| `mus_title` (90 BPM, 24 bars) | music/menu | 1 | yes | 100 | boot |  | director.menu |
| `mus_zone_treasury` (105 BPM, 28 bars) | music/zone | 1 | yes | 100 | zone:zone_treasury |  | director.explore.zone_treasury |
| `mus_zone_trenches` (90 BPM, 24 bars) | music/zone | 1 | yes | 100 | zone:zone_trenches |  | director.explore.zone_trenches |
| `mus_zone_bunker` (75 BPM, 20 bars) | music/zone | 1 | yes | 100 | zone:zone_bunker |  | director.explore.zone_bunker |
| `mus_zone_outside` (75 BPM, 20 bars) | music/zone | 1 | yes | 100 | zone:zone_outside |  | director.explore.zone_outside |
| `mus_zone_academy` (96 BPM, 26 bars) | music/zone | 1 | yes | 100 | zone:zone_academy |  | director.explore.zone_academy |
| `mus_zone_ranch` (90 BPM, 24 bars) | music/zone | 1 | yes | 100 | zone:zone_ranch |  | director.explore.zone_ranch |
| `mus_zone_hatchery` (108 BPM, 28 bars) | music/zone | 1 | yes | 100 | zone:zone_hatchery |  | director.explore.zone_hatchery |
| `mus_combat_general` (120 BPM, 24 bars) | music/combat | 1 | yes | 100 | boot |  | director.combat |
| `mus_combat_trenches` (90 BPM, 18 bars) | music/combat | 1 | yes | 100 | zone:zone_trenches |  | director.combat.zone_trenches |
| `mus_boss_sludge_mother_p1` (90 BPM, 30 bars) | music/boss | 1 | yes | 100 | boss:sludge_mother |  | director.boss_p1.sludge_mother |
| `mus_boss_sludge_mother_p2` (90 BPM, 24 bars) | music/boss | 1 | yes | 100 | boss:sludge_mother |  | director.boss_p2.sludge_mother |
| `mus_boss_wrongnamer_chief_p1` (128 BPM, 32 bars) | music/boss | 1 | yes | 100 | boss:wrongnamer_chief |  | director.boss_p1.wrongnamer_chief |
| `mus_boss_wrongnamer_chief_p2` (128 BPM, 24 bars) | music/boss | 1 | yes | 100 | boss:wrongnamer_chief |  | director.boss_p2.wrongnamer_chief |
| `mus_boss_captain_motion_p1` (160 BPM, 40 bars) | music/boss | 1 | yes | 100 | boss:captain_motion |  | director.boss_p1.captain_motion |
| `mus_boss_captain_motion_p2` (160 BPM, 32 bars) | music/boss | 1 | yes | 100 | boss:captain_motion |  | director.boss_p2.captain_motion |
| `mus_boss_bureau_p1` (96 BPM, 16 bars) | music/boss | 1 | yes | 100 | boss:bureau |  | director.boss_p1.building_inspector, director.boss_p1.corporate_raider, director.boss_p1.lockdown_warden, director.boss_p1.extractor |
| `mus_boss_bureau_p2` (96 BPM, 16 bars) | music/boss | 1 | yes | 100 | boss:bureau |  | director.boss_p2.building_inspector, director.boss_p2.corporate_raider, director.boss_p2.lockdown_warden, director.boss_p2.extractor |
| `mus_boss_showbiz_p1` (120 BPM, 18 bars) | music/boss | 1 | yes | 100 | boss:showbiz |  | director.boss_p1.pundit, director.boss_p1.gatecrasher |
| `mus_boss_showbiz_p2` (120 BPM, 18 bars) | music/boss | 1 | yes | 100 | boss:showbiz |  | director.boss_p2.pundit, director.boss_p2.gatecrasher |
| `mus_boss_rogue_process_p1` (132 BPM, 20 bars) | music/boss | 1 | yes | 100 | boss:rogue_process |  | director.boss_p1.rogue_process |
| `mus_boss_rogue_process_p2` (132 BPM, 20 bars) | music/boss | 1 | yes | 100 | boss:rogue_process |  | director.boss_p2.rogue_process |
| `mus_boss_rugmancer_p1` (108 BPM, 16 bars) | music/boss | 1 | yes | 100 | boss:rugmancer |  | director.boss_p1.rugmancer |
| `mus_boss_rugmancer_p2` (108 BPM, 16 bars) | music/boss | 1 | yes | 100 | boss:rugmancer |  | director.boss_p2.rugmancer |
| `mus_boss_grizz_p1` (150 BPM, 20 bars) | music/boss | 1 | yes | 100 | boss:grizz |  | director.boss_p1.grizz |
| `mus_boss_grizz_p2` (150 BPM, 20 bars) | music/boss | 1 | yes | 100 | boss:grizz |  | director.boss_p2.grizz |
| `stg_boss_intro` (100 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | director.boss_intro |
| `stg_boss_victory` (120 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | director.victory, event.death.boss |
| `stg_defeat` (100 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | director.defeat, director.boss_dropped, boss.captain_motion.recover |
| `stg_death` (80 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | event.death.player |
| `stg_level_up` (120 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | event.levelUp |
| `stg_quest_start` (96 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | message.quest.started |
| `stg_quest_complete` (112 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | event.questComplete |
| `stg_zone_discovered` (90 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | zone.first_visit |
| `stg_rare_drop` (120 BPM, null bars) | music/stinger | 1 |  | 95 | boot |  | loot.rare |
| `stg_the_way_out` (72 BPM, null bars) | music/stinger | 1 |  | 95 | zone:zone_trenches |  | zone.first_visit.zone_outside, quest.quest_way_out.outside |
| `amb_treasury_lawn` | ambience/bed | 1 | yes | 30 | zone:zone_treasury |  | region.treasury_lawn |
| `amb_treasury_hall` | ambience/bed | 1 | yes | 30 | zone:zone_treasury |  | region.treasury_hall |
| `amb_treasury_servers` | ambience/bed | 1 | yes | 30 | zone:zone_treasury |  | region.treasury_servers |
| `amb_trenches_mud` | ambience/bed | 1 | yes | 30 | zone:zone_trenches |  | region.trenches_mud |
| `amb_trenches_nomansland` | ambience/bed | 1 | yes | 30 | zone:zone_trenches |  | region.trenches_nomansland |
| `amb_trenches_chamber_yard` | ambience/bed | 1 | yes | 30 | zone:zone_trenches |  | region.trenches_chamber_yard |
| `amb_bunker` | ambience/bed | 1 | yes | 30 | zone:zone_bunker |  | region.bunker |
| `amb_outside_meadow` | ambience/bed | 1 | yes | 30 | zone:zone_outside |  | region.outside_meadow |
| `amb_lakeshore` | ambience/bed | 1 | yes | 30 | zone:zone_outside |  | region.lakeshore |
| `amb_academy_grounds` | ambience/bed | 1 | yes | 30 | zone:zone_academy |  | region.academy_grounds |
| `amb_academy_hall` | ambience/bed | 1 | yes | 30 | zone:zone_academy |  | region.academy_hall |
| `amb_academy_library` | ambience/bed | 1 | yes | 30 | zone:zone_academy |  | region.academy_library |
| `amb_ranch` | ambience/bed | 1 | yes | 30 | zone:zone_ranch |  | region.ranch |
| `amb_hatchery_lab` | ambience/bed | 1 | yes | 30 | zone:zone_hatchery |  | region.hatchery_lab |
| `sfx_emit_server_rack` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_rack_dusty |
| `sfx_emit_server_rack_humming` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_rack_humming |
| `sfx_emit_server_rack_liquid` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_rack_liquid |
| `sfx_emit_server_rack_overheated` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_rack_dusty:depleted, emitter.obj_rack_humming:depleted, emitter.obj_rack_liquid:depleted |
| `sfx_emit_fountain` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_statue_gremlin |
| `sfx_emit_cauldron` | ambience/emitter | 1 | yes | 40 | zone:zone_academy | yes | emitter.obj_cauldron |
| `sfx_emit_crystal_ball` | ambience/emitter | 1 | yes | 40 | zone:zone_academy | yes | emitter.obj_crystal_ball |
| `sfx_emit_incubator` | ambience/emitter | 1 | yes | 40 | zone:zone_hatchery | yes | emitter.obj_incubator |
| `sfx_emit_chamber_low` | ambience/emitter | 1 | yes | 40 | zone:zone_trenches | yes | emitter.obj_teleport_chamber:flicker, emitter.obj_teleport_chamber:blink, emitter.obj_teleport_chamber:hum |
| `sfx_emit_chamber_high` | ambience/emitter | 1 | yes | 40 | zone:zone_trenches | yes | emitter.obj_teleport_chamber:purr, emitter.obj_teleport_chamber:roar, emitter.obj_return_chamber |
| `sfx_emit_bunker_server_farm` | ambience/emitter | 1 | yes | 40 | zone:zone_bunker | yes | emitter.build_farm_1, emitter.build_farm_2, emitter.build_farm_3 |
| `sfx_emit_summoning_circle` | ambience/emitter | 1 | yes | 40 | zone:zone_bunker | yes | emitter.build_circle |
| `sfx_emit_medbay` | ambience/emitter | 1 | yes | 40 | zone:zone_bunker | yes | emitter.build_medbay |
| `sfx_emit_terminal` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_terminal, emitter.build_terminal, emitter.obj_hatchery_terminal |
| `sfx_emit_party_chatter` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_donor_chicken, emitter.obj_donor_gala, emitter.obj_donor_yacht |
| `sfx_emit_lobby_murmur` | ambience/emitter | 1 | yes | 40 | zone:zone_treasury | yes | emitter.obj_lobbyist_junior, emitter.obj_lobbyist_veteran, emitter.obj_lobbyist_broker |
| `sfx_emit_broadcast_camera` | ambience/emitter | 1 | yes | 40 | zone:zone_ranch | yes | emitter.obj_ranch_camera |
| `sfx_emit_crater_thump` | ambience/emitter | 3 |  | 20 | zone:zone_trenches | yes | emitter.crater.random |
| `sfx_npc_blip_a` | voice/npc_speech | 3 |  | 60 | boot |  | dialogue.line.timbre_a |
| `sfx_npc_blip_b` | voice/npc_speech | 3 |  | 60 | boot |  | dialogue.line.timbre_b |
| `sfx_npc_blip_c` | voice/npc_speech | 3 |  | 60 | boot |  | dialogue.line.timbre_c |
| `sfx_npc_blip_d` | voice/npc_speech | 3 |  | 60 | boot |  | dialogue.line.timbre_d |

