# Yama, the Master of Pacts

Code: `src/content/yama/` (numbers in `data.ts`, tests in `yama.test.ts`). Sources:

- Recordings (Grid Master worlds: boss mechanics as live, player boosted), queried through the index, never played:
  - `replays/community/bosses/OSRS-Yama-3285-rev234-GridMaster` (rq file 80, 8 normal kills, t4022-7495)
  - `replays/community/bosses/OSRS-Yama-800-rev234-GridMaster` (rq 664, 6 normal kills)
  - `replays/community/bosses/OSRS-Yama-3386-rev235-GridMaster` (rq 321, 10 normal kills, then Catalyst and Familiar contracts)
  - `replays/community/bosses/OSRS-Yama-799-rev234-GridMaster` (rq 252: Divine Severance t2362-2604, Bloodied Blows
    t2852-3076, Glyphic Attenuation t3397-3582, Forfeit Breath t3730-3927, Sensory Clouding t4607-4812, Shard
    Acquisition t4966-5172)
  - `replays/community/bosses/OSRS-Yama-3389-rev235-GridMaster` (rq 226, 10 Familiar Acquisition kills)
  - Normal kills and one Oathplate Acquisition kill (t1214-1362: a crash 4 ticks after the P1 auto, four flares at P3
    slot 3) sit in `replays/community/bosses/OSRS-Araxxor-3347-rev235-GridMaster` (rq 140, 59 Yama adds);
    `OSRS-Doom-3340-rev235-GridMaster` (rq 242) holds Yama kills with no contract completion line. Not yet audited for
    the Oathplate shadow pools (no pool left on the crash centre tile in the short kill).
  - Official world, rev 243: `replays/bosses/yama/OSRS-Yama-Contracts-DivineSeverance-ForfeitBreath-SensoryClouding-BloodiedBlows-GlyphicAttenuation`
    ("the official contract recording": Divine Severance t95-820, Forfeit Breath t1080-1591, Sensory Clouding
    t1754-2363, Bloodied Blows t2608-3044, Glyphic Attenuation t3285-3965) and five single-contract fights, each one
    kill or a death (rev 243, transcripts in the same folder as the others):
    - `replays/bosses/yama/OSRS-Yama-Contract-DivineSeverance-Completion` (the whole kill, t185-1111: P1 t185-361,
      Judge t367-412, P2 t416-632, Judge t638-689, P3 t693-1104)
    - `replays/bosses/yama/OSRS-Yama-Contract-DivineSeverance-P2Death` (P1 t115-277, Judge t283-331, P2 t335-508, death)
    - `replays/bosses/yama/OSRS-Yama-Contract-GlyphicAttenuation-P1Death` (t39-171)
    - `replays/bosses/yama/OSRS-Yama-Contract-GlyphicAttenuation-P2Death` (P1 t126-267, Judge t273-309, P2 t313-380, death)
    - `replays/bosses/yama/OSRS-Yama-Contract-GlyphicAttenuation-P2Death-2` (P1 t155-366, Judge t372-425, P2 t429-543, death)
- Wiki: Yama (oldid 15414330) and Yama/Strategies (oldid 15424253), including its Contracts section.
- Cache: npc 14176 size 5, stand 12140 / walk 12141, stats 320/225/350/2500/210/250; Void Flare 14179 size 2, 140 hp;
  Judge of Yama 14180 size 3; meteor 14182 size 7; glyph locs 56335 (shadow) / 56336 (fire), 3x3, walkable.

## 0. Ids

Seqs: auto / snap 12144 (autos with delay 30), special 12145, melee 12146, portal 12147, stomp 12148, summon 12156,
despawn 12161; flares 12133-12136; player portal 12149, land 12152, stone hop 12196; Judge 69 / 9042. Spotanims:
ranged 3243 (on Yama) / 3244 (on you), magic 3246 / 3247, fire special 3253 + projectile 3254 + 3255 on you (sent
with the cast, delay 180), shadow special 3256 + 3257 + 3258 on you as it lands (absorbed too: 80 t4613, t4946, t5391,
t5863), meteor 3270 / 3272, stomp 3259 + projectile 3260 (cast + 2, end cycle 90, heights 10, slope 127, progress
150: 80 t5069, t5133) + 3261 on you, glyph immunity 3280 / 3281, waves 3265 / 3266, fire streak 3267, crash 3262 +
3252, flare blasts 3237 / 3238 (on you 3241 / 3242), Judge bomb 2855 / 1446 / 2856. Overhead lines: portal "Begone" /
"Enough." / "You bore me."; meteor "Colabi, infernus" / "Ven, estella infernus" / "Colabesur infernus" (10 recorded);
stomp "Ven, umbra eclipta" / "Umbra apprerendehe" / "Umbra, proriumpse". Yama's greetings as the fight starts are the
recorded lines.

