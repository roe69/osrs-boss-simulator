# Reading the OSRS cache in the browser (OpenRS2)

Research spec for the sim's cache layer. Everything below marked "verified" was checked on 2026-10-28 with
real HTTP fetches against archive.openrs2.org and a throwaway Python decoder (not in the repo). Format
maths come from RuneLite's cache module (BSD-2), pinned to runelite/runelite commit
`71250e778a9f3c6e8abc06abc9a4112f7051743a` (2026-10-27); every file used is listed in "RuneLite sources" at
the end and must be credited in `THIRD-PARTY-NOTICES.md` when its maths are ported. Anything not checked is
marked UNVERIFIED.

## 1. Which cache

- `https://archive.openrs2.org/caches.json` (CORS `*`, `Cache-Control: max-age=900`): 2669 entries, 700 with
  `game == "oldschool"`. Filter `game=oldschool, environment=live, language=en`, take the newest `timestamp`.
- Latest valid one on 2026-10-28 is **2746** (build 241, 2026-10-20T09:00Z, 25/25 indexes, 120049/120049
  groups valid, `disk_store_valid: true`). Previous: 2740 (2026-10-14), 2735, 2727 (all build 241).
- `keys`/`valid_keys` are 0 for every oldschool cache after **2499** (2026-03-18, last with 2868 keys). See XTEA.
- Pin the cache id in the build (a constant, e.g. `CACHE = 2746`); bump it deliberately. Unchanged groups are
  byte-identical across caches (verified: model 9319 in 2740 == 2746), so the IndexedDB key uses the group CRC.

## 2. Endpoints (all verified)

Base `B = https://archive.openrs2.org/caches/runescape/<id>` (the path says `runescape` for OSRS too).

| URL | Returns |
|---|---|
| `B/archives/<a>/groups/<g>.dat` | one group, raw JS5 container bytes (`application/octet-stream`, `Access-Control-Allow-Origin: *`, `Cache-Control: max-age=86400, public`, ETag) |
| `B/archives/255/groups/<a>.dat` | reference table (index) of archive `a`, as a container |
| `B/archives/255/groups/255.dat` | master index: 205 bytes, uncompressed container, 200 bytes data = 25 x (int32 crc, int32 version) for archives 0..24; absent archive = (0,0) |
| `B/keys.json` | XTEA keys, `[ ]` for 2746, CORS `*` |
| `B/disk.zip` | whole cache (200 OK, CORS `*`) - not for the browser (213 MB) |
| missing group | `404`, `Content-Length: 0`, still CORS `*` -> treat as "group absent" |

Traps:
- CORS preflight `OPTIONS` answers **404**. Only send simple GETs: no custom headers (no `Range`, no
  `X-*`), so the browser never preflights. `Range` is ignored anyway (verified: `Range: bytes=0-9` -> 200 full).
- No `Content-Encoding`; the data is already compressed inside the container.
- Latency is ~0.9 s per small request from this PC (5 samples 0.87-0.97 s); the 525 KB index-7 table took
  2.3 s. Fetch in parallel and cache everything. Browsers fetch it over HTTP/2 (CDP `response.protocol` = h2,
  2026-10-28); per-group time stayed ~0.3 s with 12 or 32 in flight, so the pool is 32 (cold boot 14.3 -> 8.5 s).
- Master CRC of archive `a` == CRC32 of the raw bytes of `255/a.dat` (verified for all 25). Group CRC in the
  reference table == CRC32 of the raw `.dat` bytes, `csize` == raw length, `usize` == decompressed length
  (verified on 9 groups across indexes 0,1,2,4,5,7,8,22). Use this to validate every download.

## 3. Archives in cache 2746 (verified from 255/a)

`proto 7` for all (ids/counts are big-smarts). `flags`: 1 = names, 4 = sizes (2 = whirlpool digests, 8 =
uncompressed CRCs: not set in any OSRS table).

