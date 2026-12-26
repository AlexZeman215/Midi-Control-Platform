import {
  BRUTE_SCALE_INTERVALS,
  BruteScaleId,
  BruteSequencePreset,
  BruteStep,
  DEFAULT_BRUTE_BANK_OCTAVES,
  MAX_BRUTE_STEPS,
  createEmptyBruteStep,
  normalizeBruteBankOctaves,
} from '../types/bruteSeq';

export function cloneBruteSteps(steps: BruteStep[]): BruteStep[] {
  return steps.map((s) => ({ ...s }));
}

export function generateMusicalPattern(opts: {
  length: number;
  rootNote: number;
  scale: BruteScaleId;
  style: 'bassline' | 'acid' | 'arpeggio' | 'sparse';
  existing?: BruteStep[];
}): BruteStep[] {
  const intervals = BRUTE_SCALE_INTERVALS[opts.scale];
  const baseNote = 36 + opts.rootNote; // C2 + root
  const out = opts.existing
    ? cloneBruteSteps(opts.existing)
    : Array.from({ length: MAX_BRUTE_STEPS }, () => createEmptyBruteStep(baseNote));

  const density =
    opts.style === 'sparse' ? 0.36 : opts.style === 'acid' ? 0.78 : opts.style === 'arpeggio' ? 0.85 : 0.64;

  for (let i = 0; i < Math.min(MAX_BRUTE_STEPS, opts.length); i++) {
    const isDownbeat = i % 4 === 0;
    const isOffbeat = i % 2 === 1;
    const chance = isDownbeat ? Math.min(0.95, density + 0.28) : isOffbeat ? density * 0.78 : density;
    const active = opts.style === 'arpeggio' ? Math.random() < chance || i % 2 === 0 : Math.random() < chance;

    if (!active) {
      out[i] = createEmptyBruteStep(baseNote);
      continue;
    }

    let note: number;
    if (opts.style === 'arpeggio') {
      const idx = i % intervals.length;
      const oct = Math.floor(i / intervals.length) % 2;
      note = baseNote + 12 + intervals[idx] + oct * 12;
    } else if (opts.style === 'acid') {
      const deg = intervals[Math.floor(Math.random() * intervals.length)];
      const octJump = Math.random() < 0.28 ? 12 : Math.random() < 0.14 ? -12 : 0;
      note = baseNote + deg + octJump;
    } else if (opts.style === 'bassline') {
      const pick = isDownbeat ? 0 : Math.floor(Math.random() * Math.min(5, intervals.length));
      note = baseNote + intervals[pick] + (Math.random() < 0.18 ? 12 : 0);
    } else {
      const deg = intervals[Math.floor(Math.random() * intervals.length)];
      note = baseNote + deg + 12;
    }

    const accent = opts.style === 'acid' ? Math.random() < 0.32 : isDownbeat && Math.random() < 0.4;
    const slide = opts.style === 'acid' ? Math.random() < 0.35 : Math.random() < 0.08;
    out[i] = {
      active: true,
      note: Math.max(12, Math.min(96, note)),
      velocity: accent ? 120 : 72 + Math.floor(Math.random() * 34),
      gate: slide ? 92 : 45 + Math.floor(Math.random() * 38),
      accent,
      slide,
      tie: false,
      probability: 100,
    };
  }
  return out;
}

function buildSteps(
  seed: Array<{
    note: number;
    active?: boolean;
    vel?: number;
    gate?: number;
    accent?: boolean;
    slide?: boolean;
    tie?: boolean;
  }>,
  fallbackNote = 36
): BruteStep[] {
  return Array.from({ length: MAX_BRUTE_STEPS }, (_, idx) => {
    const src = seed[idx % seed.length];
    return {
      active: src?.active ?? false,
      note: src?.note ?? fallbackNote,
      velocity: src?.vel ?? 96,
      gate: src?.gate ?? 62,
      accent: src?.accent ?? false,
      slide: src?.slide ?? false,
      tie: src?.tie ?? false,
      probability: 100,
    };
  });
}

