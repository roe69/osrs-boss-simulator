# Nex

The Ancient Prison under the God Wars Dungeon. Code: `src/content/nex/` (`data.ts` numbers, `fight.ts`,
`nex.test.ts`). One player; the fight is built solo and what grows with the team is listed under 9.

Sources:
- [R6] `replays/community/bosses/gwd/OSRS-Nex-806-rev234-GridMaster.bin`: 12 solo kills on a Grid Master world (the
  player is boosted, so kill length and player damage are not comparable; Nex's actions and timings are).
- [R7] / [R8] the `-807` / `-808` recordings of the same player: 15 + 11 kills, part of them with a second player.
- [R9] `replays/community/agility/BrimhavenArena/OSRS-Agility-BrimhavenArena-20241209T1036-rev227-Leagues.bin`: 3 solo kills
  on a Leagues world (t4004..t5400 and later), boosted like R6.
- [R10] `replays/community/bosses/OSRS-Nightmare-3284-rev234-GridMaster.bin`: 2 more Grid Master kills of the R6 player.
- `replays/community/misc/OSRS-NexFfa-*` (5 files) hold no kill seen from inside the chamber; not used.
- Search: every transcript under `replays/_transcripts/poh/` grepped for npc lines of ids 11278-11286 and 11294 (every
  rev's id form); see 10 for the result.
- The wiki: Nex oldid 15395228, Nex/Strategies 15429987, Fumus 15365819, Umbra 15365825, Cruor 15365818, Glacies
  15365820, Blood Reaver 15423769. The cache (OpenRS2 `DEFAULT_CACHE_ID`): npc, seq, spotanim and loc defs, map square
  45,81.

Ticks "+n" count from the say or seq that starts an action; "of N" counts recorded cases.

## 1. Chamber

- Region 11601 (45 << 8 | 81), plane 0. The floor is a ring round four pits with a 3-wide cross of bridges, x
  2913..2938, y 5190..5216; bridges x 2924..2926 and y 5202..5204 [cache collision]. The player enters through the
  barrier at (2909, 5202) and stands on (2914, 5203) when she appears [R6 kill 1]. The barrier is a multiloc (42967,
  varbit 13184); the sim draws the form at 0, Ancient Barrier 42937, clickable with no effect (its form in a fight: UNVERIFIED).
- Nex's SW tile (2924, 5202), the centre of the cross, facing west [R every kill]. Mages on the corners [R]: Fumus
  (2913, 5215), Umbra (2937, 5215), Cruor (2937, 5191), Glacies (2913, 5191), facing 1792 / 256 / 768 / 1280.

## 2. Npcs

| Npc | id | size | level | hp | att / str / def / rng / mag | speed | max hit |
|---|---|---|---|---|---|---|---|
| Nex | 11278 | 3 | 1001 | 3400 | 315 / 200 / 260 / 350 / 230 | 4 | 33 magic, 60 ranged, 27 melee |
| Fumus, Umbra, Cruor, Glacies | 11283-11286 | 1 | 285 | 500 | 1 / 1 / 200 / 1 / 200 | 5 | 29 magic |
| Blood Reaver (Nex's) | 11294 | 2 | 161 | 150 | 1 / 1 / 100 / 1 / 190 | 5 | 20 magic |

Levels from the cache = the wiki. Nex's forms [cache]: 11279 spawning (no Attack op), 11278, 11280 soul split, 11281
deflect melee, 11282 dying; one stand 9177 and walk 9175. Nex's bonuses [W]: attack +200 melee, +100 magic, +150
ranged; defence +40 stab, +140 slash, +35 crush, +300 magic, ranged +190 / +190 / +150 (light / standard / heavy). Mage
defences [W]: each +150 magic and one weak style: Fumus stab +25, Umbra ranged +25, Cruor slash +25, Glacies crush +25.
Specials' max hits [W infobox]: Smoke Dash 50, Shadow Smash 50, Containment 60, Ice Prison 75; Blood Sacrifice 50 (the
Strategies page; the infobox says 80); wrath 50.

Seqs [cache, all on framemap 1980; R ids]: stand 9177, walk 9175, dash 9178, turmoil 9179, melee 9180, blast 9182 (spawn
and Embrace Darkness), siphon 9183, death 9184, smash 9186 (Shadow Smash and Containment), spin 9187, casts 9189 / 9188.
Mages: human stand 808, cast 1979, death 836. Reaver: stand 9195, walk 9193, attack 9194, death 9192.

## 3. Intro and phases

- Intro [R6 12 of 12, R7 / R8 the same]: "AT LAST!" +0 (seq 9182, sound 5303); "Fumus!" +5, "Umbra!" +9, "Cruor!" +13,
  "Glacies!" +17, each mage appearing that tick (seq 1979, spotanim 409, sound 198, a leech projectile 2010 to Nex)
  while Nex faces it and casts 9189 / 9188 in turn; "Fill my soul with smoke!" +21, when she becomes 11278 and
  attackable; her first action, Choke, +25. Attacks on +22..+24 get "Nex is immune to your attacks!" and do nothing
  [R6-R8 43 messages, all on those ticks; first damage +27].
- Phases: smoke, shadow, blood, ice, Zaros. Each starts with its say ("Darken my shadow!", "Flood my lungs with blood!",
  "Infuse me with the power of ice!", "NOW, THE POWER OF ZAROS!") and, for the first four, the phase's mage casting the
  leech at her; the first action is +4 [R6-R8 113 of 148 phase starts; 5-10 in most of the rest].
- Thresholds [W; R6 headbars 96 / 72 / 48 / 24 of 120 on the call tick]: at 2720 / 2040 / 1360 / 680 hp she says "<mage>,
  don't fail me!" and that mage becomes attackable and casts at the player from +3, every 5 ticks [R6 kill 1].
  Before that a mage takes no damage ("Fumus is currently immune to your attacks." [R]).
- Below the threshold she takes up to 170 more and is then immune until the mage dies [W changes "up to 170 extra
  damage"; R6-R8 "Nex is immune to your attacks!" at headbar 90 / 66-69 / 42-45 / 18-21 of 120].
- The mage dies (seq 836), the next phase's say is the tick after [R6 12 of 12 per mage], the mage is removed 2 ticks
  after its death [R6].
- Zaros: with the say, seq 9179, spotanim 2016 and a 500 heal [R6 hitsplat 500, headbar 22 -> 40; W].

## 4. Attacks

- One action every 4 ticks [W; R6]. A special is every sixth action: special, five attacks, special [R6 every phase of
  12 kills]. Each phase's two specials alternate; smoke always opens with Choke, the others with either [R6].
- In melee range she swings (seq 9180, crush, the hit on the swing tick), at most three times in a row, then casts [R6-R8
  melee runs between other actions: 87 of 1, 60 of 2, 76 of 3, 2 longer; after a run of 3 a cast 55 times, a special
  21]; a stall of 6 ticks or more after the third swing resets the count [W "mage skip"]. R9 (older, Leagues) has
  runs of 4..12 swings 4 ticks apart, so this rule is UNVERIFIED there (8). Otherwise the phase's spell:
  smoke 1997 (seq 9189), shadow 1999 ranged (9189), blood 2000 (9188), ice 2004 (9188), Zaros 2007 (9189) [R].
- Fly [R6-R8 42 cases, R9 16]: when she has not acted (attack, special, phase say) for 9 ticks or more (9..20, never
  fewer in 58;
  W "not in combat for at least 8 ticks") and cannot attack, she teleports with an exact move over 30 cycles and seq
  9187 next to the player (0..4 tiles from the recorder after it). With the player under her she flies to the centre
  [R6 t2828, after 8 ticks under her near the west edge; W], from the centre to a bridge [W]. The player's attack on her
  stops [W].
- Poison [W infobox "Poisonous Yes (8)"; R7 t144, t3897, t6126, R8 t2101 "You have been poisoned!" on landed smoke
  hits, poison varp 0 -> 40]: her landed smoke magic poisons for 8, Fumus' smoke barrage for 4 [W Fumus].
- Turmoil leech [R6-R8: 22 of 92 landed Zaros melees on the recorder, R6 7 of 42, R7 14 of 44, R8 1 of 6; none on magic]:
  1 in 4 landed Zaros melee hits send projectile 2010 from her (cycles 0 -> 30, heights 190 -> 120, slope 3) and the tick
  after Attack, Strength, Defence, Ranged and Magic are each 2 lower [R7 t3769, t4195, t4199, t5939, t7267, R8 t3704].
- Freezes: no new freeze while frozen or for 5 ticks after one ends [W Freeze, Immunity].
- Flight [R 1297 projectiles at the player]: launch 46, slope 5, progress 84; end = 36 + 10 per tile of Chebyshev
  distance from her centre tile, at least 60. The hit is floor((end + 14) / 30) ticks after the cast (60 / 66 -> 2,
  76..96 -> 3, 106..126 -> 4, 136 / 146 -> 5); the Zaros spell lands one tick later (60 -> 3, 136 -> 6). Heights: smoke
  100 -> 96, shadow 140 -> 130, blood 50 -> 40, ice 60 -> 50, Zaros 100 -> 96.
- Sounds [R sound_area]: smoke 5256, shadow 5200, blood 5302, ice 171, Zaros 5285 (range 15).
- Through prayer [W Strategies]: melee keeps 20% (34% in the Zaros phase), magic 50% (34% in the blood phase), the
  shadow phase's ranged 50%.
- Every heal splat on her comes with sound 5281 (range 9) on her centre [R7 168 of 184].
- Blood barrage heals her 1.15x the damage, floored [R6 33 of 33: 13 -> 14, 12 -> 13, 14 -> 16, 9 -> 10]. Ice barrage:
  half the damage off prayer, a 15-tick freeze without Protect from Magic [W]. Zaros magic: 5 prayer off on a hit [W].
- Mages [R]: Fumus smoke barrage 390 (launch 51, heights 172 -> 124, slope 16, progress 64, end 46 + 10 per tile, at
  least 60) and Glacies ice barrage 368 (heights 172 -> 0) land floor((end + 14) / 30) ticks later; Umbra (impact 383)
  and Cruor (impact 377) send no projectile, impact delay 60, hit 2 ticks after the cast. Cast sounds 183 / 178 / 106 /
  171. Glacies freezes 6 ticks even through Protect from Magic [W].

## 5. Specials

| Special | Say | Recorded | Next action |
|---|---|---|---|
| Choke | Let the virus flow through you! | seq 9188, sound 5211; +1 "You become surrounded by smoke clouds!", coughs +2 / +5 / +8 ("*Cough*" over the player [R7 t5579, t5582, t5585], spotanim 1103 height 160, the player's sound 5213, Prayer and Ranged -4 each [R7 t123, t525, t901, t1260]), +11 "The smoke clouds around you dissipate." [R6-R8 44] | +4 |
| Smoke Dash | There is... / NO ESCAPE! (+5) | seq 9178 (delay 80); +2 she faces the bridge; +5 she jumps to that bridge's end (SW 10 tiles from the centre) facing back in (east end 512, west 1536, north 0, south 1024); +6 exact move back to (2924, 5202) over 60 cycles [R6-R8 37]. The bridge is random, not the player's: E 13, S 9, N 8, W 7 with the player on the west bridge in nearly all, which fits even odds (chi-square 2.2 on 3 degrees of freedom), so each bridge is 1 in 4 | +12 |
| Shadow Smash | Fear the shadow! | seq 9186; Shadow loc 42942 (1x1) under the player; +4 it goes, map anim 383 and sound 5220 on its tile, and a player who started +4 on it takes the hit with "Nex's shadow consumes you!" [R6-R8 39; 5 hits 33-41, all on the loc's tile] | +8 |
| Embrace Darkness | Embrace darkness! | seq 9182, sound 5240, "Darkness begins to surround Nex."; see 5.1 | +4 |
| Blood Sacrifice | I demand a blood sacrifice! | "marked ... RUN!", sound 5223; at +6 escaped when 7+ tiles from her footprint (edge to edge) where the player stood at the end of +5 [27 of 27]; else at +6 seq 9188, sound 5182, projectile 2002 (her flight, heights 50 -> 40), impact 2003 at its end and the hit hitTicks(end) later [R6 t297 end 106 -> +10, t2117 96 -> +9, t3679 60 -> +8], healing her 1.5x [R6 24 -> 36, 30 -> 45] | +7 escaped, +10 hit [13 of 13] |
| Blood Siphon | A siphon will solve this! | seq 9183, spotanim 2015; one reaver (spotanim 2017, sound 4497 on its tile [40 of 43]) attacking from +1 every 5 ticks; see 5.2 | +10 |
| Containment | Contain this! | seq 9186; +5 stalagmites 42943 on the 5x5 ring round her, sound 5199, "Nex's icicles spike you to the spot!" and prayers off for a player in the ring; +6 the hit [6 of 6, 33-49]; +15 they go and the caught player's first step is +15..+17 [6 of 6] [R6-R8 47] | +7 |
| Ice Prison | Die now, in a prison of ice! | seq 9188, projectile 2006 (heights 30 -> 20), sound 5244; when it lands (+2..+5 by distance) stalagmites 42944 on the 8 tiles round the player, "trapped in an ice prison", "can't use protection prayers"; 8 ticks later they shatter, 9 ticks later the hit [R6-R8 38 traps: trap +2 -> +10 / +11, trap +5 -> +13 / +14]. The trapped player cannot break their own prison: each click on a stalagmite gets "You're frozen and unable to free yourself!" [R6-R8 12 of 12 clicks, R6 t364]; only another player's stab / crush attack breaks it [W; R8 "You manage to destroy the icicle!"], so solo it always shatters | +8 |

### 5.0 The drag

"Nex draws you in..." [R7 t5640, the one recorded case, 8 ticks after "Fumus, don't fail me!" with the player 6 tiles
from her centre, between two of her casts]: the player moves to the tile 2 out from her centre on the line to them
((2915, 5211) -> (2914, 5207), her centre (2914, 5205)) by an exact move over 30 cycles with seq 7208 and their sound
3537, and takes a hit (11, through Protect from Magic); +1 protection prayers go off with "You've been injured and
can't use protection prayers!"; a walk click on +2 was refused and the player's attacks went on from +3; Protect from
Magic worked again when clicked on +6. W: a player within 6 tiles, 1 in 4 without Protect from Magic, 1 in 8 with it.
The sim rolls it once per smoke phase, 8 ticks after Fumus is called.

### 5.1 Embrace Darkness

From +1 a charge goes up 1 each tick the player starts within 2 tiles (Chebyshev) of her centre and down 1 otherwise,
held to 0..9. Reaching 8 the first time prints "The darkness starts to engulf you!" with no hit that tick; after that
every tick at 8 or more hits 9-17 through prayer. It ends at +31 with "The darkness recedes." (13 of 37), or on the tick
Umbra dies (23 of the other 24, the last on the next phase's say); her next special (+24) does not end it. Every engulf and darkness splat in R6 t250, t2062,
t4402, R7 t223, t3545, R8 t1180 fits (R7 t3545: in from +8, out two ticks at +15 / +16, engulfed +19).

The screen: from +1 every tick the game runs clientscript 5313 with 20 per tile of Chebyshev distance from the player's
tile at the tick start to her centre, held to 50..200, and 255 with "The darkness recedes." [R6-R10 707 ticks: 613
exact, the rest one tile off, the recorder's tile lagging]. 5313 stores it in varc 550; 5312, on godwars_overlay's
DARKNESS component (a filled black rectangle over the view, transparency 255 at load), steps that component's
transparency 1 toward varc 550 per run [clientscripts and interface 406 of the 2026-12-11 live game cache]. The sim
draws black at opacity 255 - that value (`setScreenDarkness`), eased 1 per client cycle (20 ms).

### 5.2 Blood Siphon

Player hits that land +2..+9 heal her instead [R6-R8 43 siphons: 0 damage and 36 heal splats on +2..+6, 7 damage and 11
heals on +7..+9, 3 of those damage after the reaver died, damage again from +10; +0 / +1 mostly damage], and only while
the reaver lives [R7 t1444, R8 t1271: reaver gone by +4, damage on +7 / +8]. The reaver appears on a random tile, its
centre 0.5..9.5 tiles from hers [43 of 43], not next to the player (0..19 tiles from them); a dead one goes +3 with
sound 5206 [R7 t4039, R8 t1271]. A reaver still alive at the next siphon is consumed [R7 t1444, t4039, t5798, t7147]:
projectile 2009 (cycles 30 -> 90, heights 50 -> 190, slope 5) to her and sound 5237 (delay 30) on the say, death seq 9192
and sound 5206 at +2, its hp (150 in all four) healed at +3, gone +5.

## 6. Zaros curses and wrath

- Soul split (11280) from her first Zaros attack (+4..7), deflect melee (11281) four attacks later, none (11278) four
  after that, repeating [W; R6 16-tick steps, 37 of 37]; each change with sound 5214 (range 15) on her centre [R7 39].
- Headicons: each form's npc def carries its curse [C op 102, all headicons_prayer sprite 440]: 11280 soul split
  frame 11, 11281 deflect melee frame 15, 11282 wrath frame 10 (checked by eye); 11278 none. The sim sets the icon with
  every form change.
- Soul split: each of her hits that lands sends projectile 2009 from the player (cycles 0 -> 60, heights 120 -> 190) and
  heals her the damage the tick after [R6-R8 131 projectiles; 6 -> 7, 7 -> 8, 11 -> 12, 13 -> 15].
- Wrath [R6-R8 36]: at 0 hp "Taste my wrath!" and form 11282; +1 death seq 9184; +4 the cloud 2013 on her centre, sounds
  5236 (delay 60) / 5241 (delay 90), bolts 2012 (cycles 0 -> d, slope 32, heights 0) with a small cloud 2014 at delay d on
  the 8 tiles 3 out (SW 4, S 8, SE 12, W 16, E 20, NW 24, N 28, NE 32) and clouds alone (delay 36) on the 4 diagonals 2
  out, only on floor tiles; +7 she is gone and a player within 3 tiles of her centre takes the hit [25 of 25 hits at
  distance 2 and 3, 26-43; none of 11 at 4 or more].

## 7. Options and practice

Start phase (Smoke default; a later phase starts with the earlier mages gone and her hp at the previous threshold),
Intro (the 21-tick mage calls, on by default). Practice: a jump to each phase, "Special attack next", "Drag now",
"Heal Nex".
Presets: Twisted bow / masori (the wiki's ranged setup) and Osmumten's fang / torva with a zaryte crossbow swap.

## 8. UNVERIFIED

Each line says what would settle it.

- Smoke Dash: the hit on everyone in the 3-wide strip from the end to the centre on the +6 tick. A recording with the
  player standing on the chosen bridge as she returns.
- Choke: the virus spreading to players next to the infected one (team only). A duo recording with both players
  adjacent at the say.
- Drag: when it is rolled (here once per smoke phase, 8 ticks after Fumus is called), its 15 max hit (one hit, 11) and
  the prayer lock through +5. More drag cases; the official worlds' recordings of a smoke phase with the player within
  6 tiles.
- Fly: the landing tile (here a random free spot 1..3 tiles from the player; recorded 0..4 from the recorder, whose tile
  lags) and the hits she ignores during it (here those landing on the fly tick; W "immune to any hits in process"). A
  recording with player hits in flight as she flies.
- She sometimes runs in toward the player on an attack slot instead of casting from range (R6 kill 1 t170, t203, t207);
  the sim casts whenever the player is in range and sight. The rule needs many more official-world solo kills.
- Shadow shots: 60 at melee range and 5 less per tile of edge distance, at least 10 (W: "more damage the closer"). An
  official-world shadow phase with unprayed hits at several distances (Grid Master damage is boosted).
- Ice Prison: protection prayers off for 5 ticks, so Protect from Missiles can halve the shatter (W); Containment's
  prayer lock length (kept through its hit). A recording with a prayer click inside the prison.
- Deflect melee: melee does her no damage and a tenth comes back (two recorded "deflects your damage back" messages,
  boosted damage). An official-world melee hit into deflect melee.
- Soul split's heal = the damage (the boosted recorder's splats read 1-2 under each heal). An official-world Zaros phase.
- Blood Siphon: the reaver tile (uniform within 9 tiles of her centre here) and the exact window edges (+2..+9 by the
  landing tick; the game may decide it on the attack tick). Many more siphons.
- Blood Sacrifice's prayer drain (a third, W) and its 50 max (the infobox says 80; recorded hits 24-34 settle neither).
  An official-world failed sacrifice with prayer readings.
- Fumus' poison for 4 (W infobox only; no recorded onset from him).
- The darkness screen: how often the game's layer steps (here 1 per 20 ms) and whether it covers hitsplats and
  headicons (here under them). The layer's timer listener in the cache, or a video of the fight.

Team scaling (all UNVERIFIED, the fight is solo): the reaver count (one solo and duo [R6-R8 43 of 43], up to eight with
team size [W]), Nex's retargeting and the "lowest defence roll" pick for Choke and Blood Sacrifice [W], the virus
spreading between players, the 3x3 splash of her blood barrage, breaking a teammate's Ice Prison, Nex's hp (3400 solo
[R6 headbars]).

## 9. Needs from the engine

None. The curse headicons (6) and the Embrace Darkness screen (5.1) are in, so the encounter is tagged Available; the
open detail is the UNVERIFIED list in 8. Still UNVERIFIED there: the darkness layer's easing rate (5312 is taken to run
once per client cycle; its listener was not traced) and whether the game draws it over hitsplats and headicons (the
sim draws it under them).

## 10. Recording search

Every transcript in `replays/_transcripts/poh/` (3238 files) was grepped for npc lines of ids 11278-11286 and 11294 in
every rev's id form. Hits: the three `OSRS-Nex-80{6,7,8}` Grid Master files (R6-R8), the Brimhaven agility Leagues
session (R9, 3 kills) and the Nightmare Grid Master session 3284 (R10, 2 kills); R9 and R10 were found only by this
search. The five NexFfa files hold no npc line of these ids. R9 was checked for
the fly (16 cases, all 9+ idle ticks) and the melee runs (see 4), R10 for the fly (1, 10 idle ticks), the melee runs
(at most 3) and a smoke poison onset (t955); their other numbers were not re-measured.