## 1. Arena

Map square 6045, plane 0. Yama's SW tile (1501,10076) in every phase; you start at (1504,10086) and land after each
Judge on a random tile of x 1502..1504, y 10085..10087 (107 recorded returns, every tile 7-16 times). The floor
(`FLOOR_ROWS`) is the walkable collision of the square; the recorded waves cover it plus 35 tiles of the throne steps
(514). Glyphs (shape 10, rotation 2: 80 t4027): set A (1497,10084), (1507,10084), (1502,10072); set B (1495,10077),
(1509,10077) (every kill); A holds the element of the first special.

## 2. Attack cycle

- 2.1 P1: summon at T, glyphs at T+5, slots every 8 ticks from T+8 (every kill in 80 and 664). Slot 1 is a special,
  then 3 autos, then a special (contracts: 7 ticks, a special after 2 autos, 252 kills). The first auto is the
  element opposite the first special; after a special the autos are its element (fire = magic, shadow = ranged).
  Specials alternate. Verified against the recordings.
- 2.2 An auto glows on you (3244 / 3247) and hits 3 ticks later (478 recorded autos, all +3). Max 46 (contracts 53) [W]; blocked by prayer; melee hits the tick after
  its swing (80 t4293/4300/4307) and goes 6 through Protect from Melee (P3 22) [W]. P3 ranged / magic pierce 3 [W].
- 2.3 Melee stance: after a melee hit on him he walks to you; ranged / magic stance he stays [W]. Melee when you
  are in reach on a slot.
- 2.4 P3: slots every 7 from the landing + 6; slots 0 and 3 are shadow crashes, waves with slot 3, then a 10-slot
  cycle (crash, flares + auto, auto, crash, waves + auto, auto, crash + waves + auto, waves + auto, auto, auto). 80
  kill 1 (t4279-4405, the only kill past slot 13) has crashes after the 12144 on slots 0 / 3 / 7 / 10 / 13 (with the
  auto) / 17, waves on 3 / 11 / 13 / 14 and none on 17; kills 2-8 agree to slot 8. Past slot 18 UNVERIFIED. Autos
  alternate, starting with the element of the first special. In reach he melees and summons one shadow flare.
  Contracts (rev 243, 5 contracts, 150 slots; the cycle is the same in every one): crash casts on slots 0, 3 (an auto
  with the crash, not the cast), 7, 10, 13 (with an auto), 17, 20, 23 ...; waves on 1 and 11, 21 ... (both on the slot)
  and on 3, 4, 13, 14, 23, 24 ... (each wave 1 or 2 ticks after the slot, drawn per wave: 24 of 24 pairs); flares on
  slot 8, 18, 28 (two, 71 health each, shared element); Bloodied Blows instead every 5 slots from 3 (two, west pair
  then east pair, 71 health: t2899 / 2934 / 2969 / 3004). The mapanim delays of every wave fit the linear law of 4.2
  (offset 0 on all 514 tiles), so the "shifted column" of the wiki is the 1-2 tick spread of the two spawns.
- 2.5 Phase ends: below 2/3 and 1/3 hp (contracts 3/4 and 1/2) [W]; the portal came 6-15 ticks after the
  threshold in 47 recorded phase ends: the sim flags it on a slot and portals on the next (8-15). 50% damage
  resistance in between [W].

## 3. Glyphs

Stand on a glyph's centre: absorbed the next tick (80 t4034 -> t4035), immunity 10 ticks (t4035 -> fades t4045; rev 243
Divine Severance 11 of 11 fade at +10; Glyphic Attenuation 2: the fade line at +2 in 12 of 12 absorbs, a block still on
that tick, the wiki says 3) against that element's autos, specials, meteor / stomp and flare blasts. Fire: 2 / 6 / 9 / 12
damage by Yama's distance; shadow drains as much prayer [W] (x3 Glyphic), except 1 from 5 tiles out (49 shadow
glyphs in 43 duo kills: a fall of 1 in 24 of 33, never above 2 at that range; the one at 4 tiles fell 3, left). A used glyph stays used for the phase
in Normal (recordings); contracts bring it back 63 ticks after it was taken (rev 243: 63 in 35 of 35 respawns, the new
loc on the same tile; the Grid Master contract kills of 799 / 3386 / 3389 show none, so it dates after rev 235; Normal
has no rev 243 recording, UNVERIFIED there).