export const BRUTE_FACTORY_PRESETS: BruteSequencePreset[] = [
  {
    id: 'brute-juno-arp',
    name: 'Juno Pulse 16',
    bpm: 120,
    length: 16,
    division: '1/16',
    swing: 8,
    direction: 'forward',
    rootNote: 0,
    scale: 'minor',
    octaveOffset: 1,
    bankOctaves: [...DEFAULT_BRUTE_BANK_OCTAVES],
    updatedAt: 1,
    steps: buildSteps([
      { active: true, note: 48, vel: 112, accent: true, gate: 62 },
      { active: true, note: 51, vel: 88, gate: 55 },
      { active: true, note: 55, vel: 94, gate: 58 },
      { active: true, note: 60, vel: 106, accent: true, gate: 68 },
      { active: true, note: 55, vel: 84, gate: 52 },
      { active: true, note: 51, vel: 90, gate: 60 },
      { active: true, note: 48, vel: 96, gate: 58 },
      { active: false, note: 48 },
      { active: true, note: 46, vel: 108, accent: true, gate: 64 },
      { active: true, note: 50, vel: 86, gate: 56 },
      { active: true, note: 53, vel: 96, gate: 60 },
      { active: true, note: 58, vel: 104, gate: 72, slide: true },
      { active: true, note: 60, vel: 116, accent: true, gate: 78 },
      { active: true, note: 55, vel: 84, gate: 54 },
      { active: true, note: 51, vel: 90, gate: 58 },
      { active: false, note: 48 },
    ]),
  },
  {
    id: 'brute-acid-303',
    name: 'Acid 303 Slide',
    bpm: 128,
    length: 16,
    division: '1/16',
    swing: 12,
    direction: 'forward',
    rootNote: 9, // A minor
    scale: 'minor',
    octaveOffset: 0,
    bankOctaves: [...DEFAULT_BRUTE_BANK_OCTAVES],
    updatedAt: 2,
    steps: buildSteps([
      { active: true, note: 33, vel: 120, accent: true, gate: 72 },
      { active: true, note: 33, vel: 84, gate: 48 },
      { active: true, note: 45, vel: 110, slide: true, gate: 92 },
      { active: true, note: 36, vel: 96, gate: 56 },
      { active: false, note: 33 },
      { active: true, note: 33, vel: 118, accent: true, gate: 62 },
      { active: true, note: 40, vel: 90, slide: true, gate: 90 },
      { active: true, note: 45, vel: 114, accent: true, gate: 64 },
      { active: true, note: 33, vel: 88, gate: 52 },
      { active: false, note: 33 },
      { active: true, note: 43, vel: 106, slide: true, gate: 88 },
      { active: true, note: 40, vel: 92, gate: 54 },
      { active: true, note: 36, vel: 118, accent: true, gate: 70 },
      { active: true, note: 33, vel: 82, gate: 48 },
      { active: true, note: 45, vel: 102, gate: 60 },
      { active: true, note: 38, vel: 94, slide: true, gate: 86 },
    ], 33),
  },
  {
    id: 'brute-sub-32',
    name: 'Sub Drive 32',
    bpm: 116,
    length: 32,
    division: '1/8',
    swing: 0,
    direction: 'forward',
    rootNote: 2, // D minor
    scale: 'dorian',
    octaveOffset: 0,
    bankOctaves: [0, 1, 0, 0, 0, 0, 0, 0],
    updatedAt: 3,
    steps: buildSteps([
      { active: true, note: 38, vel: 116, accent: true, gate: 78 },
      { active: false, note: 38 },
      { active: true, note: 38, vel: 92, gate: 64 },
      { active: true, note: 41, vel: 102, gate: 70 },
      { active: true, note: 45, vel: 110, accent: true, gate: 72 },
      { active: false, note: 38 },
      { active: true, note: 43, vel: 90, gate: 60 },
      { active: true, note: 41, vel: 86, gate: 58 },
    ], 38),
  },
];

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

