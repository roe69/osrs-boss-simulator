# Third-party notices

The shipped page contains no third-party runtime code. Build and test tooling (TypeScript, Vite, Vitest and
their dependencies, see `package.json`) runs only on the developer's machine and is not part of `dist/`.

Game data is not in this repository; the page fetches it from archive.openrs2.org at runtime. Old School
RuneScape and its game data are the property of Jagex Ltd; this project is not affiliated with Jagex.

## RuneStar fonts (CC0 1.0)

The boss select screen's text uses Plain 12, Bold 12 and Quill from github.com/RuneStar/fonts, dedicated to the
public domain under CC0 1.0; the files are in `src/ui/fonts/` and inlined into the page.

## RuneLite (BSD 2-Clause)

Format maths, model and animation maths and GPU shading in this project are ported from RuneLite,
github.com/runelite/runelite, pinned to commit `71250e778a9f3c6e8abc06abc9a4112f7051743a` (2026-10-27).
Each ported file is listed under "Ported files" below with the copyright lines from that file's own header.

```
BSD 2-Clause License

Copyright (c) 2016-2017, Adam <Adam@sigterm.info>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### Files the specs cite

`cache/src/main/java/net/runelite/cache/`:
- `IndexType.java`, `ConfigType.java`, `MapImageDumper.java`
- `fs/Container.java`, `fs/ArchiveFiles.java`, `index/IndexData.java`, `io/InputStream.java`
- `region/RegionLoader.java`, `region/Region.java`, `util/HeightCalc.java`
- `definitions/loaders/`: `NpcLoader`, `EntityOpsLoader`, `SequenceLoader`, `SpotAnimLoader`, `ObjectLoader`,
  `ItemLoader`, `KitLoader`, `UnderlayLoader`, `OverlayLoader`, `ParamLoader`, `GameValLoader`, `ModelLoader`,
  `FrameLoader`, `FramemapLoader`, `TextureLoader`, `SpriteLoader`, `MapLoader`, `LocationsLoader`,
  `sound/SoundEffectLoader`, `sound/SoundEffect1Loader`, `sound/SoundEffect2Loader`, `sound/SoundEffect3Loader`
- `definitions/`: `ModelDefinition`, `SequenceDefinition`, `FramemapDefinition`, `SpotAnimDefinition`,
  `TextureDefinition`, `UnderlayDefinition`, `OverlayDefinition`
- `models/` (`JagexColor`, `VertexNormal`, `FaceNormal`, `CircularAngle`), `item/ItemSpriteFactory.java`,
  `item/Model.java`

`runelite-client/src/main/java/net/runelite/client/plugins/`:
- `gpu/`: `GpuPlugin`, `GpuPluginConfig`, `SceneUploader`, `ModelUploader`, `Zone`, `TextureManager`, `Mat4`, `VAO`
- `animsmoothing/AnimationSmoothingPlugin`, `camera/CameraPlugin`, `camera/CameraConfig`

`runelite-client/src/main/resources/net/runelite/client/plugins/gpu/`: `vert.glsl`, `frag.glsl`,
`hsl_to_rgb.glsl`, `colorblind.glsl`

`runelite-api/src/main/java/net/runelite/api/`: `Perspective`, `Constants`, `Client`, `Projectile`, `Model`,
`SceneTileModel`, `JagexColor`, `CollisionDataFlag`, `SpriteID`, `coords/WorldArea`

### Ported files

#### Cache module (`src/cache`)

Format maths ported from `cache/src/main/java/net/runelite/cache/` at commit
`71250e778a9f3c6e8abc06abc9a4112f7051743a`, under the BSD 2-Clause licence above:

- Copyright (c) 2016-2017, Adam <Adam@sigterm.info>: `io/InputStream.java` (`reader.ts`), `fs/Container.java`
  (`container.ts`), `fs/ArchiveFiles.java` and `index/IndexData.java` (`reftable.ts`), `region/Region.java`
  (terrain heights, `map.ts`), `definitions/loaders/` `NpcLoader`, `SequenceLoader`, `ObjectLoader`, `ItemLoader`,
  `UnderlayLoader`, `OverlayLoader`, `TextureLoader`, `SpriteLoader` and `definitions/` `UnderlayDefinition`,
  `OverlayDefinition` (`config/*.ts`, `sprite.ts`)
- Copyright (c) 2017, Adam <Adam@sigterm.info>: `definitions/loaders/` `SpotAnimLoader`, `KitLoader`, `FrameLoader`,
  `FramemapLoader`, `MapLoader`, `LocationsLoader` (`config/small.ts`, `anim.ts`, `map.ts`)
- Copyright (c) 2020, Adam <Adam@sigterm.info>: `definitions/loaders/ParamLoader` (`config/small.ts`)
- Copyright (c) 2026 Abex: `definitions/loaders/EntityOpsLoader` (`config/common.ts`)
- Copyright (c) 2020, Hexagon <hexagon@fking.work>: `definitions/loaders/HitSplatLoader` (`config/small.ts`)
- Copyright (c) 2020, Trevor <https://github.com/Trevor159>: `definitions/loaders/HealthBarLoader`
  (`config/small.ts`)
- Copyright (c) 2024, Christopher Brown <christoabrown@gmail.com>: `definitions/loaders/FontLoader` (`assets.ts`)
- No per-file header (RuneLite project copyright above): `definitions/loaders/ModelLoader`,
  `definitions/ModelDefinition` (`computeNormals`, `computeTextureUVCoordinates`, `computeAnimationTables`)
  (`model.ts`)

`region/HeightCalc.java` (procedural ground height, `map.ts`) carries its own MIT licence:

```
Copyright (c) 2015 Kyle Friz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`bzip2.ts` is written from the bzip2 format description, not ported from any implementation.

#### Render module (`src/render`)

Maths ported from RuneLite at commit `71250e778a9f3c6e8abc06abc9a4112f7051743a`, under the BSD 2-Clause
licence above:

- Copyright (c) 2020 Abex: `cache/.../models/JagexColor.java` (`palette.ts`: HSLtoRGB, adjustForBrightness,
  createPalette)
- Copyright (c) 2018, Adam <Adam@sigterm.info>: `cache/.../item/ItemSpriteFactory.java` (`lighting.ts`: light,
  method2608, bound2to126); `runelite-client/.../plugins/gpu/ModelUploader.java` (`order.ts`: depth buckets and
  the priority 10/11 walk; `palette.ts`: interpolateHSL; `lighting.ts`: faceTransparency; `dynamic.ts`: the
  orientation rotation and back-face test); `runelite-client/.../plugins/gpu/vert.glsl`, `frag.glsl`
  (`shaders/main.ts`: abhsl unpacking, depth bias, banded vs smooth colour)
- Copyright (c) 2017, Adam <Adam@sigterm.info>: `runelite-api/.../Perspective.java` (`trig.ts`: SINE/COSINE
  tables; `camera.ts`: localToCanvasCpu projection; `terrain.ts`: getTileHeight)
- Copyright (c) 2016-2017, Adam <Adam@sigterm.info>: `cache/.../MapImageDumper.java` (`terrain.ts`: underlay
  blend)
- Copyright (c) 2022 Abex and Copyright 2010 JogAmp Community: `runelite-client/.../plugins/gpu/Mat4.java`
  (`camera.ts`: the infinite reverse-Z projection layout)
- No per-file header (RuneLite project copyright above): `cache/.../definitions/ModelDefinition.java`
  (`lighting.ts`: computeNormals, computeAnimationTables; `pose.ts`: animate; `models.ts`: rotate1)
- Copyright (c) 2018 Abex, Copyright (c) 2018, Adam <Adam@sigterm.info>, Copyright (c) 2019, Wynadorn, at
  commit `d18027d51e67b0ff46a736c7f708e0f0560d46d2`: `runelite-client/.../plugins/camera/CameraPlugin.java` and
  `CameraConfig.java` (`camera.ts` setLimits: expand pitch limit, inner zoom limit 1400, outer limit adjust
  -400..400 subtracted from the outer limit; the Camera rows in `src/ui/settings/schema.ts` with the plugin's
  option names and zoom speed default 25)

#### Engine module (`src/engine`)

Movement and line-of-sight maths ported from `runelite-api/src/main/java/net/runelite/api/` at commit
`71250e778a9f3c6e8abc06abc9a4112f7051743a`, under the BSD 2-Clause licence above:

- Copyright (c) 2018, Woox <https://github.com/wooxsolo>: `coords/WorldArea.java` (`collision.ts`:
  canTravelInDirection, hasLineOfSightTo with getVisibleCandidates / isVisibleCandidate, getComparisonPoint,
  distanceTo2D, isInMeleeDistance)

The collision flag values come from `CollisionDataFlag.java` through `src/shared/engine.ts`. Flag building from
loc shapes, the pathfinder and every combat formula are written from `docs/engine.md` and the OSRS wiki pages
it cites, not ported.

#### Sound (`src/cache/sound.ts`, `src/audio`)

The synth file format is read as in `cache/src/main/java/net/runelite/cache/definitions/loaders/sound/` at
commit `2bb7dcedb35585579b7157a9f0a23c8a237c8d03`, under the BSD 2-Clause licence above:

- Copyright (c) 2017, Adam <Adam@sigterm.info>: `SoundEffectLoader`, `SoundEffect1Loader`, `SoundEffect2Loader`,
  `SoundEffect3Loader` (`sound.ts`: decodeSoundEffect)

RuneLite's cache module does not synthesise; the oscillator, envelope, gate, echo and filter maths in `sound.ts`
and the area-sound attenuation in `src/audio/mix.ts` are written from the game client's observed behaviour.
WebAudio playback is our own.

#### Music (`src/cache/music.ts`)

The music track format (index 6) is read as in
`cache/src/main/java/net/runelite/cache/definitions/loaders/TrackLoader.java` at commit
`2bb7dcedb35585579b7157a9f0a23c8a237c8d03` (unchanged there since 2017), under the BSD 2-Clause licence above:

- Copyright (c) 2017, Adam <Adam@sigterm.info>: `TrackLoader` (`music.ts`: jagexTrackToMidi)

The standard MIDI parser and tempo map in `music.ts` (parseMidi), the patch decoder (`musicpatch.ts`), the
Vorbis decoder (`vorbis.ts`, written from the public Vorbis I specification) and the music synth and player
(`src/audio/music/`) are our own.

#### UI module (`src/ui`)

No RuneLite code is ported. The sprite and font ids in `src/ui/draw/ids.ts` are the cache's own sprite group
ids (named as in `runelite-api/src/main/java/net/runelite/api/SpriteID.java`, cited by `docs/ux.md`); the
prayer, overhead, hitmark, orb and tab ids were checked by eye against cache 2746 with `src/ui/dev/sheet.html`. Menu order, drag rules and the HUD layout are
written from `docs/ux.md`, `docs/engine.md` and the OSRS wiki. The skill icon (`SKILL_*`, staticons) and empty
equipment slot (`EQUIPMENT_SLOT_*`, wornicons) ids follow `SpriteID.java`'s order and were checked by eye in the
ui harness. The minimap terrain (`hud/minimapImage.ts`) reads the packed HSL16 layout of `JagexColor.java`; its
tile colours and wall lines are written from the client's minimap, not ported. The xp level formula is the wiki's.

Ground markers (`src/ui/settings/groundMarkers.ts`, `src/ui/screens/groundMarkers.ts`): written to match the
behaviour of RuneLite's Ground Markers plugin (client 1.13.6, read with `javap`, BSD 2-Clause), no code
ported: the `GroundMarkerPoint` JSON fields, the `#AARRGGBB` colour form
of `http-api` `ColorTypeAdapter`, the Shift menu entries of `GroundMarkerPlugin.onMenuEntryAdded`, the import /
export / clear messages of `GroundMarkerSharingManager` and the drawing rules and defaults of
`GroundMarkerOverlay` / `GroundMarkerConfig`.
