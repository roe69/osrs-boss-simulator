// Decoded config types (archive 2, docs/cache.md 7). Field units are the cache's own; -1 = none.

/** find -> replace pairs applied before lighting: colours u16 HSL (as ModelData.faceColors), textures u16 ids. */
export interface Recolor {
  readonly find: readonly number[];
  readonly replace: readonly number[];
}

/** param key -> value (cache readParams). */
export type Params = ReadonlyMap<number, number | string>;

/** npc, config group 9 (NpcLoader rev >= 233). */
export interface NpcDef {
  readonly id: number;
  readonly name: string;
  readonly models: readonly number[];
  readonly chatheadModels: readonly number[];
  readonly size: number;
  readonly standSeq: number;
  readonly walkSeq: number;
  readonly walkBackSeq: number;
  readonly walkLeftSeq: number;
  readonly walkRightSeq: number;
  readonly runSeq: number;
  readonly idleRotateLeftSeq: number;
  readonly idleRotateRightSeq: number;
  /** "Attack", "Examine", ... index 0..4, null = no op. */
  readonly ops: readonly (string | null)[];
  readonly recolor: Recolor | null;
  readonly retexture: Recolor | null;
  /** att, def, str, hp, range, mage (ops 74-79). */
  readonly stats: readonly [number, number, number, number, number, number];
  readonly combatLevel: number;
  /** 128 = 1.0. */
  readonly widthScale: number;
  readonly heightScale: number;
  /** Raw s8 (op 100). */
  readonly ambient: number;
  /** Raw s8 (op 101), not pre-scaled. */
  readonly contrast: number;
  readonly rotationSpeed: number;
  readonly interactable: boolean;
  readonly minimapVisible: boolean;
  /** Varbit/varp morph table (ops 106/118), null when absent. */
  readonly morph: { readonly varbit: number; readonly varp: number; readonly ids: readonly number[] } | null;
  readonly params: Params;
}

/** seq, config group 12 (SequenceLoader rev226 layout). */
export interface SeqDef {
  readonly id: number;
  /** Per frame, in client cycles. Empty for skeletal seqs. */
  readonly frameLengths: Uint16Array;
  /** Per frame: (group << 16) | file into archive 0. */
  readonly frameIds: Int32Array;
  /** Loop restart frame (op 2), -1 = none. */
  readonly frameStep: number;
  /** Op 3: framemap labels the movement seq drives under this action (the rest come from the action), null = none. */
  readonly interleave: Uint8Array | null;
  /** Op 17: skeletal bones the movement seq drives under this action (docs/skeletal.md 7), null = none. */
  readonly boneMask: Uint8Array | null;
  readonly forcedPriority: number;
  readonly leftHandItem: number;
  readonly rightHandItem: number;
  readonly maxLoops: number;
  readonly precedenceAnimating: number;
  readonly priority: number;
  readonly replyMode: number;
  /** Skeletal anim id (op 13): group = id >> 16 in archive 22; -1 = frame-based. */
  readonly animMayaId: number;
  readonly mayaStart: number;
  readonly mayaEnd: number;
  /** Frame sounds (op 14), played as their frame is entered (src/engine/seqsound.ts). */
  readonly sounds: readonly SeqSound[];
}

/**
 * One op-14 entry: frame index, synth id, pick weight when a frame has several (roll 1..100), loops, range in
 * tiles (0 = heard by the local player only, from its own seqs) and area size (full volume within
 * (size & 31) - 1 tiles).
 */
export interface SeqSound {
  readonly frame: number;
  readonly soundId: number;
  readonly weight: number;
  readonly loops: number;
  readonly range: number;
  readonly size: number;
}

/** spotanim, config group 13. */
export interface SpotAnimDef {
  readonly id: number;
  readonly model: number;
  readonly seq: number;
  /** 128 = 1.0. */
  readonly scaleXZ: number;
  readonly scaleY: number;
  /** Model turn in degrees (op 6: 0/90/180/270), not JAU. */
  readonly rotation: number;
  /** Raw u8 (op 7). */
  readonly ambient: number;
  /** Raw u8 (op 8). */
  readonly contrast: number;
  readonly recolor: Recolor | null;
  readonly retexture: Recolor | null;
}

/** loc (object), config group 6. */
export interface LocDef {
  readonly id: number;
  readonly name: string;
  /** Model ids per loc shape type; shape -1 = models used for any type (op 5/7). */
  readonly models: readonly { readonly model: number; readonly shape: number }[];
  readonly sizeX: number;
  readonly sizeY: number;
  /** 0 = none, 1 = walls only, 2 = normal. */
  readonly interactType: number;
  readonly blocksProjectile: boolean;
  readonly wallOrDoor: number;
  readonly contouredGround: number;
  readonly mergeNormals: boolean;
  readonly anim: number;
  readonly decorDisplacement: number;
  /** Raw s8 (op 29). */
  readonly ambient: number;
  /** op 39 s8 * 25 (pre-scaled, as RuneLite ObjectLoader). */
  readonly contrast: number;
  readonly ops: readonly (string | null)[];
  readonly recolor: Recolor | null;
  readonly retexture: Recolor | null;
  readonly modelSizeX: number;
  readonly modelSizeHeight: number;
  readonly modelSizeY: number;
  readonly offsetX: number;
  readonly offsetHeight: number;
  readonly offsetY: number;
  /** Op 62 (ObjectComposition.isRotated): the model is mirrored on z; absent = false. */
  readonly mirror?: boolean;
  /** Op 64 sets false: the loc casts no shadow on the ground light (class194); absent = true. */
  readonly castsShadow?: boolean;
  /** Varbit/varp morph table (ops 77/92, last id = the op 92 default or -1); absent = none. */
  readonly morph?: { readonly varbit: number; readonly varp: number; readonly ids: readonly number[] };
  readonly params: Params;
}

