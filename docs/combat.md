# Combat spec: live-exact maths for players and monsters

Goal: every hitsplat the sim rolls has the same distribution as the game, in every fight (Jad, Zuk, Ocellus,
Sol). Section 1-4 is the player side, 5-6 the monster side, 7 the per-boss damage rules (from `docs/bosses/*.md`),
8 the audit of `src/engine/combat.ts`, `engine.ts`, `prayer.ts`, `state.ts` and `items/table.ts` against this
spec, with the fix for each mismatch. `engine.md` 6-7 stays the short form; this file is the reference.

Sources (clean room): OSRS wiki pages, cited `[W page oldid]`, all fetched 2026-10-28;
the game cache (OpenRS2 2746, decoded with the sim's own `src/cache/config/npc.ts` from a scratch script)
`[CACHE]`; the boss specs `[BOSS file section]`, which carry the recording evidence. No code from any other
simulator or from the wiki DPS calculator's source was read.

Notation: `floor` after every step the text says "round down"; `x` multiply; levels are current (boosted or
drained) levels; "gear bonus" is a multiplier on the attack roll and on the max hit.

## 1. Player effective levels

### 1.1 Stance (invisible) bonuses [W Combat_Options 15366072]
| weapon | style | attack (accuracy) | strength (damage) | defence |
|---|---|---|---|---|
| melee | accurate | +3 Attack | - | - |
| melee | aggressive | - | +3 Strength | - |
| melee | defensive | - | - | +3 Defence |
| melee | controlled | +1 | +1 | +1 |
| ranged | accurate | +3 Ranged (used for both accuracy and damage) | +3 | - |
| ranged | rapid | 0 (speed -1 tick) | 0 | - |
| ranged | longrange | 0 (range +2, max 10) | 0 | +3 Defence |
| powered staff | accurate | +3 Magic | - | - |
| powered staff | longrange | +1 Magic | - | +3 Defence |
| autocast (any staff) | standard / defensive | none [W Combat_Options "Autocast"] | - | - |

### 1.2 Prayer multipliers
Melee [W Damage_per_second/Melee 15371684], ranged [W Damage_per_second/Ranged 14906132 steps 1 and 4], magic
damage [W Maximum_magic_hit 15374102 "Prayer"]. The sim's `PRAYER_INFO` (prayer.ts) matches all of these:

| prayer | multipliers |
|---|---|
| Clarity / Improved / Incredible Reflexes | Attack 1.05 / 1.10 / 1.15 |
| Burst / Superhuman / Ultimate Strength | Strength 1.05 / 1.10 / 1.15 |
| Chivalry / Piety | Attack 1.15 / 1.20, Strength 1.18 / 1.23, Defence 1.20 / 1.25 |
| Sharp / Hawk / Eagle Eye, Deadeye | Ranged attack and strength 1.05 / 1.10 / 1.15 / 1.18 |
| Rigour | Ranged attack 1.20, ranged strength 1.23, Defence 1.25 |
| Mystic Will / Lore / Might / Vigour | Magic 1.05 / 1.10 / 1.15 / 1.18; magic damage +0 / +1 / +2 / +3 % |
| Augury | Magic 1.25, Defence 1.25, magic damage +4 % |

### 1.3 Potions and other boosts
Boost = flat + floor(base level x percent) on the base level, never above base + boost (sim `applyBoost`
does this). Ranging / Bastion: Ranged 4 + 10 % [W Damage_per_second/Ranged 14906132 table "Ranging potion
4-13"]; Magic potion +4; Divine magic / battlemage +4 and no drain for 5 min; Imbued heart 1 + 10 %, Saturated
heart 4 + 10 % [W Damage_per_second/Magic 15321382 table]. Saradomin brew drains Attack, Strength, Ranged,
Magic by 10 % of current + 2 (sim: `-2, -10` = 2 + floor(current x 0.10), correct).

### 1.4 Void [W Damage_per_second/Ranged 14906132; Elite_Void 15364065; Maximum_magic_hit 15374102]
| set | accuracy | damage |
|---|---|---|
| Void melee (helm + top + robe + gloves) | x1.10 on effective attack | x1.10 on effective strength |
| Void ranged | x1.10 on effective ranged attack | x1.10 on effective ranged strength |
| Elite void ranged | x1.10 | x1.125 (raised from 1.10) |
| Void mage | x1.45 on the magic level (before stance and +8) | none |
| Elite void mage | x1.45 | +5 % magic damage (raised from 2.5 % on 29 May 2024) |

## 2. Player accuracy (attack roll) and the NPC defence roll

- Melee: `effAtt = floor((floor(Att x prayer) + stance + 8) x void)`; roll =
  `floor(effAtt x (style attack bonus + 64) x gear bonus)` [W Damage_per_second/Melee 15371684].
- Ranged: `effRngAtt = floor((floor(Rng x prayer) + stance + 8) x void)`; roll =
  `floor(effRngAtt x (ranged attack bonus + 64) x gear bonus)`; the twisted bow accuracy factor and crystal
  armour factor are gear bonuses that multiply the roll [W Damage_per_second/Ranged 14906132 steps 4-5].
- Magic: `effMag = floor(floor(Mag x prayer) x void) + stance + 8`; roll =
  `floor(effMag x (magic attack bonus + 64) x gear)` (slayer helm (i) / salve (i) 1.15 here)
  [W Damage_per_second/Magic 15321382 steps 2, 4; W Magic 15378777 table "Mlvl x Pe + 8"].
- NPC defence roll: melee and ranged `(NPC Defence + 9) x (that style's defence bonus + 64)`; magic
  `(NPC Magic + 9) x (NPC magic defence + 64)` (only Verzik and the ice demon use Defence for it)
  [W Damage_per_second/Ranged step 6; W Magic 15378777 "Monster Magic defence"].
- Ranged defence has three bonuses since the 2024 rebalance; the ammo decides which one is rolled
  [W Ranged 15373088]: **light** = darts, knives, thrownaxes, toktz-xil-ul, blowpipes; **standard** = arrows,
  atlatl darts, salamanders, crystal bow and bow of Faerdhinen; **heavy** = bolts, javelins, chinchompas.
- Hit chance with uniform rolls `a in [0, A]`, `d in [0, D]`, hit iff `a > d`:
  `A > D: 1 - (D + 2) / (2 (A + 1))`, else `A / (2 (D + 1))` [W Damage_per_second/Ranged step 7].

## 3. Player max hit and the damage roll

### 3.1 Melee [W Maximum_melee_hit 15382973; W Damage_per_second/Melee 15371684]
`effStr = floor((floor(Str x prayer) + stance + 8) x void)`; `max = floor((effStr x (str bonus + 64) + 320) / 640)`;
then each gear bonus `max = floor(max x bonus)` (slayer 7/6 or salve 7/6 / 1.2, not stacked).

### 3.2 Ranged [W Damage_per_second/Ranged 14906132 steps 1-3]
`effRngStr = floor((floor(Rng x prayer) + stance + 8) x void)`;
`max = floor(floor(0.5 + effRngStr x (ranged str + 64) / 640) x gear bonus)` (twisted bow damage factor,
crystal damage factor, slayer 1.15, salve 7/6 / 1.2); then the special/bolt multiplier
`max = floor(max x special)`: diamond (e) 1.15, dragonstone (e) 1.45, onyx (e) 1.15, opal (e) 1.25, Zaryte
crossbow passive on enchanted bolts 1.1 (diamond -> 1.26 [W Diamond_bolts_(e) 15332123]).

### 3.3 Magic [W Maximum_magic_hit 15374102 "a floor operation is applied after every step"]
```
base      = spell / powered staff base max (+ chaos gauntlets, charge ...)
primary   = floor(base x (1 + min(1, (visible% - void%) x shadow) + void% + salve% + prayer% ...))
          + floor(base x elementalWeakness%)          (standard-book elemental spells only)
preHit    = floor(primary x (1 + slayer%)) ...         (slayer helm (i) 15 % on task)
hit       = max(1, random(0 .. preHit))               (on a successful roll)
```
- visible% = the "Magic damage" stat of worn gear; elite void's 5 % is not multiplied by the shadow; prayer%
  = 1/2/3/4 (Lore/Might/Vigour/Augury).
- Tumeken's shadow: x3 on worn magic attack and magic damage (x4 in ToA), damage part capped at 100 %
  [W Tumeken's_shadow 15373159]; base max `floor(Magic / 3) + 1`.
- Trident of the swamp: `floor(Magic / 3) - 2` [W Trident_of_the_swamp 15372008].
- Sanguinesti staff: `floor(Magic / 3)` (base +1 on 5 March 2025; heal proc 1 in 5, +8 damage on a proc)
  [W Sanguinesti_staff 15336446].
- Elemental weakness: +1 % accuracy and +1 % of base damage per weakness point, standard-book elemental spells
  only (strike..surge) [W Elemental_weakness 15384298]. TzHaar (Jad, Zuk, adds) are 40 % water-weak
  [W TzTok-Jad 15373735 infobox]; Sol and Ocellus have none. Irrelevant to powered staves.

### 3.4 The damage roll [W Successful_hit 15341618]
Accuracy roll fails -> 0 (splash for magic). On a success, uniform integer in `[0, max]`, and **a 0 from a
player is pushed up to 1** (29 May 2024 update; Maximum_magic_hit writes it as `max(1, random(0, max))`). NPC
successful hits can still be 0. Guaranteed-hit effects skip the accuracy roll (diamond bolts (e), Verac's).

## 4. Special gear and special attacks

| item | rule | source |
|---|---|---|
| Twisted bow | `M = min(250, max(target Magic level, target magic attack bonus))` (350 in CoX); `t = floor(3M/10)`; accuracy % = `140 + floor((10t - 10)/100) - floor((t - 100)^2 / 100)`, capped 140; damage % = `250 + floor((10t - 14)/100) - floor((t - 140)^2 / 100)`, capped 250; both multiply as gear bonus | W Twisted_bow 15363157 |
| Bow of Faerdhinen + crystal | helm 5 % acc / 2.5 % dmg, body 15 / 7.5, legs 10 / 5 (full 30 / 15); applies to crystal bow and bowfa | W Crystal_armour 15355197 |
| Masori (f) | no set effect; stats only | W Masori_armour 15236176 |
| Dizana's quiver | listed stats +18 ranged attack / +3 str; charged: +10 ranged attack and +1 ranged str more, only for arrows / bolts from the ammo slots (not darts, not bowfa) | W Dizana's_quiver 15376019 |
| Toxic blowpipe | dart's ranged str + the pipe's +20; speed 3 (rapid 2) vs NPCs; spec Toxic Siphon 50 %: accuracy x2, damage x1.5, heals floor(damage / 2) of the rolled (uncapped) damage | W Toxic_blowpipe 15376390 |
| Armadyl crossbow | spec Armadyl Eye 50 %: attack roll x2 **and the bolt effect chance x2** (Kandarin diary 10 % added after doubling); hit delay 2 | W Armadyl_crossbow 15378592, W Hit_delay 15354744 |
| Zaryte crossbow | passive: enchanted bolt effects +10 % (ruby 22 % / cap 110, diamond 1.26); spec Evoke 75 %: attack roll x2, bolt effect guaranteed if the roll hits; hit delay 2 | W Zaryte_crossbow 15382611 |
| Diamond bolts (e) | 10 % (11 % hard Kandarin diary), rolled regardless of accuracy; on proc the hit is guaranteed and rolls `0 .. floor(max x 1.15)` | W Diamond_bolts_(e) 15332123 |
| Ruby bolts (e) | 6 % PvM (6.6 % diary), rolled regardless of accuracy; on proc damage = `min(100, floor(target HP x 0.20))` and the player loses floor(own HP / 10); does not fire if the player cannot spare 1 HP | W Ruby_bolts_(e) 15358865 |
| Dragon crossbow | spec Annihilate 60 %: rolls accuracy, then 1 .. max, +20 % on the primary target, 3x3 splash; enchanted bolts cannot proc on it | W Dragon_crossbow 15352978 |
| Salve amulet / slayer helm | see 4.2 | W Salve_amulet(ei) 15365051, W Slayer_helmet 15389555 |
| Special energy | 10 % every 30 s (50 ticks); lightbearer doubles it | W Special_attacks 15376316 |

### 4.2 Target-dependent gear (`src/engine/gear.ts`, tests `src/engine/gear.test.ts`)

Each piece is a ratio stage (`Attacker.accuracyStages` / `damageStages`, `applyStages`: floor after each) applied to the roll and the max hit after the base value, before `gearAccuracy` / `gearDamage`. Items are matched by name (`NameOf`), so recolours and imbued versions need no id list. The npc side is `npcHasAttribute(npcId, 'undead' | 'demon')` (`src/shared/npcstats.ts`, infobox "Attribute"; the demon tags are Duke Sucellus, Yama and its Judge and flares, Ocellus; no sim boss is undead).

| piece | rule | source |
|---|---|---|
| Salve amulet | undead only. Melee 7/6 plain and (i), 6/5 (e) and (ei); ranged 7/6 (i), 6/5 (ei); magic accuracy 23/20 (i), 6/5 (ei) and magic damage +15 % (i) / +20 % (ei) added to the magic damage sum (`magicMaxHit` `otherPercent`, outside the shadow's multiplier), not a stage. Plain / (e) give nothing to ranged and magic | W Salve_amulet(ei) 15365051, W Maximum_magic_hit 15414371 |
| Slayer helmet, black mask | melee 7/6 accuracy and damage; the (i) versions 23/20 on ranged and magic (a stage on the whole magic max hit). Not stacked with a salve amulet that applies: the amulet replaces it. Counts only with the setup option "On slayer task" (`SETUP_OPTION.onTask`, off by default; the engine passes it as `targetStages`' `onTask`) | W Slayer_helmet 15389555 |
| Obsidian set | helmet + platebody + platelegs with Toktz-xil-ak / -ek, Tzhaar-ket-em / -om (the (t) too, UNVERIFIED): + floor(base / 10) added to the roll and to the max hit after the salve / slayer stage | W Obsidian_armour 15161777 |
| Berserker necklace | (or) too: max hit x 6/5 with the same weapons, after the set | W Berserker_necklace 15386870 |
| Tome of fire / water / earth | charged, in the shield slot: +10 % damage on the standard spellbook spells of its element (npcs); water also +20 % accuracy. After the magic damage sum; order against the slayer stage UNVERIFIED | W Tome_of_fire 15362122, Tome_of_water 15409521, Tome_of_earth 15310850 |
| Twinflame staff | +10 % accuracy and damage on standard spells. Casts every 6 ticks. Bolt / blast / wave also land a second hit a tick later for floor(40 %) of the first's damage, with no runes, xp or projectile; only after a first that passed its roll, by hand and by autocast (UNVERIFIED) | W Twinflame_staff 15389683 |

The engine builds the stages when it makes the `Attacker` (weapon attacks and `castOn`): `targetStages(...)` for the style, `spellStages(...)` for a cast, `obsidianBonus(...)` for melee.

## 5. Monsters: where the numbers come from

- **Levels** (attack, defence, strength, hitpoints, ranged, magic) are in the cache npc def, opcodes 74..79 in
  that order, u16 each (`npc.ts` `stats[op - 74]`). **Bonuses, max hits and attack speeds are not in the cache
  def** the sim decodes; they come from the wiki infobox (server values). Wiki "Combat stats" order is
  HP / Att / Str / Def / Mag / Rng; "Aggressive stats" order is melee attack, melee strength, magic attack,
  magic strength, ranged attack, ranged strength.
- [CACHE] values below were read from cache 2746 on 2026-10-28; [W] from the infobox.

| id | npc | combat | HP | att | str | def | mag | rng | aggressive (mAtt/mStr/magAtt/magStr/rAtt/rStr) | defence stab/slash/crush, magic, ranged | max hit | speed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 3127 | TzTok-Jad | 702 | 250 | 640 | 960 | 480 | 480 | 960 | 0/0/+60/0/0/0 | 0/0/0, 0, 0 | 97 stab, 97 ranged, 95 magic | 8 |
| 3128 | Yt-HurKot (FC) | 108 | 60 | 140 | 100 | 60 | 120 | 120 | all 0 | 0/0/0, +100, +100 | 14 crush | 4 |
| 7700 / 7704 / 10623 | JalTok-Jad | 900 | 350 | 750 | 1020 | 480 | 510 | 1020 | 0/0/+100/+75/+80/0 | 0/0/0, 0, 0 | 113 | 8 |
| 7701 / 7705 / 10624 | Yt-HurKot (Inferno) | 141 | 90 | 165 | 125 | 100 | 150 | 150 | [BOSS jad.md 6.3] | [BOSS jad.md] | 18 crush | 4 |
| 7706 | TzKal-Zuk | 1400 | 1200 | 350 | 600 | 260 | 150 | 400 | 0/+200/+550/+450/+550/+200 | 0/0/0, +350, +100 | 148 (one roll; magic 128, ranged 169, melee 251 unused) | 10 |
| 7707 | Ancestral Glyph | 0 | 600 | 1 | 1 | 50 | 0 | 1 | - | - | - | - |
| 7708 | Jal-MejJak | 250 | 75 | 1 | 1 | 100 | 1 | 1 | all 0 | all 0 | 10 (AoE, not prayable) | 3 |
| 7702 | Jal-Xil (wave 69) | 370 | 125 | 140 | 180 | 60 | 90 | 250 | 0/0/0/0/+40/+50 | all 0 | 46 ranged, 19 crush | 4 |
| 7703 | Jal-Zek (wave 69) | 490 | 220 | 370 | 510 | 260 | 300 | 510 | 0/0/+80/0/0/0 | all 0 | 70 magic, 52 stab | 4 |
| 16674 | Ocellus P1 | 1121 | 2500 (1-2 players) | 1 | 1 | 215 | 350 | 250 | +1/+1/+150/0/+150/0 | +150/+95/+60, +100, light +50 / std +135 / heavy +50 | 24 | 5 |
| 16675 | Ocellus P2 (wiki) | - | 1000 | 1 | 1 | 250 | 220 | 1 | 0 | +150/+120/+10, +100, +100/+110/+80 | 24 | - |
| 16677 | Ocellus P3/P4 | 1601 [W] / 1197 [CACHE] | 5250 | 325 | 250 | 250 | 300 | 300 | +150/+10/+350/+10/0/0 | +150/+100/+30, +200, +250 x3 | 24 | 6 |
| 12821 | Sol Heredit | 1563 | 1500 | 350 | 400 | 200 | 300 | 350 | +250/+5/0/0/+150/+5 | +65/+5/+30, +750, +825 x3 | 44 AoE / grapple, triples 15-25-35 / 15-30-45 | variable |

Sources: [W TzTok-Jad 15373735, JalTok-Jad 15316953, Yt-HurKot 15363464, TzKal-Zuk 15316929, Jal-Xil
15316952, Jal-Zek 15363202, Jal-MejJak 15316954, Ancestral_Glyph 15350504, Ocellus 15383967 (all three
forms in its switch infobox), Sol_Heredit 15379686]. [CACHE] levels and combat levels equal the wiki for every
row except: **16677 combat level 1197 in the cache vs 1601 on the wiki**, and **16675 decodes with the P3
levels (325/250/250/5250/300/300)**, not the wiki P2 row (1/1/250/1000/220/1) - the P2 numbers are therefore
set server side or 16675 is not what the server uses for P2 (UNVERIFIED; check the recorded P2 HUD base,
varbit 6100, in an Ocellus recording). Ocellus HP scales with team size [BOSS ocellus.md 1.1]. Inferno
Yt-HurKot bonuses are not on the wiki text dump read here.

Observation (not a rule the sim should use): several wiki max hits equal the player melee formula with the
NPC's own levels, `floor(((str + 9) x (strBonus + 64) + 320) / 640)`: Jad melee 97 and ranged 97 (960, +0),
Jal-Xil ranged 46 (250, +50), Jal-Xil melee 19, Jal-Zek melee 52, Sol 44 (400, +5), Zuk ranged 169 (400, +200).
JalTok-Jad 113 and the healers' 14 / 18 do not fit, so **the sim keeps the wiki max hits as data**.

## 6. Monster accuracy against the player [W Magic 15378777 table; W Damage_per_second/Melee 15371684]

- NPC effective level = style level + 9 (attack for melee, ranged, magic); **attack roll = (level + 9) x
  (that style's attack bonus + 64)** - the magic attack bonus for a magic attack, ranged attack bonus for
  ranged, the melee attack bonus for melee.
- Player defence roll vs melee / ranged: `effDef = floor(Def x prayer) + stance (+3 defensive / longrange,
  +1 controlled) + 8`; roll = `effDef x (player defence bonus of that type + 64)`. Ranged defence of a player is
  one bonus (the light/standard/heavy split is NPC-only).
- Player defence roll vs magic: `effective = Mlvl x 0.7 + Dlvl x 0.3 + 8` with magic prayers on Mlvl (Augury /
  Mystic) and defence prayers on Dlvl; roll = `effective x (magic defence bonus + 64)` [W Magic 15378777,
  W Defence 15372886 "70 % of the player's Magic level, 30 % Defence"]. Where the floors and the defensive stance
  sit inside the mix is UNVERIFIED.
- Damage on a successful NPC roll: uniform `[0, max]`, 0 allowed [W Successful_hit; W Monster_maximum_hit
  15265255]. Protection prayers block 100 % of a prayable NPC attack [engine.md 7; BOSS jad.md 4: no partial
  damage through prayer in 22 + 24 + 229 prayed attacks].
- Zuk's projectile is a hybrid: accuracy = average of Zuk's effective ranged and magic attack rolls vs the
  average of the player's effective ranged and magic defence rolls; damage one roll `0 .. 148` (average of 128
  and 169) [W TzKal-Zuk 15316929, Mod Ash 10 July 2022 and 27 September 2023].
- Typeless attacks (Sol AoE / grapple / triples, Ocellus cracks / explosions / expend, MejJak rocks) ignore
  protection prayers [W Typeless 15374171]; whether they roll accuracy is per attack (section 7).

## 7. Boss damage rules (from docs/bosses, recordings)

| fight | attack | accuracy | blocked by | damage | source |
|---|---|---|---|---|---|
| Jad (FC / Inferno) | magic / ranged / melee | NPC roll (sec. 6) | matching protection on at `T+3` (read after the player's packets) | 0..95 / 97 / 97 (FC), 0..113 (Inferno); capped at current HP | BOSS jad.md 4-5 |
| Yt-HurKot | crush every 4 ticks | NPC roll | Protect from Melee | 0..14 (FC) / 0..18 (Inferno) | BOSS jad.md 6 |
| Zuk | projectile, `T + floor((16 + 10d) / 30)` | hybrid (sec. 6) | glyph cover only (prayer does nothing) | 0..148 | BOSS zuk.md 3 |
| Zuk adds | Jal-Xil ranged 46 / melee 19, Jal-Zek magic 70 / melee 52, Jad 113, healers | NPC roll | protection prayers | wiki max | BOSS zuk.md 5 |
| Jal-MejJak | 3 rocks per throw | none (tile within 1 of a landing tile at the start of the landing tick) | nothing | 5..10 | BOSS zuk.md 5 |
| Ocellus P1 | volley (magic/ranged) | NPC roll (UNVERIFIED) | matching protection on the hit tick | 0..24 | BOSS ocellus.md 5 |
| Ocellus P1 | cracks / explosion / expend | none (tile / meter) | nothing | 2-6 / 25-35 / 17-19 x (1 + floor(meter / 22)) | BOSS ocellus.md 5 |
| Ocellus P4 | wind / explosions / quadrant / rift | none | quadrant: protection at H+5 (5-11 prayed, 20-51 not) | floor(HP/2) / 14-16 / ... | BOSS ocellus.md 5 |
| Sol | spear / shield AoE | none (tile at end of T+2) | nothing | 1..44 recorded, never 0 (min 1 UNVERIFIED) | BOSS sol.md 4 |
| Sol | triple parry | none | Protect from Melee switched on in the hit tick | fixed 15/25/35 or 15/30/45 | BOSS sol.md 6.1 |
| Sol | grapple | none | clicking the called slot T+1..T+4 | 4..43 | BOSS sol.md 6.2 |
| Sol | laser / molten sand | none | position | 65..75 / 6..8 | BOSS sol.md 7-8 |

Player-side numbers in recordings from event worlds (jad.md, zuk.md) are not usable for
accuracy; Ocellus and the one official Sol fight are [BOSS ocellus.md 0, sol.md 0].

## 8. Audit: sim engine vs this spec (2026-10-28, HEAD 7f5c4f2)

Each row: what the code does, what it should do, the effect. "OK" rows were checked and match.

### 8.1 Mismatches
| # | where | code now | correct | effect |
|---|---|---|---|---|
| 1 | `engine.ts tryAttack` / `resolvePlayerHits`, damage roll | successful player hit rolls `rng.int(max)`, 0 allowed | `max(1, rng.int(max))` on a successful player roll (sec. 3.4); NPC hits unchanged | sim shows blue 0s on player hits that live shows as 1; slightly low DPS |
| 2 | `combat.ts twistedBow` + `engine.ts` call | `twistedBow(target.spawn.combat.magic)` - magic level only | `M = min(250, max(magic level, magic attack bonus))` | **Zuk: M 150 -> 250; accuracy 114 % -> 140 %, damage 164 % -> 215 %** (Zuk magic attack +550). Jad / Sol / Ocellus unaffected (level >= 250) |
| 3 | `combat.ts twistedBow` | `(3m - 10) / 100`, `(3m - 14) / 100` | `(10 x floor(3M/10) - 10) / 100` etc. (wiki form) | differs only when 3M is not a multiple of 10; harmless for the four bosses, fix for correctness |
| 4 | `NpcCombat` (`shared/engine.ts`) + `npcAttackRoll` | one `attackBonus` for every style | per-style attack bonuses (melee, magic, ranged) | Jad magic roll uses +0 instead of **+60**; JalTok-Jad +100 magic / +80 ranged; Zuk +550 / +550; Jal-Zek +80 magic; Jal-Xil +40 ranged; Sol +250 melee |
| 5 | `content/jad/data.ts JAD_COMBAT` | `attackBonus: 0` (comment notes magic +60) | magic attack +60 | Jad magic lands less often than live |
| 6 | `NpcCombat.defenceBonus.ranged` + `npcDefenceRoll` | one ranged defence | light / standard / heavy chosen by the ammo (sec. 2) | Ocellus P1 (50 / 135 / 50), P2 (100 / 110 / 80): bolts and darts are much more accurate than arrows there; Jad/Zuk/Sol all equal so no change |
| 7 | `engine.ts` magic max hit | elite void mage adds 2.5 % | 5 % (29 May 2024) | trident / sang max 1 low in elite void at high levels |
| 8 | `items/table.ts` sang `staffMax` | `floor(m/3) - 1` | `floor(m/3)` (5 March 2025) | sang max 1 low; also missing the 1-in-5 +8 damage / heal proc |
| 9 | `engine.ts` magic max hit | `floor(base x (1 + pct / 100))` with void inside `pct` | void outside the shadow multiplier (sec. 3.3); otherwise same | no difference until Tumeken's shadow exists |
| 10 | `engine.ts` bolt proc | ACB Armadyl Eye uses the normal proc chance | chance x2 on the ACB spec | ACB spec ruby/diamond procs half as often as live |
| 11 | ruby proc | always fires | does not fire when the player cannot spare 1 HP (`floor(hp / 10)` would kill) | edge case only |
| 12 | `state.ts voidSet` | ranged and magic sets only | add void melee (1.1 / 1.1) | only if melee void is offered in the setup |
| 13 | crystal set / Dizana's charge / Tumeken's shadow | absent | sec. 4 rows | bowfa without crystal bonus is 30 % less accurate, 15 % less damage than live; Dizana's quiver as a preset is 10 att / 1 str low if it is meant to be charged |
| 14 | `playerDefenceRoll` magic | `floor(mag x 0.7 + def x 0.3) + stance + 8` | wiki gives `Mlvl x 0.7 + Dlvl x 0.3 + 8`; floor / stance placement UNVERIFIED | small; keep, flag |
| 15 | Zuk / Ocellus / Sol | not implemented (only `content/jad`) | sec. 5-7 data; Zuk needs a hybrid roll (`HitSpec` has one style today) | needed for "all fights" |

### 8.2 Checked and correct
Hit chance formula and `rollAccuracy` (both rolls inclusive `[0, n]`, `rng.int`); melee and ranged effective
levels and max hit (stance, void placement, `0.5 +` rounding, gear bonus after); magic effective level (void
before stance, +8); NPC defence roll for melee / ranged / magic (magic uses the NPC magic level); prayer
multipliers; trident `floor(m/3) - 2`; blowpipe spec (x2 / x1.5 / heal half of rolled damage); ACB and ZCB
accuracy x2 and hit delay 2; ZCB guaranteed bolt on a hit; diamond (e) 10 % / 1.15 / 1.26, guaranteed, rolled
before accuracy; ruby (e) 6 %, 20 % cap 100 / 22 % cap 110, self-damage floor(HP / 10); special energy 10 % per
50 ticks; potion boost and brew drain rounding; Jad, healer, Jad HP and max hits; cache levels for every boss
row (sec. 5).

## 9. Verifying an implementation
- Unit tests: one per formula with the wiki's worked numbers - e.g. twisted bow at M = 150 -> 114 % / 164 %,
  M = 250 -> 140 % / 215 % (from the formula above); trident at 99 Magic = 31, sang = 33, shadow = 34 before
  damage %.
- The wiki DPS calculator's running page may be used to read off attack rolls and max hits for a given setup
  and boss (observe only, never its source).
- Ocellus recordings (official) give unprayed player and boss damage samples; Sol's official fight gives
  player damage on Sol (`bosses_OSRS-Colosseum`, t2471-2762).

## 10. Combat spells (`src/shared/spells.ts`, `src/engine/magic.ts`, tests `src/engine/magic.test.ts`)
- Books, levels, runes and sprites are cache rows (enum 1981 -> 1982-1985, spell obj params 365-370 / 606-607
  runes, 597 / 598 sprites, 604 level). Castable: standard elementals (strike to surge) and the 16 Ancient
  Magicks, and the six Arceuus attack spells (below). Lunar and the other Arceuus spells, god spells, curses and
  binds show in the book but do not cast; Greater thralls and Death Charge cast (section 11).
- Arceuus attack spells [W Demonbane_spells 15148993, Grasp_spells 15393916, each spell page]: Inferior / Superior /
  Dark Demonbane (max 16 / 23 / 30) and Ghostly / Skeletal / Undead Grasp (12 / 17 / 24), cast seq 8977 / 8972,
  a cast and a hit spotanim each (grasp also a miss one in place of the splash) and synths from the cache (RuneLite
  gameval); no projectile; heights UNVERIFIED. Demonbane takes +20% accuracy and is refused on a target without the
  `demon` attribute (`npcHasAttribute`), with no rune spent and the attack given up; the refusal line is UNVERIFIED.
  A grasp that passes its roll binds 10 / 25 / 50% of the time for 2 / 3 / 4 ticks, like a freeze (same `boss` rule),
  then 2 ticks immune. Not modelled: Mark of Darkness, Ward of Arceuus, Undead Grasp's fixed hit delay.
- Autocast of these spells [W Arceuus_spellbook 15389325, W Autocast 15379930]: only with the Arceuus book selected
  and one of Ahrim's staff, Blue Moon spear, Kodai wand, master wand, purging staff, skull sceptre (and imbued),
  Slayer's staff (and enchanted), Staff of the Dead, Toxic Staff of the Dead (`ARCEUUS_AUTOCAST`); any other
  weapon is refused ("this weapon cannot autocast that spell"). A demonbane autocast on a non-demon prints the
  refusal and ends the attack. Echo Ahrim's staves are not listed by the wiki and are left out.
- Max hit: the spell's base (an elemental tier hits like its highest unlocked spell) through 3.3's damage %.
  Accuracy: section 2 with no stance bonus (+8 only); Ice ancient sceptre +10% for ice spells on an unfrozen,
  freezable target. Attack speed 5 for every spell.
- Runes: inventory then rune pouch, a base rune before a combination rune holding it (order UNVERIFIED);
  staves, Kodai and tomes give theirs without limit; short = "You do not have enough X Runes to cast this
  spell." (recorded) and the attack stops.
- Timing: hit at cast + 2 + floor((1 + d) / 3) on every target (the primary's d); impact or splash (spot 85,
  sound 227, no hitsplat) at cycle 46 + 10d; npcs freeze on the cast tick for 8 / 16 / 24 / 32 ticks (x1.1
  floored with an ancient sceptre), then 5 ticks immune. A `boss` is not freezable unless its spawn says so.
  Cast tick, not landing: the transcript of
  `replays/bosses/tfa/OSRS-TFA-Played-Guardian-Bork-Dreadnoth-Xarth-OcellusP1-5raids` t9373 (Ice Burst on Xarth
  corpse 36315, impact delay 136: it walks on t9373 and never again until t9398, though the hit lands ~t9378).
- Burst / Barrage: the primary plus up to 8 npcs whose south-west tile is within 1 of the primary's (UNVERIFIED).
  Blood: heal 25% (27.5% sceptre) of the rolled damage on landing; Shadow: Attack -10 / 15% once.
- Smoke poison [W Poison 15385381, Smoke_Rush 14938734, Smoke_Barrage 15132555]: a hit rolled for damage
  poisons 1 in 8 (rolled at the cast, applied when it lands for damage), severity 10 rush / burst, 20 blitz /
  barrage (x1.1 floored with an ancient sceptre). A proc every 30 ticks from the poisoning (recorded:
  recording 3837-rev235 from t8709, first proc t8739), damage floor((s + 4) / 5) as a poison splat,
  then s - 1; a weaker poison does not replace a stronger one. Npcs with 100% poison resistance on the wiki
  (`immunePoison` in `src/shared/npcstats.ts`: JalTok-Jad, TzKal-Zuk, Jal-MejJak, Ocellus, Sol Heredit) are
  never rolled; poison damage gives no xp.
- Autocast: staves and bladed staves autocast standard spells, the ancient staves list in `ANCIENT_AUTOCAST`
  the Ancient Magicks too; the selection stays through weapon swaps and a style button clears it. Defensive
  autocast splits damage xp 1.33 Magic + 1 Defence. A manual cast (spell on npc) casts once, then the player
  stops unless an autocast is set.

## 11. Thralls and Death Charge (`src/engine/thrall.ts`, engine `castSelf` / `thrallTurn`, tests `src/engine/thrall.test.ts`)
- Resurrect Greater Ghost / Skeleton / Zombie (Arceuus, level 76, runes from the cache rows: 5 blood, 10 fire,
  1 cosmic) [W Resurrect_Greater_Ghost 15300140, W Thrall 15384891]: a no-target cast from the Magic tab
  (packet `spell`) that needs the Book of the Dead worn or in the pack and 6 prayer points, gives 88 Magic xp,
  plays seq 8973 with the kind's cast spotanim (1873 / 1874 / 1875) and spawns the thrall npc (10880 / 10883 /
  10886) on a random tile beside the player with its spawn seq and spotanim (UNVERIFIED). A new
  cast replaces the old thrall; casts are 16 ticks apart; the thrall lasts one tick per current Magic level.
- The thrall is an engine-owned npc (not attackable, no npc clip; encounters never control it). Each npc
  phase it follows the player, or attacks the npc the player is attacking: ghost and skeleton from 6 tiles,
  the zombie from a side; first attack 5 ticks after the cast, then every 4; 0..3 damage that always hits, in
  the kind's style; projectiles 1907 / 1906 from cycle 15 / 57, ending 15 + 5 per tile later
  (projectile 1907 measured over recordings, heights 110 / 100 -> 124), the hit ceil(end / 30) ticks on, a zombie swing 1.
  Sol Heredit takes 0 (wiki infobox "Thralls: Immune"). Refusal texts are UNVERIFIED.
- Death Charge [W Death_Charge 15384888]: level 80, 90 xp, once per 100 ticks; the player's next killing
  blow within 100 ticks restores 15% special attack energy, once.
- Not modelled: lesser and superior thralls, the Master Combat Achievement double duration, the spells'
  cooldown fade in the book.

## 12. Weapons: seqs, ammo, passives and specs (`src/engine/items/weapons.ts`, `src/engine/weaponhits.ts`, tests `src/engine/weapons.test.ts`)
- Combat interface from obj op 94 and the name rules in `facts.ts`; speed, range, bonuses, 2h and spec cost from the
  cache. `weaponExtra(id)` takes, in order: the id's hand row in `table.ts` (recorded preset weapons), a copy of it
  for ornament / charge / recolour variants of the same base name, the first `WEAPON_RULES` match over its interface's
  `categoryRows` (attack seq per style button, defend seq, movement set, sound, ammo).
- Sources: the official replay index (the local player's seq, synth and projectile on attack ticks per worn weapon),
  else the seq / spotanim the cache names for it (RuneLite gameval AnimationID / SpotanimID); a sound with no recording
  is the punch's 2566 (UNVERIFIED). A defender in the shield slot defends with 4177.
- Ammo: arrows, bolts, javelins (ballistas) and atlatl darts by param 1562; the ascension crossbows fire only ascension
  bolts at half the enchanted-bolt chance; thrown weapons, chinchompas, blowpipes and crystal bows need none. Shots
  of thrown items and of unrecorded ammo come from the cache's <material>_<kind>_travel / _launch spotanims.
- Passives [wiki pages]: Osmumten's fang (two accuracy rolls on stab, 15-85% of max), Obligator thrust (best of 2-4
  damage rolls, +20% / +40% max on size 2 / 3+; the reach to extra targets is not modelled), Tonalztics (two hits of
  0-75%, one uncharged), dual macuahuitl (max split in two, the second only after the first hits), eclipse atlatl
  (ranged max from Strength and the melee strength bonus), chinchompas (3x3 area), charged Dizana's quiver (+10 ranged
  attack, +1 ranged strength to arrows and bolts).
- Specs: godswords (x1.1 floored, then x1.25 / x1.1 / x1; Warstrike drains Defence by the damage), Penance, Pulverize,
  Disrupt, Eviscerate, Swarm, Division, Puncture, Abyssal Puncture, Shatter, Cleave, Sweep, Annihilate, Descent of
  Darkness / Dragons, Snapshot (normal max, UNVERIFIED), Concentrated Shot, Condemn, plus the hand rows (whip, claws,
  SGS, DWH, blowpipe, ACB, ZCB). Also (tests `src/engine/pvmspecs.test.ts`): Quick Smash (fires during the attack
  delay and leaves it), Sever, Saradomin's Lightning (x1.1 + a 1-16 magic splat on a hit; the blessed sword's x1.25
  rolled against magic defence), Power of Death (on the click, no target: melee taken halved for 100 ticks while a
  staff of the dead / light / balance is worn), Burning barrage (three rolls; the burn is not modelled), Behead,
  Soul Rend (1.3x the staff's base max, 5 ticks, the magic defence bonus lowered by the damage), Duality, Brutal
  Swing, Zorya's flow (3 stored attacks at 2.5x accuracy, 1.6x base max, 2 ticks), Immolate (runeless magic hit from
  10 tiles, 1.5x accuracy against magic defence, base max min(floor(58 x Magic / 99) + 1, 58), hit 2 ticks later,
  UNVERIFIED), Rampage (no attack: Attack / Defence / Ranged / Magic -10% each, Strength to base + 10 + a quarter of
  the drain), Shove (refused on a target over 1x1 with no energy spent; on a 1x1 only the animation, the push and
  stun are not modelled) and the Ancient mace's Prayer restore, which may pass the base level by the amount.
  Dinh's bulwark: Block makes no attack and cuts npc damage by 20% (floored); Pummel adds
  max(0, floor((stab + slash + crush + ranged defence - 800) / 12 - 38)) to the strength bonus; the 8-tick delays
  of the wiki (after wielding, Block to Pummel) are not modelled. Shield Bash [W Dinh's_bulwark "Special attack"]:
  50%, x1.2 accuracy rolled against crush, no damage bonus; the target is hit twice and up to 9 other npcs within 5
  tiles once (nearest first, UNVERIFIED order); a hit that deals damage takes 5% (floored, UNVERIFIED) off the npc's
  highest of Attack, Strength, Ranged and Magic, not the target's second hit; on a tie Attack and Strength go first
  (both), then Ranged, then Magic. Every arena counts as multicombat (UNVERIFIED), and the hit ticks, spot and sound
  are unknown (hits on one tick, seq 7511). Not modelled: Eclipse's
  burn, Blood Sacrifice's delayed hit and specs with no PvM damage effect.
- Soulreaper axe: +1 soul stack per axe attack (max 5, after its damage), each +6% to the Strength prayer multiplier;
  one decays 50 ticks after the last attack (20 with the axe off); Behead: +12% accuracy and 6% / 100 + 6% of the
  unboosted max per stack, stacks to 0. Blood Moon set + dual macuahuitl (Bloodrager): a 0..99 roll <= 32 per landed
  hit (the lower of two) makes the next attack a tick sooner.
- Charge variants fight as the charged weapon (the sim keeps no charges): uncharged tridents take the seas / swamp
  max and shot. Salamanders and the merfolk trident have no magic attack in the sim.

## 13. Npc attributes the encounter API carries (`src/engine/encounterapi.test.ts`)

- Flying (`NpcSpawn.flying`, also through `transformNpc`): the player's melee is refused unless the weapon is a
  halberd (combat interface polearm) or a salamander, magic specials of melee weapons included; spells and ranged
  attacks go through [W Kree'arra 15410457, Flying_(attribute) 15377914]. The refusal is the Aviansie's line with the
  npc's name, "The <name> is flying too high for you to attack using melee." [W Aviansie; UNVERIFIED for other npcs],
  on the tick the click is processed, before any walking (UNVERIFIED), and it ends the interaction. A scythe sweep or
  Shield Bash still hits a flying npc beside the target, as the Aviansie page says.
- `modifyIncoming` gets `IncomingHit`: a player melee hit's `meleeType` (style button or special) and every player
  weapon or spell hit's `attackBonuses` (worn stab / slash / crush / magic / ranged when the attack fired), so a cap
  can depend on them (the Hueycoatl tail's 9 when crush is the highest attack bonus). Thrall, poison and `damageNpc`
  hits carry neither.
- Elemental weakness (`NpcStatRow.weakness` in `src/shared/npcstats.ts`, from the infobox): a standard spellbook
  elemental spell of that element (strike to surge; `CombatSpell.element`) rolls `floor(attack roll x (100 + p) /
  100)` and adds `floor(base max x p / 100)` after every other magic damage step [W Elemental_weakness 15424726];
  the accuracy rounding is UNVERIFIED. Rows with one: Cerberus water 40, Kree'arra air 30, Sarachnis fire 40,
  Amoxliatl fire 30, the Hueycoatl's four forms earth 60, Bork earth 40, Dreadnoth fire 85, Xarth water 85. Powered
  staves and other spellbooks get nothing.
- Venom immunity (`NpcStatRow.immuneVenom`, infobox "Venom 100% resistance") is data only: no player weapon in the
  sim inflicts venom yet, so nothing reads it.
