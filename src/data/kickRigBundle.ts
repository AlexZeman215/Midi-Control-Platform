import {
  DevicePluginMapRule,
  HubPreset,
  MidiPluginEntry,
  MidiPortDevice,
  UsbDeviceRecord,
} from '../types/midi';
import {
  BruteCcLane,
  BruteSequencePreset,
  BruteStep,
  SongArrangement,
} from '../types/bruteSeq';

export const STORAGE_KICK_CONFIG_KEY = 'signalhub.kickConfig.v1';
export const SIGNALHUB_APP_URL =
  'https://ais-pre-av4n2ltz7ox2wlr56wrl4h-669159600013.us-west2.run.app';

export type KickCvGateRole =
  | 'pitch1vOct'
  | 'seqGate'
  | 'ccLane1'
  | 'ccLane2'
  | 'modWheel'
  | 'clock24ppqn'
  | 'clock16th'
  | 'clock8th'
  | 'clock4th'
  | 'accentGate'
  | 'off';

export type KickCvRange = '0_5V' | 'neg5_5V' | '0_10V';
export type KickPadMode = 'liveNotes' | 'stepEdit' | 'bankLaunch';
export type KickTouchStripRole = 'modWheel' | 'pitchBend' | 'cutoffMacro' | 'velocityScale';

export interface KickJackAssignment {
  id: 'cv1' | 'gate1' | 'cv2' | 'gate2';
  label: string;
  role: KickCvGateRole;
  range: KickCvRange;
  slewMs: number; // 0..200 ms smoothing for CV-to-analog
}

export interface KickKnobBinding {
  knob: 1 | 2 | 3 | 4;
  label: string;
  cc: number; // 0..127
}

export type KickCvInputTarget =
  | 'cutoffCc74'
  | 'resonanceCc71'
  | 'modWheelCc1'
  | 'expressionCc11'
  | 'pitchBend'
  | 'seqTranspose'
  | 'seqSwing'
  | 'eucRotate'
  | 'eucHits'
  | 'clockInReset'
  | 'gateNoteTrig'
  | 'off';

export interface KickCvInputAssignment {
  id: 'cvIn1' | 'cvIn2' | 'cvIn3' | 'cvIn4' | 'cvIn5' | 'cvIn6' | 'cvIn7' | 'cvIn8';
  label: string;
  target: KickCvInputTarget;
  range: KickCvRange;
  attenuationPct: number; // -100..+100 (negative inverts CV)
  channelOverride: number | null; // null = follow active synth channel
}

export interface KickHardwareConfig {
  defaultPadMode: KickPadMode;
  touchStripRole: KickTouchStripRole;
  writeDefaultOff: boolean;
  jacks: KickJackAssignment[];
  cvInputs: KickCvInputAssignment[];
  knobs: KickKnobBinding[];
}

export const KICK_CV_INPUT_TARGET_LABELS: Record<KickCvInputTarget, string> = {
  cutoffCc74: 'Filter Cutoff (CC 74)',
  resonanceCc71: 'Resonance (CC 71)',
  modWheelCc1: 'Mod Wheel (CC 1)',
  expressionCc11: 'Expression (CC 11)',
  pitchBend: 'Pitch Bend',
  seqTranspose: 'BruteSeq Transpose',
  seqSwing: 'BruteSeq Swing %',
  eucRotate: 'Euclidean Rotate',
  eucHits: 'Euclidean Hits',
  clockInReset: 'Clock In / Reset',
  gateNoteTrig: 'Gate → Note Trigger',
  off: 'Disabled',
};

export const KICK_CV_ROLE_LABELS: Record<KickCvGateRole, string> = {
  pitch1vOct: '1V/Oct Pitch',
  seqGate: 'Sequencer Gate',
  ccLane1: 'CC Lane 1 (CV)',
  ccLane2: 'CC Lane 2 (CV)',
  modWheel: 'Mod Wheel (CC 1)',
  clock24ppqn: 'Analog Clock (24 PPQN)',
  clock16th: 'Clock Trigger (1/16)',
  clock8th: 'Clock Trigger (1/8)',
  clock4th: 'Clock Trigger (1/4)',
  accentGate: 'Accent Gate',
  off: 'Disabled',
};

export const KICK_CV_RANGE_LABELS: Record<KickCvRange, string> = {
  '0_5V': '0 to +5V',
  neg5_5V: '-5V to +5V',
  '0_10V': '0 to +10V',
};

export const DEFAULT_KICK_CONFIG: KickHardwareConfig = {
  defaultPadMode: 'liveNotes',
  touchStripRole: 'modWheel',
  writeDefaultOff: true,
  jacks: [
    { id: 'cv1', label: 'CV 1', role: 'pitch1vOct', range: '0_5V', slewMs: 0 },
    { id: 'gate1', label: 'Gate 1', role: 'seqGate', range: '0_5V', slewMs: 0 },
    { id: 'cv2', label: 'CV 2', role: 'ccLane1', range: '0_5V', slewMs: 12 },
    { id: 'gate2', label: 'Gate 2', role: 'clock16th', range: '0_5V', slewMs: 0 },
  ],
  cvInputs: [
    { id: 'cvIn1', label: 'CV In 1', target: 'cutoffCc74', range: 'neg5_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn2', label: 'CV In 2', target: 'resonanceCc71', range: '0_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn3', label: 'CV In 3', target: 'modWheelCc1', range: 'neg5_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn4', label: 'CV In 4', target: 'expressionCc11', range: '0_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn5', label: 'CV In 5', target: 'seqTranspose', range: 'neg5_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn6', label: 'CV In 6', target: 'seqSwing', range: '0_5V', attenuationPct: 75, channelOverride: null },
    { id: 'cvIn7', label: 'CV In 7', target: 'eucRotate', range: '0_5V', attenuationPct: 100, channelOverride: null },
    { id: 'cvIn8', label: 'CV In 8', target: 'clockInReset', range: '0_5V', attenuationPct: 100, channelOverride: null },
  ],
  knobs: [
    { knob: 1, label: 'Filter Cutoff', cc: 74 },
    { knob: 2, label: 'Resonance', cc: 71 },
    { knob: 3, label: 'Attack', cc: 73 },
    { knob: 4, label: 'Release', cc: 72 },
  ],
};

export interface SignalHubRigBundle {
  format: 'signalhub-rig';
  schemaVersion: 1;
  targetPlatform: 'behringer-kick-0700-aam';
  exportedAt: string;
  rigName: string;
  hub: {
    presets: HubPreset[];
    activePresetId: string;
    virtualDevices: MidiPortDevice[];
    virtualUsbDevices: UsbDeviceRecord[];
    plugins: MidiPluginEntry[];
    pluginRules: DevicePluginMapRule[];
    autoLoadPlugins: boolean;
    synthAudioEnabled: boolean;
    synthVolume: number;
  };
  bruteSeq: {
    current: Record<string, unknown> | null;
    userPresets: BruteSequencePreset[];
    currentSong: SongArrangement | null;
    savedSongs: SongArrangement[];
  };
  kick: KickHardwareConfig;
}