| a | RuneLite `IndexType` | groups | max id | files | ref table bytes | flags | sim needs |
|---|---|---|---|---|---|---|---|
| 0 | ANIMATIONS (frames) | 11307 | 14927 | 219768 | 100343 | 4 | yes |
| 1 | SKELETONS (framemaps) | 2786 | 2786 | 2786 | 20634 | 4 | yes |
| 2 | CONFIGS | 41 | 73 | 203928 | 1355 | 4 | yes |
| 3 | INTERFACES | 980 | 979 | 26834 | 11098 | 4 | no (own UI) |
| 4 | SOUNDEFFECTS (synth) | 12845 | 12844 | 13004 | 95016 | 4 | yes |
| 5 | MAPS | 2950 | 25287 | 14782 | 27728 | **4 (unnamed)** | yes |
| 6 | MUSIC_TRACKS | 892 | 896 | 892 | 13169 | 5 | later |
| 7 | MODELS | 62714 | 62775 | 62714 | **525411** | 4 | yes |
| 8 | SPRITES | 8704 | 8803 | 8704 | 77607 | 5 | yes |
| 9 | TEXTURES | 1 | 0 | 215 | 67 | 4 | yes |
| 10 | BINARY | 4 | 3 | 4 | 121 | 5 | no |
| 11 | MUSIC_JINGLES | 316 | 886 | 316 | 3157 | 4 | later |
| 12 | CLIENTSCRIPT | 10187 | 10196 | 10187 | 113622 | 5 | no |
| 13 | FONTS | 21 | 6315 | 21 | 311 | 5 | maybe |
| 14 | MUSIC_SAMPLES (Ogg Vorbis) | 612 | 612 | 612 | 6120 | 4 | later |
| 15 | MUSIC_PATCHES | 192 | 303 | 192 | 1511 | 4 | later |
| 17 | (2 groups, 3185 files) | 2 | 3 | 3185 | 795 | 4 | no |
| 18/19/20 | WORLDMAP_* | 2106/54/2106 | | | | 4 | no |
| 21 | DBTABLEINDEX | 156 | 271 | 309 | 1805 | 4 | no |
| 22 | ANIMAYAS (skeletal anims) | 1059 | 1058 | 1059 | 11236 | 4 | **yes (Sol, Ocellus)** |
| 24 | GAMEVALS (names) | 14 | 15 | 181897 | 2523 | 4 | dev only |

16, 23, 25 are absent. Index 14 groups start with `OggS`-less Vorbis setup bytes (`0xaa "BCV"` codebook
magic seen at offset 1) - music only. Index 4 has Vorbis sound effects too (section 11).

## 4. Container format (RuneLite `fs/Container.decompress`, verified)

```
u8  compression   0 none, 1 bzip2, 2 gzip
i32 clen          length of the (compressed) payload
[i32 ulen]        only when compression != 0
payload[clen]     XTEA would cover payload (+ulen) - unused now
[u16|i32 version] optional trailer; 0 bytes on every group fetched here
```
- bzip2 payload has **no `BZh` header**: prepend `"BZh1"` before decoding.
- gzip payload is a normal gzip member (`1f 8b`); `DecompressionStream('gzip')` works.
- Seen: bzip2 for archives 0-2 ref tables, 17, 18, 24 and for config (2), sprites (8), anims (22) groups;
  gzip for models (7), frames (0), framemaps (1), maps (5), synth (4), textures (9). Decide per byte, never per index.
- The browser has no built-in bzip2: ship a small bzip2 decoder (write our own from the bzip2 spec; it is
  needed for every config group and sprite).

## 5. Reference table (RuneLite `index/IndexData.load`, verified on all 22 present tables, 0 bytes left over)

```
u8 proto (5..7); if proto>=6: i32 revision; u8 flags
count = proto>=7 ? bigsmart : u16
ids: delta-coded, count entries (same int type)
if flags&1: i32 nameHash per group
i32 crc per group
if flags&8: i32 uncompressed crc per group      (not present in OSRS)
if flags&2: 64-byte whirlpool per group          (not present)
if flags&4: i32 csize, i32 usize per group
i32 version per group
fileCount per group (bigsmart/u16)
file ids per group, delta-coded
if flags&1: i32 nameHash per file
```
`bigsmart`: if top bit of next byte set, `i32 & 0x7fffffff`, else `u16`. Name hash = Java `String.hashCode`
of the lowercased name (`h = h*31 + c`), only needed for named archives (6, 8, 10, 12, 13).

