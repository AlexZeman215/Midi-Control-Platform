import {
  DIVISION_MULTIPLIERS,
  MAX_BRUTE_STEPS,
  STEPS_PER_BRUTE_BANK,
  SongArrangement,
  SongClip,
  SongPlayhead,
  normalizeBruteBankOctaves,
} from '../types/bruteSeq';
import {
  MidiPluginEntry,
  MidiPortDevice,
  RoutingMode,
  SoundEngineMode,
} from '../types/midi';
import { internalMidiBus } from './internalMidiBus';
import { midiEngine } from './midiEngine';

export interface SongRuntimeContext {
  targetId: string;
  channel: number;
  allOutputs: MidiPortDevice[];
  routingMode: RoutingMode;
  soloOutputId: string | null;
  plugins: MidiPluginEntry[];
  activePluginId: string | null;
  activeSoundMode: SoundEngineMode;
}

function getClipStepRange(clip: SongClip): { start: number; len: number } {
  if (clip.startBank !== undefined) {
    const endBank = clip.endBank ?? clip.startBank;
    const start = clip.startBank * STEPS_PER_BRUTE_BANK;
    const len = (Math.max(clip.startBank, endBank) - clip.startBank + 1) * STEPS_PER_BRUTE_BANK;
    return { start, len };
  }
  return { start: 0, len: Math.max(1, Math.min(MAX_BRUTE_STEPS, clip.snapshot.length)) };
}

function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let v = value & 0x7f;
  while ((value >>= 7) > 0) {
    v <<= 8;
    v |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(v & 0xff);
    if (v & 0x80) v >>= 8;
    else break;
  }
  return bytes;
}

export function exportSongToMidiBlob(song: SongArrangement, channel = 1): Blob {
  const ppqn = 480;
  const ch = Math.max(0, Math.min(15, channel - 1));
  const events: Array<{ tick: number; bytes: number[] }> = [];

  const usPerQuarter = Math.round(60_000_000 / Math.max(30, Math.min(300, song.bpm || 120)));
  events.push({
    tick: 0,
    bytes: [
      0xff,
      0x51,
      0x03,
      (usPerQuarter >> 16) & 0xff,
      (usPerQuarter >> 8) & 0xff,
      usPerQuarter & 0xff,
    ],
  });

  let cursorTick = 0;
  for (const clip of song.clips) {
    if (clip.muted) continue;
    const { start, len } = getClipStepRange(clip);
    const stepTicks = Math.max(
      20,
      Math.round(ppqn * (DIVISION_MULTIPLIERS[clip.snapshot.division] ?? 0.25))
    );
    const bankOcts = normalizeBruteBankOctaves(clip.snapshot.bankOctaves);

    for (let r = 0; r < Math.max(1, clip.repeats); r++) {
      for (let i = 0; i < len; i++) {
        const absIdx = start + i;
        const step = clip.snapshot.steps[absIdx];
        if (step?.active) {
          const bankOct = bankOcts[Math.floor(absIdx / STEPS_PER_BRUTE_BANK)] ?? 0;
          const note = Math.max(
            0,
            Math.min(127, step.note + (clip.snapshot.octaveOffset + bankOct + clip.octaveShift) * 12)
          );
          const vel = Math.max(
            1,
            Math.min(127, step.accent ? Math.min(127, step.velocity + 18) : step.velocity)
          );
          const startTick = cursorTick + i * stepTicks;
          const gateTicks = Math.max(10, Math.round(stepTicks * (step.gate / 100)));
          events.push({ tick: startTick, bytes: [0x90 | ch, note, vel] });
          events.push({ tick: startTick + gateTicks, bytes: [0x80 | ch, note, 0] });
        }
      }
      cursorTick += len * stepTicks;
    }
  }

  events.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);

  const trackData: number[] = [];
  let prevTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - prevTick);
    prevTick = ev.tick;
    trackData.push(...writeVarLen(delta), ...ev.bytes);
  }
  trackData.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    (ppqn >> 8) & 0xff, ppqn & 0xff,
  ];
  const trkLen = trackData.length;
  const track = [
    0x4d, 0x54, 0x72, 0x6b,
    (trkLen >> 24) & 0xff, (trkLen >> 16) & 0xff, (trkLen >> 8) & 0xff, trkLen & 0xff,
    ...trackData,
  ];

  return new Blob([new Uint8Array([...header, ...track])], { type: 'audio/midi' });
}

class BruteSeqSongEngine {
  private timerId: number | null = null;
  private isPlaying = false;
  private clipIdx = 0;
  private repeatIdx = 0;
  private stepIdx = 0;
  private getSong: (() => SongArrangement) | null = null;
  private getContext: (() => SongRuntimeContext) | null = null;
  private onPlayhead: ((ph: SongPlayhead | null) => void) | null = null;
  private onPlayingChange: ((playing: boolean) => void) | null = null;

