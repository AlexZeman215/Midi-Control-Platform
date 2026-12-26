export const MAX_BRUTE_STEPS = 128;
export const STEPS_PER_BRUTE_BANK = 16;
export const BRUTE_BANK_COUNT = 8;

export type BruteDivision = '1/4' | '1/8' | '1/8T' | '1/16' | '1/16T' | '1/32';
export type BruteDirection = 'forward' | 'reverse' | 'pendulum' | 'random';
export type BruteScaleId =
  | 'chromatic'
  | 'minor'
  | 'major'
  | 'dorian'
  | 'phrygian'
  | 'harmonicMinor'
  | 'pentatonicMinor'
  | 'pentatonicMajor';

export type OctaveAdvanceMode = 'off' | 'up1' | 'up2' | 'upDown1' | 'upDown2' | 'down1';
export type OctaveAdvanceEvery = 'loop' | 'bar' | 'step';
export type StereoAdvanceMode = 'off' | 'alternate' | 'sweep' | 'byOctave' | 'random';

export interface AdvanceSettings {
  octaveMode: OctaveAdvanceMode;
  octaveEvery: OctaveAdvanceEvery;
  stereoMode: StereoAdvanceMode;
  stereoWidth: number; // 0..100
  sendMidiPanCC: boolean;
}

export const DEFAULT_ADVANCE_SETTINGS: AdvanceSettings = {
  octaveMode: 'off',
  octaveEvery: 'loop',
  stereoMode: 'off',
  stereoWidth: 75,
  sendMidiPanCC: true,
};

export type RouterMode = 'layer' | 'split' | 'alternate' | 'bankSplit';
export type StreamDirection = 'follow' | BruteDirection;

export interface MidiOutputTarget {
  id: string;
  name: string;
  outputId: string; // '' (primary/internal), 'internal', 'plugin:<id>', 'all', or hardware port ID
  channel: number; // 1..16
  enabled: boolean;
  muted: boolean;
  direction: StreamDirection;
  transpose: number; // -24..+24
  velocityScale: number; // 25..150 %
  noteMin: number; // 0..127
  noteMax: number; // 0..127
  banks: number[]; // 0..7
  ccOverrideEnabled: boolean;
  ccNumber: number; // 0..127
  ccValue: number; // 0..127
  ccAccentBump: number; // -64..+64
  sendClock: boolean;
}

export interface MultiOutSettings {
  enabled: boolean;
  mode: RouterMode;
  targets: MidiOutputTarget[];
}

