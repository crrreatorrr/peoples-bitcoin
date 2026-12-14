/**
 * UI, shop and dialogue-voice trigger names (docs/audio/SOUND_ARCHITECTURE.md Appendix A.6,
 * reconciled with the generated sound map per §0.1). Owner after P0: WP4. UI files play these
 * with `uiSound('<trigger>')` (uiSound.ts) and never import the engine.
 *
 * Several names share one generated sound (for example `ui.dlg_next` plays `ui_click`); a
 * dedicated sound can be added later by giving its manifest entry that trigger. Quest start uses
 * the `stg.quest_start` stinger (catalog.music.ts), so there is no `ui.quest_start`.
 */

export const UI_TRIGGERS = [
  // Core controls.
  'ui.click',
  'ui.button',
  'ui.hover',
  /** Gamepad focus moves. */
  'ui.focus',
  'ui.confirm',
  'ui.save',
  'ui.back',
  'ui.page',
  'ui.tab',
  'ui.select',
  'ui.toggle_on',
  'ui.toggle_off',
  'ui.menu_open',
  'ui.menu_close',
  'ui.menu_open_small',
  'ui.menu_close_small',
  'ui.book_open',
  'ui.book_close',
  /** Settings volume preview (replaces the coin chime). */
  'ui.volume_tick',
  'ui.error',
  'ui.error_soft',
  'ui.warning',
  'ui.pending',
  'ui.disconnect',
  'ui.notice',
  'ui.hint_ping',
  'ui.quest_step',
  /** The 30% low-HP text alarm (once). */
  'ui.hp_low',
  /** World clicks: walk here, and an action on a thing. */
  'ui.click_walk',
  'ui.click_action',

  // Items, bank, trade, chat, dialogue.
  'ui.item_lift',
  'ui.item_place',
  'ui.bank_open',
  'ui.bank_close',
  'ui.bank_deposit',
  'ui.bank_deposit_all',
  'ui.bank_withdraw',
  'ui.trade_open',
  'ui.trade_request',
  'ui.trade_modified',
  'ui.trade_other_accepted',
  'ui.trade_complete',
  'ui.trade_declined',
  'ui.exchange_open',
  'ui.build_open',
  'ui.chat_pm_in',
  'ui.chat_pm_send',
  'ui.chat_send',
  'ui.friend_login',
  'ui.friend_logout',
  'ui.dlg_open',
  'ui.dlg_next',
  'ui.dlg_options',
  'ui.dlg_close',
  /** Whole-Ticket wallet increase; `.big` for a large one. */
  'ui.wallet_gain',
  'ui.wallet_gain.big',

  // Shop (the Tickets terminal and the online exchange).
  'shop.open',
  'shop.close',
  'shop.buy',
  'shop.sell',
  'shop.denied',
  'shop.exchange_complete',

  // Dialogue voice blips (voice bus): gibberish, never words.
  'voice.blip',
  'voice.blip.authority_m',
  'voice.blip.authority_f',
  'voice.blip.nervous',
  'voice.blip.wizard',
  'voice.blip.soldier',
  'voice.blip.grey',
  'voice.blip.president',
] as const;

/** Families: + timbre id (`voice.blip.<timbre>`). */
export const UI_FAMILIES = ['voice.blip'] as const;

export type UiTrigger = (typeof UI_TRIGGERS)[number];
