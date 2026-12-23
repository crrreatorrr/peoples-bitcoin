/**
 * The "Graphics" option: one button that goes round Auto, Low, Medium and High, for the Settings
 * tab and the exchange settings desk. A choice applies at once and is kept (render/quality.ts).
 */
import { uiSound } from '../audio/uiSound';
import type { Graphics, QualityChoice } from '../render/quality';

const NAMES: Record<QualityChoice, string> = {
  auto: 'Auto',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

/** "Graphics: Low", or for Auto also the level it is at: "Graphics: Auto (High)". */
export function graphicsLabel(g: Pick<Graphics, 'choice' | 'level'>): string {
  const now = g.choice === 'auto' ? ` (${NAMES[g.level]})` : '';
  return `Graphics: ${NAMES[g.choice]}${now}`;
}

/** Build it once per menu and keep it: it follows the setting for as long as the page lives. */
export function graphicsButton(graphics: Graphics, className = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.dataset.option = 'graphics';
  b.title = 'Lower is faster. Auto suits it to this device.';
  const label = () => (b.textContent = graphicsLabel(graphics));
  label();
  graphics.onChange(label);
  b.addEventListener('click', () => {
    uiSound('ui.click');
    graphics.next();
  });
  return b;
}