## 4. Specials and hazards

- 4.1 P1 special: projectile et 180 = lands 6 ticks after the cast (82 specials; contracts et 150 = 5). No
  unprotected normal hit was recorded: max 60 UNVERIFIED (contracts: 49, 70 and 84 recorded, the 84 in Glyphic
  Attenuation: max 84 UNVERIFIED). P2 Meteor Strike: npc at +2
  centred on you (gone 8 ticks later, 20 recorded), damage at +6 by distance from its centre: kills within 1, 80 at 2, 40 at 3 [W] (recorded 56 at 2
  t4179, 36 at 3 t5105), then "set alight" and 11 burns of 1, 4 ticks apart, from +7 (80 t4180-4220, t5479-5519).
  The run lock is simulated: your run goes off when the meteor's npc appears (+2) and comes back at +6 (`option_run`
  0 / 1: 7 of 8 meteors in 80, 2 of 2 in 664, 22 of 22 in rev 243); the "prevents you from running" line (80 t5104) is
  the answer to a run toggle during it, not sent on its own.
  Shadow Stomp: damage + 2-tick root at +5 (15 recorded), 60 max [W], prayer drain 10 UNVERIFIED.
- 4.2 Shadow waves: every floor tile's arrival in half ticks is linear (3265: 8 + (x-1490) + (y-10070); 3266:
  9 + (1513-x) + (y-10070); all 514 recorded delays of t4060 and t4195). Hit if you end the tick before its arrival on
  the tile (16 of 17 recorded hits; the arrival law is not settled by the duo recordings); 20 [W]; contracts 26-35 (25
  hits in rev 243, none below 26). Waves and crashes turn protection prayers off ("You've been injured...", recorded); the 1-tick lock is
  UNVERIFIED.
- 4.3 Shadow crash: fireballs at cast + 2, + 5, + 8 on your tile (3 tiles out on a cardinal line, 2 on a diagonal),
  their shadows 3 ticks later (recorded shapes and delays, 80 t5213-5222). The tile you stand on at the END of the
  converge tick decides it, the splat comes the tick after (22 of 26 still on a shadow tile then were hit at + 1; 1
  of 32 who stepped off during that tick; files 80, 664, 321, 252). 20 [W]; contracts up to 34 (252 t3902, t5155).
  A Glyph of Shadow absorbs it (252 t5072).
- 4.4 Hazard before each special after the first, sent two slots ahead (all 36 wave / streak starts in 80 / 664;
  when the portal takes the next slot the hazard still comes, 2 / 1 ticks before it): a wave 10 ticks before a shadow special or the flare snap (80 t4060 -> t4070), a fire streak set 9 ticks
  before a fire one (t4093 -> t4102); P2 two waves at -10 and -6 from both sides (t4195 / t4199 -> t4205) or one
  streak set. Contracts at 7 ticks: -9 / -5 / -8 (the official contract recording), and they follow the base cycle
  (specials at slot 1, 4, 7 ... of 7 ticks, shadow and fire strictly alternating from the first special) whatever the
  20-tick flares or the snap do to the real specials: Divine Severance, Glyphic Attenuation and Forfeit Breath all put a
  wave at +27 / +69 / +111 and a streak set at +49 / +91 / +133 from the summon (rev 243, seven phases). Streaks: 6-10 random rows (59
  recorded sets: 6 rows 7, 7 19, 8 22, 9 9, 10 2), each from a random edge, 3 ticks on the edge, then 1 tile, then 2
  a tick (80 t4093-4109). A streak hits you only if you stood still ("seared", recorded message, 15 dmg UNVERIFIED;
  contract hits 24-31: 29 / 31 in rev 243, 24 / 30 / 25 in 252).

## 5. Void flares

