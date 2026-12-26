export type NavTab = 'hub' | 'routing' | 'sequencer' | 'triggers' | 'plugins' | 'usb' | 'monitor' | 'hum';

export type RoutingMode = 'solo' | 'merged' | 'individual';

export type ClockSource = 'auto' | 'internal' | 'external';

export type DeviceDirection = 'input' | 'output';

export type DeviceKind = 'hardware' | 'virtual';

export type KeybedVelocityCurve = 'linear' | 'soft' | 'hard' | 'fixed100' | 'fixed127';
export type KeybedPlayMode = 'momentary' | 'latch' | 'chordMaj' | 'chordMin';
export type SoundEngineMode = 'midiControl' | 'plugin' | 'nativeInternal';

export type LinkGroupId = 'none' | 'link-a' | 'link-b' | 'link-c';

export type LinkMode =
  | 'separate'
  | 'layer'
  | 'split'
  | 'channelMerge'
  | 'clockFollow'
  | 'crossMod';

export interface LinkGroup {
  id: Exclude<LinkGroupId, 'none'>;
  name: string;
  accent: 'amber' | 'green' | 'sky';
  mode: LinkMode;
  splitNote: number; // 0..127 (default 60 = C4)
  primaryInputId: string | null;
  memberInputIds: string[];
  sharedOutputIds: string[];
}

export interface InputTelemetry {
  activeNotes: number[];
  lastVelocity: number; // 0..127
  pitchBend: number; // -1..+1
  modWheel: number; // 0..127
  lastCommand: string;
  lastNoteAtMs: number;
  lastPulseAtMs: number;
  lastRawChannel?: number | null;
}

export interface InferenceSuggestion {
  id: string;
  reason: 'sharedTarget' | 'simultaneousPlay' | 'clockSync';
  inputAId: string;
  inputBId: string;
  inputAName: string;
  inputBName: string;
  message: string;
  recommendedMode: LinkMode;
}

export type MidiFilterFlags = {
  notes: boolean;
  cc: boolean;
  programChange: boolean;
  pitchBend: boolean;
  aftertouch: boolean;
  clock: boolean;
  sysex: boolean;
};

export interface MidiPortDevice {
  id: string;
  name: string;
  manufacturer: string;
  direction: DeviceDirection;
  kind: DeviceKind;
  state: 'connected' | 'disconnected';
  alias?: string;
  appBridge?: string;
  lastActivityMs?: number;
}

export interface DeviceParameters {
  enabled: boolean;
  channelIn: number; // 0 = Omni, 1..16
  channelOut: number; // 0 = Keep original, 1..16 remap
  transpose: number; // -24..+24 semitones
  octaveShift: number; // -2..+2 octaves (applied to keybed mirror/preview & input notes)
  semitoneShift: number; // -12..+12 semitones
  velocityScale: number; // 0.25..2.0
  velocityOffset: number; // -64..+64
  velocityCurve: KeybedVelocityCurve;
  playMode: KeybedPlayMode;
  soundMode: SoundEngineMode;
  nativeProgramNumber: number; // 0..127 sent when switching to nativeInternal FM sound
  pluginTargetOutputId: string | null; // target output when in plugin mode
  activePluginId?: string | null; // loaded MIDI plugin entry ID from Plugin Manager
  sendLocalControlCc: boolean; // send CC #122 = 0 (off) / 127 (on) when switching modes
  zoneLowNote: number; // 0..127
  zoneHighNote: number; // 0..127
  linkGroupId: LinkGroupId;
  loopbackGuard: boolean;
  clockIsolate: boolean;
  crossModTargetOutputId: string | null;
  sendClock: boolean;
  sendTransport: boolean;
  latencyOffsetMs: number; // 0..100 ms
  outputVolume?: number; // 0..1 (default 1.0) — scales internal synth & sends MIDI CC #7
  outputMuted?: boolean; // true = mute internal synth & send MIDI CC #7 = 0
  filters: MidiFilterFlags;
}

export interface RoutePatch {
  id: string;
  inputId: string;
  outputId: string;
  enabled: boolean;
  channelOverride: number | null; // null = use device/source channel
}

export type TriggerActionType = 'note' | 'cc' | 'program' | 'clockPulse';