### Group -> files (RuneLite `fs/ArchiveFiles.loadContents`, verified)
A group with one file is that file. Otherwise: last byte = `chunks`; before it `chunks * nFiles` i32 deltas
(running sum per chunk = that file's chunk size); data is chunk-major from offset 0. File order = the file id
order in the reference table, so a multi-file group needs its table (configs, frames, maps, textures, gamevals).

## 6. XTEA: gone for maps

- Since RuneLite "cache: update 237" (commit c2e1eb3abf, 2026-03-24, `region/RegionLoader.java`) maps are not
  named `m<x>_<y>`/`l<x>_<y>` any more. Index 5 group id = region id `(x<<8)|y`, 5 files `0..4`
  (2949 groups have exactly files 0-4, one has 0-36), no key.
- Verified: region 9551 file 1 (locs) decodes with no key and consumes exactly 12395/12395 bytes;
  `keys.json` is `[ ]`. The sim needs no XTEA code. (Older caches <= 2499 would; ignore them.)

## 7. Config archive 2

Group = config type (RuneLite `ConfigType`), file = id. Group sizes (csize, verified):

| group | type | files | csize | sim needs |
|---|---|---|---|---|
| 1 | underlay (flo) | 256 | 1033 | yes |
| 3 | identkit (idk) | 307 | 1280 | yes (player body) |
| 4 | overlay | 659 | 3028 | yes |
| 6 | loc (object) | 63256 | 614790 | yes |
| 9 | npc | 16772 | 415846 | yes |
| 10 | obj (item) | 34732 | 687159 | yes (equipment) |
| 11 | param | 2774 | 2704 | optional |
| 12 | seq | 15156 | 281288 | yes |
| 13 | spotanim | 4444 | 27802 | yes |
| 14 | varbit | 19631 | 47471 | no |
| 34 | struct | 4045 | 138914 | no |

All configs are opcode streams terminated by opcode 0. Strings are cp1252, 0-terminated. Shared readers:
`u8 u16 i32 s8 s16 u24`, `smart`s as in RuneLite `io/InputStream`:
`readShortSmart` (b<128 ? b-64 : u16-0xC000), `readUnsignedShortSmart` (b<128 ? b : u16-0x8000),
`readUnsignedShortSmartMinusOne`, `readBigSmart2` (top bit -> i32&0x7fffffff, else u16 with 32767 -> -1),
`readUnsignedIntSmartShortCompat` (sum of ushortsmarts while each == 32767), `readParams` (u8 n; each: u8 type,
u24 key, type 1 string / 2 long / else i32).

### npc, group 9 (`loaders/NpcLoader.java`, rev >= 233 branch) - verified: all 16772 decode, 0 failures
1 u8 n, n*u16 models | 2 name | 12 u8 size | 13 u16 stand | 14 u16 walk | 15 u16 idleRotL | 16 u16 idleRotR |
17 u16 walk, walk180, walkL, walkR | 18 u16 category | 30-34 op string ("Hidden" = none) | 40 u8 n, n*(u16 find,
u16 replace) recolour | 41 same retexture | 42 u16 fullRecolor | 60 u8 n, n*u16 chathead | **61 u8 n, n*i32 models**
| **62 u8 n, n*i32 chathead** | 74-79 u16 stats (att, def, str, hp, range, mage) | 93 no minimap | 95 u16 combat |
97 u16 widthScale | 98 u16 heightScale (128 = 1.0) | 99 renderPriority=1 | 100 s8 ambient | 101 s8 contrast |
102 u8 bitfield, per set bit (bigsmart2 archive, ushortsmart-1 sprite) headicons | 103 u16 rotationSpeed |
106 u16 varbit, u16 varp, u8 n, (n+1)*u16 morph ids | 107 not interactable | 109 no rotation flag |
111 renderPriority=2 | 114 u16 run | 115 4*u16 run set | 116 u16 crawl | 117 4*u16 crawl set |
118 like 106 plus u16 default before n | 122 follower | 123 lowPriorityFollowerOps | 124 u16 height |
126 u16 footprintSize | 129, 130 (idleAnimRestart), 145 flags | 146 u16 overlapTint | 147 zbuf off |
249 params | 251 u8,u8,string subop | 252 u8,u16,u16,i32,i32,string cond op | 253 u8,u16,u16,u16,i32,i32,string.
Models in current data use **opcode 61 (int ids)**; do not assume u16 model ids anywhere.

### seq, group 12 (`loaders/SequenceLoader.java`, rev226 branch) - verified: all 15156 decode
1 u16 n, n*u16 frameLengths (client cycles, 20 ms, 30 per tick), n*u16 frame lo, n*u16 frame hi
(`frameId = hi<<16 | lo`; group = frameId>>16 in index 0, file = frameId&0xffff) | 2 u16 frameStep (loop
restart) | 3 u8 n, n*u8 interleave labels | 4 stretches | 5 u8 forcedPriority | 6 u16 leftHandItem |
7 u16 rightHandItem | 8 u8 maxLoops | 9 u8 precedenceAnimating | 10 u8 priority | 11 u8 replyMode |
12 u8 n chathead frames (lo then hi) | **13 i32 animMayaID** (skeletal) | **14 u16 n, n*(u16 frame, u16 sound id,
u8 weight, u8 loops, u8 range (tiles, 0 = local), u8 size (area inner radius))** frame sounds | **15 u16 mayaStart, u16 mayaEnd** |
16 s8 verticalOffset | 17 u8 n, n*u8 maya bone masks | 18 debugName string | 19 soundsCrossWorldView.
Trap: before rev 226 opcodes 13/14/15 meant sounds/maya/sounds; the current cache uses the rev226 meanings.
Counts: 14059 frame seqs, 1097 skeletal seqs. 0 seqs carry a debug name; names come from gamevals.

### spotanim, group 13 (`loaders/SpotAnimLoader.java`) - verified: all 4444 decode
1 u16 model (unused now) | 2 u16 seq | **3 i32 model** (all 4444 use it) | 4 u16 scaleXZ | 5 u16 scaleY (128 = 1.0) |
6 u16 rotation | 7 u8 ambient | 8 u8 contrast | 9 debugName | 10 not clickable | 40/41 recolour/retexture
(u8 n, u16 pairs) | 42 u16 fullRecolor.

### loc, group 6 (`loaders/ObjectLoader.java`; rev220 sound branch) - read only
1 u8 n, n*(u16 model, u8 type) | 2 name | 5 u8 n, n*u16 model | **6 u8 n, n*(i32 model, u8 type)** |
**7 u8 n, n*i32 model** | 14 u8 sizeX | 15 u8 sizeY | 17 not solid | 18 not blocking projectiles |
19 u8 wallOrDoor | 21 contouredGround=0 | 22 mergeNormals | 23 modelClipped | 24 u16 anim (65535 = none) |
27 interactType 1 | 28 u8 decorDisplacement | 29 s8 ambient | 30-34 ops | 39 s8 contrast | 40/41 recol/retex |
42.. 102 (see the loader; port every opcode including 77/92 morphs and 78/79 sounds), 249 params.
Decoder coverage of the whole group: UNVERIFIED (not run).

### obj (item), group 10 (`loaders/ItemLoader.java`) - read only
For equipment: 1 u16 / **44 i32** inventory model | 23 u16 maleModel0 + u8 offset / **45 i32 + u8** | 24/46 maleModel1 |
78/47 maleModel2 | 25/48, 26/49, 79/50 female | 90-93 / 51-54 head models | 13, 14, 27 s8 wearPos 1-3 |
40/41 recol/retex | 110-112 u16 resize | 113 s8 ambient | 114 s8 contrast | 249 params; full list in the
loader (it also has 4-8 2d zoom/rotation, 30-39 ops, 43 subops, 100-109 count objs, 161, 200-202, 251).
Coverage over all 34732: UNVERIFIED.

### identkit, group 3 (`loaders/KitLoader.java`)
1 u8 bodyPartId | 2 u8 n, n*u16 models | **5 u8 n, n*i32 models** | 3 nonSelectable | 40/41 u8 n,
(s16 find, s16 replace) | 60-69 u16 chathead | 70-79 i32 chathead.

### underlay 1 / overlay 4 (`UnderlayLoader`, `OverlayLoader`)
Underlay: 1 u24 rgb. Overlay: 1 u24 rgb | 2 u8 texture | 5 hideUnderlay=false | 7 u24 secondary rgb.
Colour -> HSL conversion as in `definitions/UnderlayDefinition`/`OverlayDefinition.calculateHsl`.

### param, group 11 (`ParamLoader`)
1 u8 type char | 2 i32 default | 4 not members | 5 default string | 7 long default | 8 u8 type id.

### gamevals, index 24 (`loaders/GameValLoader.java`) - dev tool, not shipped
Group = category (0 obj, 1 npc, 2 inv, 3 varp, 4 varbit, 6 loc, 7 seq, 8 spotanim, 9 dbrow, 10 dbtable,
11 jingle, 12 sprite, 14 interface, 15 varc); file = id; content = UTF-8 name (10/13/14 have structure).
Use it in a dev page to name ids; npc group is 96 KB, seq 94 KB, spotanim 30 KB.

## 8. Models, index 7 (`loaders/ModelLoader.java`; group = model id, 1 file, gzip)

Dispatch on the last two bytes:
| last 2 bytes | RuneLite | footer read from | footer layout |
|---|---|---|---|
| `FF FD` | `decodeType3` | len-26 | u16 verts, u16 faces, u8 texFaces, 7 x u8 flags (faceRenderTypes, priority(255 = per face), transparency, packedTransparencyGroups, faceTextures, vertexGroups(skins), animaya weights), 6 x u16 byte counts (vx, vy, vz, faceIdx, texCoordData, extra) |
| `FF FE` | `decodeType2` | len-23 | u16, u16, u8 texCount, 7 x u8 flags, 5 x u16 lengths |
| `FF FF` | `decodeType1` | len-23 | u16, u16, u8 texCount, 7 x u8 flags, 5 x u16 lengths; textured triangles with render types 0-3 |
| other | `decodeOldFormat` | len-18 | u16 verts, u16 faces, u8 texCount, u8 isTextured, u8 priority, u8 transparency, u8 packedTransparency, u8 skins, 4 x u16 lengths |

Verified census (cache 2746): Jad 9319 = type2 (3799 B gz, 7727 B raw), JalTok-Jad 33012 = type3 (9895 B, 33608
raw), healer 9326 = type2. Random sample of 150 ids + the 50 newest: **type3 142, type2 58, type1 0, old 0**;
type2 dominates ids < 30000, type3 above. Port all four (old/type1 are cheap, a full census is UNVERIFIED).

Data layout rules shared by all variants (port the offset arithmetic exactly; it is the whole format):
- Several cursors read parallel streams. Vertices: one flag byte per vertex (bit 1/2/4 = x/y/z delta present),
  deltas as `readShortSmart`, accumulated. Faces: one strip-type byte per face (1 = new triangle a,b,c from three
  smart deltas; 2 = reuse a,c, new c; 3 = reuse b,c; 4 = swap a,b, new c), indices accumulate (`last` += delta).
- `faceColors` are u16 HSL (6 bits hue, 3 sat, 7 light); `faceRenderTypes` bit 0 = flat shaded, bit 1 =
  textured (type2/old) ; `faceTextures` u16-1 (-1 none) and `textureCoords` u8-1 (type1/3).
- Type3 extras: per-vertex animaya bone weights (u8 n, n x (u8 bone, u8 scale)) when flag 7 is set, and after
  the main data `u8 hasOffsets` + one s8 `faceZOffsets` per face.
- Post-process exactly as `ModelLoader.load`: `computeNormals`, `computeTextureUVCoordinates`,
  `computeAnimationTables` (in `definitions/ModelDefinition.java`). Lighting/shading maths: `ModelDefinition`
  plus `models/VertexNormal`, `FaceNormal`, `JagexColor`.

## 9. Animations

### Frame-based (all Jad and Zuk seqs)
- Framemap = index 1 group `fm`, 1 file (`loaders/FramemapLoader.java`): `u8 n; n*u8 types; n*u8 count;
  counts*u8 vertex-group labels`. **Then a u16 animaya bone count** (0 for classic maps; RuneLite's loader stops
  before it). Verified: 61 sampled framemaps all have exactly 2 trailing bytes or a skeletal block; 1692 parses
  to 0 leftover with the u16. Types: 0 origin, 1 translate, 2 rotate, 3 scale (default 128), 5 alpha.
- Frame = index 0 group `frameId>>16`, file `frameId&0xffff` (`loaders/FrameLoader.java`): `u16 framemapId;
  u8 n; n*u8 flag` then smarts (`readShortSmart`) for each set x/y/z bit. When a non-origin transform follows
  skipped labels, insert the preceding type-0 label with (0,0,0) (see loader). Verified: all 16 frames of group
  7280 parse to exactly their length; every frame in a group shares one framemap.
- Apply per frame in label order (origin / translate / rotate / scale / alpha) as in RuneLite
  `definitions/ModelDefinition.animate`-style code: UNVERIFIED which RuneLite file holds the transform maths in
  the cache module (the client's `Model.animate` is not in the open source). Rotation angles are 0..2047 per
  turn (`models/CircularAngle`).
- Interleave (seq opcode 3) lists framemap labels the secondary (walk) animation owns - for moving attacks.

### Skeletal ("animaya", Sol Heredit and Ocellus) - header verified, body UNVERIFIED
- seq opcode 13 `animMayaID`: group = id>>16 in **index 22**, file = id&0xffff (always 0; verified for all
  1097). 1017 distinct groups referenced. Index 0 also has a group with the same number - not it.
- Group header verified on 6 seqs: `u8 version (1), u16 skeleton id (index 1 group), u16 start, u16 end`;
  start/end equal seq opcode 15 (0..90 frames for Sol idle 10874, Ocellus P1 idle 14804, 0..60 for 14805).
- Skeleton = index 1 group with a bone block after the classic part (Ocellus 2742/2744 have n=0 classic labels
  and only the bone block; Sol 2245 has 104 labels plus bones; 2744 = 11938 B, 153 bones).
- Sizes: 42-94 KB compressed per anim (Ocellus P3 idle 765 KB raw); whole index 75 MB, largest group 827 KB.
- The keyframe/curve and bone-matrix format is **not** in RuneLite's open cache module. Open question for the
  maintainers: allowed source for it (see Open questions). Until then Sol/Ocellus cannot animate.
- Models skinned to bones carry animaya weights (type3 flag 7).

## 10. Textures, index 9 and sprites, index 8

- Index 9 = 1 group (id 0), 215 files, each exactly **7 bytes** (verified): `u16 spriteId, u16 averageHsl,
  u8 opaque, u8 animDirection, u8 animSpeed` (`loaders/TextureLoader.java`, rev233 branch). Texture id =
  file id (models' `faceTextures`, overlay opcode 2).
- Texture pixels = sprite `spriteId` in index 8 (texture 0 -> sprite 447, 16496 B, 1 frame).
- Sprite group (`loaders/SpriteLoader.java`): trailer `u16 count` at end; before it `u16 maxW, u16 maxH,
  u8 paletteLen-1`, then count*u16 offX, offY, width, height; palette (paletteLen-1)*u24 before that (0 -> 1);
  pixel data from offset 0: per frame `u8 flags` (1 vertical order, 2 alpha plane), palette indices, optional
  alpha bytes. Index 0 is transparent.
- Texture animation (direction/speed) and the 128x128 vs 64x64 handling: `rl/TextureManager`-style code in
  RuneLite's GPU plugin; UNVERIFIED for exact speed units.

## 11. Sounds, index 4 (synth)

- Group = sound id, 1 file, gzip (162: 188 B raw, 266 B data). Format (`loaders/sound/SoundEffectLoader` and
  `SoundEffect1/2/3Loader`): 10 instrument slots, each present if the next byte != 0 (`SoundEffect1`: pitch and
  volume envelopes, optional vibrato/tremolo/release envelope pairs, up to 10 oscillators as
  (ushortsmart volume, shortsmart pitch, ushortsmart delay), ushortsmart delay/feedback, u16 duration, u16 start,
  filter `SoundEffect3`), then `u16 loopStart, u16 loopEnd`.
- RuneLite's cache module decodes only; the synthesis maths (oscillator tables, envelope stepping, filter)
  are not in it: UNVERIFIED source, same open question as skeletal anims.
- Jad seqs carry **no** frame sounds (opcode 14 absent on 2650-2656 and 7588-7594). Sounds arrive as server
  synth packets: recording 3276 t18606 magic attack plays synth 162, 163, 2526 on the projectile tick.
- Index 14 holds the music samples (11.1).
- A sound group holding only file 1 (171 groups in the default cache) is the game client's Vorbis sound effect
  (4-byte header, then Vorbis packets), not a synth: the client reads file 0 as a synth and file 1 as Vorbis.
  The sim loads file 0 only and leaves those sounds silent. Read as a synth, one decoded to ~2 minutes of noise
  and took 0.5-0.9 s of main-thread work on its first play. Bosses that use them: Archive Guardian (wake and
  death seqs, 12729-12745), Ocellus (12819, 12825, 12826) and Ezekiel (12804).
- Every sound a fight can play (its manifest sounds and its seqs' frame sounds) is synthesized behind the
  loading screen (`manifestSounds`, `src/app/manifest.ts`). The cost per boss is 8-330 ms, and at most ~40 ms for one sound.

### 11.1 Music (cache 2746, checked by `src/cache/music.net.test.ts`)

- Index 6 = music tracks: 892 groups (8.2 MB compressed), one file each, groups named by the lowercased track
  name (`musicTrackGroup`). "scape main" = group 0 (19139 B compressed, 90165 B raw, 17 MIDI tracks, 960 ticks
  per quarter, one tempo 631579 us, 247.6 s); Sea Shanty 2 is spelled "sea shanty2" in the cache = group 35
  (4838 B, 10 tracks, 480 ticks, 600000 us, 124.8 s). The wiki gives 03:16 and 02:08 for the two.
- Format: every MIDI field in its own delta-coded column; `jagexTrackToMidi` (from RuneLite `TrackLoader`)
  rebuilds a standard MIDI file, `parseMidi` times its events.
- Index 15 = music patches (instruments): 192 groups, 16 KB in all, one file each. Patch id = program + bank,
  bank = controller 0 << 14 + controller 32 << 7 as the game client keeps it, so bank 1 = 128..: 0-127,
  128-185 and 255, 256-303. Scape Main uses 19 patches over banks 0-2 (its drum channel 9 selects 128), Sea
  Shanty 2 eight in bank 0. Format (`musicpatch.ts`): per-key sample ref, root pitch (1/256 semitone, bit 15 =
  loop), volume, pan, exclusive class and a shared shape (attack and release envelopes stepped every 10 ms,
  decay, vibrato), all run-length coded; layout in the file's header comment.
- A sample ref r: (r - 1) >> 2 = sample id, bit 0 of r - 1 set = index 14 Vorbis, clear = index 4 synth. Both
  tracks use Vorbis only (53 and 17 samples; sample rates 16000-22050).
- Index 14 = music samples, 612 groups (4.3 MB, median 4 KB, largest 54 KB), one file each. Group 0 is a Vorbis I
  setup header shared by all (two 4-bit block size exponents, then the setup without its packet type and tag;
  here both block sizes are 1024, 35 codebooks, floor 1 only, one residue, mapping and mode); every other group
  is one mono sample: s32 rate, count, loop start, loop end (negative = ~end, back-and-forth loop), packet
  count, packets with 255-continued lengths. `vorbis.ts` decodes it per the public Vorbis I spec (own code);
  decoded samples peak near full scale.
- `musicbank.ts` loads a track's patches and only the samples of the keys it plays, as the game client loads them.
- RuneLite's cache module (master, checked 2026-12-12) has `TrackLoader` only; the patch and sample layouts are
  the game client's, read from it, and the decoders are written from scratch.

## 12. Maps, index 5 (verified on region 9551 and 9043)

Group = region id `(rx<<8)|ry`, files 0-4:
- **file 0 = terrain** (`loaders/MapLoader.java`, heights in `region/Region.loadTerrain`). For z 0..3, x 0..63,
  y 0..63: loop `u16 attr`: 0 = end of tile (height computed: z0 `-perlin(x+0xe3b7b, y+0x87cce)*8` via
  `HeightCalc`, upper planes `below - 240`); 1 = `u8 height` then end of tile (0/1 -> 0, z0 `-h*8`, upper
  `below - h*8`); 2..49 = `s16 overlayId`, path `(attr-2)>>2`, rotation `(attr-2)&3`; 50..81 = settings
  `attr-49`; >81 = underlay `attr-81`. Overlay/underlay ids here are 1-based (0 = none) - subtract 1 for the
  config id. Region 9551: 50674 of 50675 bytes consumed; the **1 trailing byte** (0x00) is UNVERIFIED in meaning.
- **file 1 = locs** (`loaders/LocationsLoader.java`): `id += uintSmartShortCompat` until 0; per id
  `pos += ushortsmart - 1` until 0 (`pos`: z = >>12 &3, x = >>6 &63, y = &63), then `u8 attr` (type = attr>>2,
  orientation = attr&3). Region 9551: 5976 locs, 29 distinct loc ids, types 22 x2324, 10 x2290, 0 x586, 9 x388,
  1 x386, 11 x2. Consumed exactly.
- files 2-4: 228, 2, 1 bytes in both regions; file 2 holds what look like floats (`3f8ccccd` = 1.1,
  `40600000` = 3.5) - probably area lighting/fog. UNVERIFIED; ignore for v1.
- World coords: region base `x = rx*64, y = ry*64`.

## 13. Jad: real ids (cache 2746, names from gamevals, behaviour from the recordings)

| | TzTok-Jad (Fight Caves) | JalTok-Jad (Inferno / challenge) |
|---|---|---|
| npc id | 3127 `tzhaar_fightcave_swarm_boss`, combat 702, size 5 | 7700 `inferno_jad` (also 10623 `jad_challenge_jad`, 7704 final wave), combat 900, size 5, scale 110/110 |
| stats (opcodes 74-79: att, def, str, hp, range, mage) | 640, 480, 960, 250, 960, 480 | 750, 480, 1020, 350, 1020, 510 |
| model | 9319 (type2) | 33012 (type3) |
| ambient/contrast | 60/0 | -10/0 |
| stand / walk | 2650 / 2651 | 7589 / 7588 |
| magic | 2656 `lordmagmus_fire` (31 frames) | 7592 `jaltokjad_attack_magic` |
| ranged | 2652 `lordmagmus_smash` (12 frames) | 7593 `jaltokjad_attack_ranged` |
| melee | 2655 `lordmagmus_attack` | 7590 `jaltokjad_attack_melee` |
| defend / death | 2653 / 2654 | 7591 / 7594 |
| frame groups (index 0) | 12622-12628 | 7275-7281 (framemap 1692, 148 labels) |
| healers | 3128 Yt-HurKot (models 9326, 9327, 9328, recol 908->148, stand 2636, walk 2634) | 7701 (same models) / 10624 |

Recording evidence (event worlds only; no official-world Jad file exists; npc 3127: 5 files, 431
events; npc 7700: 3 files, 293 events; npc 10623: 2 official files, recordings 3886/3891 rev235):
- TzTok-Jad seqs seen: 2653 x157, 2652 x54, 2656 x49, 2654 x7, 2655 x3. JalTok-Jad: 7591 x100, 7593 x24,
  7592 x21, 7594 x12.
- Magic (recording 3276 gridmaster, Jad at (2400,5088,0), player 4 tiles south): seq 2656 on tick T, then on T+3
  spot **447** on Jad (height 512) and three projectiles **448, 449, 450** from Jad to player with start/end
  cycles 2/34, 6/38, 10/44, start height 512, end height 124, angle 16. Attacks every 8 ticks (wiki: attack
  speed 8 ticks; page "TzTok-Jad" fetched 2026-10-28).
- Ranged: seq 2652 with **no** projectile and no player spotanim in the +/-6 tick window. Spot 451
  `tzhaar_rock_smash` (model 9342, seq 2660) exists but has 0 recording events: the ranged hit visual is
  UNVERIFIED.
- Healing: spot 444 `tzhaar_heal` on Jad (x29 / x112).

Spotanims: 444 model 9341 seq 2640 scale 200/200; 447 model 9334 seq 2658; 448 model 9337 / 449 9338 /
450 9339, all seq 2659; 451 model 9342 seq 2660; all ambient 60 contrast 60.

Map squares: Fight Caves = region **9551** (rx 37, ry 79; x 2368-2431, y 5056-5119), Jad spawn seen at
(2400,5088,0). Inferno = region **9043** (rx 35, ry 83; x 2240-2303, y 5312-5375); the challenge Jad fires
from (2271,5351,0).

Other targets (cache 2746): TzKal-Zuk 7706 (model 33011, size 7, stand 7564 frame-based); Sol Heredit 12821
`colosseum_sol_p1` (models 52580, 52582, 52578, 52585, size 5, stand 10874 / walk 10878, **skeletal**);
Ocellus 16674 `tfa_ocellus_p1` (models 62668, 62669, size 3, stand 14804 / walk 14805, skeletal), 16677
`tfa_ocellus_p3` (model 62671, stand 14840, skeletal). No `ocellus_p4` npc exists; which npc the final phase ("P4")
is: UNVERIFIED.

## 14. Download budget for one Jad fight (from ref-table csize, verified)

| item | requests | bytes |
|---|---|---|
| master 255/255 | 1 | 205 |
| ref tables 0, 1, 2, 4, 5, 8, 9, 22 | 8 | 333,986 |
| ref table 7 | 0 (skip: model group = id, 1 file, no table needed) | (525,411 saved) |
| configs 1, 3, 4, 6, 9, 10, 11, 12, 13 | 9 | 2,034,930 |
| Jad + healer + spot frame groups | 13 | 4,074 |
| their framemaps (159, 163, 168, 169, 171, 173) | 6 | 1,022 |
| models (Jad, healer x3, 6 spot models) | 10 | 9,411 |
| region 9551 | 1 | 8,931 |
| loc models for 29 loc ids, player kit/equipment models + anims, textures/sprites, synths | ~100-200 | ~0.3-0.6 MB (UNVERIFIED) |

First visit ~3 MB in ~150-250 requests, almost all of it the four big config groups (loc, npc, obj, seq);
JalTok-Jad adds 16 KB of frames, model 9895 B, region 9043 3462 B. A skeletal boss adds ~50-100 KB per anim.
Option to cut first load: lazily fetch obj (687 KB) only when the loadout screen opens.

## 15. IndexedDB plan

- DB `sim-cache`, store `groups`, key `"<a>/<g>/<crc>"` -> raw container bytes (ArrayBuffer). The CRC from the
  reference table makes entries reusable across cache ids (unchanged groups are identical).
- Store `meta`: `cacheId`, master bytes, ref tables keyed `"ref/<cacheId>/<a>"`.
- Load order: meta for the pinned cache id -> else fetch 255/255 + needed ref tables -> for each wanted group,
  look up `<a>/<g>/<crc>`, else fetch, check CRC32 == table crc, store. Never revalidate (OpenRS2 cache
  entries are immutable). For archive 7 (no table), key `"7/<id>/c<cacheId>"`.
- Store raw, not decoded: decoding a group is cheap; decoded JS objects are not structured-clone friendly.
  Exception: decoded config maps for groups 6, 9, 10, 12 are worth caching as compact typed arrays later.
- Quota: a few MB per boss; wrap every IndexedDB call in try/catch and fall back to network-only.
- Evict entries whose crc is not in the current tables when the cache id changes (one sweep per bump).

## 16. Decoder module plan

```
src/cache/
  net.js        fetchGroup(a,g) pool (32 in flight), simple GET only, 404 -> null, CRC32 check
  idb.js        get/put raw groups by "<a>/<g>/<crc>", meta store, try/catch fallback
  crc32.js      table CRC32
  container.js  u8 type / i32 clen / i32 ulen, gzip via DecompressionStream, bzip2 via bzip2.js
  bzip2.js      own bzip2 decoder (header-less "BZh1" stream)          [new code, from the spec]
  buffer.js     Reader: u8 s8 u16 s16 u24 i32, smarts, bigsmart(2), strings (cp1252), params
  reftable.js   IndexData port + group -> files unpack (ArchiveFiles)
  store.js      Cache { master, ref(a), group(a,g), file(a,g,f) }, config(type,id) on group 2
  config/
    npc.js seq.js spotanim.js loc.js obj.js kit.js underlay.js overlay.js param.js
  model.js      ModelLoader: type3/type2/type1/old + normals + UVs + animation tables
  anim/
    framemap.js   FramemapLoader + trailing u16 bone count (+ bone block, later)
    frame.js      FrameLoader
    animate.js    apply frame transforms to a model copy (label groups)
    skeletal.js   index 22 header now; body blocked on the open question
  texture.js    7-byte texture records + sprite pixels -> RGBA atlas
  sprite.js     SpriteLoader
  sound.js      synth decode (SoundEffect*Loader); renderer blocked on the open question
  map.js        region file 0 terrain (heights incl. HeightCalc perlin), file 1 locs
  gamevals.js   dev only (names)
```
Tests: Node scripts that fetch the ids in section 13 and assert the numbers above (decode counts, exact
consumption, CRCs). Keep fixtures out of the repo (no game assets); tests fetch from OpenRS2.

## RuneLite sources (commit 71250e778a9f3c6e8abc06abc9a4112f7051743a, `cache/src/main/java/net/runelite/cache/`)

`IndexType.java`, `ConfigType.java`, `fs/Container.java`, `fs/ArchiveFiles.java`, `index/IndexData.java`,
`io/InputStream.java`, `region/RegionLoader.java`, `region/Region.java` (+ `util/HeightCalc` for the perlin
heights, not yet read: UNVERIFIED), `definitions/loaders/` `NpcLoader`, `EntityOpsLoader`, `SequenceLoader`,
`SpotAnimLoader`, `ObjectLoader`, `ItemLoader`, `KitLoader`, `UnderlayLoader`, `OverlayLoader`, `ParamLoader`,
`GameValLoader`, `ModelLoader`, `FrameLoader`, `FramemapLoader`, `TextureLoader`, `SpriteLoader`, `MapLoader`,
`LocationsLoader`, `sound/SoundEffectLoader`, `SoundEffect1Loader`, `SoundEffect2Loader`, `SoundEffect3Loader`;
`definitions/ModelDefinition.java`, `SequenceDefinition.java`, `FramemapDefinition.java`, `models/*`.

## Open questions

1. Skeletal animation body format (index 22) and synth rendering maths are not in RuneLite's BSD cache
   module. Allowed source? Options: derive from bytes + behaviour ourselves, or another permissively licensed
   decoder. Sol and Ocellus cannot animate without it.
2. Jad ranged hit visual: spot 451 never appears in the recordings; need an official-world Fight Caves or
   Inferno recording of a Jad ranged attack.
3. Which npc id is Ocellus "P4" (cache has p1 16674, p2 blade 16676, p3 16677)?
4. Meaning of map files 2-4 and the 1 trailing byte after the terrain loop.
5. Answered: OpenRS2 serves HTTP/2 to browsers (section 1), so no 6-connection cap.
