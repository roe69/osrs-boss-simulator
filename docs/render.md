# Render spec - drawing what the OSRS client draws, up to 144 fps

Scope: how the client turns cache data into pixels, what RuneLite's GPU plugin does differently, and the
renderer `sim` should build. Every fact is tagged with its evidence; anything not proven is marked
UNVERIFIED with the way to prove it.

## 0. Sources and how they were checked

| Tag | Source |
|---|---|
| [RL] | RuneLite master at commit `71250e778a9f3c6e8abc06abc9a4112f7051743a` (BSD-2), raw files from github.com/runelite/runelite. Files read are listed in section 13; credit each one used in `THIRD-PARTY-NOTICES.md`. |
| [CACHE] | OpenRS2 cache 2746, decoded with our own cache decoder (index 2 revision field 1792425502). |
| [REC] | the recording index (4482 files). |
| [PROTO] | The packet recorder's packet decoders and field docs. |
| [HTTP] | curl checks run 2026-10-28. |

Clean room: no code from any other simulator was read or used.
RuneLite's GPU code is the reference; the vanilla client's own source is closed, so where RuneLite
only consumes a value the client computed (tile colours, projectile positions, camera scale) this doc says so
and section 11 gives the dev-plugin measurement that produces golden data from a real client.

## 1. Units and axes

- Local units: 128 per tile (`Perspective.LOCAL_TILE_SIZE = 1 << 7`) [RL Perspective.java]. Model units are
  the same units; a model is placed at the actor's local point.
- Axes as the GPU plugin uploads them: x = east, z = north, y = height and **y grows downward** (tile heights
  are stored negative: `tileHeights[0][x][y] = -height * 8`; each plane above is `-240` more) [RL Region.java].
  A model's "up" is negative y.
- Terrain file: per tile, opcode 0 ends, 1 = explicit height byte (`height == 1` means 0), 2..49 = overlay id
  (s16) with `path = (op-2)/4` and `rotation = (op-2)&3`, 50..81 = settings `op-49`, 82+ = underlay
  `op-81` [RL MapLoader.java]. A tile with no height opcode gets procedural noise height
  `-HeightCalc.calculate(x + 0xe3b7b, y + 0x87cce) * 8` on plane 0 and `below - 240` above [RL Region.java];
  `HeightCalc` is in the same RuneLite package (port it, credit it).
- Angles: model/actor orientation is JAU11 (2048 per turn, `UNIT = pi/1024`). Camera pitch and yaw are now
  **JAU14** (16384 per turn): `Client.getCameraPitch()` javadoc and `localToCanvasCpu` use `SINE14` [RL
  Client.java, Perspective.java]. Sin/cos tables are `(int)(65536 * sin(i * UNIT))`; reproduce them exactly
  for integer paths.
- Scene: 104x104 tiles, extended 184x184 (`EXTENDED_SCENE_SIZE`), zones of 8x8 tiles = 1024 units [RL
  Constants.java, GpuPlugin.java].

## 2. Time: client cycle versus game tick

- Client cycle = 20 ms (`CLIENT_TICK_LENGTH = 20`), game tick = 600 ms (`GAME_TICK_LENGTH = 600`) [RL
  Constants.java] -> **30 cycles per tick**. `getGameCycle()` "is incremented every 20ms" [RL Client.java].
- Every animation frame length, projectile start/end time and spotanim delay is in client cycles [PROTO
  MapProjAnimV1.kt docs "client cycles (20ms/cc)"; REC: the recording index prints "/30 = ticks"].
- Vanilla draws at most once per cycle (50 fps). RuneLite's GPU plugin "Removes the 50 FPS cap for camera
  movement" (`unlockFps`, default true, `fpsTarget` default 60, range 1..999) and, without unlock, "the client
  manages sync on its 20ms timer" [RL GpuPluginConfig.java, GpuPlugin.setupSyncMode]. So above 50 fps the
  extra frames are camera motion plus, with Animation Smoothing, interpolated poses.
- Texture animation uses `tick = getGameCycle() & 127` (cycles, not ticks) [RL GpuPlugin.java].

## 3. Colour

### 3.1 Packed HSL
16-bit face colour: `hue = c>>10 & 63`, `sat = c>>7 & 7`, `lum = c & 127` [RL JagexColor.java].

### 3.2 Palette (what the CPU client indexes)
`JagexColor.HSLtoRGB(hsl, brightness)` [RL cache/models/JagexColor.java]:
```
h = hue/64 + 0.5/64 ; s = sat/8 + 0.5/8 ; l = lum/128
chroma = (1 - |2l - 1|) * s ; x = chroma * (1 - |(h*6 mod 2) - 1|) ; m = l - chroma/2
sector = int(h*6): 0 r+=C g+=x | 1 g+=C r+=x | 2 g+=C b+=x | 3 b+=C g+=x | 4 b+=C r+=x | else r+=C b+=x
rgb = int(r*256)<<16 | int(g*256)<<8 | int(b*256)
then each channel: int(pow(ch/256, brightness) * 256)      (adjustForBrightness)
if rgb == 0 -> 1
```
Build all 65536 entries once (`createPalette`) into a `Uint32Array`, or a 256x256 RGBA8 texture.
Brightness constants: `BRIGHTNESS_MAX .6, HIGH .7, LOW .8, MIN .9` (lower = brighter). The game client builds its
3D palette with this same function (bit-identical over all 65536 entries) at its brightness setting: default 0.8,
the slider 0..100 giving `(100 - v) / 200 + 0.5` = 1.0 (darkest) .. 0.5 (brightest). Inventory icons are drawn on
that palette too. The sim's Brightness setting is that value (default 0.8, 0.5-1.0).

