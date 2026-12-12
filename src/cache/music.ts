// Music tracks, index 6 (one group per track, file 0, groups named by the lowercased track name).
// jagexTrackToMidi is ported from RuneLite cache/definitions/loaders/TrackLoader.java (THIRD-PARTY-NOTICES.md):
// the cache stores each MIDI field in its own delta-coded column; this rebuilds a standard MIDI file.
// parseMidi (standard MIDI file -> timed events) is our own.

import type { ArchiveReader } from '../shared';
import { Archive } from '../shared';

// Jagex status codes (low nibble; the high nibble is xor-ed into the running channel).
const J_NOTE_ON = 0;
const J_NOTE_OFF = 1;
const J_CONTROL = 2;
const J_BEND = 3;
const J_CHANNEL_PRESSURE = 4;
const J_POLY_PRESSURE = 5;
const J_PROGRAM = 6;
const J_END = 7;
const J_TEMPO = 23;

type Column = 'bank' | 'mod' | 'mod2' | 'vol' | 'vol2' | 'pan' | 'pan2' | 'nrpnMsb' | 'nrpnLsb' | 'rpnMsb' | 'rpnLsb' | 'command' | 'other';

function controlColumn(c: number): Column {
  switch (c) {
    case 0:
    case 32:
      return 'bank';
    case 1:
      return 'mod';
    case 33:
      return 'mod2';
    case 7:
      return 'vol';
    case 39:
      return 'vol2';
    case 10:
      return 'pan';
    case 42:
      return 'pan2';
    case 99:
      return 'nrpnMsb';
    case 98:
      return 'nrpnLsb';
    case 101:
      return 'rpnMsb';
    case 100:
      return 'rpnLsb';
    case 64:
    case 65:
    case 120:
    case 121:
    case 123:
      return 'command';
    default:
      return 'other';
  }
}