const BRUTESEQ_CURRENT_KEY = 'signalhub.bruteseq.current.v1';
const BRUTESEQ_PRESETS_KEY = 'signalhub.bruteseq.presets.v1';
const BRUTESEQ_SONG_KEY = 'signalhub.bruteseq.song.v1';
const BRUTESEQ_SAVED_SONGS_KEY = 'signalhub.bruteseq.savedSongs.v1';

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeKickConfig(raw: unknown): KickHardwareConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<KickHardwareConfig>;
  const validPadModes: KickPadMode[] = ['liveNotes', 'stepEdit', 'bankLaunch'];
  const validStripRoles: KickTouchStripRole[] = [
    'modWheel',
    'pitchBend',
    'cutoffMacro',
    'velocityScale',
  ];
  const validRanges: KickCvRange[] = ['0_5V', 'neg5_5V', '0_10V'];

  const jacks: KickJackAssignment[] = DEFAULT_KICK_CONFIG.jacks.map((def, i) => {
    const candidate = Array.isArray(src.jacks) ? src.jacks[i] : undefined;
    const role =
      candidate?.role && candidate.role in KICK_CV_ROLE_LABELS ? candidate.role : def.role;
    const range =
      candidate?.range && validRanges.includes(candidate.range) ? candidate.range : def.range;
    const slewMs =
      typeof candidate?.slewMs === 'number' && Number.isFinite(candidate.slewMs)
        ? Math.max(0, Math.min(200, Math.round(candidate.slewMs)))
        : def.slewMs;
    return { id: def.id, label: def.label, role, range, slewMs };
  });

  const knobs: KickKnobBinding[] = DEFAULT_KICK_CONFIG.knobs.map((def, i) => {
    const candidate = Array.isArray(src.knobs) ? src.knobs[i] : undefined;
    const cc =
      typeof candidate?.cc === 'number' && Number.isFinite(candidate.cc)
        ? Math.max(0, Math.min(127, Math.round(candidate.cc)))
        : def.cc;
    const label =
      typeof candidate?.label === 'string' && candidate.label.trim()
        ? candidate.label.trim().slice(0, 24)
        : def.label;
    return { knob: def.knob, label, cc };
  });

  const cvInputs: KickCvInputAssignment[] = DEFAULT_KICK_CONFIG.cvInputs.map((def, i) => {
    const candidate = Array.isArray(src.cvInputs) ? src.cvInputs[i] : undefined;
    const target =
      candidate?.target && candidate.target in KICK_CV_INPUT_TARGET_LABELS
        ? candidate.target
        : def.target;
    const range =
      candidate?.range && validRanges.includes(candidate.range) ? candidate.range : def.range;
    const attenuationPct =
      typeof candidate?.attenuationPct === 'number' && Number.isFinite(candidate.attenuationPct)
        ? Math.max(-100, Math.min(100, Math.round(candidate.attenuationPct)))
        : def.attenuationPct;
    const channelOverride =
      typeof candidate?.channelOverride === 'number' && Number.isFinite(candidate.channelOverride)
        ? Math.max(1, Math.min(16, Math.round(candidate.channelOverride)))
        : null;
    return {
      id: def.id,
      label: def.label,
      target,
      range,
      attenuationPct,
      channelOverride,
    };
  });

  return {
    defaultPadMode:
      src.defaultPadMode && validPadModes.includes(src.defaultPadMode)
        ? src.defaultPadMode
        : DEFAULT_KICK_CONFIG.defaultPadMode,
    touchStripRole:
      src.touchStripRole && validStripRoles.includes(src.touchStripRole)
        ? src.touchStripRole
        : DEFAULT_KICK_CONFIG.touchStripRole,
    writeDefaultOff:
      typeof src.writeDefaultOff === 'boolean' ? src.writeDefaultOff : true,
    jacks,
    cvInputs,
    knobs,
  };
}

export function buildRigBundle(params: {
  rigName: string;
  presets: HubPreset[];
  activePresetId: string;
  virtualDevices: MidiPortDevice[];
  virtualUsbDevices: UsbDeviceRecord[];
  plugins: MidiPluginEntry[];
  pluginRules: DevicePluginMapRule[];
  autoLoadPlugins: boolean;
  synthAudioEnabled: boolean;
  synthVolume: number;
  kick: KickHardwareConfig;
}): SignalHubRigBundle {
  return {
    format: 'signalhub-rig',
    schemaVersion: 1,
    targetPlatform: 'behringer-kick-0700-aam',
    exportedAt: new Date().toISOString(),
    rigName: params.rigName.trim() || 'SignalHub Rig',
    hub: {
      presets: params.presets,
      activePresetId: params.activePresetId,
      virtualDevices: params.virtualDevices,
      virtualUsbDevices: params.virtualUsbDevices,
      plugins: params.plugins,
      pluginRules: params.pluginRules,
      autoLoadPlugins: params.autoLoadPlugins,
      synthAudioEnabled: params.synthAudioEnabled,
      synthVolume: params.synthVolume,
    },
    bruteSeq: {
      current: safeReadJson<Record<string, unknown> | null>(BRUTESEQ_CURRENT_KEY, null),
      userPresets: safeReadJson<BruteSequencePreset[]>(BRUTESEQ_PRESETS_KEY, []),
      currentSong: safeReadJson<SongArrangement | null>(BRUTESEQ_SONG_KEY, null),
      savedSongs: safeReadJson<SongArrangement[]>(BRUTESEQ_SAVED_SONGS_KEY, []),
    },
    kick: normalizeKickConfig(params.kick),
  };
}

