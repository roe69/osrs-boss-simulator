// Timers & Buffs plugin (RuneLite timersandbuffs), the part the engine models: stamina, overload, prayer enhance,
// the surge cooldown, antipoison / antivenom immunity, Death Charge and the thrall with their cooldowns. An infobox
// per running timer with the item or spell icon and the time left as mm:ss.

import type { HudTimerId, PlayerHud, Settings } from '../../shared';

type Options = Settings['plugins']['timers'];

/** What a timer's infobox draws: RuneLite's GameTimer image (an item or a sprite) and a short name if it is not loaded. */
interface TimerLook {
  readonly item?: number;
  readonly sprite?: number;
  readonly label: string;
  /** The setting that turns it on. */
  readonly option: keyof Omit<Options, 'on'>;
}

/** GameTimer's image ids: STAMINA 12625 (stamina potion), OVERLOAD_RAID 20996, PRAYER_ENHANCE 20964, SURGE_POTION 30875, ANTIPOISON / ANTIVENOM items, and the Arceuus spell sprites. */
export const TIMER_LOOKS: Readonly<Record<HudTimerId, TimerLook>> = {
  stamina: { item: 12625, label: 'Stam', option: 'stamina' },
  overload: { item: 20996, label: 'Ovl', option: 'overload' },
  prayerEnhance: { item: 20964, label: 'Enh', option: 'prayerEnhance' },
  surge: { item: 30875, label: 'Surge', option: 'surge' },
  antipoison: { item: 2446, label: 'Poison', option: 'antipoison' },
  antivenom: { item: 12905, label: 'Venom', option: 'antipoison' },
  deathCharge: { sprite: 1310, label: 'DC', option: 'arceuus' },
  thrall: { sprite: 2981, label: 'Thrall', option: 'arceuus' },
  deathChargeCooldown: { sprite: 1329, label: 'DC cd', option: 'arceuusCooldown' },
  thrallCooldown: { sprite: 2987, label: 'Thr cd', option: 'arceuusCooldown' },
};

/** Sprite ids the plugin draws (they load with the ui's). */
export const TIMER_SPRITES: readonly number[] = Object.values(TIMER_LOOKS).flatMap((l) => (l.sprite !== undefined ? [l.sprite] : []));

/** Infobox Timer text: mm:ss, h:mm:ss from an hour. */
export function timerText(ticks: number): string {
  const s = Math.ceil(ticks * 0.6);
  const two = (n: number): string => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

export interface TimerBox {
  readonly id: HudTimerId;
  readonly value: string;
  readonly color: string;
  readonly item?: number;
  readonly sprite?: number;
  readonly label: string;
}

/** The boxes for the running timers the options show, in the engine's order. */
export function timerBoxes(h: PlayerHud, o: Options): TimerBox[] {
  if (!o.on) return [];
  const shown: Record<TimerLook['option'], boolean> = {
    stamina: o.stamina, overload: o.overload, prayerEnhance: o.prayerEnhance, surge: o.surge, antipoison: o.antipoison, arceuus: o.arceuus, arceuusCooldown: o.arceuusCooldown,
  };
  return (h.timers ?? []).flatMap((t) => {
    const look = TIMER_LOOKS[t.id];
    if (!shown[look.option]) return [];
    return [{ id: t.id, value: timerText(t.ticksLeft), color: t.ticksLeft * 0.6 < 10 ? '#ff0000' : '#ffffff', item: look.item, sprite: look.sprite, label: look.label }];
  });
}