export function exportBruteSeqToMidiBlob(
  preset: BruteSequencePreset,
  channel = 1
): Blob {
  const ppqn = 480;
  const divMult: Record<string, number> = {
    '1/4': 1,
    '1/8': 0.5,
    '1/8T': 1 / 3,
    '1/16': 0.25,
    '1/16T': 1 / 6,
    '1/32': 0.125,
  };
  const stepTicks = Math.max(20, Math.round(ppqn * (divMult[preset.division] ?? 0.25)));
  const ch = Math.max(0, Math.min(15, channel - 1));
  const bankOcts = normalizeBruteBankOctaves(preset.bankOctaves);

  const events: Array<{ tick: number; bytes: number[] }> = [];
  const usPerQuarter = Math.round(60_000_000 / Math.max(30, Math.min(300, preset.bpm)));
  events.push({
    tick: 0,
    bytes: [0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff],
  });

  const len = Math.max(1, Math.min(MAX_BRUTE_STEPS, preset.length));
  for (let i = 0; i < len; i++) {
    const step = preset.steps[i];
    if (!step?.active) continue;
    const bankOct = bankOcts[Math.floor(i / 16)] ?? 0;
    const note = Math.max(0, Math.min(127, step.note + (preset.octaveOffset + bankOct) * 12));
    const vel = Math.max(1, Math.min(127, step.accent ? Math.min(127, step.velocity + 18) : step.velocity));
    const startTick = i * stepTicks;
    const gateTicks = Math.max(10, Math.round(stepTicks * (step.gate / 100)));
    events.push({ tick: startTick, bytes: [0x90 | ch, note, vel] });
    events.push({ tick: startTick + gateTicks, bytes: [0x80 | ch, note, 0] });
  }

  // Interleave CC automation lane events
  if (Array.isArray(preset.ccLanes)) {
    for (const lane of preset.ccLanes) {
      if (lane.muted) continue;
      const ccNum = Math.max(0, Math.min(127, Math.round(lane.cc)));
      const laneCh =
        lane.channelOverride !== null && Number.isFinite(lane.channelOverride)
          ? Math.max(0, Math.min(15, Math.round(lane.channelOverride) - 1))
          : ch;
      let prevVal: number | null = null;
      for (let i = 0; i < len; i++) {
        const pt = lane.steps[i];
        if (!pt?.active) continue;
        const val = Math.max(0, Math.min(127, Math.round(pt.value)));
        const startTick = i * stepTicks;
        if (val !== prevVal) {
          events.push({ tick: startTick, bytes: [0xb0 | laneCh, ccNum, val] });
          prevVal = val;
        }
        if (lane.smooth) {
          // Look ahead for the next active point in the pattern
          let nextVal: number | null = null;
          for (let offset = 1; offset < len; offset++) {
            const candidate = lane.steps[(i + offset) % len];
            if (candidate?.active) {
              nextVal = Math.max(0, Math.min(127, Math.round(candidate.value)));
              break;
            }
          }
          if (nextVal !== null && Math.abs(nextVal - val) >= 2) {
            const subSteps = 4;
            let lastSub: number = val;
            for (let s = 1; s < subSteps; s++) {
              const frac = s / subSteps;
              const interp = Math.max(0, Math.min(127, Math.round(val + (nextVal - val) * frac)));
              if (interp !== lastSub) {
                events.push({
                  tick: startTick + Math.round(stepTicks * frac),
                  bytes: [0xb0 | laneCh, ccNum, interp],
                });
                lastSub = interp;
              }
            }
            prevVal = lastSub;
          }
        }
      }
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
  trackData.push(0x00, 0xff, 0x2f, 0x00); // End of track

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00, // Format 0
    0x00, 0x01, // 1 track
    (ppqn >> 8) & 0xff, ppqn & 0xff,
  ];
  const trkLen = trackData.length;
  const track = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (trkLen >> 24) & 0xff, (trkLen >> 16) & 0xff, (trkLen >> 8) & 0xff, trkLen & 0xff,
    ...trackData,
  ];

  return new Blob([new Uint8Array([...header, ...track])], { type: 'audio/midi' });
}