export function createMultiOutTarget(
  overrides: Partial<MidiOutputTarget> = {}
): MidiOutputTarget {
  return {
    id: overrides.id ?? `tgt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: overrides.name ?? 'Plugin A',
    outputId: overrides.outputId ?? 'internal',
    channel: overrides.channel ?? 1,
    enabled: overrides.enabled ?? true,
    muted: overrides.muted ?? false,
    direction: overrides.direction ?? 'follow',
    transpose: overrides.transpose ?? 0,
    velocityScale: overrides.velocityScale ?? 100,
    noteMin: overrides.noteMin ?? 24,
    noteMax: overrides.noteMax ?? 108,
    banks: overrides.banks ?? [0, 1, 2, 3, 4, 5, 6, 7],
    ccOverrideEnabled: overrides.ccOverrideEnabled ?? false,
    ccNumber: overrides.ccNumber ?? 74,
    ccValue: overrides.ccValue ?? 90,
    ccAccentBump: overrides.ccAccentBump ?? 20,
    sendClock: overrides.sendClock ?? false,
  };
}

export const DEFAULT_MULTI_OUT_SETTINGS: MultiOutSettings = {
  enabled: false,
  mode: 'layer',
  targets: [
    createMultiOutTarget({ id: 'tgt-default-a', name: 'Synth A', outputId: 'internal', channel: 1 }),
  ],
};

export interface BruteStep {
  active: boolean;
  note: number; // MIDI note 12..96
  velocity: number; // 1..127
  gate: number; // 10..100 %
  accent: boolean;
  slide: boolean;
  tie: boolean;
  probability: number; // 0..100 %
  ratchet?: number; // 1..4 sub-step repeats
}

export const MAX_BRUTE_CC_LANES = 4;

export interface BruteCcStep {
  active: boolean;
  value: number; // 0..127
}

export interface BruteCcLane {
  id: string;
  cc: number; // 0..127
  label: string;
  muted: boolean;
  smooth: boolean;
  channelOverride: number | null; // null = follow sequencer channel, 1..16 override
  steps: BruteCcStep[]; // length 128
}

export const BRUTE_CC_PRESETS: ReadonlyArray<{ cc: number; label: string }> = [
  { cc: 74, label: 'Filter Cutoff' },
  { cc: 71, label: 'Resonance' },
  { cc: 1, label: 'Mod Wheel' },
  { cc: 11, label: 'Expression' },
  { cc: 10, label: 'Pan' },
  { cc: 7, label: 'Volume' },
  { cc: 73, label: 'Attack' },
  { cc: 72, label: 'Release' },
  { cc: 2, label: 'Breath' },
  { cc: 5, label: 'Portamento Time' },
  { cc: 64, label: 'Sustain' },
  { cc: 91, label: 'Reverb Send' },
  { cc: 94, label: 'Delay Send' },
];

export interface BruteSequencePreset {
  id: string;
  name: string;
  bpm: number;
  length: number; // 1..128
  division: BruteDivision;
  swing: number; // 0..75
  direction: BruteDirection;
  rootNote: number; // 0..11 (C..B)
  scale: BruteScaleId;
  octaveOffset: number; // -2..+2
  bankOctaves: number[]; // length 8, -3..+3
  steps: BruteStep[]; // length 128
  ccLanes?: BruteCcLane[];
  advance?: AdvanceSettings;
  multiOut?: MultiOutSettings;
  updatedAt: number;
}

export interface SongClip {
  id: string;
  presetId: string;
  label: string;
  snapshot: BruteSequencePreset;
  startBank?: number; // 0..7 if single 16-step box
  endBank?: number;
  repeats: number; // 1..16
  octaveShift: number; // -3..+3
  muted: boolean;
}

export interface SongArrangement {
  id: string;
  name: string;
  bpm: number;
  useClipBpm: boolean;
  loopSong: boolean;
  clips: SongClip[];
  updatedAt: number;
}

export interface SongPlayhead {
  clipId: string;
  clipIndex: number;
  repeatIndex: number;
  stepInClip: number;
  totalClipSteps: number;
  note: number | null;
}

export const DIVISION_MULTIPLIERS: Record<BruteDivision, number> = {
  '1/4': 1,
  '1/8': 0.5,
  '1/8T': 1 / 3,
  '1/16': 0.25,
  '1/16T': 1 / 6,
  '1/32': 0.125,
};

export const BRUTE_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const BRUTE_SCALE_LABELS: Record<BruteScaleId, string> = {
  chromatic: 'Chromatic',
  minor: 'Natural Minor',
  major: 'Major',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  harmonicMinor: 'Harmonic Minor',
  pentatonicMinor: 'Minor Pentatonic',
  pentatonicMajor: 'Major Pentatonic',
};

export const BRUTE_SCALE_INTERVALS: Record<BruteScaleId, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  pentatonicMinor: [0, 3, 5, 7, 10],
  pentatonicMajor: [0, 2, 4, 7, 9],
};

export const DEFAULT_BRUTE_BANK_OCTAVES = [0, 0, 0, 0, 0, 0, 0, 0];

export function createEmptyBruteStep(note = 36): BruteStep {
  return {
    active: false,
    note,
    velocity: 96,
    gate: 65,
    accent: false,
    slide: false,
    tie: false,
    probability: 100,
    ratchet: 1,
  };
}

export function normalizeBruteBankOctaves(arr?: number[]): number[] {
  return Array.from({ length: BRUTE_BANK_COUNT }, (_, i) => {
    const v = arr?.[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
    return Math.max(-3, Math.min(3, Math.round(v)));
  });
}

export function quantizeNoteToScale(
  note: number,
  rootNote: number,
  scale: BruteScaleId
): number {
  const clamped = Math.max(12, Math.min(96, Math.round(note)));
  if (scale === 'chromatic') return clamped;
  const intervals = BRUTE_SCALE_INTERVALS[scale];
  let best = clamped;
  let bestDist = 99;
  for (let delta = -6; delta <= 6; delta++) {
    const candidate = clamped + delta;
    if (candidate < 12 || candidate > 96) continue;
    const pc = ((candidate - rootNote) % 12 + 12) % 12;
    if (intervals.includes(pc) && Math.abs(delta) < bestDist) {
      bestDist = Math.abs(delta);
      best = candidate;
    }
  }
  return best;
}

export function isNoteInScale(note: number, rootNote: number, scale: BruteScaleId): boolean {
  if (scale === 'chromatic') return true;
  const pc = ((note - rootNote) % 12 + 12) % 12;
  return BRUTE_SCALE_INTERVALS[scale].includes(pc);
}

export function bruteNoteToName(midi: number): string {
  const n = Math.max(0, Math.min(127, Math.round(midi)));
  const oct = Math.floor(n / 12) - 1;
  return `${BRUTE_NOTE_NAMES[n % 12]}${oct}`;
}

export function getAutoLoopCount(mode: OctaveAdvanceMode): number {
  switch (mode) {
    case 'up1':
    case 'down1':
      return 2;
    case 'up2':
      return 3;
    case 'upDown1':
      return 4;
    case 'upDown2':
      return 8;
    default:
      return 1;
  }
}

export function getOctaveOffsetForCycle(mode: OctaveAdvanceMode, cycle: number): number {
  const c = Math.max(0, Math.floor(cycle));
  switch (mode) {
    case 'up1':
      return c % 2 === 0 ? 0 : 1;
    case 'up2':
      return c % 3;
    case 'down1':
      return c % 2 === 0 ? 0 : -1;
    case 'upDown1': {
      const seq = [0, 1, 0, -1];
      return seq[c % seq.length];
    }
    case 'upDown2': {
      const seq = [0, 1, 2, 1, 0, -1, -2, -1];
      return seq[c % seq.length];
    }
    default:
      return 0;
  }
}

export function computeStereoPan(
  mode: StereoAdvanceMode,
  widthPct: number,
  stepCounter: number,
  octaveOffset: number
): number {
  const width = Math.max(0, Math.min(1, widthPct / 100));
  if (mode === 'off' || width <= 0) return 0;
  if (mode === 'alternate') {
    return (stepCounter % 2 === 0 ? -1 : 1) * width;
  }
  if (mode === 'sweep') {
    const phase = (stepCounter % 16) / 16;
    return Math.sin(phase * Math.PI * 2) * width;
  }
  if (mode === 'byOctave') {
    return Math.max(-1, Math.min(1, (octaveOffset / 2) * width));
  }
  // random
  return (Math.random() * 2 - 1) * width;
}

export function getCcPresetLabel(cc: number): string {
  const found = BRUTE_CC_PRESETS.find((p) => p.cc === cc);
  return found ? found.label : `CC ${cc}`;
}

export function createEmptyCcLane(
  cc = 74,
  label?: string,
  defaultValue = 64
): BruteCcLane {
  const clampedCc = Math.max(0, Math.min(127, Math.round(cc)));
  const clampedVal = Math.max(0, Math.min(127, Math.round(defaultValue)));
  return {
    id: `cc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    cc: clampedCc,
    label: label ?? getCcPresetLabel(clampedCc),
    muted: false,
    smooth: false,
    channelOverride: null,
    steps: Array.from({ length: MAX_BRUTE_STEPS }, () => ({
      active: false,
      value: clampedVal,
    })),
  };
}