  public configure(handlers: {
    getSong: () => SongArrangement;
    getContext: () => SongRuntimeContext;
    onPlayhead: (ph: SongPlayhead | null) => void;
    onPlayingChange: (playing: boolean) => void;
  }) {
    this.getSong = handlers.getSong;
    this.getContext = handlers.getContext;
    this.onPlayhead = handlers.onPlayhead;
    this.onPlayingChange = handlers.onPlayingChange;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public startFrom(startClipIndex = 0): void {
    this.stop();
    const song = this.getSong?.();
    if (!song || song.clips.length === 0) return;

    this.clipIdx = Math.max(0, Math.min(song.clips.length - 1, startClipIndex));
    this.repeatIdx = 0;
    this.stepIdx = 0;
    this.isPlaying = true;
    this.onPlayingChange?.(true);
    this.tick();
  }

  public stop(): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.isPlaying) {
      this.isPlaying = false;
      internalMidiBus.allNotesOff('BruteSeq Song');
      this.onPlayhead?.(null);
      this.onPlayingChange?.(false);
    }
  }

  private findNextActiveClip(song: SongArrangement, fromIdx: number): number {
    for (let i = fromIdx; i < song.clips.length; i++) {
      if (!song.clips[i].muted) return i;
    }
    if (song.loopSong) {
      for (let i = 0; i < fromIdx; i++) {
        if (!song.clips[i].muted) return i;
      }
    }
    return -1;
  }

  private tick(): void {
    if (!this.isPlaying) return;
    const song = this.getSong?.();
    const ctx = this.getContext?.();
    if (!song || !ctx || song.clips.length === 0) {
      this.stop();
      return;
    }

    if (song.clips[this.clipIdx]?.muted) {
      const next = this.findNextActiveClip(song, this.clipIdx + 1);
      if (next < 0) {
        this.stop();
        return;
      }
      this.clipIdx = next;
      this.repeatIdx = 0;
      this.stepIdx = 0;
    }

    const clip = song.clips[this.clipIdx];
    const { start, len } = getClipStepRange(clip);
    const absIdx = start + this.stepIdx;
    const step = clip.snapshot.steps[absIdx];

    const bpm = Math.max(30, Math.min(300, song.useClipBpm ? clip.snapshot.bpm : song.bpm));
    const beatMs = 60_000 / bpm;
    const stepDurMs = beatMs * (DIVISION_MULTIPLIERS[clip.snapshot.division] ?? 0.25);

    let playedNote: number | null = null;
    if (step?.active && (step.probability >= 100 || Math.random() * 100 <= step.probability)) {
      const bankOcts = normalizeBruteBankOctaves(clip.snapshot.bankOctaves);
      const bankOct = bankOcts[Math.floor(absIdx / STEPS_PER_BRUTE_BANK)] ?? 0;
      const note = Math.max(
        12,
        Math.min(108, step.note + (clip.snapshot.octaveOffset + bankOct + clip.octaveShift) * 12)
      );
      const vel = Math.max(
        1,
        Math.min(127, step.accent ? Math.min(127, step.velocity + 20) : step.velocity)
      );
      const gateMs = Math.max(25, Math.round(stepDurMs * (step.gate / 100)));

      const target = ctx.targetId;
      const isSpecificPlugin = target.startsWith('plugin:');
      const sendInternal =
        target === 'internal' || target === 'internal+all' || isSpecificPlugin;
      const sendExternal = target !== 'internal' && !isSpecificPlugin;
      const extTarget = target === 'internal+all' ? 'all' : target;
      const pluginId = isSpecificPlugin ? target.slice(7) : ctx.activePluginId;
      const plugin = pluginId ? ctx.plugins.find((p) => p.id === pluginId) ?? null : null;
      const mode: SoundEngineMode = plugin?.soundMode ?? ctx.activeSoundMode ?? 'plugin';
      const ch = Math.max(1, Math.min(16, ctx.channel));

      if (sendInternal) {
        internalMidiBus.sendNoteToPlugin(ch, note, vel, gateMs, mode, plugin, 'BruteSeq Song');
        midiEngine.emitLog(
          'out',
          plugin ? `Song → ${plugin.name}` : 'Song → Plugin Host',
          [0x90 | (ch - 1), note & 0x7f, vel & 0x7f],
          'trigger'
        );
      }
      if (sendExternal) {
        midiEngine.sendNote(
          extTarget,
          ch,
          note,
          vel,
          gateMs,
          ctx.allOutputs,
          ctx.routingMode,
          ctx.soloOutputId,
          'trigger'
        );
      }
      playedNote = note;
    }

    this.onPlayhead?.({
      clipId: clip.id,
      clipIndex: this.clipIdx,
      repeatIndex: this.repeatIdx,
      stepInClip: this.stepIdx,
      totalClipSteps: len,
      note: playedNote,
    });

    // Advance cursor
    this.stepIdx += 1;
    if (this.stepIdx >= len) {
      this.stepIdx = 0;
      this.repeatIdx += 1;
      if (this.repeatIdx >= Math.max(1, clip.repeats)) {
        this.repeatIdx = 0;
        const nextIdx = this.findNextActiveClip(song, this.clipIdx + 1);
        if (nextIdx < 0) {
          this.timerId = window.setTimeout(() => this.stop(), Math.max(20, Math.round(stepDurMs)));
          return;
        }
        this.clipIdx = nextIdx;
      }
    }

    this.timerId = window.setTimeout(() => this.tick(), Math.max(15, Math.round(stepDurMs)));
  }
}

export const bruteSeqSongEngine = new BruteSeqSongEngine();