class Out {
  private buf = new Uint8Array(1 << 16);
  len = 0;
  byte(v: number): void {
    if (this.len === this.buf.length) {
      const b = new Uint8Array(this.buf.length * 2);
      b.set(this.buf);
      this.buf = b;
    }
    this.buf[this.len++] = v & 255;
  }
  u16(v: number): void {
    this.byte(v >> 8);
    this.byte(v);
  }
  u32(v: number): void {
    this.u16(v >>> 16);
    this.u16(v);
  }
  varInt(v: number): void {
    for (let shift = 28; shift > 0; shift -= 7) if (v >>> shift) this.byte((v >>> shift) | 128);
    this.byte(v & 127);
  }
  setU32(at: number, v: number): void {
    this.buf[at] = v >>> 24;
    this.buf[at + 1] = (v >>> 16) & 255;
    this.buf[at + 2] = (v >>> 8) & 255;
    this.buf[at + 3] = v & 255;
  }
  bytes(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

/** A cache music track (index 6 file 0) as a standard MIDI file. */
export function jagexTrackToMidi(b: Uint8Array): Uint8Array {
  const s = new Int8Array(b.buffer, b.byteOffset, b.byteLength);
  const tracks = b[b.length - 3]!;
  const division = (b[b.length - 2]! << 8) | b[b.length - 1]!;
  let pos = 0;
  const readVar = (): number => {
    let v = 0;
    let c = s[pos++]!;
    for (; c < 0; c = s[pos++]!) v = (v | (c & 127)) << 7;
    return v | c;
  };

  // Pass 1: status column, counting each opcode kind.
  let tempo = 0;
  let control = 0;
  let noteOn = 0;
  let noteOff = 0;
  let bend = 0;
  let chPressure = 0;
  let polyPressure = 0;
  let program = 0;
  for (let t = 0; t < tracks; t++) {
    for (;;) {
      const st = b[pos++]!;
      if (st === J_END) break;
      if (st === J_TEMPO) tempo++;
      else {
        switch (st & 15) {
          case J_NOTE_ON:
            noteOn++;
            break;
          case J_NOTE_OFF:
            noteOff++;
            break;
          case J_CONTROL:
            control++;
            break;
          case J_BEND:
            bend++;
            break;
          case J_CHANNEL_PRESSURE:
            chPressure++;
            break;
          case J_POLY_PRESSURE:
            polyPressure++;
            break;
          case J_PROGRAM:
            program++;
            break;
          default:
            throw new Error(`music: bad status ${st} at ${pos - 1}`);
        }
      }
    }
  }
  // Delta-time column: one varint per event (end markers included).
  const deltaStart = pos;
  const events = tracks + tempo + control + noteOn + noteOff + bend + chPressure + polyPressure + program;
  for (let i = 0; i < events; i++) readVar();

  // Controller-number column, counting the values each controller kind needs.
  let controlPos = pos;
  const count: Record<Column, number> = {
    bank: 0, mod: 0, mod2: 0, vol: 0, vol2: 0, pan: 0, pan2: 0, nrpnMsb: 0, nrpnLsb: 0, rpnMsb: 0, rpnLsb: 0, command: 0, other: 0,
  };
  let cn = 0;
  for (let i = 0; i < control; i++) {
    cn = (cn + b[pos++]!) & 127;
    count[controlColumn(cn)]++;
  }
  // Bank selects share the program column.
  program += count.bank;

  // Column layout, in file order.
  const at = {} as Record<Exclude<Column, 'bank'> | 'poly' | 'chPressure' | 'bendHi' | 'notes' | 'noteOn' | 'noteOff' | 'program' | 'bendLo' | 'tempo', number>;
  const col = (name: keyof typeof at, n: number): void => {
    at[name] = pos;
    pos += n;
  };
  col('command', count.command);
  col('poly', polyPressure);
  col('chPressure', chPressure);
  col('bendHi', bend);
  col('mod', count.mod);
  col('vol', count.vol);
  col('pan', count.pan);
  col('notes', noteOn + noteOff + polyPressure);
  col('noteOn', noteOn);
  col('other', count.other);
  col('noteOff', noteOff);
  col('mod2', count.mod2);
  col('vol2', count.vol2);
  col('pan2', count.pan2);
  col('program', program);
  col('bendLo', bend);
  col('nrpnMsb', count.nrpnMsb);
  col('nrpnLsb', count.nrpnLsb);
  col('rpnMsb', count.rpnMsb);
  col('rpnLsb', count.rpnLsb);
  col('tempo', tempo * 3);

  const out = new Out();
  out.u32(0x4d546864); // MThd
  out.u32(6);
  out.u16(tracks > 1 ? 1 : 0);
  out.u16(tracks);
  out.u16(division);

  // Pass 2: rebuild each track, every value a running delta in its own column.
  pos = deltaStart;
  let statusPos = 0;
  let channel = 0;
  let key = 0;
  let onVel = 0;
  let offVel = 0;
  let bendV = 0;
  let chPress = 0;
  let polyPress = 0;
  const ctrl = new Int32Array(128);
  cn = 0;
  for (let t = 0; t < tracks; t++) {
    out.u32(0x4d54726b); // MTrk
    const lenAt = out.len;
    out.u32(0);
    let last = -1;
    for (;;) {
      out.varInt(readVar());
      const st = b[statusPos++]!;
      const fresh = st !== last; // running status as RuneLite writes it
      last = st & 15;
      if (st === J_END) {
        out.byte(0xff);
        out.byte(0x2f);
        out.byte(0);
        break;
      }
      if (st === J_TEMPO) {
        out.byte(0xff);
        out.byte(0x51);
        out.byte(3);
        for (let i = 0; i < 3; i++) out.byte(b[at.tempo++]!);
        continue;
      }
      channel ^= st >> 4;
      const op = st & 15;
      if (op === J_NOTE_ON) {
        if (fresh) out.byte(0x90 + channel);
        key += s[at.notes++]!;
        onVel += s[at.noteOn++]!;
        out.byte(key & 127);
        out.byte(onVel & 127);
      } else if (op === J_NOTE_OFF) {
        if (fresh) out.byte(0x80 + channel);
        key += s[at.notes++]!;
        offVel += s[at.noteOff++]!;
        out.byte(key & 127);
        out.byte(offVel & 127);
      } else if (op === J_CONTROL) {
        if (fresh) out.byte(0xb0 + channel);
        cn = (cn + s[controlPos++]!) & 127;
        out.byte(cn);
        const c = controlColumn(cn);
        const column = c === 'bank' ? 'program' : c;
        const v = s[at[column]++]! + ctrl[cn]!;
        ctrl[cn] = v;
        out.byte(v & 127);
      } else if (op === J_BEND) {
        if (fresh) out.byte(0xe0 + channel);
        bendV += s[at.bendLo++]!;
        bendV += s[at.bendHi++]! << 7;
        out.byte(bendV & 127);
        out.byte((bendV >> 7) & 127);
      } else if (op === J_CHANNEL_PRESSURE) {
        if (fresh) out.byte(0xd0 + channel);
        chPress += s[at.chPressure++]!;
        out.byte(chPress & 127);
      } else if (op === J_POLY_PRESSURE) {
        if (fresh) out.byte(0xa0 + channel);
        key += s[at.notes++]!;
        polyPress += s[at.poly++]!;
        out.byte(key & 127);
        out.byte(polyPress & 127);
      } else if (op === J_PROGRAM) {
        if (fresh) out.byte(0xc0 + channel);
        out.byte(s[at.program++]!);
      } else throw new Error(`music: bad status ${st}`);
    }
    out.setU32(lenAt, out.len - lenAt - 4);
  }
  return out.bytes();
}

export type MusicEventKind = 'on' | 'off' | 'control' | 'program' | 'bend' | 'pressure' | 'poly';

/** One channel event at its time from the start of the track. */
export interface MusicEvent {
  /** Seconds from the start, after the tempo map. */
  time: number;
  tick: number;
  kind: MusicEventKind;
  channel: number;
  /** Key, controller number, program or bend (0..16383, 8192 = centre). */
  a: number;
  /** Velocity or controller value; 0 where unused. */
  b: number;
}

export interface MusicTrack {
  /** Ticks per quarter note. */
  division: number;
  /** Channel events in time order (tracks merged; ties keep file order). */
  events: MusicEvent[];
  /** Seconds to the last end-of-track. */
  duration: number;
}

/** Standard MIDI file -> channel events timed by its tempo map (default 120 bpm). */
export function parseMidi(m: Uint8Array): MusicTrack {
  let p = 0;
  const u32 = (): number => ((m[p++]! << 24) | (m[p++]! << 16) | (m[p++]! << 8) | m[p++]!) >>> 0;
  const u16 = (): number => (m[p++]! << 8) | m[p++]!;
  const vlq = (): number => {
    let v = 0;
    for (;;) {
      const c = m[p++]!;
      v = (v << 7) | (c & 127);
      if (c < 128) return v;
    }
  };
  if (u32() !== 0x4d546864) throw new Error('midi: no MThd');
  const hlen = u32();
  const start = p;
  u16(); // format
  const ntracks = u16();
  const division = u16();
  if (division & 0x8000) throw new Error('midi: SMPTE time division not supported');
  p = start + hlen;

  type Raw = { tick: number; order: number; kind: MusicEventKind | 'tempo' | 'end'; channel: number; a: number; b: number };
  const raw: Raw[] = [];
  let order = 0;
  for (let t = 0; t < ntracks; t++) {
    if (u32() !== 0x4d54726b) throw new Error('midi: no MTrk');
    const len = u32();
    const end = p + len;
    let tick = 0;
    let running = 0;
    while (p < end) {
      tick += vlq();
      let st = m[p]!;
      if (st & 0x80) p++;
      else st = running;
      if (st === 0xff) {
        const type = m[p++]!;
        const len = vlq();
        if (type === 0x51 && len === 3) raw.push({ tick, order: order++, kind: 'tempo', channel: 0, a: (m[p]! << 16) | (m[p + 1]! << 8) | m[p + 2]!, b: 0 });
        else if (type === 0x2f) raw.push({ tick, order: order++, kind: 'end', channel: 0, a: 0, b: 0 });
        p += len;
        continue;
      }
      if (st === 0xf0 || st === 0xf7) {
        p += vlq();
        continue;
      }
      running = st;
      const channel = st & 15;
      const a = m[p++]!;
      switch (st >> 4) {
        case 0x8:
          raw.push({ tick, order: order++, kind: 'off', channel, a, b: m[p++]! });
          break;
        case 0x9: {
          const v = m[p++]!;
          raw.push({ tick, order: order++, kind: v ? 'on' : 'off', channel, a, b: v });
          break;
        }
        case 0xa:
          raw.push({ tick, order: order++, kind: 'poly', channel, a, b: m[p++]! });
          break;
        case 0xb:
          raw.push({ tick, order: order++, kind: 'control', channel, a, b: m[p++]! });
          break;
        case 0xc:
          raw.push({ tick, order: order++, kind: 'program', channel, a, b: 0 });
          break;
        case 0xd:
          raw.push({ tick, order: order++, kind: 'pressure', channel, a, b: 0 });
          break;
        case 0xe:
          raw.push({ tick, order: order++, kind: 'bend', channel, a: a | (m[p++]! << 7), b: 0 });
          break;
        default:
          throw new Error(`midi: bad status ${st}`);
      }
    }
    p = end;
  }
  raw.sort((x, y) => x.tick - y.tick || x.order - y.order);

  const events: MusicEvent[] = [];
  let usPerQuarter = 500000;
  let lastTick = 0;
  let seconds = 0;
  let duration = 0;
  for (const r of raw) {
    seconds += ((r.tick - lastTick) * usPerQuarter) / (division * 1e6);
    lastTick = r.tick;
    if (r.kind === 'tempo') usPerQuarter = r.a;
    else if (r.kind === 'end') duration = Math.max(duration, seconds);
    else events.push({ time: seconds, tick: r.tick, kind: r.kind, channel: r.channel, a: r.a, b: r.b });
  }
  return { division, events, duration: Math.max(duration, seconds) };
}

/**
 * Group id of a track in index 6 by its name. Some cache names drop the space before a trailing number
 * ("sea shanty2"), so that spelling is tried second.
 */
export function musicTrackGroup(reader: ArchiveReader, name: string): number | null {
  return reader.groupByName(Archive.MusicTracks, name) ?? reader.groupByName(Archive.MusicTracks, name.replace(/\s+(\d+)$/, '$1'));
}

/** Loads and decodes a named track; null when the name is not in index 6. */
export async function loadMusicTrack(reader: ArchiveReader, name: string): Promise<MusicTrack | null> {
  const g = musicTrackGroup(reader, name);
  if (g === null) return null;
  const bytes = await reader.file(Archive.MusicTracks, g, 0);
  return bytes ? parseMidi(jagexTrackToMidi(bytes)) : null;
}