Summoned instead of the 1st or 2nd shadow special (2nd or 3rd when the phase opened with shadow) [W], once a phase,
2 ticks after a snap. Phase 1 takes either recorded pair, phase 2 the other (80 the first pair in P1 twice; the
official contract recording the second at t1162, t1836, t3367), one of each element. Contracts (rev 243, every snap of 11 fights):
the snap does not use up the shadow turn - the next special is shadow again - and it comes again before shadow turn
k + 2, k + 4 ... (S F S F between two snaps); a pair has 140 health in every contract, also Divine Severance, whose 20-tick
flares have 81; when a 20-tick flare stands on a pair tile the pair takes the other tiles (t293). A snap flare explodes 26 ticks
after spawning (8 of 10 recorded); P3 pairs 25 (80 t4335) and share one element (6 of 6 pairs), P3 melee flares are
shadow and explode at 17 (28 of 28 shadow); all P3 flares spawn at half health [W] (a contract's 71, not 70: 31 killing
hits capped at 71). A blast heals Yama the flare's
health left on its tick (80 t4098 heal 42) and hits you the tick after for 0.3 of that health + 0..2 (t4099 14; P3
heals 61 / 66 / 72 with hits 20 / 22 / 23; [W] 42-44 at full) - exact law UNVERIFIED.

## 6. Judge of Yama

The portal (slot), the teleport 6 ticks later to (1479,10077), the Judge at (1478,10098). The stones are hopped for
you on the recorded ticks (80 t4108-4122); the game needs a Jump click per stone. Until you stand on the last stone
(end of the tick before his attack) the Judge drops fire spells down the columns (visual here: they wait 2 ticks on
their spawn tile, then fall a tile a tick, 80 t4109 -> t4111); from then on bombs
on your tile (43 duo kills: his 3rd attack was a bomb 73 of 73 times with the player on the last stone or the
platform and spells 11 of 11 without; 1st and 2nd always spells; 4th on 337 of 337 bombs). At the recorded hops
that is spells on attacks 1-3, then a bomb every 5 ticks (attacks at land + 1, 5, 9, 13, 18, 23 ...: 80
t4109-4146), landing 4 ticks later (20 UNVERIFIED max). Cavern shake 5-7 on its 5th and 13th attack [W], the splat 2
ticks after the attack (80 t4126 shake -> 6 at t4128). 400 hp, prays ranged and your last style (melee first), you
always hit its max [W]. Its death returns you to the arena 9 ticks later and Yama to his tile (t4150 -> t4159).