export function parseRigBundle(
  rawText: string
): { ok: true; bundle: SignalHubRigBundle } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<SignalHubRigBundle>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'File is not a valid JSON object.' };
    }
    if (parsed.format !== 'signalhub-rig') {
      return { ok: false, error: 'Not a SignalHub .shrig.json rig bundle.' };
    }
    if (parsed.schemaVersion !== 1) {
      return { ok: false, error: `Unsupported rig schema version (${String(parsed.schemaVersion)}).` };
    }
    if (!parsed.hub || !Array.isArray(parsed.hub.presets) || parsed.hub.presets.length === 0) {
      return { ok: false, error: 'Rig bundle is missing Hub presets.' };
    }
    return {
      ok: true,
      bundle: {
        format: 'signalhub-rig',
        schemaVersion: 1,
        targetPlatform: 'behringer-kick-0700-aam',
        exportedAt:
          typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
        rigName: typeof parsed.rigName === 'string' ? parsed.rigName : 'Imported Rig',
        hub: {
          presets: parsed.hub.presets,
          activePresetId:
            typeof parsed.hub.activePresetId === 'string'
              ? parsed.hub.activePresetId
              : parsed.hub.presets[0].id,
          virtualDevices: Array.isArray(parsed.hub.virtualDevices) ? parsed.hub.virtualDevices : [],
          virtualUsbDevices: Array.isArray(parsed.hub.virtualUsbDevices)
            ? parsed.hub.virtualUsbDevices
            : [],
          plugins: Array.isArray(parsed.hub.plugins) ? parsed.hub.plugins : [],
          pluginRules: Array.isArray(parsed.hub.pluginRules) ? parsed.hub.pluginRules : [],
          autoLoadPlugins:
            typeof parsed.hub.autoLoadPlugins === 'boolean' ? parsed.hub.autoLoadPlugins : true,
          synthAudioEnabled:
            typeof parsed.hub.synthAudioEnabled === 'boolean'
              ? parsed.hub.synthAudioEnabled
              : true,
          synthVolume:
            typeof parsed.hub.synthVolume === 'number' && Number.isFinite(parsed.hub.synthVolume)
              ? Math.max(0, Math.min(1, parsed.hub.synthVolume))
              : 0.85,
        },
        bruteSeq: {
          current:
            parsed.bruteSeq?.current && typeof parsed.bruteSeq.current === 'object'
              ? parsed.bruteSeq.current
              : null,
          userPresets: Array.isArray(parsed.bruteSeq?.userPresets)
            ? parsed.bruteSeq.userPresets
            : [],
          currentSong:
            parsed.bruteSeq?.currentSong && typeof parsed.bruteSeq.currentSong === 'object'
              ? parsed.bruteSeq.currentSong
              : null,
          savedSongs: Array.isArray(parsed.bruteSeq?.savedSongs) ? parsed.bruteSeq.savedSongs : [],
        },
        kick: normalizeKickConfig(parsed.kick),
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse rig bundle JSON.' };
  }
}