export interface TriggerLane {
  id: string;
  name: string;
  enabled: boolean;
  muted: boolean;
  solo: boolean;
  targetOutputId: string; // 'all' | 'solo' | specific outputId
  channel: number; // 1..16
  actionType: TriggerActionType;
  noteNumber: number; // 0..127
  velocity: number; // 1..127
  gateMs: number; // 10..2000
  ccNumber: number; // 0..127
  ccValue: number; // 0..127
  programNumber: number; // 0..127
  divisionKey: string;
  customPulsesPerBeat: number;
  customTickDivider: number;
  stepCount: number; // 1..16
  steps: boolean[]; // length 16
  phaseOffsetSteps: number; // 0..15
  probability: number; // 0..100
  previewPitchHz: number;
}

export interface ClockConfig {
  bpm: number;
  source: ClockSource;
  externalInputId: string | null;
  timeSignatureNum: number; // 2..9
  timeSignatureDen: 4 | 8;
  swingPercent: number; // 50..75
  ppqn: 24;
  autoResumeInternal: boolean;
  sendStartStop: boolean;
  metronomeEnabled: boolean;
  triggerAudioPreview: boolean;
  metronomeVolume: number; // 0..1
}

export interface UsbDeviceRecord {
  id: string;
  vendorId: number;
  productId: number;
  vendorHex: string;
  productHex: string;
  manufacturerName: string;
  productName: string;
  serialNumber: string;
  deviceClassLabel: string;
  pairedMidiPortId: string | null;
  appBridgeLabel: string;
  autoConnect: boolean;
  state: 'connected' | 'disconnected';
  isSimulated: boolean;
}

export interface MidiLogEvent {
  id: number;
  timestamp: string;
  direction: 'in' | 'out';
  portName: string;
  channel: number | null;
  category: 'note' | 'cc' | 'program' | 'clock' | 'transport' | 'sysex' | 'pitch' | 'trigger';
  summary: string;
  hex: string;
}

export interface HubPreset {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  routingMode: RoutingMode;
  soloInputId: string | null;
  soloOutputId: string | null;
  autoConnectSingular: boolean;
  deviceParams: Record<string, DeviceParameters>;
  routes: RoutePatch[];
  linkGroups: LinkGroup[];
  clock: ClockConfig;
  triggerLanes: TriggerLane[];
}

export interface HubStatusSnapshot {
  isPlaying: boolean;
  bar: number;
  beat: number;
  step16: number;
  totalTicks: number;
  effectiveBpm: number;
  clockLockState: 'internal' | 'locked' | 'searching' | 'stopped';
  detectedClockPortName: string | null;
  laneSteps: Record<string, number>;
  lanePulseMs: Record<string, number>;
}

export interface DivisionOption {
  key: string;
  label: string;
  shortLabel: string;
  ticksPerStep: number;
}

export type PluginFormat =
  | 'VST3'
  | 'AU'
  | 'CLAP'
  | 'LV2'
  | 'FXP'
  | 'SYX'
  | 'MIDIMAP'
  | 'HARDWARE'
  | 'OTHER';

export type PluginCategory = 'instrument' | 'fmPatch' | 'drums' | 'midiFx' | 'dawBridge';

export interface PluginCcParam {
  cc: number; // 0..127
  name: string;
  value: number; // 0..127
}

export interface MidiPluginEntry {
  id: string;
  name: string;
  vendor: string;
  format: PluginFormat;
  category: PluginCategory;
  soundMode: SoundEngineMode;
  channelOut: number; // 0 = Keep original, 1..16 force
  bankMsb: number | null; // CC #0 (0..127)
  bankLsb: number | null; // CC #32 (0..127)
  programNumber: number | null; // PC (0..127)
  zoneLowNote: number; // 0..127
  zoneHighNote: number; // 0..127
  octaveShift: number; // -2..+2
  transpose: number; // -24..+24
  velocityCurve: KeybedVelocityCurve;
  sendLocalControlCc: boolean;
  ccParams: PluginCcParam[];
  sysexHex?: string;
  sourceFileName?: string;
  notes?: string;
  createdAt: string;
}

export interface DevicePluginMapRule {
  id: string;
  pluginId: string;
  deviceMatch: string; // case-insensitive substring or exact device name
  targetOutputId: string | null; // null = default / paired output
  autoLoadOnConnect: boolean;
  lastLoadedAt?: string;
}

export interface PluginBundleExport {
  version: 1;
  exportedAt: string;
  plugins: MidiPluginEntry[];
  rules: DevicePluginMapRule[];
}