### 3.3 GPU version
`hsl_to_rgb.glsl` is a float port of the same function with the same offsets (`hue/64 + 0.0078125`,
`sat/8 + 0.0625`) ending in `pow(rgb, brightness)` [RL hsl_to_rgb.glsl]. It differs from the palette only in
the integer truncation; use the palette texture when bit-exact output matters.

### 3.4 Banding (smooth versus vanilla)
`frag.glsl`: with Smooth Banding ON (default) the fragment uses the per-vertex RGB interpolated by the
rasteriser; with it OFF it unpacks the interpolated packed-HSL float (`noperspective centroid fHsl`) and
converts per pixel, reproducing the CPU client's banding [RL frag.glsl, vert.glsl; GpuPlugin sets
`smoothBanding = config ? 0 : 1`]. Lighting only ever changes the lum bits of a face (section 4), so the
three vertices of one face share hue/sat and interpolating the packed value interpolates lum only.
Offer both; "Game (banded)" = palette lookup of the interpolated HSL is the vanilla look.
GLSL ES 3.00 has no `noperspective`: the perspective-interpolated value of a face's constant HSL lands a hair
under the integer, so the sim adds 1/32 before truncating (`main.ts` FRAG); a bare `int()` dropped random pixels
a lum step and big flat faces (Cerberus' floor, her black hide) showed z-fight-like stipple.

### 3.5 HSL override (tint)
Actors can be tinted (npc/player "recol" extended info; e.g. damage/phase flashes). Per vertex:
`hue += amount*(h2-hue)>>7` (each of h/s/l skipped when its target is -1), `amount` 0..255, not applied to
textured faces [RL ModelUploader.interpolateHSL]. The zone path does the same in the shader with
`entityTint` [RL vert.glsl].

## 4. Model lighting (done once on the CPU, never per frame)

Model format: the trailer selects the decoder - last two bytes `-1,-3` type 3, `-1,-2` type 2, `-1,-1` type 1,
anything else the old format; the loader then runs `computeNormals`, `computeTextureUVCoordinates`,
`computeAnimationTables` [RL ModelLoader.java]. The Fight Caves Jad model 9319 is type 2 (trailer 255,254),
Inferno Jad 33012 is type 3 [CACHE].

### 4.1 Normals [RL ModelDefinition.computeNormals]
Per face: cross product of `(B-A) x (C-A)` in ints, halved (`>>= 1` all three) until each is within +-8192,
`len = (int)sqrt(...)` (min 1), normal = `n * 256 / len`. Face render type (`faceRenderTypes[f] & 1`, null
array = 0):
- type 0 (smooth): add the normal into each of its 3 vertices' accumulators and `++magnitude`.
- type 1 (flat): store it as a face normal.

### 4.2 Light [RL cache/item/ItemSpriteFactory.light]
```
L = (lx, ly, lz) ; mag = (int)sqrt(lx^2+ly^2+lz^2) ; k = mag * contrast >> 8
smooth vertex:  v = (L . vertexNormal) / (k * vertexNormal.magnitude) + ambient
flat face:      v = (L . faceNormal)   / (k/2 + k)                       + ambient
untextured:     colour = (hsl & 0xFF80) + clamp(((hsl & 127) * v) >> 7, 2, 126)
textured:       colour = clamp(v, 2, 126)          (a light level, not an HSL)
```
Face alpha byte overrides the type: `alpha == -2` (254) -> type 3, `alpha == -1` (255) -> type 2.
- type 2 -> `faceColors3 = -2` = face never drawn (skip it everywhere; both RuneLite uploaders do).
- type 3 untextured -> `faceColors1 = 128`, `faceColors3 = -1` (flat, HSL 128).
- `faceColors3 == -1` means flat: use colour 1 for all three vertices [RL ModelUploader].
Only texture triangles with `textureRenderTypes == 0` survive lighting; a face mapped through a type 1/2
(cylindrical/spherical) texture triangle gets `textureCoords = -1` and falls back to its own vertices.

Lighting constants:
- Items (inventory icons): `ambient + 64`, `contrast + 768`, `L = (-50, -10, -50)` [RL ItemSpriteFactory]; palette
  at the current brightness (the game's), not ItemSpriteFactory's BRIGHTNESS_MAX.
- NPCs and spotanims: `ambient + 64, contrast + 850, L = (-30, -50, -30)`, npc op 101 contrast taken as
  `byte * 5`, spotanim op 8 raw; locs `+64, +768, (-50, -10, -50)` (read from the rev-241 client,
  docs/skeletal.md 10). A live `Model.getFaceColors1()` dump (section 11) would still confirm the integers.
- Def fields: npc op 100 ambient (s8), op 101 contrast (s8), op 97/98 width/height scale (128 = 1.0)
  [RL NpcLoader.java]; spotanim op 7 ambient, op 8 contrast (u8), op 4/5 resizeX/resizeY (128 = 1.0), op 6
  rotation [RL SpotAnimLoader.java].
- Colours are lit from the **unanimated** pose; animation moves vertices only. The GPU uploader receives
  `getFaceColors1/2/3` already lit and never recomputes them per frame [RL ModelUploader.uploadSortedModel].
  Apply recolour (`recolorToFind/Replace`) and retexture before lighting.

Jad numbers [CACHE]:

| npc | models | size | ambient | contrast | scale | stand/walk seq |
|---|---|---|---|---|---|---|
| 3127 TzTok-Jad (Fight Caves) | 9319 (483 v, 957 f) | 5 | 60 | 0 (absent) | 128 | 2650 / 2651 |
| 7700 / 10623 JalTok-Jad | 33012 (1487 v, 2822 f) | 5 | -10 | 0 (absent) | 110/110 | 7589 / 7588 |

## 5. Alpha, face priorities and draw order

- Face alpha byte `t` (0 = opaque): shader colour alpha = `1 - t/255` [RL vert.glsl]. A model-level
  transparency `T` combines as `T == -1 -> 255; t < 253 && T > 0 -> t + ((253 - t) * T >> 8)` [RL
  ModelUploader.faceTransparency]. Npcs pass `T` from `ActorView.transparency` (a fade set by the encounter's
  `ctx.fadeNpc`, evaluated per frame by `transparencyAt`); 0 when absent. A faded opaque face goes to the alpha
  stream.
- Face bias (`faceZOffsets`, decoded when the "has offsets" flag is set) is a depth nudge:
  `screenPos.z += bias / 128` [RL vert.glsl, ModelLoader.java].
- The sim adds `OVER_FLOOR_BIAS` (128, about 20 units nearer at the orbit distance) to every loc and dynamic
  model face (`src/render/vertices.ts`): the client paints a tile's floor before the locs and actors on it
  so the floor never hides them. Without it a model's faces at ground height fight the
  coplanar floor: Verzik P3's shadow disc (npc 8374, faces of hsl 2, alpha 100-200, posed at y 0 by 8120 / 8121)
  showed as tile-shaped speckle that moved with her.
- Back-face test on projected verts: the face is kept when
  `(aX - bX) * (cY - bY) - (cX - bX) * (aY - bY) > 0`, or when any vertex is behind the near plane (z < 50)
  [RL ModelUploader]. GL culling is also on (`glEnable(GL_CULL_FACE)`).

### 5.1 Dynamic models (actors, projectiles, spotanims) [RL ModelUploader.uploadSortedModel]
1. Rotate by orientation (JAU11), translate, project each vertex; `distance[v] = z_v - z_modelOrigin`.
2. Bucket every visible face by `radius + (d1 + d2 + d3) / 3` (integer, 0..diameter). Models with diameter
   >= 6000 are skipped; more than 8192 faces are cut.
3. Without priorities: emit buckets far to near (`maxFz -> minFz`), each face to the alpha buffer if its alpha
   byte != 0, else the opaque buffer.
4. With `faceRenderPriorities` (0..11): within each priority keep far-to-near order; compute
   `avg12`, `avg34`, `avg68` = mean bucket of faces with priority {1,2}, {3,4}, {6,8}; walk priorities 0..9 in
   order and, before priority 0, 3 and 5, emit pending priority-10 then 11 faces whose bucket is farther than
   avg12 / avg34 / avg68 respectively; emit the rest of 10/11 last. This is the painter's order the CPU
   client uses for actors; reproduce it exactly or overlapping armour and capes z-fight.
- Opaque faces then draw with the depth test; alpha faces draw after, in this emitted order.

### 5.2 Static scene alpha [RL Zone.java, GpuPlugin.drawZoneAlpha]
Alpha models are kept per zone and sorted far to near by distance from the camera
(`AlphaModelComparator`); within a model the faces are re-bucketed each frame by rotated depth
`y*sin(pitch) + (z*cos(yaw) - x*sin(yaw))*cos(pitch)` when the zone is within 2048 units of the camera,
otherwise drawn unsorted.

### 5.3 Pass order and GL state [RL GpuPlugin.java]
Clear to the skybox colour with **depth 0**, `glDepthFunc(GL_GREATER)` (reverse Z), blending
`glBlendFuncSeparate(SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE)`; opaque zones, then opaque dynamic, then the
alpha pass per level per zone with temp (dynamic) alpha models interleaved by position. UI drawn after.

## 6. Textures [RL TextureLoader.java, TextureDefinition.java, TextureManager.java, frag.glsl]

- Definition (rev 233+ format): `u16 spriteId, u16 missingColor (average HSL), u8 flag, u8 animDirection,
  u8 animSpeed`. Older format had several sprite layers; not needed for current caches.
- Pixels: the sprite (sprite archive) palette, each palette colour passed through `pow(c/256, brightness)`,
  scaled to 128x128 (64 -> 128 doubles pixels, 128 -> 64 halves). RuneLite uploads at brightness 1.0 and
  applies `pow(brightness)` in the shader. RGB 0 = transparent (alpha 0); the fragment shader `discard`s when
  the mip-0 sample alpha < 1.
- GPU storage: one `TEXTURE_2D_ARRAY` 128x128 RGBA8, 8 mips, up to 256 layers, `NEAREST` mag,
  `NEAREST_MIPMAP_LINEAR` min with anisotropy >= 1, else `NEAREST` (default level 1). WebGL2 supports
  texture arrays; `EXT_texture_filter_anisotropic` is common.
- Animation: direction 1 -> v -= 1, 3 -> v += 1, 2 -> u -= 1, 4 -> u += 1, times speed;
  `uv += gameCycle * dir * speed / 128` [RL TextureManager.computeTextureAnimations, vert.glsl]. The sim passes
  the cycle mod 128 (the shift wraps whole repeats) and adds it in the vertex shader per layer (`uTexAnim`,
  `textureAnimation` in `src/render/textures.ts`): the fire cape's lava (texture 40, direction 1, speed 2) runs
  down the cape once every 1.28 s.
- Lighting of textured faces (default "bright textures" off): `colour = tex * (light / 127)` where light is
  the 2..126 value from section 4.2; HSL tint is not applied.
- UV modes: a face with `textureCoords[f] == -1` maps its own vertices to (0,0), (1,0), (0,1). Otherwise
  P/M/N are the texture triangle's vertices (`texIndices1..3`) and UVs come from the plane solve in
  `ModelDefinition.computeTextureUVCoordinates`. Dynamic models (`ModelUploader.computeFaceUvs`,
  `project = true`) first project each face vertex onto the texture plane along the ray from the camera
  (camera in model space, orientation undone) - this mimics the CPU rasteriser's perspective texture mapping
  and makes UVs camera-dependent. Static scene models use `project = false` [RL SceneUploader.java line 661].
  UVs are stored as `(int)(u * 256)` in shorts; the shader divides by 256.
- Implemented (`src/render/textures.ts`) for dynamic models, static locs and textured overlays: 8 mips,
  `NEAREST_MIPMAP_LINEAR` + anisotropy, alpha test on mip 0, uv animation; no camera projection of UVs
  yet. Black texels are transparent only on textures not flagged opaque (215 is opaque and near black) -
  inferred from the CPU rasteriser's opaque flag, UNVERIFIED.
- Jad models 9319/33012 and projectile models 9337-9339 carry no texture faces (texfaces 0) [CACHE]. Fight
  Caves region 9551 [CACHE]: underlay 72 (rgb 0x303030) everywhere, overlay 19 = texture 31 (lava, sprite 476,
  opaque); the floor look comes from ground-decoration locs 11847-11850 (2283 placements, colour 972 red
  cracks, 33676 recoloured to 138 near-black plates) with `offsetHeight` 65533 = -3: loc ops 70-72 are
  signed shorts, read unsigned the plates sink out of sight and the floor draws flat black.

## 7. Camera and projection

- Projection (CPU): rotate by yaw then pitch, `screenX = viewportW/2 + x * scale / z`,
  `screenY = viewportH/2 + y * scale / z`, visible when `z >= 50` [RL Perspective.localToCanvasCpu].
- GPU matrix: `scale(scale, scale, 1) * projection(w, h, near = 50) * rotateX(pitch) * rotateY(yaw) *
  translate(-camera)` with `projection = [2/w,0,0,0, 0,-2/h,0,0, 0,0,0,1, 0,0,2n,0]` (column-major) - an
  infinite reverse-Z perspective, clip.w = view z, clip.z = 100 [RL GpuPlugin.java ~1004, Mat4.java].
- Field of view follows from scale: vertical half-angle = `atan((viewportH/2) / scale)`. `scale` is
  `client.getScale()` ("the scale of the world (zoom value)") [RL Client.java].
- Zoom: the limits live in varcs `CAMERA_ZOOM_SMALL_MIN/MAX`, `CAMERA_ZOOM_BIG_MIN/MAX` set by the
  `CAMERA_SET_ZOOM_LIMITS` script; RuneLite's Camera plugin raises inner to 1400 and lowers outer by up to
  400 (`OUTER_LIMIT_MIN = -400`), scroll increment default 25 [RL CameraPlugin.java, CameraConfig.java].
  Vanilla limits 128..896 for both viewports (cache 2746 script 626 calls 605 with 128, 896, 128, 896). The
  value is not the scale: viewport_setfov (6200) stores fov = `(int) 2^(v / 256 + 7)`,
  and viewportZoom = viewportH * fov / 334. So 128 -> 181, 512 -> 512,
  896 -> 1448, 1400 -> 5668, 128 - 400 -> 61. Ours: `zoomFov` in `src/render/camera.ts`.
- Pitch: vanilla clamps it to 1024..3064 JAU14; RuneLite "Expand pitch limit" (`setCameraPitchRelaxerEnabled`)
  makes it 1..4160 (4096 looks straight down).
  Yaw is free, 0..16383.
- Camera position: orbit about the local player at a distance derived from zoom; with unlocked fps RuneLite
  exposes float camera (`getCameraFpX/Y/Z`, `getCameraFpPitch/Yaw`), i.e. the camera moves smoothly between
  cycles. Orbit distance formula: UNVERIFIED (measure camera xyz vs player xyz at several zooms/pitches).
- Focal point (the game client, per 20 ms cycle): x / z move
  `(player - focal) / 16` (truncated, so it rests up to 15 units short), both snap to the player when
  either axis is more than 500 off; height = ground at the player minus `camFollowHeight` (50), not eased.
  The distance is `(pitch11 * 3 + 600) * zoom / 256`.
  A terrain pitch floor (max height difference in the 9x9 tiles around the focal tile * 192, clamped
  32768..98048, eased up /24 and down /80, / 256 = min pitch JAU11) raises the camera over hills; the sim
  does not model it yet. Ours: `src/render/follow.ts`.
- Depth in WebGL2: there is no `glClipControl`, so NDC z maps through `[-1,1]`; reverse-Z still works with
  `DEPTH_COMPONENT32F` + depth clear 0 + `GREATER`, or use an ordinary near 50 / far
  `(drawDistance + 2) * 128 * 1.5` projection - at these scene sizes a 24-bit buffer is fine.

## 8. Terrain

- What RuneLite draws: per tile either a `SceneTilePaint` quad (4 corner HSL colours sw/se/ne/nw, one texture,
  two triangles `ne,nw,se` and `sw,se,nw`, UV corners 0/256) or a `SceneTileModel` (arbitrary triangles,
  per-vertex HSL, per-triangle texture, UV = `(vertex - tileOrigin) * 2`). Colour `12345678` = hidden
  (skip the quad/triangle) [RL SceneUploader.java, SceneTileModel.java]. Both give u = 256 * fraction east,
  v = 256 * fraction north of the tile (one texture repeat per tile); `src/render/terrain.ts` emits that, with
  the corner light level as the textured colour.
- Colours and light as the game client builds them (`src/render/terrain.ts`):
  - Underlay blend over an 11x11 box: hue = `sum(hue) * 256 / sum(hueMultiplier)` (hue is premultiplied,
    `UnderlayDefinition.calculateHsl`), saturation and lightness plain means; no jitter. One HSL per tile:
    all four corners shade the same colour, only the light differs (tile seams are the game's).
  - HSL pack: saturation halves past lightness 179, 192, 217, 243; then 6/3/7 bits, wrapped to
    16 bits (an overlay hue can be negative in the cache - Verzik's carpet is -30).
  - Corner light: `96 + (-50 nx - 10 ny - 50 nz) / 213` with `n = (dx, 256, dz) * 256 / |.|` from the corner
    height gradient (flat = 84), minus the loc shadow `own / 2 + west / 4 + south / 4 + east / 8 + north / 8`.
    Colour = `(hsl & 0xff80) + clamp((hsl & 127) * light / 128, 2, 126)`; a textured overlay carries the clamped
    light alone.
  - Loc shadows (castsShadow = not op 64): shape 0 wall 50 on the two corners of its side, shapes
    1/3 50 on one corner, shapes 10/11 `min(30, XYZMag / 4)` (15 for an animated or merge-normals loc) over
    every footprint corner. Locs spawned after the map build do not change it (the light is built once).
  - Overlay shapes: the client's tile shape tables, shape = overlay path + 1 (`tileShape`): up to 6 points per
    tile out of 16 (corners, edge middles, inner points), each taking the height, colour and light of one corner
    or the `(a + b) >> 1` mean of two, and triangles marked overlay or underlay; a rotation steps the points round.
    Coasts and path edges are those triangles' diagonals.
  - Palette brightness: the game's default 0.8 (section 3.2), the sim's too.
- Tile height lookup inside a tile (for actor y): bilinear between the 4 corner heights with the bridge-flag
  plane shift [RL Perspective.getTileHeight].

## 9. Fog and draw distance

- RuneLite GPU: draw distance default 50 tiles, max 184; fog depth default 0 (off), max 100; fog colour =
  skybox colour; fog amount per vertex is linear over `fogDepth * 128` units from the scene edge
  `min(scene bounds, camera +- drawDistance)` with corner rounding 1.5 tiles [RL GpuPluginConfig.java,
  vert.glsl]. The sky clears to `client.getSkyboxColor()`.
- Vanilla CPU draw distance is fixed (commonly 25 tiles; UNVERIFIED). The boss arenas fit inside one or two
  regions, so draw everything and offer a fog option for the RuneLite look.

## 10. Animation, spotanims, projectiles

### 10.1 Sequences [RL SequenceLoader.java, SequenceDefinition.java]
Op 1: `n`, `n x u16 frameLengths` (cycles), `n x u16 file`, `n x u16 group` (`frameId = group<<16 | file`,
group in the frames archive). Op 2 frameStep (loop restart offset), op 3 interleave labels (walk/attack
blending: the action frame applies every label not listed, then the movement frame applies the listed ones;
origins run in both - docs/skeletal.md 7), op 17 skeletal bone mask (masked bones from the movement seq), op 5 forced
priority, op 8 max loops, op 13 maya (skeletal) id, op 14 frame sounds, op 18 debug name. Current cache:
`rev226` opcode layout (13 = maya id, 14 = sounds, 15 = maya range).

Jad sequences [CACHE] (frames x cycles; 30 cycles = 1 tick):

| seq | use (from REC) | frames | total cycles | lengths |
|---|---|---|---|---|
| 2656 | 3127 magic attack (49 events) | 31 | 155 | all 5 |
| 2652 | 3127 ranged attack (54) | 12 | 55 | 5x7,3,2,5,5,5 |
| 2655 | 3127 melee (3) | 14 | 72 | 5,5,5,5,10,3,3,3,12,3,4,4,5,5 |
| 2653 | 3127 defend (157); has interleave | 17 | 95 | 5x8,15,5x8 |
| 2654 | 3127 death (7) | 28 | 3541 | ends on a 3392-cycle hold |
| 2650 / 2651 | 3127 stand / walk | 16 / 16 | 81 / 112 | |
| 7592 / 7593 | 10623 magic / ranged | 50 / 18 | 160 / 55 | |
| 2659 | anim of spotanims 448/449/450 | 8 | 32 | all 4 |
| 2660 | anim of spotanim 451 | 16 | 65 | |

### 10.2 Frames [RL FrameLoader.java, ModelDefinition.animate]
Frame file: `u16 skeleton id`, `u8 n`, `n` flag bytes, then short-smart x/y/z for set bits (defaults 0, or 128
for scale). Trap: before any non-origin transform the loader inserts the nearest preceding type-0 (origin)
label with zero offsets. Transform types on vertex groups (`packedVertexGroups` -> groups):
- 0 origin: pivot = mean of the listed groups' vertices + (dx,dy,dz).
- 1 translate by (dx,dy,dz).
- 2 rotate about the pivot: angles `(d & 255) * 8` JAU11, applied **z (roll) then x (pitch) then y (yaw)**,
  each `>> 16` integer.
- 3 scale `v * d / 128` about the pivot.
- 5 alpha (face transparency groups, `packedTransparencyVertexGroups`).
Vanilla applies these in integers (`>> 16`), which visibly snaps vertices; RuneLite's GPU plugin has
"Remove vertex snapping" (default on) using float vertices [RL GpuPluginConfig, ApiModel float vertices].
Maya (skeletal, op 13) sequences are a separate format (docs/skeletal.md, implemented in
`src/render/skeletal.ts`): none of the Jad seqs use it [CACHE]; Sol and Ocellus do.

### 10.3 Playback and smoothing
- Vanilla: show frame `i` for `frameLengths[i]` cycles, advance per 20 ms cycle. At the end the frame steps
  back `frameStep` frames and a loop is counted; with no frameStep, or at `maxLoops` loops, an action seq ends
  and a movement / stand seq starts again at frame 0. So a looping seq with a frameStep plays its opening
  frames once, then only its last `frameStep` frames (crab dance loop 10052: 6 intro frames, then 31 looping;
  wrapping to frame 0 every pass made the player stand up once a loop). No in-between poses.
- RuneLite "Animation Smoothing" (off by default): installs `setAnimationInterpolationFilter` for every
  animation except a hard-coded list [RL AnimationSmoothingPlugin.java, Client.java]. The game client then
  blends the frame's transform VALUES, not the posed vertices: per label (a label missing from one frame = 0, a
  scale 128) `v = a + (b - a) * t`, `t = cycles into the frame / frame length`, rotations by the short way
  round (delta wrapped to -128..127 of 256), alpha untouched, applied with real sin / cos (`applyTween`). The
  next frame is i + 1, at the end `n - frameStep`, else frame 0 for a movement seq, else none (seqs 472 and
  1729 never blend their wrap). An interleaved action + movement pair is not blended. Lerping posed vertices
  instead pulled an arm that turns far in one frame through the body (crab dance). Keep it a setting
  ("Smooth animations"); vanilla mode snaps per cycle.

### 10.4 Spotanims
Model id, seq id, resize X/Y (128 = 1.0, e.g. 444 tzhaar_heal is 200/200), rotation, ambient/contrast,
recolour/retexture [RL SpotAnimLoader.java]. Jad projectile parts 448/449/450 -> models 9337/9338/9339, seq
2659, ambient 60, contrast 60; Jad ranged 451 -> model 9342, seq 2660; 447 (seen on 3127, 47 events) -> model
9334, seq 2658 [CACHE, REC].

### 10.5 Projectiles
Packet fields [RSPROX MapProjAnimV1/V2]: spotanim id, startHeight, endHeight, startTime and endTime (cycles
after receipt), angle (arc), progress (start offset toward the target, 128 = one tile), source and target
actor (0 = none; player index + 0x10000), start coord, end coord. **Trap:** V1 heights are multiplied by 4 in
the client; V2 (rev 231+) heights are sent in full units. Recordings show both encodings for the same attack:
448 from 3127 reads `sh=128 eh=31` on rev227 files and `sh=512 eh=124` on rev234 files [REC] - the real
heights are 512 / 124 units. Normalise by packet version before using transcript heights.

Jad magic (448 + 449 + 450, fired together, angle 16) [REC, 988 events, 30 files]:
start cycles 2 / 6 / 10; end cycles `2 + 8*dist` / `6 + 8*dist` / `12 + 8*dist` (dist in tiles, as the
transcript's `d`). The fit for 448 is exact for 969 of 978 launches with dist <= 15 - 8 cycles per tile.

RuneLite exposes the client's in-flight state (`getX/getY/getZ` doubles, `getOrientation`, `getStartPos`,
`getSlope`, `getStartCycle/getEndCycle`, `getAnimationFrame`) but not the motion maths [RL Projectile.java].
Expected shape (UNVERIFIED, measure): horizontal position moves linearly from start (+progress) to the target's
current position (re-aimed each cycle when locked to an actor) between startTime and endTime; height starts at
startHeight above the source tile, follows an arc whose initial climb is set by angle, and ends at endHeight
above the target; the model is yawed and pitched along its velocity. Before startTime it is not drawn. Get the
exact curve from the dev plugin (section 11) on a Jad replay and fit it; that fit is our own work.

## 11. Golden data from a real client (closes every UNVERIFIED above)

A real RuneLite client is run against a recording (the packet recorder's replay) with a dev-only logging plugin (our code) that logs, per `ClientTick`:
- `Projectile`: id, cycle, x/y/z, orientation, start/end cycle, slope, startPos - on a 3127 Jad recording
  (recording 83-rev227 has 6 magic launches, recording 3276-rev234 has 8).
- NPC model: `getModel()` vertices and `getFaceColors1/2/3` for Jad at a known frame -> proves lighting
  constants and frame maths bit-for-bit.
- Scene: `SceneTilePaint` corner colours/texture and `SceneTileModel` triangles for the arena regions; skybox
  colour; `getTileHeights`.
- Camera: `getScale`, viewport size, `getCameraPitch/Yaw`, camera xyz, the four zoom varcs, brightness - with
  the camera dragged to each pitch limit and zoom end.
Replay rule: seek to just before each moment, read, kill; no long play-throughs.
Store outputs as JSON test fixtures; renderer tests diff against them. Screenshots of the same frames give the
pixel oracle for colour/banding/fog.

## 12. Recommended renderer

### 12.1 Raw WebGL2, not three.js
- Size: the page budget is 2.5 MB of code; a minified three.js build is several hundred KB (UNVERIFIED exact
  size for the version we would pin) before our code, for features we would bypass.
- Fit: we need integer vertex attributes (`vertexAttribIPointer` for packed `abhsl` and texture shorts),
  a palette/HSL shader, reverse-Z, per-face CPU ordering of dynamic models with priority interleaving, a 2D
  texture array, and exact draw order - all fight three.js's material/scene graph and its own transparency
  sort. RuneLite's whole GPU pipeline is two small shaders plus buffer management; mirror that.
- Estimate: renderer core (GL setup, buffers, two shader pairs, palette, texture array, camera, picking) is a
  few thousand lines of JS.

### 12.2 Vertex formats (mirror RuneLite)
- Static zone vertex, 20 bytes: `short x,y,z` (zone-relative) + pad, `int abhsl`
  (`alpha<<24 | bias<<16 | hsl`), `short textureId+1, u, v, 0` [RL Zone.java].
- Dynamic vertex, 24 bytes: `float x,y,z`, `int abhsl`, `short tex+1, u, v, 0` [RL VAO.java].

### 12.3 Batching plan
1. Static scene (terrain + locs of the arena) built once per arena into one VBO, grouped per 8x8 zone and split
   opaque / alpha. Opaque: one `drawArrays` per visible zone (an arena is 1-4 regions; under 64 calls).
2. Static alpha: per zone, models sorted far to near each frame; faces re-bucketed when within 2048 units.
3. Dynamic actors (Jad, healers, player, pets), projectiles, spotanims: per render frame, CPU-pose each model
   (frame transform, optional lerp), run the section 5.1 sort, append into one streaming VBO
   (`bufferData(null)` orphan, then `bufferSubData`), two draws (opaque, alpha). Cache the posed vertices per
   (model, frame) when smoothing is off - poses only change on cycle boundaries.
4. Instancing: only for repeated opaque static props if a dump shows many; it cannot respect the per-face alpha
   order, so never for alpha models or actors.
5. Overheads (hitsplats, health bars, prayer icons, text) as a 2D pass on a second canvas or a sprite batch,
   projected from actor height.
6. Picking (`src/render/pick.ts`): the client's test, run on the pose of the frame actually on screen.
   - Box: from the posed vertices at the model's orientation; min / max
     start at 0 so the box always holds the model origin, centre = (max + min) / 2, half = (max - min + 1) / 2,
     x / z halves at least 32, plus 8 on x / z for a bounds-only model. Y has no minimum.
   - "Bounds only" is set on players, npcs of size 1 (npc def size == 1),
     ground items and actor spotanims on a size-1 actor.
   - The mouse ray runs from view depth 50 to the far plane
     and must cross the box (the older screen-rect
     test is dead code). A bounds-only model is then picked at distance + 32.
   - Any other model is picked when the mouse is within 5 px of the screen bounding box of one of its faces
     back faces included, hidden faces (colour -2) and faces cut by the
     near plane excluded; depth = the face's mean depth. Entries: one per tag at its least depth
     (the client's pick list).
   - So a thin size-1 npc (a Void Rift) is picked over at least an 80 x 80 unit box. RuneLite's
     `Perspective.getClickbox` hull is an overlay only, not what the client picks.
   - Not modelled: locs and ground items (the sim has no menu entries for them) and actor spotanims.

### 12.4 Frame limiter and clock
- One clock: `now = performance.now()`. Simulation: `tick = floor((now - t0) / 600)`, processed in a fixed-step
  loop (catch up at most N ticks, then resync); client cycle `cycle = floor((now - t0) / 20)` drives animation
  frames, projectile progress and texture scroll. Rendering never advances the game.
- Render loop on `requestAnimationFrame`. Targets 30 / 60 / 120 / 144 / Unlimited: keep `next` = time of the
  next allowed frame; in each rAF callback skip if `now < next - 1 ms`, else render and set
  `next = max(next + 1000/target, now)` (the 1 ms slack stops a 144 target on a 144 Hz display from dropping
  to 72). Unlimited = render on every rAF (browsers cap rAF at the display refresh; 144 fps needs a 144 Hz
  display). A 30/60 cap on a 144 Hz display gives uneven frame pacing; show the measured fps.
- Interpolation: actors' positions lerp between their previous and current tile positions over the movement
  duration using `now`, so 144 fps shows 144 distinct positions; projectiles evaluate their curve at
  fractional cycle `(now - t0) / 20`; "Vanilla" mode floors to whole cycles (50 Hz look).
- Hidden tab: rAF stops; the tick loop must catch up or pause (a sim choice), never let rendering drive it.

### 12.5 Budget: Jad scene at 144 fps on integrated graphics (estimate)
Frame budget 6.9 ms.

| item | tris | per-frame CPU |
|---|---|---|
| Fight Caves arena terrain, 1-4 regions of 64x64 tiles x 2 | 8k-33k | 0 (static) |
| Arena locs (rocks, lava) | UNVERIFIED, guess 20k-60k | 0 (static) |
| Jad 3127 | 957 (Inferno Jad 2822) | pose 483 v + sort ~1k faces |
| 4 healers, player with gear, pet | ~5k-10k (UNVERIFIED) | pose + sort |
| Projectile 448-450 + spotanims | 468 + ~400 | trivial |
| Total | under 110k | dynamic: about 15k verts posed, about 12k faces sorted |

- GPU: 110k tris x 144 = ~16M tris/s, far under what any WebGL2-capable iGPU draws; under 70 draw calls.
  Fill rate is the real limit at high DPI: every canvas is sized to its device-pixel content box
  (`src/shared/pixels.ts`), so render scale 1 is one pixel per screen pixel at any devicePixelRatio and the
  render scale setting is the fill-rate lever, MSAA 2x optional (RuneLite default `MSAA_2`), no post-processing. The MSAA target resolves into a
  single-sample RGBA8 buffer before the blit to the canvas (`src/render/target.ts`): a multisampled blit needs
  matching formats and the `alpha: false` canvas is RGB8, so a direct blit leaves the 3D view black on GPUs.
- CPU: posing 15k vertices with integer/float maths and bucket-sorting 12k faces is well under 1 ms in JS on a
  current laptop (UNVERIFIED until profiled); upload ~15k x 3 x 24 B = ~1 MB/frame worst case - reduce by
  posing only on frame change when smoothing is off and by keeping per-model index ranges.
- GC: preallocate typed arrays for posed vertices, buckets and the streaming buffer; no per-frame objects.
Measure on the target iGPU with the frame-time overlay before tuning anything.

### 12.6 WebGL1 fallback
Some browsers give no WebGL2 context (a blocklisted GPU driver, common on Linux) but still give WebGL1.
- Context chain (`src/render/context.ts`): `webgl2` with the scene attributes, `webgl2` with defaults except
  `antialias: false` (a blit into a multisampled canvas is an error), `webgl` with `depth: true`, `webgl` with
  defaults, `experimental-webgl`. None: `createRenderer` throws `NO_WEBGL` and the loading screen lists what
  to check. Settings shows the API in use and the GPU renderer string under the build id.
- Shaders: one GLSL ES 3.00 source each; `toGlsl100` (`src/render/shaders/glsl100.ts`) rewrites the syntax
  (`#version`, `layout`, `in`/`out`, `flat`/`centroid`, `texture`, the fragment output) and `#ifdef GL1` blocks
  hold what has no mechanical form: abhsl read as 4 unsigned bytes, the palette as an RGBA8 texture, flat ints
  as float varyings rounded in the fragment shader. The 3.00 compile skips those blocks.
- VAOs: `OES_vertex_array_object` when present, else the attribute setup runs on every bind.
- Textures: the 64 layers are cells of one 1024x1024 `TEXTURE_2D` atlas, wrapped with `fract` in the shader.
- Target: the scene draws straight into the canvas and its depth buffer (24-bit on most GPUs, 16 on some).
  Reverse Z needs no change (window depth = NEAR / view depth; clear 0, GREATER), only precision: 16-bit depth
  is about 1 unit at 2000 units out and 11 at 6000, so far walls can z-fight.
- Dropped on WebGL1: MSAA (the anti-aliasing setting does nothing), texture mipmaps and anisotropic filtering
  (distant floor textures alias into moire; mips would bleed across atlas cells), centroid sampling of the HSL
  varying, the float depth buffer.
- Force it headless: `page.evaluateOnNewDocument` wrapping `HTMLCanvasElement.prototype.getContext` to return
  null for `webgl2` (and for `webgl` / `experimental-webgl` too to see the no-WebGL screen).

## 13. RuneLite files read (credit in THIRD-PARTY-NOTICES.md if maths is taken)

`runelite-client/src/main/java/net/runelite/client/plugins/gpu/`: `GpuPlugin.java`, `GpuPluginConfig.java`,
`SceneUploader.java`, `ModelUploader.java`, `Zone.java`, `TextureManager.java`, `Mat4.java`, `VAO.java`;
`runelite-client/src/main/resources/net/runelite/client/plugins/gpu/`: `vert.glsl`, `frag.glsl`,
`hsl_to_rgb.glsl`, `colorblind.glsl`;
`runelite-client/.../plugins/animsmoothing/AnimationSmoothingPlugin.java`,
`runelite-client/.../plugins/camera/CameraPlugin.java`, `CameraConfig.java`;
`runelite-api/src/main/java/net/runelite/api/`: `Perspective.java`, `Constants.java`, `Client.java`,
`Projectile.java`, `Model.java`, `SceneTileModel.java`, `JagexColor.java`;
`cache/src/main/java/net/runelite/cache/`: `models/JagexColor.java`, `definitions/ModelDefinition.java`,
`definitions/loaders/ModelLoader.java`, `definitions/TextureDefinition.java`,
`definitions/loaders/TextureLoader.java`, `definitions/SequenceDefinition.java`,
`definitions/loaders/SequenceLoader.java`, `definitions/SpotAnimDefinition.java`,
`definitions/loaders/SpotAnimLoader.java`, `definitions/loaders/FrameLoader.java`,
`definitions/UnderlayDefinition.java`, `definitions/OverlayDefinition.java`,
`definitions/loaders/NpcLoader.java`, `definitions/loaders/MapLoader.java`, `region/Region.java`,
`MapImageDumper.java`, `item/ItemSpriteFactory.java`, `item/Model.java`.

[HTTP] `https://archive.openrs2.org/caches/runescape/2746/archives/7/groups/1.dat`,
`.../archives/255/groups/7.dat` and `.../2746/keys.json` all return 200 with
`Access-Control-Allow-Origin: *`; group responses carry `Cache-Control: max-age=86400, public`. Loc files
(`l<x>_<y>`) are XTEA-encrypted and need the keys from `keys.json`; terrain files are not.