/** Equipment model ids for one body type: up to 3 models plus the y offset of the first. */
export interface WornModels {
  readonly models: readonly number[];
  readonly offset: number;
}

/** obj (item), config group 10. */
export interface ObjDef {
  readonly id: number;
  readonly name: string;
  readonly inventoryModel: number;
  readonly zoom2d: number;
  readonly xan2d: number;
  readonly yan2d: number;
  readonly zan2d: number;
  readonly offsetX2d: number;
  readonly offsetY2d: number;
  readonly stackable: boolean;
  readonly members: boolean;
  /** Inventory ops 0..4 ("Eat", "Wield", ...), null = none. */
  readonly iops: readonly (string | null)[];
  /** Ground ops 0..4. */
  readonly ops: readonly (string | null)[];
  /** Equipment slot (wearPos1), -1 = not wearable. */
  readonly wearPos1: number;
  readonly wearPos2: number;
  readonly wearPos3: number;
  readonly male: WornModels;
  readonly female: WornModels;
  readonly maleHead: readonly number[];
  readonly femaleHead: readonly number[];
  readonly recolor: Recolor | null;
  readonly retexture: Recolor | null;
  readonly countObj: readonly number[];
  readonly countCo: readonly number[];
  readonly resizeX: number;
  readonly resizeY: number;
  readonly resizeZ: number;
  /** Raw s8 (op 113). */
  readonly ambient: number;
  /** op 114 s8 * 5 (pre-scaled, as the client's ItemComposition). */
  readonly contrast: number;
  readonly notedTemplate: number;
  readonly notedId: number;
  readonly params: Params;
}

/** identkit, config group 3 (player body parts). */
export interface KitDef {
  readonly id: number;
  readonly bodyPart: number;
  readonly models: readonly number[];
  readonly chatheadModels: readonly number[];
  readonly recolor: Recolor | null;
  readonly retexture: Recolor | null;
  readonly selectable: boolean;
}

/** underlay, config group 1. hsl fields per UnderlayDefinition.calculateHsl. */
export interface UnderlayDef {
  readonly id: number;
  readonly rgb: number;
  readonly hue: number;
  readonly saturation: number;
  readonly lightness: number;
  readonly hueMultiplier: number;
}

/** overlay, config group 4. */
export interface OverlayDef {
  readonly id: number;
  readonly rgb: number;
  /** -1 = none. */
  readonly texture: number;
  readonly hideUnderlay: boolean;
  /** -1 = none. */
  readonly secondaryRgb: number;
  readonly hue: number;
  readonly saturation: number;
  readonly lightness: number;
  readonly otherHue: number;
  readonly otherSaturation: number;
  readonly otherLightness: number;
}

/** Texture record, archive 9 group 0 (7 bytes each). */
export interface TextureDef {
  readonly id: number;
  readonly spriteId: number;
  readonly averageHsl: number;
  readonly opaque: boolean;
  /** 0 none, 1 v-, 2 u-, 3 v+, 4 u+ (docs/render.md 6). */
  readonly animDirection: number;
  readonly animSpeed: number;
}

/** hitsplat, config group 32 (HitSplatLoader). Sprite ids are archive 8 groups, -1 = none. */
export interface HitsplatDef {
  readonly id: number;
  /** Font id (archive 13), -1 = none. */
  readonly font: number;
  /** 0xRRGGBB. */
  readonly textColor: number;
  /** Op 3, 4, 5, 6 sprites (RuneLite names: left, left2, background, right). */
  readonly leftSprite: number;
  readonly leftSprite2: number;
  readonly backgroundSprite: number;
  readonly rightSprite: number;
  readonly scrollToOffsetX: number;
  readonly scrollToOffsetY: number;
  /** Text format; "%1" = the amount. */
  readonly format: string;
  /** Client cycles shown (default 70). */
  readonly displayCycles: number;
  /** Cycle the fade starts, -1 = no fade. */
  readonly fadeStartCycle: number;
  readonly useDamage: number;
  readonly textOffsetY: number;
  /** Varbit/varp multi table (ops 17/18), null when absent. */
  readonly multi: { readonly varbit: number; readonly varp: number; readonly ids: readonly number[] } | null;
}

/** health bar, config group 33 (HealthBarLoader). Field meanings past the sprites are UNVERIFIED. */
export interface HealthbarDef {
  readonly id: number;
  /** Op 7 / 8 sprites (archive 8), -1 = none. */
  readonly frontSprite: number;
  readonly backSprite: number;
  /** Op 14: bar width in pixels (default 30). */
  readonly width: number;
  /** Op 15 (default 0). */
  readonly padding: number;
  /** Op 5 (default 70), cycles the bar stays up. */
  readonly displayCycles: number;
  /** Op 4 sets 0, op 11 sets u16 (default -1). */
  readonly fadeCycles: number;
  /** Op 2 / op 3 bytes (default 255). */
  readonly int2: number;
  readonly int3: number;
}
