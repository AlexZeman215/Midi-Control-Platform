import {
  ClockConfig,
  DeviceParameters,
  DivisionOption,
  HubPreset,
  InputTelemetry,
  LinkGroup,
  LinkGroupId,
  LinkMode,
  MidiPortDevice,
  SoundEngineMode,
  TriggerLane,
  UsbDeviceRecord,
} from '../types/midi';

export const SOUND_MODE_OPTIONS: {
  id: SoundEngineMode;
  label: string;
  shortLabel: string;
  localControl: 'ON' | 'OFF';
  desc: string;
}[] = [
  {
    id: 'midiControl',
    label: 'MIDI Control',
    shortLabel: 'MIDI Ctrl',
    localControl: 'OFF',
    desc: 'Local FM muted (CC #122=0). Drives routed hardware synths, buses, and link groups.',
  },
  {
    id: 'plugin',
    label: 'Plugin / VST',
    shortLabel: 'Plugin',
    localControl: 'OFF',
    desc: 'Local FM muted (CC #122=0). Routes notes & CCs exclusively to your DAW or plugin target.',
  },
  {
    id: 'nativeInternal',
    label: 'Native FM',
    shortLabel: 'Native FM',
    localControl: 'ON',
    desc: 'Local FM active (CC #122=127). Plays built-in sounds directly; external notes muted.',
  },
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteToName(note: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(note)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${octave}`;
}

export const LINK_MODE_OPTIONS: {
  id: LinkMode;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    id: 'separate',
    label: 'Separate',
    shortLabel: 'Separate',
    desc: 'Keep notes, channels, and targets strictly isolated.',
  },
  {
    id: 'layer',
    label: 'Layer (Stack)',
    shortLabel: 'Layer',
    desc: 'Both keyboards fire together to the shared target outputs.',
  },
  {
    id: 'split',
    label: 'Key-Zone Split',
    shortLabel: 'Split',
    desc: 'Notes below split point go to primary target; above go to secondary.',
  },
  {
    id: 'channelMerge',
    label: 'Channel Merge',
    shortLabel: 'Ch Merge',
    desc: 'Share outputs while assigning distinct channels (Ch 1, Ch 2…).',
  },
  {
    id: 'clockFollow',
    label: 'Clock Follow',
    shortLabel: 'Clock Sync',
    desc: 'Notes stay separate; tempo and Start/Stop follow primary keyboard.',
  },
  {
    id: 'crossMod',
    label: 'Cross-Mod Link',
    shortLabel: 'Cross-Mod',
    desc: 'Notes stay separate; CC, Bend & Mod Wheel route across to partner.',
  },
];

export const LINK_GROUP_COLORS: Record<
  Exclude<LinkGroupId, 'none'>,
  { label: string; hex: string; borderClass: string; textClass: string; bgSoftClass: string }
> = {
  'link-a': {
    label: 'Link A',
    hex: '#F59E0B',
    borderClass: 'border-[#F59E0B]/60',
    textClass: 'text-[#F59E0B]',
    bgSoftClass: 'bg-[#F59E0B]/10',
  },
  'link-b': {
    label: 'Link B',
    hex: '#22C55E',
    borderClass: 'border-[#22C55E]/60',
    textClass: 'text-[#22C55E]',
    bgSoftClass: 'bg-[#22C55E]/10',
  },
  'link-c': {
    label: 'Link C',
    hex: '#38BDF8',
    borderClass: 'border-[#38BDF8]/60',
    textClass: 'text-[#38BDF8]',
    bgSoftClass: 'bg-[#38BDF8]/10',
  },
};

export function createEmptyTelemetry(): InputTelemetry {
  return {
    activeNotes: [],
    lastVelocity: 0,
    pitchBend: 0,
    modWheel: 0,
    lastCommand: 'Waiting for MIDI IN',
    lastNoteAtMs: 0,
    lastPulseAtMs: 0,
  };
}

export const DIVISION_OPTIONS: DivisionOption[] = [
  { key: '1/1', label: 'Whole (1/1)', shortLabel: '1/1', ticksPerStep: 96 },
  { key: '3/4', label: 'Dotted Half (3/4)', shortLabel: '3/4', ticksPerStep: 72 },
  { key: '1/2', label: 'Half (1/2)', shortLabel: '1/2', ticksPerStep: 48 },
  { key: '1/2T', label: 'Half Triplet', shortLabel: '1/2T', ticksPerStep: 32 },
  { key: '1/4', label: 'Quarter (1/4)', shortLabel: '1/4', ticksPerStep: 24 },
  { key: '1/4T', label: 'Quarter Triplet', shortLabel: '1/4T', ticksPerStep: 16 },
  { key: '3/16', label: 'Dotted 8th', shortLabel: '1/8.', ticksPerStep: 18 },
  { key: '1/8', label: 'Eighth (1/8)', shortLabel: '1/8', ticksPerStep: 12 },
  { key: '1/8T', label: 'Eighth Triplet', shortLabel: '1/8T', ticksPerStep: 8 },
  { key: '1/16', label: 'Sixteenth (1/16)', shortLabel: '1/16', ticksPerStep: 6 },
  { key: '1/16T', label: '16th Triplet', shortLabel: '1/16T', ticksPerStep: 4 },
  { key: '1/32', label: '32nd (1/32)', shortLabel: '1/32', ticksPerStep: 3 },
  { key: '5/16', label: 'Quint (5 ticks×3)', shortLabel: '5/16', ticksPerStep: 15 },
  { key: '7/16', label: 'Sept (7/16)', shortLabel: '7/16', ticksPerStep: 21 },
  { key: 'custom', label: 'Custom Ticks', shortLabel: 'CUST', ticksPerStep: 24 },
];

export function getTicksForLane(lane: TriggerLane): number {
  if (lane.divisionKey === 'custom') {
    return Math.max(1, Math.min(384, Math.round(lane.customTickDivider || 24)));
  }
  const found = DIVISION_OPTIONS.find((d) => d.key === lane.divisionKey);
  return found ? found.ticksPerStep : 24;
}

export function getDivisionShortLabel(lane: TriggerLane): string {
  if (lane.divisionKey === 'custom') {
    return `÷${lane.customTickDivider}t`;
  }
  const found = DIVISION_OPTIONS.find((d) => d.key === lane.divisionKey);
  return found ? found.shortLabel : lane.divisionKey;
}

export const DEFAULT_DEVICE_PARAMS: DeviceParameters = {
  enabled: true,
  channelIn: 0,
  channelOut: 0,
  transpose: 0,
  octaveShift: 0,
  semitoneShift: 0,
  velocityScale: 1,
  velocityOffset: 0,
  velocityCurve: 'linear',
  playMode: 'momentary',
  soundMode: 'midiControl',
  nativeProgramNumber: 0,
  pluginTargetOutputId: null,
  sendLocalControlCc: true,
  zoneLowNote: 0,
  zoneHighNote: 127,
  linkGroupId: 'none',
  loopbackGuard: true,
  clockIsolate: false,
  crossModTargetOutputId: null,
  sendClock: true,
  sendTransport: true,
  latencyOffsetMs: 0,
  outputVolume: 1,
  outputMuted: false,
  filters: {
    notes: true,
    cc: true,
    programChange: true,
    pitchBend: true,
    aftertouch: true,
    clock: true,
    sysex: false,
  },
};

export const DEFAULT_CLOCK_CONFIG: ClockConfig = {
  bpm: 120,
  source: 'auto',
  externalInputId: null,
  timeSignatureNum: 4,
  timeSignatureDen: 4,
  swingPercent: 50,
  ppqn: 24,
  autoResumeInternal: true,
  sendStartStop: true,
  metronomeEnabled: false,
  triggerAudioPreview: true,
  metronomeVolume: 0.45,
};

export const DEFAULT_TRIGGER_LANES: TriggerLane[] = [
  {
    id: 'lane-kick',
    name: 'Kick Pulse',
    enabled: true,
    muted: false,
    solo: false,
    targetOutputId: 'all',
    channel: 10,
    actionType: 'note',
    noteNumber: 36,
    velocity: 112,
    gateMs: 110,
    ccNumber: 64,
    ccValue: 127,
    programNumber: 0,
    divisionKey: '1/4',
    customPulsesPerBeat: 1,
    customTickDivider: 24,
    stepCount: 8,
    steps: [true, false, true, false, true, false, true, false, false, false, false, false, false, false, false, false],
    phaseOffsetSteps: 0,
    probability: 100,
    previewPitchHz: 68,
  },
  {
    id: 'lane-rim',
    name: 'Rim Division',
    enabled: true,
    muted: false,
    solo: false,
    targetOutputId: 'all',
    channel: 10,
    actionType: 'note',
    noteNumber: 37,
    velocity: 88,
    gateMs: 70,
    ccNumber: 1,
    ccValue: 127,
    programNumber: 0,
    divisionKey: '1/8',
    customPulsesPerBeat: 2,
    customTickDivider: 12,
    stepCount: 8,
    steps: [false, false, true, false, false, false, true, false, false, false, false, false, false, false, false, false],
    phaseOffsetSteps: 0,
    probability: 100,
    previewPitchHz: 420,
  },
  {
    id: 'lane-hat',
    name: 'Hat 16th',
    enabled: true,
    muted: false,
    solo: false,
    targetOutputId: 'all',
    channel: 10,
    actionType: 'note',
    noteNumber: 42,
    velocity: 74,
    gateMs: 45,
    ccNumber: 1,
    ccValue: 64,
    programNumber: 0,
    divisionKey: '1/16',
    customPulsesPerBeat: 4,
    customTickDivider: 6,
    stepCount: 16,
    steps: [true, false, true, true, true, false, true, false, true, false, true, true, true, false, true, false],
    phaseOffsetSteps: 0,
    probability: 90,
    previewPitchHz: 1180,
  },
  {
    id: 'lane-poly',
    name: 'Poly Triplet',
    enabled: true,
    muted: true,
    solo: false,
    targetOutputId: 'all',
    channel: 1,
    actionType: 'note',
    noteNumber: 60,
    velocity: 92,
    gateMs: 140,
    ccNumber: 74,
    ccValue: 110,
    programNumber: 0,
    divisionKey: '1/8T',
    customPulsesPerBeat: 3,
    customTickDivider: 8,
    stepCount: 6,
    steps: [true, false, true, true, false, false, false, false, false, false, false, false, false, false, false, false],
    phaseOffsetSteps: 0,
    probability: 100,
    previewPitchHz: 293.66,
  },
  {
    id: 'lane-cc',
    name: 'Filter LFO Gate',
    enabled: false,
    muted: false,
    solo: false,
    targetOutputId: 'all',
    channel: 1,
    actionType: 'cc',
    noteNumber: 60,
    velocity: 100,
    gateMs: 80,
    ccNumber: 74,
    ccValue: 108,
    programNumber: 0,
    divisionKey: '1/2',
    customPulsesPerBeat: 1,
    customTickDivider: 48,
    stepCount: 4,
    steps: [true, false, true, false, false, false, false, false, false, false, false, false, false, false, false, false],
    phaseOffsetSteps: 0,
    probability: 100,
    previewPitchHz: 523.25,
  },
  {
    id: 'lane-reset',
    name: 'Bar Clock Reset',
    enabled: true,
    muted: true,
    solo: false,
    targetOutputId: 'all',
    channel: 1,
    actionType: 'clockPulse',
    noteNumber: 60,
    velocity: 127,
    gateMs: 25,
    ccNumber: 123,
    ccValue: 0,
    programNumber: 0,
    divisionKey: '1/1',
    customPulsesPerBeat: 1,
    customTickDivider: 96,
    stepCount: 4,
    steps: [true, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false],
    phaseOffsetSteps: 0,
    probability: 100,
    previewPitchHz: 880,
  },
];

export const VIRTUAL_DEVICE_TEMPLATES: {
  key: string;
  name: string;
  manufacturer: string;
  direction: 'input' | 'output' | 'duplex';
  appBridge: string;
  usbVendorId: number;
  usbProductId: number;
  deviceClassLabel: string;
}[] = [
  {
    key: 'donner-starkey',
    name: 'Donner Starkey',
    manufacturer: 'Donner USB MIDI',
    direction: 'duplex',
    appBridge: 'Controller Bus',
    usbVendorId: 0x09e8,
    usbProductId: 0x0041,
    deviceClassLabel: 'USB MIDI Controller',
  },
  {
    key: 'minibrute',
    name: 'MiniBrute',
    manufacturer: 'Arturia',
    direction: 'duplex',
    appBridge: 'Analog Synth',
    usbVendorId: 0x1c75,
    usbProductId: 0x0281,
    deviceClassLabel: 'USB MIDI + Synth',
  },
  {
    key: 'drum-machine',
    name: 'BeatBox 8',
    manufacturer: 'Hardware Clock',
    direction: 'duplex',
    appBridge: 'Drum Sequencer',
    usbVendorId: 0x0582,
    usbProductId: 0x01d6,
    deviceClassLabel: 'USB MIDI Sync',
  },
  {
    key: 'daw-bridge',
    name: 'DAW Virtual Bus',
    manufacturer: 'App Bridge',
    direction: 'duplex',
    appBridge: 'DAW Host',
    usbVendorId: 0x2b16,
    usbProductId: 0x0010,
    deviceClassLabel: 'Virtual Port',
  },
];

export function buildVirtualPair(
  templateKey: string,
  suffix: string
): { devices: MidiPortDevice[]; usb: UsbDeviceRecord } {
  const tpl = VIRTUAL_DEVICE_TEMPLATES.find((t) => t.key === templateKey) || VIRTUAL_DEVICE_TEMPLATES[0];
  const baseId = `virt-${templateKey}-${suffix}`;
  const devices: MidiPortDevice[] = [];
  if (tpl.direction === 'input' || tpl.direction === 'duplex') {
    devices.push({
      id: `${baseId}-in`,
      name: `${tpl.name}`,
      manufacturer: tpl.manufacturer,
      direction: 'input',
      kind: 'virtual',
      state: 'connected',
      appBridge: tpl.appBridge,
    });
  }
  if (tpl.direction === 'output' || tpl.direction === 'duplex') {
    devices.push({
      id: `${baseId}-out`,
      name: `${tpl.name}`,
      manufacturer: tpl.manufacturer,
      direction: 'output',
      kind: 'virtual',
      state: 'connected',
      appBridge: tpl.appBridge,
    });
  }
  const usb: UsbDeviceRecord = {
    id: `usb-${baseId}`,
    vendorId: tpl.usbVendorId,
    productId: tpl.usbProductId,
    vendorHex: tpl.usbVendorId.toString(16).toUpperCase().padStart(4, '0'),
    productHex: tpl.usbProductId.toString(16).toUpperCase().padStart(4, '0'),
    manufacturerName: tpl.manufacturer,
    productName: tpl.name,
    serialNumber: `SH-${suffix.toUpperCase()}`,
    deviceClassLabel: tpl.deviceClassLabel,
    pairedMidiPortId: devices[0]?.id ?? null,
    appBridgeLabel: tpl.appBridge,
    autoConnect: true,
    state: 'connected',
    isSimulated: true,
  };
  return { devices, usb };
}

export function createFactoryPresets(): HubPreset[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'preset-auto-default',
      name: 'Studio Default',
      description: 'Auto-detects singular devices with dedicated per-device spiderwebs and 120 BPM master clock.',
      updatedAt: now,
      routingMode: 'individual',
      soloInputId: null,
      soloOutputId: null,
      autoConnectSingular: true,
      deviceParams: {},
      routes: [],
      linkGroups: [],
      clock: { ...DEFAULT_CLOCK_CONFIG, bpm: 120, source: 'auto' },
      triggerLanes: DEFAULT_TRIGGER_LANES.map((l) => ({ ...l, steps: [...l.steps] })),
    },
    {
      id: 'preset-solo-focus',
      name: 'Solo Device Focus',
      description: 'Direct 1-to-1 connection locked to a single instrument app or controller.',
      updatedAt: now,
      routingMode: 'solo',
      soloInputId: null,
      soloOutputId: null,
      autoConnectSingular: true,
      deviceParams: {},
      routes: [],
      linkGroups: [],
      clock: { ...DEFAULT_CLOCK_CONFIG, bpm: 112, source: 'internal' },
      triggerLanes: DEFAULT_TRIGGER_LANES.map((l, idx) => ({
        ...l,
        muted: idx > 1,
        targetOutputId: 'solo',
        steps: [...l.steps],
      })),
    },
    {
      id: 'preset-polyrhythm',
      name: 'Polyrhythm Lab',
      description: 'Cross-metric trigger divisions with 1/8T triplets, swing, and 128 BPM sync.',
      updatedAt: now,
      routingMode: 'merged',
      soloInputId: null,
      soloOutputId: null,
      autoConnectSingular: true,
      deviceParams: {},
      routes: [],
      linkGroups: [],
      clock: { ...DEFAULT_CLOCK_CONFIG, bpm: 128, swingPercent: 56, source: 'internal' },
      triggerLanes: DEFAULT_TRIGGER_LANES.map((l) => ({
        ...l,
        enabled: true,
        muted: l.id === 'lane-reset',
        steps: [...l.steps],
      })),
    },
  ];
}

export function clonePreset(preset: HubPreset): HubPreset {
  return {
    ...preset,
    deviceParams: Object.fromEntries(
      Object.entries(preset.deviceParams).map(([k, v]) => [
        k,
        {
          ...DEFAULT_DEVICE_PARAMS,
          ...v,
          filters: { ...DEFAULT_DEVICE_PARAMS.filters, ...(v.filters ?? {}) },
        },
      ])
    ),
    routes: preset.routes.map((r) => ({ ...r })),
    linkGroups: (preset.linkGroups ?? []).map((g: LinkGroup) => ({
      ...g,
      memberInputIds: [...g.memberInputIds],
      sharedOutputIds: [...g.sharedOutputIds],
    })),
    clock: { ...preset.clock },
    triggerLanes: preset.triggerLanes.map((l) => ({ ...l, steps: [...l.steps] })),
  };
}
