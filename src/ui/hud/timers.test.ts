import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type HudTimer, type PlayerHud } from '../../shared';
import { uiSpriteIds } from '../draw/ids';
import { TIMER_SPRITES, timerBoxes, timerText } from './timers';

const base = DEFAULT_SETTINGS.plugins.timers;
const hud = (timers?: HudTimer[]) => ({ timers }) as unknown as PlayerHud;

describe('Timers & Buffs', () => {
  it('is on by default with the Arceuus cooldowns off, as in RuneLite', () => {
    expect(base).toEqual({ on: true, stamina: true, overload: true, prayerEnhance: true, surge: true, antipoison: true, arceuus: true, arceuusCooldown: false });
  });

  it('writes the time as mm:ss, h:mm:ss from an hour', () => {
    expect(timerText(200)).toBe('02:00');
    expect(timerText(1)).toBe('00:01');
    expect(timerText(100)).toBe('01:00');
    expect(timerText(6000)).toBe('1:00:00');
  });

  it('shows a box per running timer with the item or sprite icon, red under 10 seconds', () => {
    const b = timerBoxes(hud([{ id: 'stamina', ticksLeft: 150 }, { id: 'deathCharge', ticksLeft: 10 }, { id: 'antivenom', ticksLeft: 300 }]), base);
    expect(b.map((x) => [x.id, x.value, x.color, x.item, x.sprite])).toEqual([
      ['stamina', '01:30', '#ffffff', 12625, undefined],
      ['deathCharge', '00:06', '#ff0000', undefined, 1310],
      ['antivenom', '03:00', '#ffffff', 12905, undefined],
    ]);
  });

  it('follows the switches: cooldowns are hidden unless asked, and a timer off or the plugin off shows nothing', () => {
    const h = hud([{ id: 'thrallCooldown', ticksLeft: 5 }, { id: 'surge', ticksLeft: 50 }, { id: 'overload', ticksLeft: 50 }]);
    expect(timerBoxes(h, base).map((x) => x.id)).toEqual(['surge', 'overload']);
    expect(timerBoxes(h, { ...base, arceuusCooldown: true }).map((x) => x.id)).toEqual(['thrallCooldown', 'surge', 'overload']);
    expect(timerBoxes(h, { ...base, surge: false }).map((x) => x.id)).toEqual(['overload']);
    expect(timerBoxes(h, { ...base, on: false })).toEqual([]);
    expect(timerBoxes(hud(), base)).toEqual([]);
  });

  it('loads its sprites with the ui', () => {
    for (const id of TIMER_SPRITES) expect(uiSpriteIds()).toContain(id);
  });
});