export function cloneCcLanes(lanes: BruteCcLane[] | undefined): BruteCcLane[] {
  if (!Array.isArray(lanes)) return [];
  return lanes.map((lane) => ({
    ...lane,
    steps: lane.steps.map((s) => ({ active: Boolean(s.active), value: s.value })),
  }));
}

export function normalizeCcLanes(lanes: unknown): BruteCcLane[] {
  if (!Array.isArray(lanes)) return [];
  return lanes.slice(0, MAX_BRUTE_CC_LANES).map((raw, idx) => {
    const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<BruteCcLane>;
    const cc =
      typeof src.cc === 'number' && Number.isFinite(src.cc)
        ? Math.max(0, Math.min(127, Math.round(src.cc)))
        : 74;
    const rawSteps = Array.isArray(src.steps) ? src.steps : [];
    const steps: BruteCcStep[] = Array.from({ length: MAX_BRUTE_STEPS }, (_, i) => {
      const st = rawSteps[i] as Partial<BruteCcStep> | undefined;
      const val =
        st && typeof st.value === 'number' && Number.isFinite(st.value)
          ? Math.max(0, Math.min(127, Math.round(st.value)))
          : 64;
      return {
        active: Boolean(st?.active),
        value: val,
      };
    });
    return {
      id: typeof src.id === 'string' && src.id.length > 0 ? src.id : `cc-lane-${idx}`,
      cc,
      label: typeof src.label === 'string' && src.label.trim() ? src.label.trim() : getCcPresetLabel(cc),
      muted: Boolean(src.muted),
      smooth: Boolean(src.smooth),
      channelOverride:
        typeof src.channelOverride === 'number' && Number.isFinite(src.channelOverride)
          ? Math.max(1, Math.min(16, Math.round(src.channelOverride)))
          : null,
      steps,
    };
  });
}

/**
 * Evenly distributes `hits` pulses across `steps` slots (Euclidean / Bjorklund rhythm)
 * and rotates the resulting pattern by `rotate` slots.
 */
export function generateEuclideanPattern(
  steps: number,
  hits: number,
  rotate = 0
): boolean[] {
  const n = Math.max(1, Math.min(MAX_BRUTE_STEPS, Math.round(steps)));
  const k = Math.max(0, Math.min(n, Math.round(hits)));
  if (k === 0) return Array.from({ length: n }, () => false);
  if (k === n) return Array.from({ length: n }, () => true);

  const base: boolean[] = Array.from({ length: n }, (_, i) => {
    const prev = Math.floor(((i - 1) * k) / n);
    const curr = Math.floor((i * k) / n);
    return i === 0 ? true : curr > prev;
  });

  const shift = ((Math.round(rotate) % n) + n) % n;
  if (shift === 0) return base;
  return Array.from({ length: n }, (_, i) => base[(i - shift + n) % n]);
}

