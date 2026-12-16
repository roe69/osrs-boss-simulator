// loc (object), config group 6 (RuneLite ObjectLoader with rev220 sound data, plus its post()).

import type { LocDef } from '../../shared';
import { Reader } from '../reader';
import { UnknownOpcode, readMorph, readOp, readRecolor, skipEntityOp } from './common';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type LocModel = LocDef['models'][number];

export function decodeLoc(id: number, data: Uint8Array): LocDef {
  const r = new Reader(data);
  const ops: (string | null)[] = [null, null, null, null, null];
  let models: LocModel[] = [];
  let typed = false;
  let wallOrDoor = -1;
  const d: Mutable<LocDef> = {
    id,
    name: 'null',
    models,
    sizeX: 1,
    sizeY: 1,
    interactType: 2,
    blocksProjectile: true,
    wallOrDoor: -1,
    contouredGround: -1,
    mergeNormals: false,
    anim: -1,
    decorDisplacement: 16,
    ambient: 0,
    contrast: 0,
    ops,
    recolor: null,
    retexture: null,
    modelSizeX: 128,
    modelSizeHeight: 128,
    modelSizeY: 128,
    offsetX: 0,
    offsetHeight: 0,
    offsetY: 0,
    params: new Map(),
  };
  const readModels = (wide: boolean, withShape: boolean): void => {
    const n = r.u8();
    if (n === 0) return;
    models = [];
    for (let i = 0; i < n; i++) {
      const model = wide ? r.i32() : r.u16();
      models.push({ model, shape: withShape ? r.u8() : -1 });
    }
    typed = withShape;
  };
  for (;;) {
    const op = r.u8();
    if (op === 0) break;
    if (op === 1) readModels(false, true);
    else if (op === 2) d.name = r.string();
    else if (op === 5) readModels(false, false);
    else if (op === 6) readModels(true, true);
    else if (op === 7) readModels(true, false);
    else if (op === 14) d.sizeX = r.u8();
    else if (op === 15) d.sizeY = r.u8();
    else if (op === 17) {
      d.interactType = 0;
      d.blocksProjectile = false;
    } else if (op === 18) d.blocksProjectile = false;
    else if (op === 19) wallOrDoor = r.u8();
    else if (op === 21) d.contouredGround = 0;
    else if (op === 22) d.mergeNormals = true;
    else if (op === 62) d.mirror = true;
    else if (op === 64) d.castsShadow = false;
    else if (op === 23 || op === 73 || op === 74 || op === 89 || op === 90 || op === 94) {
      // modelClipped, obstructs ground, hollow, random anim start, defer anim, unknown
    } else if (op === 24) {
      const a = r.u16();
      d.anim = a === 0xffff ? -1 : a;
    } else if (op === 27) d.interactType = 1;
    else if (op === 28) d.decorDisplacement = r.u8();
    else if (op === 29) d.ambient = r.s8();
    else if (op >= 30 && op < 35) ops[op - 30] = readOp(r);
    else if (op === 39) d.contrast = r.s8() * 25;
    else if (op === 40) d.recolor = readRecolor(r);
    else if (op === 41) d.retexture = readRecolor(r);
    else if (op === 42 || op === 61 || op === 68 || op === 82) r.u16();
    else if (op === 65) d.modelSizeX = r.u16();
    else if (op === 66) d.modelSizeHeight = r.u16();
    else if (op === 67) d.modelSizeY = r.u16();
    else if (op === 69 || op === 75 || op === 91 || op === 95 || op === 96) r.u8();
    // Offsets are signed shorts in the client (readShort).
    else if (op === 70) d.offsetX = r.s16();
    else if (op === 71) d.offsetHeight = r.s16();
    else if (op === 72) d.offsetY = r.s16();
    else if (op === 77 || op === 92) d.morph = readMorph(r, op === 92);
    else if (op === 78) r.skip(4); // u16 sound, u8 distance, u8 retain
    else if (op === 79) {
      r.skip(6); // u16 min, u16 max, u8 distance, u8 retain
      r.skip(r.u8() * 2);
    } else if (op === 81) d.contouredGround = r.u8() * 256;
    else if (op === 93) r.skip(6);
    else if (op >= 100 && op <= 102) skipEntityOp(r, op + 151);
    else if (op === 249) d.params = r.params();
    else throw new UnknownOpcode('loc', id, op);
  }
  // ObjectLoader.post: wallOrDoor defaults from the model list and ops.
  if (wallOrDoor === -1) {
    wallOrDoor = 0;
    if (models.length > 0 && (!typed || models[0]!.shape === 10)) wallOrDoor = 1;
    if (ops.some((o) => o !== null)) wallOrDoor = 1;
  }
  d.wallOrDoor = wallOrDoor;
  d.models = models;
  return d;
}