export function writeBruteSeqToStorage(bruteSeq: SignalHubRigBundle['bruteSeq']): void {
  try {
    if (bruteSeq.current) {
      localStorage.setItem(BRUTESEQ_CURRENT_KEY, JSON.stringify(bruteSeq.current));
    }
    if (Array.isArray(bruteSeq.userPresets)) {
      localStorage.setItem(BRUTESEQ_PRESETS_KEY, JSON.stringify(bruteSeq.userPresets));
    }
    if (bruteSeq.currentSong) {
      localStorage.setItem(BRUTESEQ_SONG_KEY, JSON.stringify(bruteSeq.currentSong));
    }
    if (Array.isArray(bruteSeq.savedSongs)) {
      localStorage.setItem(BRUTESEQ_SAVED_SONGS_KEY, JSON.stringify(bruteSeq.savedSongs));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function escapeCppString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').slice(0, 64);
}

export interface RigSnapshotInfo {
  snapshotId: string;
  rigName: string;
  sequenceName: string;
  hasStoredSequence: boolean;
  bpm: number;
  seqLen: number;
  activeSteps: number;
  swing: number;
  channel: number;
  ccLaneCount: number;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function computeRigSnapshot(bundle: SignalHubRigBundle): RigSnapshotInfo {
  const hasStoredSequence =
    bundle.bruteSeq.current !== null && typeof bundle.bruteSeq.current === 'object';
  const curSeq = (hasStoredSequence ? bundle.bruteSeq.current : {}) as {
    name?: string;
    bpm?: number;
    length?: number;
    swing?: number;
    channel?: number;
    steps?: BruteStep[];
    ccLanes?: BruteCcLane[];
  };

  const seqLen = Math.max(1, Math.min(128, Math.round(curSeq.length ?? 16)));
  const bpm = Math.max(30, Math.min(300, Math.round(curSeq.bpm ?? 120)));
  const swing = Math.max(0, Math.min(75, Math.round(curSeq.swing ?? 0)));
  const ch = Math.max(1, Math.min(16, Math.round(curSeq.channel ?? 1)));
  const steps = Array.isArray(curSeq.steps) ? curSeq.steps.slice(0, seqLen) : [];
  const ccLanes = Array.isArray(curSeq.ccLanes) ? curSeq.ccLanes.slice(0, 4) : [];
  const activeSteps = steps.filter((s) => s?.active).length;
  const sequenceName =
    typeof curSeq.name === 'string' && curSeq.name.trim()
      ? curSeq.name.trim().slice(0, 48)
      : hasStoredSequence
        ? 'Active Sequence'
        : 'Default (No Saved Seq)';

  const canonical = JSON.stringify({
    rigName: bundle.rigName,
    sequenceName,
    bpm,
    seqLen,
    swing,
    ch,
    steps: steps.map((s) => [
      s?.active ? 1 : 0,
      Math.round(s?.note ?? 36),
      Math.round(s?.velocity ?? 96),
      Math.round(s?.gate ?? 65),
      s?.accent ? 1 : 0,
      s?.slide ? 1 : 0,
    ]),
    ccLanes: ccLanes.map((l) => [
      Math.round(l.cc ?? 0),
      l.smooth ? 1 : 0,
      l.muted ? 1 : 0,
      (l.steps ?? []).slice(0, seqLen).map((p) => (p?.active ? Math.round(p.value) : -1)),
    ]),
    kick: bundle.kick,
  });

  return {
    snapshotId: fnv1aHex(canonical),
    rigName: bundle.rigName,
    sequenceName,
    hasStoredSequence,
    bpm,
    seqLen,
    activeSteps,
    swing,
    channel: ch,
    ccLaneCount: ccLanes.length,
  };
}

/**
 * Generates a ready-to-compile C++20 / JUCE header snippet for the open-source
 * Behringer KICK platform (MusicTribeOpenSource/0700-AAM) populated with the
 * user's real rig defaults, CV/Gate assignments, 4-knob CC mappings, and
 * active BruteSeq steps & CC automation lanes.
 */
export function buildKickCppHeader(bundle: SignalHubRigBundle): string {
  const snap = computeRigSnapshot(bundle);
  const curSeq = (bundle.bruteSeq.current ?? {}) as {
    name?: string;
    bpm?: number;
    length?: number;
    swing?: number;
    channel?: number;
    steps?: BruteStep[];
    ccLanes?: BruteCcLane[];
  };

  const seqLen = snap.seqLen;
  const bpm = snap.bpm;
  const swing = snap.swing;
  const ch = snap.channel;
  const steps = Array.isArray(curSeq.steps) ? curSeq.steps.slice(0, 128) : [];
  const ccLanes = Array.isArray(curSeq.ccLanes) ? curSeq.ccLanes.slice(0, 4) : [];

  const padModeEnum =
    bundle.kick.defaultPadMode === 'stepEdit'
      ? 'PadMode::StepEdit'
      : bundle.kick.defaultPadMode === 'bankLaunch'
        ? 'PadMode::BankLaunch'
        : 'PadMode::LiveNotes';

  const stripEnum =
    bundle.kick.touchStripRole === 'pitchBend'
      ? 'TouchStripRole::PitchBend'
      : bundle.kick.touchStripRole === 'cutoffMacro'
        ? 'TouchStripRole::CutoffMacro'
        : bundle.kick.touchStripRole === 'velocityScale'
          ? 'TouchStripRole::VelocityScale'
          : 'TouchStripRole::ModWheel';

  const jackLines = bundle.kick.jacks
    .map(
      (j) =>
        `  {"${j.id}", "${escapeCppString(j.role)}", "${j.range}", ${j.slewMs}},`
    )
    .join('\n');

  const cvInLines = bundle.kick.cvInputs
    .map(
      (c) =>
        `  {"${c.id}", "${escapeCppString(c.target)}", "${c.range}", ${c.attenuationPct}, ${c.channelOverride ?? 0}},`
    )
    .join('\n');

  const knobLines = bundle.kick.knobs
    .map((k) => `  {${k.knob}, ${k.cc}, "${escapeCppString(k.label)}"},`)
    .join('\n');

  const stepLines = Array.from({ length: Math.min(seqLen, 128) }, (_, i) => {
    const s = steps[i];
    if (!s) return `  {false, 36, 96, 65, false, false},`;
    return `  {${s.active ? 'true' : 'false'}, ${Math.max(0, Math.min(127, Math.round(s.note)))}, ${Math.max(1, Math.min(127, Math.round(s.velocity)))}, ${Math.max(10, Math.min(100, Math.round(s.gate)))}, ${s.accent ? 'true' : 'false'}, ${s.slide ? 'true' : 'false'}},`;
  }).join('\n');

  const ccLaneBlocks = ccLanes
    .map((lane, idx) => {
      const vals = Array.from({ length: seqLen }, (_, i) => {
        const pt = lane.steps?.[i];
        return pt?.active ? Math.max(0, Math.min(127, Math.round(pt.value))) : -1;
      });
      return `inline constexpr int kCcLane${idx}Number = ${Math.max(0, Math.min(127, Math.round(lane.cc)))};
inline constexpr bool kCcLane${idx}Smooth = ${lane.smooth ? 'true' : 'false'};
inline constexpr bool kCcLane${idx}Muted = ${lane.muted ? 'true' : 'false'};
inline constexpr int kCcLane${idx}Steps[${seqLen}] = { ${vals.join(', ')} }; // -1 = unlocked`;
    })
    .join('\n\n');

  return `// Auto-generated by SignalHub MIDI for Behringer KICK (0700-AAM)
// SPDX-License-Identifier: AGPL-3.0-or-later
// Rig: "${escapeCppString(bundle.rigName)}" · Exported: ${bundle.exportedAt}
// Snapshot ID: ${snap.snapshotId} · Sequence: "${escapeCppString(snap.sequenceName)}" (${seqLen} steps / ${snap.activeSteps} active)
#pragma once

#include <array>
#include <cstdint>

namespace signalhub::kick {

enum class PadMode : uint8_t { LiveNotes = 0, StepEdit = 1, BankLaunch = 2 };
enum class TouchStripRole : uint8_t { ModWheel = 0, PitchBend = 1, CutoffMacro = 2, VelocityScale = 3 };

struct JackAssignment {
  const char* id;
  const char* role;
  const char* range;
  uint16_t slewMs;
};

struct CvInputBinding {
  const char* id;
  const char* target;
  const char* range;
  int8_t attenuationPct;   // -100..+100 (negative inverts CV)
  uint8_t channelOverride; // 0 = follow active channel, 1..16 override
};

struct KnobBinding {
  uint8_t knobIndex;
  uint8_t ccNumber;
  const char* label;
};

struct SeqStep {
  bool active;
  uint8_t note;
  uint8_t velocity;
  uint8_t gatePct;
  bool accent;
  bool slide;
};

inline constexpr uint16_t kSchemaVersion = ${bundle.schemaVersion};
inline constexpr const char* kRigSnapshotId = "${snap.snapshotId}";
inline constexpr const char* kSequenceName = "${escapeCppString(snap.sequenceName)}";
inline constexpr uint16_t kActiveStepCount = ${snap.activeSteps};
inline constexpr uint16_t kDefaultBpm = ${bpm};
inline constexpr uint8_t kSequenceLength = ${seqLen};
inline constexpr uint8_t kSwingPct = ${swing};
inline constexpr uint8_t kMidiChannel = ${ch};
inline constexpr uint16_t kMirrorDedupWindowMs = 60;
inline constexpr bool kWriteDefaultOff = ${bundle.kick.writeDefaultOff ? 'true' : 'false'};
inline constexpr PadMode kDefaultPadMode = ${padModeEnum};
inline constexpr TouchStripRole kTouchStripRole = ${stripEnum};

inline constexpr std::array<JackAssignment, 4> kCvGateJacks = {{
${jackLines}
}};

inline constexpr std::array<CvInputBinding, 8> kCvInputs = {{
${cvInLines}
}};

inline constexpr std::array<KnobBinding, 4> kKnobBindings = {{
${knobLines}
}};

inline constexpr std::array<SeqStep, ${seqLen}> kInitialSteps = {{
${stepLines}
}};

${ccLaneBlocks || '// No active CC automation lanes exported.'}

} // namespace signalhub::kick
`;
}

export function buildKickLinkHtml(
  rigName: string,
  appUrl: string = SIGNALHUB_APP_URL
): string {
  const safeName = rigName.replace(/[<>&"]/g, '');
  const safeUrl = appUrl.replace(/["<>]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SignalHub MIDI — Launch App</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f1115; color: #e8ecf2; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 520px; width: 100%; background: #151820; border: 1px solid #272c38; border-radius: 10px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { margin: 0 0 18px; font-size: 13px; line-height: 1.55; color: #9aa3b2; }
    a.btn { display: inline-block; background: #f59e0b; color: #0f1115; text-decoration: none; font-weight: 600; font-size: 13px; padding: 10px 18px; border-radius: 6px; }
    a.btn:hover { background: #fbbf24; }
    .url { margin-top: 16px; font-family: ui-monospace, monospace; font-size: 12px; color: #38bdf8; word-break: break-all; }
  </style>
</head>
<body>
  <main class="card">
    <h1>SignalHub MIDI</h1>
    <p>Open the standalone SignalHub MIDI web/desktop app to edit presets, BruteSeq 128 patterns, CC lanes, Euclidean rhythms, and Behringer KICK (0700-AAM) rig bundles${safeName ? ` for <strong>${safeName}</strong>` : ''}.</p>
    <a class="btn" href="${safeUrl}" target="_blank" rel="noopener noreferrer">Open SignalHub MIDI</a>
    <div class="url">${safeUrl}</div>
  </main>
</body>
</html>
`;
}

export function buildKickLinkUrlFile(appUrl: string = SIGNALHUB_APP_URL): string {
  return `[InternetShortcut]\r\nURL=${appUrl}\r\n`;
}

export function buildKickGuideMarkdown(
  bundle: SignalHubRigBundle,
  appUrl: string = SIGNALHUB_APP_URL
): string {
  const jackTable = bundle.kick.jacks
    .map(
      (j) =>
        `| ${j.label} | ${KICK_CV_ROLE_LABELS[j.role]} | ${KICK_CV_RANGE_LABELS[j.range]} | ${j.slewMs} ms |`
    )
    .join('\n');

  const cvInTable = bundle.kick.cvInputs
    .map(
      (c) =>
        `| ${c.label} | ${KICK_CV_INPUT_TARGET_LABELS[c.target]} | ${KICK_CV_RANGE_LABELS[c.range]} | ${c.attenuationPct}% | ${c.channelOverride ? `Ch ${c.channelOverride}` : 'Follow'} |`
    )
    .join('\n');

  const knobTable = bundle.kick.knobs
    .map((k) => `| Knob ${k.knob} | ${k.label} | CC #${k.cc} |`)
    .join('\n');

  return `# SignalHub MIDI → Behringer KICK (0700-AAM) Setup Guide

**Launch SignalHub MIDI:** [${appUrl}](${appUrl})  
**Rig:** ${bundle.rigName} · **Exported:** ${bundle.exportedAt}

---

## Step-by-Step: From SignalHub Desktop Into Behringer KICK (Intermediate)

### 1. Export Your Files From SignalHub Desktop
Open **Presets → KICK Guide** (or **Rig & KICK Sync**) in SignalHub MIDI and download:
- \`${bundle.rigName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'signalhub-rig'}.shrig.json\` — full rig backup (Hub presets, plugins, device maps, BruteSeq patterns, CC lanes, songs, 4 CV/Gate outs, 8 CV ins, 4 knobs).
- \`signalhub_kick_rig.h\` — ready-to-compile C++20/JUCE header populated with your real rig values.
- \`SignalHub-MIDI-App.html\` — clickable launcher file linking directly back to the live app.

### 2. Clone the Open-Source KICK Repository
\`\`\`bash
git clone https://github.com/MusicTribeOpenSource/0700-AAM.git
cd 0700-AAM
\`\`\`
Key repository layers:
- \`Kick/\` — main JUCE C++ UI & workflow application
- \`AudIO/\` — audio processing engine library
- \`ComProtocol/\` — hardware bridge for 16 RGB pads, 4 knobs, touch strip, jog wheel, and LEDs
- \`Linux/\` — Buildroot embedded Linux image tree

### 3. Add Your SignalHub Header Into \`Kick/\`
Copy \`signalhub_kick_rig.h\` into \`Kick/Source/signalhub_kick_rig.h\` (or your chosen include directory) and include it where your app initializes defaults:

\`\`\`cpp
#include "signalhub_kick_rig.h"

void loadSignalHubDefaults() {
  using namespace signalhub::kick;
  setBpm(kDefaultBpm);
  setSequenceLength(kSequenceLength);
  setSwingPct(kSwingPct);
  setWriteArmed(!kWriteDefaultOff); // Safe default: false (Write OFF)
  setPadMode(kDefaultPadMode);

  for (const auto& k : kKnobBindings) {
    bindKnobCc(k.knobIndex, k.ccNumber, k.label);
  }
  for (const auto& j : kCvGateJacks) {
    configureCvOutput(j.id, j.role, j.range, j.slewMs);
  }
  for (const auto& c : kCvInputs) {
    configureCvInput(c.id, c.target, c.range, c.attenuationPct, c.channelOverride);
  }
}
\`\`\`

### 4. Apply CV Input Scaling & Core MIDI Safety Rules
- **CV Input Scaling (8 CV Inputs)**:
  \`\`\`cpp
  // Unipolar 0..+5V or 0..+10V -> [0.0..1.0]; Bipolar -5..+5V -> [-1.0..1.0]
  float scaled = std::clamp(normalizedVolts * (attenuationPct / 100.0f), -1.0f, 1.0f);
  int midiCc = std::clamp(static_cast<int>(std::round(((scaled + 1.0f) * 0.5f) * 127.0f)), 0, 127);
  \`\`\`
- **60ms Mirror-Port Dedup**: Drop identical Note On/Off events arriving from secondary USB mirror ports within \`kMirrorDedupWindowMs\` (60ms).
- **Write OFF Default**: Never overwrite BruteSeq steps from live RGB pad hits unless \`Write\` is explicitly armed.
- **All Notes Off + Gate LOW**: Clear queued CC ramp timers and pull all 4 CV/Gate triggers safe on Stop, Panic, or Standby.

### 5. Test as a Desktop JUCE Build First, Then Sync via SD Card
1. Build and launch \`Kick/\` as a desktop JUCE target first to verify BPM, step playback, 4-knob CC mappings, and pad modes before building a \`Linux/\` Buildroot image.
2. Copy your \`.shrig.json\` file onto the KICK SD card at:
   \`\`\`text
   /SignalHub/Rigs/${bundle.rigName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'signalhub-rig'}.shrig.json
   \`\`\`
3. Keep \`SignalHub-MIDI-App.html\` in your project root or GitHub repo so anyone can reopen the matching web/desktop studio with one click.

### 6. Licensing (AGPL-3.0-or-later)
\`Kick/\`, \`AudIO/\`, and \`ComProtocol/\` in \`MusicTribeOpenSource/0700-AAM\` are licensed under **AGPL-3.0-or-later** (\`Linux/\` includes **GPL-2.0** Buildroot components). If you distribute custom firmware builds publicly, publish the corresponding source code under compatible open terms.

---

## Live Hardware Map Exported With This Guide

### 4 Rotary Knobs (Synth Voice Page)
| Knob | Parameter | MIDI CC |
| --- | --- | --- |
${knobTable}

### 4 CV / Gate Outputs
| Output | Role | Voltage Range | Slew |
| --- | --- | --- | --- |
${jackTable}

### 8 CV Inputs (Eurorack Modulation → MIDI & BruteSeq)
| Input | Mapped Target | Input Range | Scale / Polarity | Channel |
| --- | --- | --- | --- | --- |
${cvInTable}

---

## Why SignalHub Fits Behringer KICK — & What We Recommend Next

SignalHub already solves the hardest day-one studio ergonomics that most early open-source firmware projects miss: duplicate mirror-port blocking, loopback guarding, \`Local Control OFF\` on patch swap, \`Write OFF\` safety, a 128-step CC + Euclidean engine, 12 distinct synth voices, and unified JSON/C++ rig exports.

**Recommended Next Builds:**
1. **16-Pad & 8-CV-In Live Simulator Tab** *(highest immediate value)* — test pad modes, Knobs 1–4, Touch Strip, and all 8 CV input sliders against your live synth voices and hardware *before* flashing firmware.
2. **Direct USB SysEx Sync** — chunked Web MIDI SysEx send/receive with checksums to push/pull \`.shrig.json\` over USB-C without removing the SD card.
3. **Community Rig Sharing Format** — author, tags, description, BPM, and required-gear metadata with a preview-before-import screen for sharing rigs on GitHub and community libraries.
`;
}

export function buildKickAdapterHeader(): string {
  return `// Isolated SignalHub MIDI adapter for Behringer KICK (0700-AAM)
// SPDX-License-Identifier: AGPL-3.0-or-later
// Zero upstream dependencies: include alongside signalhub_kick_rig.h inside signalhub/
#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

#include "signalhub_kick_rig.h"

namespace signalhub::kick::adapter {

struct RigState {
  uint16_t bpm = kDefaultBpm;
  uint8_t sequenceLength = kSequenceLength;
  uint8_t swingPct = kSwingPct;
  uint8_t midiChannel = kMidiChannel;
  bool writeArmed = !kWriteDefaultOff; // Safe default: false (Write OFF)
  PadMode padMode = kDefaultPadMode;
  TouchStripRole touchStripRole = kTouchStripRole;
};

struct ValidationResult {
  bool ok = true;
  const char* error = "";
};

inline constexpr std::size_t activeStepCount() noexcept {
  std::size_t count = 0;
  for (const auto& step : kInitialSteps) {
    if (step.active) ++count;
  }
  return count;
}

// Unipolar 0..+5V / 0..+10V -> [0.0..1.0]; Bipolar -5..+5V -> [-1.0..1.0]
inline uint8_t scaleCvInputToCc(float normalizedVolts, int8_t attenuationPct) noexcept {
  const float clampedVolts = std::clamp(normalizedVolts, -1.0f, 1.0f);
  const float scaled = std::clamp(clampedVolts * (static_cast<float>(attenuationPct) / 100.0f), -1.0f, 1.0f);
  const float normalizedCc = (scaled + 1.0f) * 0.5f * 127.0f;
  return static_cast<uint8_t>(std::clamp(static_cast<int>(std::lround(normalizedCc)), 0, 127));
}

// Suppresses duplicate Note On/Off events arriving from USB mirror ports within kMirrorDedupWindowMs (60ms)
class MirrorDedupGuard {
 public:
  bool shouldDrop(uint8_t status, uint8_t data1, uint8_t data2, uint64_t timestampMs) noexcept {
    const uint8_t msgType = status & 0xF0;
    const bool isNoteEvent = (msgType == 0x80 || msgType == 0x90);
    if (!isNoteEvent) return false;

    for (auto& entry : entries_) {
      if (entry.valid &&
          entry.status == status &&
          entry.data1 == data1 &&
          entry.data2 == data2 &&
          timestampMs >= entry.timestampMs &&
          (timestampMs - entry.timestampMs) <= kMirrorDedupWindowMs) {
        return true;
      }
    }

    entries_[writeIndex_] = {true, status, data1, data2, timestampMs};
    writeIndex_ = (writeIndex_ + 1) % entries_.size();
    return false;
  }

  void reset() noexcept {
    for (auto& entry : entries_) entry.valid = false;
    writeIndex_ = 0;
  }

 private:
  struct Entry {
    bool valid = false;
    uint8_t status = 0;
    uint8_t data1 = 0;
    uint8_t data2 = 0;
    uint64_t timestampMs = 0;
  };

  std::array<Entry, 32> entries_{};
  std::size_t writeIndex_ = 0;
};

inline constexpr ValidationResult validateRig(const RigState& state) noexcept {
  if (state.bpm < 20 || state.bpm > 300) {
    return {false, "BPM out of supported range (20..300)."};
  }
  if (state.sequenceLength == 0 || state.sequenceLength > 128) {
    return {false, "Sequence length out of supported range (1..128)."};
  }
  if (kRigSnapshotId[0] == '\\0') {
    return {false, "Missing kRigSnapshotId stamp."};
  }
  if (activeStepCount() != kActiveStepCount) {
    return {false, "activeStepCount() does not match kActiveStepCount."};
  }
  if (kInitialSteps.size() != state.sequenceLength) {
    return {false, "kInitialSteps size does not match sequenceLength."};
  }
  if (state.midiChannel < 1 || state.midiChannel > 16) {
    return {false, "MIDI channel out of range (1..16)."};
  }
  if (kKnobBindings.size() != 4) {
    return {false, "Expected exactly 4 rotary knob bindings."};
  }
  if (kCvGateJacks.size() != 4) {
    return {false, "Expected exactly 4 CV/Gate outputs."};
  }
  if (kCvInputs.size() != 8) {
    return {false, "Expected exactly 8 CV inputs."};
  }
  for (const auto& k : kKnobBindings) {
    if (k.ccNumber > 127) {
      return {false, "Knob CC number out of range (0..127)."};
    }
  }
  for (const auto& c : kCvInputs) {
    if (c.attenuationPct < -100 || c.attenuationPct > 100) {
      return {false, "CV input attenuation out of range (-100..+100)."};
    }
    if (c.channelOverride > 16) {
      return {false, "CV input channel override out of range (0..16)."};
    }
  }
  return {true, ""};
}

} // namespace signalhub::kick::adapter
`;
}

export function buildKickCheckCpp(): string {
  return `// Standalone verification tool for SignalHub -> Behringer KICK (0700-AAM)
// SPDX-License-Identifier: AGPL-3.0-or-later
#include <iostream>

#include "signalhub_kick_adapter.h"

int main() {
  using namespace signalhub::kick;
  using namespace signalhub::kick::adapter;

  const RigState state{};
  const auto result = validateRig(state);
  if (!result.ok) {
    std::cerr << "SignalHub rig validation failed: " << result.error << "\\n";
    return 1;
  }

  std::cout << "SignalHub KICK Rig OK\\n";
  std::cout << "  Snapshot ID: " << kRigSnapshotId << "\\n";
  std::cout << "  Sequence: " << kSequenceName << "\\n";
  std::cout << "  BPM: " << state.bpm << "\\n";
  std::cout << "  Sequence Length: " << static_cast<int>(state.sequenceLength) << "\\n";
  std::cout << "  Active Steps: " << activeStepCount() << "\\n";
  std::cout << "  Swing: " << static_cast<int>(state.swingPct) << "%\\n";
  std::cout << "  MIDI Channel: " << static_cast<int>(state.midiChannel) << "\\n";
  std::cout << "  Write Armed Default: " << (state.writeArmed ? "ON" : "OFF") << "\\n";
  std::cout << "  Mirror Dedup Window: " << kMirrorDedupWindowMs << " ms\\n";

  std::cout << "  Knobs (" << kKnobBindings.size() << "):\\n";
  for (const auto& k : kKnobBindings) {
    std::cout << "    Knob " << static_cast<int>(k.knobIndex)
              << " -> CC #" << static_cast<int>(k.ccNumber)
              << " (" << k.label << ")\\n";
  }

  std::cout << "  CV/Gate Outputs (" << kCvGateJacks.size() << "):\\n";
  for (const auto& j : kCvGateJacks) {
    std::cout << "    " << j.id << " -> " << j.role
              << " [" << j.range << ", slew " << j.slewMs << " ms]\\n";
  }

  std::cout << "  CV Inputs (" << kCvInputs.size() << "):\\n";
  for (const auto& c : kCvInputs) {
    std::cout << "    " << c.id << " -> " << c.target
              << " [" << c.range << ", " << static_cast<int>(c.attenuationPct)
              << "%, ch " << static_cast<int>(c.channelOverride) << "]\\n";
  }

  // Quick sanity check on mirror-port dedup and CV scaling
  MirrorDedupGuard dedup;
  const bool firstDrop = dedup.shouldDrop(0x90, 60, 100, 1000);
  const bool secondDrop = dedup.shouldDrop(0x90, 60, 100, 1020);
  const bool lateDrop = dedup.shouldDrop(0x90, 60, 100, 1100);
  if (firstDrop || !secondDrop || lateDrop) {
    std::cerr << "MirrorDedupGuard self-test failed.\\n";
    return 1;
  }

  const uint8_t ccCenter = scaleCvInputToCc(0.0f, 100);
  const uint8_t ccMax = scaleCvInputToCc(1.0f, 100);
  if (ccCenter != 64 || ccMax != 127) {
    std::cerr << "scaleCvInputToCc self-test failed.\\n";
    return 1;
  }

  std::cout << "Self-tests passed (dedup 60ms, CV scaling 0..127).\\n";
  return 0;
}
`;
}

export function buildKickCMakeLists(): string {
  return `# Isolated SignalHub verification build for Behringer KICK (0700-AAM)
# SPDX-License-Identifier: AGPL-3.0-or-later
# Save this file as: signalhub/CMakeLists.txt
cmake_minimum_required(VERSION 3.16)
project(signalhub_kick_adapter LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(signalhub_kick_check signalhub_kick_check.cpp)
target_include_directories(signalhub_kick_check PRIVATE \${CMAKE_CURRENT_SOURCE_DIR})

if(MSVC)
  target_compile_options(signalhub_kick_check PRIVATE /W4)
else()
  target_compile_options(signalhub_kick_check PRIVATE -Wall -Wextra -Wpedantic)
endif()
`;
}

export function buildCopilotKickPrompt(
  bundle: SignalHubRigBundle,
  appUrl: string = SIGNALHUB_APP_URL
): string {
  const snap = computeRigSnapshot(bundle);
  const knobSummary = bundle.kick.knobs
    .map((k) => `Knob ${k.knob}: CC #${k.cc} (${k.label})`)
    .join(', ');

  return `Set up an isolated SignalHub MIDI integration folder in this Behringer KICK (MusicTribeOpenSource/0700-AAM) repository.

FIRST — VERIFY RIG SNAPSHOT ID BEFORE MAKING CHANGES:
- Expected kRigSnapshotId: "${snap.snapshotId}"
- Expected sequence: "${snap.sequenceName}" (${snap.seqLen} steps / ${snap.activeSteps} active, ${snap.bpm} BPM)
- If the attached signalhub_kick_rig.h has a different kRigSnapshotId, STOP and tell me which desktop/web instance mismatched before editing files.

IMPORTANT — DO NOT MODIFY UPSTREAM CODE:
- Do NOT edit, move, or patch anything inside Kick/, AudIO/, ComProtocol/, or Linux/.
- Create a new isolated folder at the repository root named: signalhub/

Place these files inside signalhub/ (using the attached files if provided, otherwise create them cleanly with SPDX-License-Identifier: AGPL-3.0-or-later):
1. signalhub/signalhub_kick_rig.h — the SignalHub-generated config header exported from ${appUrl}
2. signalhub/signalhub_kick_adapter.h — zero-dependency C++20 adapter wrapping signalhub::kick with RigState, validateRig(), activeStepCount(), scaleCvInputToCc(), and MirrorDedupGuard (60ms USB mirror-port dedup)
3. signalhub/signalhub_kick_check.cpp — standalone validation executable printing Snapshot ID, rig settings, and running self-tests
4. signalhub/CMakeLists.txt — standalone CMake 3.16+ C++20 target building signalhub_kick_check (no JUCE or proprietary SDK dependencies required)
   (If the attached CMake file is named CMakeLists.signalhub.txt, save it as signalhub/CMakeLists.txt.)

Expected rig values to confirm in your summary:
- Snapshot ID: ${snap.snapshotId}
- Rig name: "${snap.rigName}"
- Sequence name: "${snap.sequenceName}"
- BPM: ${snap.bpm}
- Sequence length: ${snap.seqLen} steps (${snap.activeSteps} active)
- Swing: ${snap.swing}%
- MIDI channel: ${snap.channel}
- Write armed default: ${bundle.kick.writeDefaultOff ? 'OFF (safe default)' : 'ON'}
- Default pad mode: ${bundle.kick.defaultPadMode}
- Touch strip role: ${bundle.kick.touchStripRole}
- Knobs (4): ${knobSummary}
- CV/Gate outputs: 4
- CV inputs: 8

Then:
1. Build and run signalhub_kick_check (e.g. cmake -S signalhub -B signalhub/build && cmake --build signalhub/build && run the executable).
2. Confirm all self-tests pass (Snapshot ID, rig bounds, 60ms mirror-port dedup, CV scaling 0..127).
3. Summarize the files created and tell me clearly that no upstream 0700-AAM directories were changed.
`;
}

export function buildKickBridgeHeader(): string {
  return `// Opt-in live bridge connecting signalhub/ into Behringer KICK (0700-AAM) Kick/ UI
// SPDX-License-Identifier: AGPL-3.0-or-later
// Gate all Kick/ includes and calls behind #ifdef SIGNALHUB_ENABLE_BRIDGE
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

#include "signalhub_kick_adapter.h"

namespace signalhub::kick::bridge {

// Thin interface implemented by Kick/ to receive SignalHub defaults and safe live events.
class IKickHostCallbacks {
 public:
  virtual ~IKickHostCallbacks() = default;

  virtual void setBpm(uint16_t bpm) = 0;
  virtual void setSequenceLength(uint8_t length) = 0;
  virtual void setSwingPct(uint8_t swingPct) = 0;
  virtual void setMidiChannel(uint8_t channel) = 0;
  virtual void setWriteArmed(bool armed) = 0;
  virtual void setPadMode(PadMode mode) = 0;
  virtual void setTouchStripRole(TouchStripRole role) = 0;
  virtual void loadInitialStep(uint8_t index, const SeqStep& step) = 0;
  virtual void configureCvOutput(const JackAssignment& jack) = 0;
  virtual void sendMidiNote(uint8_t channel, uint8_t note, uint8_t velocity, bool isNoteOn) = 0;
  virtual void sendMidiCc(uint8_t channel, uint8_t ccNumber, uint8_t value) = 0;
  virtual void allNotesOffAndGateLow() = 0;
};

class KickUiBridge {
 public:
  explicit KickUiBridge(IKickHostCallbacks& host) : host_(host) {}

  adapter::ValidationResult applyStartupDefaults() {
    const auto check = adapter::validateRig(state_);
    if (!check.ok) return check;

    host_.setBpm(state_.bpm);
    host_.setSequenceLength(state_.sequenceLength);
    host_.setSwingPct(state_.swingPct);
    host_.setMidiChannel(state_.midiChannel);
    host_.setWriteArmed(state_.writeArmed); // Safe default: false (Write OFF)
    host_.setPadMode(state_.padMode);
    host_.setTouchStripRole(state_.touchStripRole);

    for (const auto& jack : kCvGateJacks) {
      host_.configureCvOutput(jack);
    }

    for (uint8_t i = 0; i < state_.sequenceLength; ++i) {
      host_.loadInitialStep(i, kInitialSteps[i]);
    }
    return {true, ""};
  }

  // Returns true if the caller should also record the hit into the sequencer (Write ON only).
  bool handlePadEvent(uint8_t note, uint8_t velocity, bool isNoteOn, uint64_t timestampMs) {
    const uint8_t status = static_cast<uint8_t>((isNoteOn ? 0x90 : 0x80) | ((state_.midiChannel - 1) & 0x0F));
    if (dedup_.shouldDrop(status, note, velocity, timestampMs)) {
      return false;
    }
    host_.sendMidiNote(state_.midiChannel, note, velocity, isNoteOn);
    return isNoteOn && velocity > 0 && state_.writeArmed;
  }

  bool handleKnobChange(uint8_t knobNumber1To4, float normalized01) {
    const float clamped = std::clamp(normalized01, 0.0f, 1.0f);
    const uint8_t ccValue = static_cast<uint8_t>(std::lround(clamped * 127.0f));
    for (const auto& binding : kKnobBindings) {
      if (binding.knobIndex == knobNumber1To4) {
        host_.sendMidiCc(state_.midiChannel, binding.ccNumber, ccValue);
        return true;
      }
    }
    return false;
  }

  // Maps one of the 8 CV inputs (index 0..7) into MIDI CC using signed attenuation (-100..+100%).
  bool handleCvInput(uint8_t cvIndex0To7, float normalizedVolts, uint8_t fallbackCc = 74) {
    if (cvIndex0To7 >= kCvInputs.size()) return false;
    const auto& input = kCvInputs[cvIndex0To7];
    const uint8_t channel = input.channelOverride > 0 ? input.channelOverride : state_.midiChannel;
    const uint8_t ccValue = adapter::scaleCvInputToCc(normalizedVolts, input.attenuationPct);
    const uint8_t mappedCc = static_cast<uint8_t>(std::min<int>(127, fallbackCc + cvIndex0To7));
    host_.sendMidiCc(channel, mappedCc, ccValue);
    return true;
  }

  void handleStopOrPanic() {
    dedup_.reset();
    host_.allNotesOffAndGateLow();
  }

  void setWriteArmed(bool armed) {
    state_.writeArmed = armed;
    host_.setWriteArmed(armed);
  }

  bool isWriteArmed() const noexcept { return state_.writeArmed; }
  const adapter::RigState& state() const noexcept { return state_; }
  const char* snapshotId() const noexcept { return kRigSnapshotId; }

 private:
  IKickHostCallbacks& host_;
  adapter::RigState state_{};
  adapter::MirrorDedupGuard dedup_{};
};

} // namespace signalhub::kick::bridge
`;
}

export function buildCopilotKickBridgePrompt(
  bundle: SignalHubRigBundle,
  appUrl: string = SIGNALHUB_APP_URL
): string {
  const snap = computeRigSnapshot(bundle);
  const knobSummary = bundle.kick.knobs
    .map((k) => `Knob ${k.knob}: CC #${k.cc} (${k.label})`)
    .join(', ');

  return `Wire the existing isolated signalhub/ adapter into the real Behringer KICK (MusicTribeOpenSource/0700-AAM) Kick/ UI behind a safe, reversible CMake flag.

STEP 1 — VERIFY RIG SNAPSHOT ID FIRST:
- Expected kRigSnapshotId: "${snap.snapshotId}"
- Expected rig: "${snap.rigName}" · Sequence: "${snap.sequenceName}" (${snap.seqLen} steps / ${snap.activeSteps} active, ${snap.bpm} BPM, ${snap.swing}% swing, Ch ${snap.channel})
- Expected knobs: ${knobSummary}
- If signalhub/signalhub_kick_rig.h has a different kRigSnapshotId, STOP immediately and report the mismatch before changing any files.

STEP 2 — ADD THE BRIDGE HEADER:
- Place signalhub_kick_bridge.h at signalhub/signalhub_kick_bridge.h (SPDX-License-Identifier: AGPL-3.0-or-later).
- Confirm signalhub/signalhub_kick_check still compiles and passes all self-tests.

STEP 3 — WIRE OPT-IN, REVERSIBLE HOOKS INTO Kick/:
- Do NOT touch AudIO/, ComProtocol/, or Linux/ unless strictly required (and ask first if so).
- In Kick/CMakeLists.txt add:
  option(SIGNALHUB_ENABLE_BRIDGE "Enable SignalHub rig bridge inside Kick UI" OFF)
  When SIGNALHUB_ENABLE_BRIDGE is ON, add ../signalhub to include directories and define SIGNALHUB_ENABLE_BRIDGE=1.
- Inside Kick/, guard all SignalHub includes and calls behind #ifdef SIGNALHUB_ENABLE_BRIDGE so default builds stay 100% identical to upstream.
- Implement a small signalhub::kick::bridge::IKickHostCallbacks adapter that connects to Kick/'s real:
  1. Startup defaults (applyStartupDefaults(): BPM, sequence length, swing, MIDI channel, Write OFF default, pad mode, touch strip role, 4 CV/Gate jacks, initial steps)
  2. Live RGB pad triggers (handlePadEvent() with 60ms mirror dedup and Write OFF guard)
  3. 4 rotary knobs (handleKnobChange() mapped to ${knobSummary})
  4. 8 CV inputs (handleCvInput() with signed attenuation scaling to MIDI CC 0..127)
  5. Stop / Panic (handleStopOrPanic() calling All Notes Off + Gate LOW)
- Source app reference: ${appUrl}

STEP 4 — VERIFY & REPORT:
- Check that both CMake configurations are clean: default (SIGNALHUB_ENABLE_BRIDGE=OFF) and bridge-enabled (SIGNALHUB_ENABLE_BRIDGE=ON).
- List every exact file created or modified inside Kick/ and signalhub/, and tell me the exact flag to disable or revert the bridge cleanly.
`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