Contracts (rev 243, 15 Judge phases, 143 attacks with bombs): attacks every 3 ticks from land + 1; the same spells
while you hop (attacks 1-4 at land + 1, 4, 7, 10, the first bomb at + 13 in the recorded hops, or one attack later
with a slower hopper), then exactly two bombs per attack: one on the tile you ended the tick before on (134 of 143)
and one on a random tile within 2 of it, any of the 25 (offsets seen all over -2..2, the same tile 9 times), not
clipped to the platform (18 of 286 off it). The cavern shake comes with every 5th attack (5, 10, 15) and splats 2
ticks later for 5-7 (every shake seen). No bomb hit was taken in the five contract fights bar 10s in Bloodied Blows
and Glyphic Attenuation (Wretched Strength's minimum): max 20 stays UNVERIFIED.

## 7. Contracts

Setup: Yama opens the setup screen directly (no chooser). Its Contract option holds Normal (the default) and
each contract; a value no longer listed runs Normal. Replays from the old chooser carry `fight: 'Normal'` /
`'Contract'` and still read as recorded (`readOptions` in `fight.ts`).

Every contract [W Strategies] [REC rev 243]: levels 400 / 402 / 247 / 275 / 241, max 53, 7-tick slots (first slot
summon + 8, later phases landing + 6), a special after every 2 autos, specials land in 5 (projectile end cycle 150),
thresholds 3/4 and 1/2 (the portal on the slot after the first whose hp reads at or under it: 6 of 8 phase ends checked),
glyphs back 63 ticks after they are used, hazards on the base cycle (4.4), the Judge of section 6, P3 of 2.4. A
contract's 20-tick flares come one at a time with no cast, round (1495,10081), (1507,10073), (1510,10081),
(1498,10073) (the next free one), fuse 25, and each restarts the count of autos before the next special (t108 flare,
autos t112 / t119, special t126). They run on one 20-tick clock through every phase and Judge (rev 243: 196 + 20 k
across all three phases of the completed kill, 108 + 20 k and 138 + 20 k in the others; rev 235: 13 mod 20 across six
kills), the first 8-27 ticks after the summon (offsets 8, 8, 11, 11, 16, 18, 19, 21, 23). Chat: "The Contract of X
burns up and Yama breathes a contented sigh..." as the fight starts and "Contract of X, fulfilled." with the success
count 5 ticks after the death animation (the Acquisition contracts' own names are not known, so they print neither).
Yama says one of four lines for six ticks over a fallen player ("The deal is done.", "Another day, perhaps.", "Another
day, another soul.", "Your soul was always mine."). Then:

| Contract | Simulated |
|---|---|
| Forfeit Breath | the run orb is the meter (no boss bar extra): standing or walking it falls 28 a tick, the regeneration gone (net, rev 243 t1080-1172: 39 idle, 12 walk ticks), running as usual (-70), and 100 (1%) per damage point taken; 0 kills you [W] (UNVERIFIED: no official-world recording reaches 0, and the Grid Master one, 252, reads 0 at t3907 and 24 at t3908 with the fight going on to its kill). Prayed autos through in P3 up to 6 (22 hits), none in P1 / P2. Hazards one phase ahead: P1 two waves (-9 / -5), P2 three (-9 / -5 / -1, sides alternating; t1260/1264/1268 -> t1269, t1302/1306/1310 -> t1311). The wiki's "1% every 4 ticks" does not fit the recording. |
| Glyphic Attenuation | 2875 hp, +666 defence except crush 80 (P3 108), glyphs 2 ticks (t145 absorb, fade line t147 in 12 of 12; the wiki says 3), 3x glyph penalty, melee through Protect from Melee up to 7 (24 hits), prayed P3 autos up to 4 (30 hits), specials up to 84 (UNVERIFIED max). Prayer-bonus effects (max hit and drain with the prayer bonus) are not simulated, no recording separates them. |
| Sensory Clouding | always melee stance (he walks to you from the summon and melees in reach; out of reach his autos stay ranged / magic), autos through prayer up to 3 in P1 / P2 and 9 in P3 (14 and 29 hits), lethal flares (UNVERIFIED: every recorded blast met a glyph), attack range -5 (a 10-tile weapon reached 5 and no further: target distance 1-5 here, 1-10 elsewhere; UNVERIFIED for "halved" on shorter weapons). |
| Divine Severance | protection prayers forced off 2 ticks after activation (the varbit drops 1 tick after it comes on, and the hit that tick is still blocked: 149 of 151 autos), autos fully blocked, flares (81 hp, every 20 ticks) plus the normal snap with 140-hp flares, lethal flares (UNVERIFIED). |
| Bloodied Blows | 3000 hp, 4 flares at the P1 / P2 snap (two at half health; the one official kill's snaps were preempted by the portal, UNVERIFIED), P3 pairs of 71 hp every 5 slots from slot 3, west then east pair (t2899-3004), prayed P3 autos up to 5 (18 hits). Wretched Strength: your successful hits have a minimum of (1 - your hp share) x their max (at 9-12 of 121 hp every hit over 10 was 52-59 of a top 65); Yama's own min hit = (1 - his hp share) x max (UNVERIFIED reading of the wiki). Void flares: "magic against flares not guaranteed to max" not simulated. |
| Acquisition (Catalyst / Worm / Shard / Oathplate / Harmony) | 4 flares, a one-set crash after each auto in P1 / P2 (252 t4966 kill: crash 4 ticks after each auto), 5 crash sets in P3 (no rev 243 recording of any of them: UNVERIFIED). Halved healing and the Oathplate shadow pools not simulated. |
| Familiar Acquisition | flares (81 hp) every 20 ticks on the clock above (rev 235: 13 mod 20 across six kills), autos up to 8 through prayer (226: 11 prayed magic hits, 5-8), consumables refused (the game's wording is in no recording: UNVERIFIED). Hazards one phase ahead as Forfeit Breath. |

Not settled by any recording, left as is: contract auto max 53 (unprayed autos seen 33 and 35), special max,
the meteor / stomp numbers of a contract, the 1-tick prayer lock after a wave or crash, Glyphic Attenuation's
prayer-bonus rules, Sensory Clouding / Divine Severance flare lethality, Normal's glyph respawn and snap element in a
rev 243 world (no Normal recording of that revision; the Normal snap keeps its turn here).

## 8. Solo

The game's fight is duo-focused; the sim is solo: Yama targets you only and the Judge's west pocket is yours.
