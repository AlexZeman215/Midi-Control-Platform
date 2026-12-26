import {
  DeviceParameters,
  LinkGroup,
  MidiLogEvent,
  MidiPluginEntry,
  MidiPortDevice,
  RoutePatch,
  RoutingMode,
  SoundEngineMode,
  UsbDeviceRecord,
} from '../types/midi';
import { DEFAULT_DEVICE_PARAMS, midiNoteToName } from '../data/presets';
import { bytesFromHex } from '../data/plugins';

interface WebUsbDeviceLike {
  vendorId: number;
  productId: number;
  manufacturerName?: string;
  productName?: string;
  serialNumber?: string;
  deviceClass: number;
  opened: boolean;
  configuration?: {
    interfaces?: { alternate?: { interfaceClass?: number } }[];
  } | null;
}

interface WebUsbLike {
  getDevices(): Promise<WebUsbDeviceLike[]>;
  requestDevice(options: { filters: { classCode?: number; vendorId?: number }[] }): Promise<WebUsbDeviceLike>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
}

function getNavigatorUsb(): WebUsbLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { usb?: WebUsbLike };
  return nav.usb ?? null;
}

export function isWebMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

export function isWebUsbSupported(): boolean {
  return getNavigatorUsb() !== null;
}

export function describeUsbClass(device: WebUsbDeviceLike): string {
  const ifaces = device.configuration?.interfaces ?? [];
  for (const iface of ifaces) {
    const cls = iface.alternate?.interfaceClass;
    if (cls === 1) return 'USB Audio / MIDI';
    if (cls === 2) return 'USB CDC Serial';
    if (cls === 3) return 'USB HID Controller';
    if (cls === 255) return 'Vendor Class';
  }
  if (device.deviceClass === 1) return 'USB Audio / MIDI';
  if (device.deviceClass === 3) return 'USB HID';
  if (device.deviceClass === 255) return 'Vendor Specific';
  return 'Composite USB';
}

function formatHex(data: Uint8Array | number[]): string {
  return Array.from(data)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

function formatTimestamp(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(127, Math.round(n)));
}

/**
 * Strips Windows multi-port prefixes like "MIDIIN2 (", "MIDIOUT3 (" and trailing parens
 * so "STARRYKEY-37 PLAY Midi", "MIDIIN2 (STARRYKEY-37 PLAY Midi", and
 * "MIDIOUT2 (STARRYKEY-37 PLAY Mid" normalize to the same hardware device family.
 */
export function getHardwareDeviceFamily(name: string): string {
  const stripped = name
    .replace(/^\s*midi\s*(?:in|out)\s*\d*\s*\(\s*/i, '')
    .replace(/\)\s*$/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return stripped;
}

export function isSecondaryMirrorPort(name: string): boolean {
  return /^\s*midi\s*(?:in|out)\s*[2-9]\d*\s*\(/i.test(name);
}

export function areSameHardwareFamily(nameA: string, nameB: string): boolean {
  const a = getHardwareDeviceFamily(nameA);
  const b = getHardwareDeviceFamily(nameB);
  if (!a || !b) return false;
  if (a === b) return true;
  // Windows MME truncates port names at 31 chars, so compare prefix when long enough
  const shorter = Math.min(a.length, b.length);
  if (shorter >= 10 && (a.startsWith(b) || b.startsWith(a))) return true;
  return false;
}

export interface MidiDiagnosticSnapshot {
  dedupedMirrorCount: number;
  blockedLoopbackCount: number;
  lastPrimaryPort: string | null;
  lastMirrorPort: string | null;
  lastInputEventAt: number;
}

function applyVelocityCurve(vel: number, curve: DeviceParameters['velocityCurve']): number {
  if (vel <= 0) return 0;
  switch (curve) {
    case 'soft':
      return Math.max(1, clampByte(Math.pow(vel / 127, 0.65) * 127));
    case 'hard':
      return Math.max(1, clampByte(Math.pow(vel / 127, 1.55) * 127));
    case 'fixed100':
      return 100;
    case 'fixed127':
      return 127;
    default:
      return vel;
  }
}

export interface RoutingContext {
  routingMode: RoutingMode;
  soloInputId: string | null;
  soloOutputId: string | null;
  deviceParams: Record<string, DeviceParameters>;
  routes: RoutePatch[];
  linkGroups: LinkGroup[];
  allInputs: MidiPortDevice[];
  virtualOutputs: MidiPortDevice[];
}

export type ExternalClockHandler = (
  inputId: string,
  portName: string,
  byte: number,
  timestampMs: number
) => void;

export type PortsChangedHandler = (
  hardwareInputs: MidiPortDevice[],
  hardwareOutputs: MidiPortDevice[]
) => void;

export type LogHandler = (event: MidiLogEvent) => void;

export type UsbChangedHandler = (usbDevices: UsbDeviceRecord[]) => void;

export type InputActivityHandler = (
  inputId: string,
  data: Uint8Array,
  timestampMs: number,
  portName?: string
) => void;

class MidiEngine {
  private access: MIDIAccess | null = null;
  private hwInputs: Map<string, MIDIInput> = new Map();
  private hwOutputs: Map<string, MIDIOutput> = new Map();
  private logSeq = 1;
  private onLog: LogHandler | null = null;
  private onPortsChanged: PortsChangedHandler | null = null;
  private onExternalClock: ExternalClockHandler | null = null;
  private onUsbChanged: UsbChangedHandler | null = null;
  private onInputActivity: InputActivityHandler | null = null;
  private routingProvider: (() => RoutingContext) | null = null;
  private activeTimeouts: Set<number> = new Set();
  private usbAttached = false;
  private recentFamilyMsgs: Map<string, { portName: string; ts: number }> = new Map();
  private dedupedMirrorCount = 0;
  private blockedLoopbackCount = 0;
  private lastPrimaryPort: string | null = null;
  private lastMirrorPort: string | null = null;
  private lastInputEventAt = 0;
  private standby = false;
  public lastMidiError: string | null = null;
  public lastUsbError: string | null = null;

  public setStandby(on: boolean): void {
    this.standby = on;
    if (on) {
      this.activeTimeouts.forEach((timer) => window.clearTimeout(timer));
      this.activeTimeouts.clear();
    }
  }

  public isStandby(): boolean {
    return this.standby;
  }

  public getDiagnostics(): MidiDiagnosticSnapshot {
    return {
      dedupedMirrorCount: this.dedupedMirrorCount,
      blockedLoopbackCount: this.blockedLoopbackCount,
      lastPrimaryPort: this.lastPrimaryPort,
      lastMirrorPort: this.lastMirrorPort,
      lastInputEventAt: this.lastInputEventAt,
    };
  }

  public resetDiagnostics(): void {
    this.dedupedMirrorCount = 0;
    this.blockedLoopbackCount = 0;
    this.lastMirrorPort = null;
  }

  public configure(handlers: {
    onLog: LogHandler;
    onPortsChanged: PortsChangedHandler;
    onExternalClock: ExternalClockHandler;
    onUsbChanged: UsbChangedHandler;
    onInputActivity?: InputActivityHandler;
    getRoutingContext: () => RoutingContext;
  }) {
    this.onLog = handlers.onLog;
    this.onPortsChanged = handlers.onPortsChanged;
    this.onExternalClock = handlers.onExternalClock;
    this.onUsbChanged = handlers.onUsbChanged;
    this.onInputActivity = handlers.onInputActivity ?? null;
    this.routingProvider = handlers.getRoutingContext;
  }

  public async scanMidi(requestSysex = false): Promise<{
    supported: boolean;
    granted: boolean;
    error: string | null;
    inputs: MidiPortDevice[];
    outputs: MidiPortDevice[];
  }> {
    this.lastMidiError = null;
    if (!isWebMidiSupported()) {
      const msg = 'Web MIDI API is not available in this browser. Use Chromium-based browsers or add virtual devices.';
      this.lastMidiError = msg;
      return { supported: false, granted: false, error: msg, inputs: [], outputs: [] };
    }

    try {
      if (!this.access) {
        this.access = await navigator.requestMIDIAccess({ sysex: requestSysex });
        this.access.onstatechange = () => {
          this.syncPorts();
        };
      }
      const { inputs, outputs } = this.syncPorts();
      return { supported: true, granted: true, error: null, inputs, outputs };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'MIDI access was blocked or denied by browser permissions.';
      this.lastMidiError = message;
      return { supported: true, granted: false, error: message, inputs: [], outputs: [] };
    }
  }

  private syncPorts(): { inputs: MidiPortDevice[]; outputs: MidiPortDevice[] } {
    if (!this.access) return { inputs: [], outputs: [] };

    for (const input of this.hwInputs.values()) {
      input.onmidimessage = null;
    }
    this.hwInputs.clear();
    this.hwOutputs.clear();

    const inputs: MidiPortDevice[] = [];
    this.access.inputs.forEach((input) => {
      if (input.state !== 'connected') return;
      this.hwInputs.set(input.id, input);
      const deviceName = input.name || `MIDI Input ${inputs.length + 1}`;
      input.onmidimessage = (evt: MIDIMessageEvent) => {
        if (!evt.data) return;
        this.handleIncomingMessage(input.id, deviceName, evt.data, performance.now());
      };
      inputs.push({
        id: input.id,
        name: deviceName,
        manufacturer: input.manufacturer || 'Hardware MIDI',
        direction: 'input',
        kind: 'hardware',
        state: 'connected',
      });
    });

    const outputs: MidiPortDevice[] = [];
    this.access.outputs.forEach((output) => {
      if (output.state !== 'connected') return;
      this.hwOutputs.set(output.id, output);
      outputs.push({
        id: output.id,
        name: output.name || `MIDI Output ${outputs.length + 1}`,
        manufacturer: output.manufacturer || 'Hardware MIDI',
        direction: 'output',
        kind: 'hardware',
        state: 'connected',
      });
    });

    this.onPortsChanged?.(inputs, outputs);
    return { inputs, outputs };
  }

  public async scanUsbDevices(): Promise<{
    supported: boolean;
    devices: UsbDeviceRecord[];
    error: string | null;
  }> {
    this.lastUsbError = null;
    const usb = getNavigatorUsb();
    if (!usb) {
      const msg = 'WebUSB is unavailable in this browser. Chrome or Edge over HTTPS is required for direct USB hub control.';
      this.lastUsbError = msg;
      return { supported: false, devices: [], error: msg };
    }

    if (!this.usbAttached) {
      this.usbAttached = true;
      usb.addEventListener('connect', this.handleUsbEvent);
      usb.addEventListener('disconnect', this.handleUsbEvent);
    }

    try {
      const raw = await usb.getDevices();
      const mapped = raw.map((d, idx) => this.mapUsbDevice(d, idx));
      this.onUsbChanged?.(mapped);
      return { supported: true, devices: mapped, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to enumerate USB devices.';
      this.lastUsbError = message;
      return { supported: true, devices: [], error: message };
    }
  }

  public async requestUsbDevice(): Promise<{
    device: UsbDeviceRecord | null;
    error: string | null;
  }> {
    const usb = getNavigatorUsb();
    if (!usb) {
      return { device: null, error: 'WebUSB is not supported in this browser.' };
    }
    try {
      const raw = await usb.requestDevice({ filters: [] });
      const res = await this.scanUsbDevices();
      const found =
        res.devices.find(
          (d) =>
            d.vendorId === raw.vendorId &&
            d.productId === raw.productId &&
            (raw.serialNumber ? d.serialNumber === raw.serialNumber : true)
        ) ?? this.mapUsbDevice(raw, 0);
      return { device: found, error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'USB device selection cancelled.';
      return { device: null, error: message };
    }
  }

  private handleUsbEvent = () => {
    void this.scanUsbDevices();
  };

  private mapUsbDevice(raw: WebUsbDeviceLike, idx: number): UsbDeviceRecord {
    const vendorHex = raw.vendorId.toString(16).toUpperCase().padStart(4, '0');
    const productHex = raw.productId.toString(16).toUpperCase().padStart(4, '0');
    const serial = raw.serialNumber || `USB-${idx + 1}`;
    return {
      id: `hwusb-${vendorHex}-${productHex}-${serial}`,
      vendorId: raw.vendorId,
      productId: raw.productId,
      vendorHex,
      productHex,
      manufacturerName: raw.manufacturerName || 'Unknown Vendor',
      productName: raw.productName || `USB Device ${vendorHex}:${productHex}`,
      serialNumber: serial,
      deviceClassLabel: describeUsbClass(raw),
      pairedMidiPortId: null,
      appBridgeLabel: raw.productName || 'USB App Bridge',
      autoConnect: true,
      state: 'connected',
      isSimulated: false,
    };
  }

  public emitLog(
    direction: 'in' | 'out',
    portName: string,
    data: Uint8Array | number[],
    overrideCategory?: MidiLogEvent['category'],
    overrideSummary?: string
  ) {
    if (!this.onLog || data.length === 0) return;
    const status = data[0];
    const typeNibble = status & 0xf0;
    const channel = status < 0xf0 ? (status & 0x0f) + 1 : null;

    let category: MidiLogEvent['category'] = overrideCategory ?? 'cc';
    let summary = overrideSummary ?? '';

    if (!overrideSummary) {
      if (status === 0xf8) {
        category = 'clock';
        summary = 'Timing Clock (24 PPQN)';
      } else if (status === 0xfa) {
        category = 'transport';
        summary = 'Clock Start';
      } else if (status === 0xfb) {
        category = 'transport';
        summary = 'Clock Continue';
      } else if (status === 0xfc) {
        category = 'transport';
        summary = 'Clock Stop';
      } else if (status === 0xf0) {
        category = 'sysex';
        summary = `SysEx (${data.length} bytes)`;
      } else if (typeNibble === 0x90 && (data[2] ?? 0) > 0) {
        category = overrideCategory ?? 'note';
        summary = `Note On ${midiNoteToName(data[1] ?? 0)} vel ${data[2] ?? 0}`;
      } else if (typeNibble === 0x80 || (typeNibble === 0x90 && (data[2] ?? 0) === 0)) {
        category = overrideCategory ?? 'note';
        summary = `Note Off ${midiNoteToName(data[1] ?? 0)}`;
      } else if (typeNibble === 0xb0) {
        category = overrideCategory ?? 'cc';
        summary = `CC #${data[1] ?? 0} = ${data[2] ?? 0}`;
      } else if (typeNibble === 0xc0) {
        category = overrideCategory ?? 'program';
        summary = `Program #${data[1] ?? 0}`;
      } else if (typeNibble === 0xe0) {
        category = 'pitch';
        const val = (((data[2] ?? 64) << 7) | (data[1] ?? 0)) - 8192;
        summary = `Pitch Bend ${val >= 0 ? `+${val}` : val}`;
      } else {
        summary = `Message ${formatHex(data)}`;
      }
    }

    this.onLog({
      id: this.logSeq++,
      timestamp: formatTimestamp(),
      direction,
      portName,
      channel,
      category,
      summary,
      hex: formatHex(data),
    });
  }

  /**
   * When Windows exposes multi-port mirrors (e.g. MIDIIN2 / MIDIIN3 for STARRYKEY-37 PLAY Midi),
   * return the ID of the primary non-mirror port in the same hardware family so channel filters
   * and device settings on the primary port can never be bypassed by a stale mirror port.
   */
  private findPrimaryInputId(portName: string): string | null {
    if (!isSecondaryMirrorPort(portName)) return null;
    for (const [id, input] of this.hwInputs.entries()) {
      const candidateName = input.name || id;
      if (!isSecondaryMirrorPort(candidateName) && areSameHardwareFamily(candidateName, portName)) {
        return id;
      }
    }
    return null;
  }

  public handleIncomingMessage(
    inputId: string,
    portName: string,
    data: Uint8Array,
    timestampMs: number
  ) {
    if (data.length === 0) return;
    const status = data[0];
    const nibble = status & 0xf0;
    const isNoteOff = nibble === 0x80 || (nibble === 0x90 && (data[2] ?? 0) === 0);
    const isNote = nibble === 0x80 || nibble === 0x90;
    const isModOrControl = nibble === 0xb0 || nibble === 0xe0 || nibble === 0xa0 || nibble === 0xd0;

    // Deduplicate identical messages mirrored across multi-port Windows MIDI drivers
    // (e.g., "STARRYKEY-37 PLAY Midi" + "MIDIIN2 (STARRYKEY-37 PLAY Midi" firing 14-50ms apart)
    let isDuplicateMirror = false;
    if (status < 0xf0) {
      const familyKey = getHardwareDeviceFamily(portName);
      const ch = status & 0x0f;
      // Treat Note Off (0x80) and Note On vel=0 (0x90 v0) as the exact same logical release
      const dedupKey = isNoteOff
        ? `${familyKey.slice(0, 14)}|OFF|${ch}|${data[1] ?? 0}`
        : `${familyKey.slice(0, 14)}|${status}|${data[1] ?? 0}|${data[2] ?? 0}`;
      const prev = this.recentFamilyMsgs.get(dedupKey);
      if (
        prev &&
        prev.portName !== portName &&
        timestampMs - prev.ts >= 0 &&
        timestampMs - prev.ts < 60
      ) {
        this.dedupedMirrorCount += 1;
        this.lastPrimaryPort = prev.portName;
        this.lastMirrorPort = portName;
        isDuplicateMirror = true;
      } else {
        this.recentFamilyMsgs.set(dedupKey, { portName, ts: timestampMs });
      }
      if (this.recentFamilyMsgs.size > 160) {
        const cutoff = timestampMs - 500;
        this.recentFamilyMsgs.forEach((v, k) => {
          if (v.ts < cutoff) this.recentFamilyMsgs.delete(k);
        });
      }
      if (!isDuplicateMirror) {
        this.lastInputEventAt = Date.now();
        if (!isSecondaryMirrorPort(portName)) {
          this.lastPrimaryPort = portName;
        }
      }
    }

    // Never block Note Off from reaching onInputActivity so liveSynth can NEVER leave a voice stuck,
    // even if MIDIIN2 delivered the Note Off 1ms before the primary port.
    if ((!this.standby && !isDuplicateMirror) || isNoteOff) {
      this.onInputActivity?.(inputId, data, timestampMs, portName);
    }

    if (this.standby || isDuplicateMirror) {
      return;
    }

    const ctx = this.routingProvider?.();
    const primaryInputId = this.findPrimaryInputId(portName);
    const effectiveInputId = primaryInputId ?? inputId;
    const mirrorRawParams = primaryInputId ? ctx?.deviceParams[inputId] : undefined;
    const primaryRawParams = ctx?.deviceParams[effectiveInputId];
    const inParams: DeviceParameters = {
      ...DEFAULT_DEVICE_PARAMS,
      ...(mirrorRawParams ?? {}),
      ...(primaryRawParams ?? {}),
      filters: {
        ...DEFAULT_DEVICE_PARAMS.filters,
        ...(mirrorRawParams?.filters ?? {}),
        ...(primaryRawParams?.filters ?? {}),
      },
    };

    // Real-time system messages (clock / transport)
    if (status === 0xf8 || status === 0xfa || status === 0xfb || status === 0xfc) {
      if (!inParams.clockIsolate) {
        this.onExternalClock?.(effectiveInputId, portName, status, timestampMs);
      }
      this.emitLog('in', portName, data);
      return;
    }

    this.emitLog('in', portName, data);

    if (!ctx || !inParams.enabled) return;

    // Input channel filter
    if (status < 0xf0 && inParams.channelIn > 0) {
      const ch = (status & 0x0f) + 1;
      if (ch !== inParams.channelIn) return;
    }

    // Message type filter on input
    if (!this.passesFilter(status, inParams)) return;

    // Sound Mode note isolation: Native FM plays internal hardware engine only (clock stays synced)
    if (inParams.soundMode === 'nativeInternal' && isNote) {
      return;
    }

    // Key-zone boundary check for notes
    if (isNote) {
      const note = data[1] ?? 0;
      const low = inParams.zoneLowNote ?? 0;
      const high = inParams.zoneHighNote ?? 127;
      if (note < low || note > high) return;
    }

    let targets = this.resolveOutputTargets(effectiveInputId, portName, data, ctx, inParams);

    // Plugin mode strictly focuses outgoing traffic onto the selected plugin/DAW output port
    if (inParams.soundMode === 'plugin' && inParams.pluginTargetOutputId) {
      const pluginOut = this.getAllConnectedOutputs(ctx).find(
        (o) => o.id === inParams.pluginTargetOutputId
      );
      if (pluginOut) {
        targets = [
          {
            outputId: pluginOut.id,
            outputName: pluginOut.name,
            channelOverride: inParams.channelOut > 0 ? inParams.channelOut : null,
          },
        ];
      }
    }

    for (const target of targets) {
      const outParams: DeviceParameters = {
        ...DEFAULT_DEVICE_PARAMS,
        ...(ctx.deviceParams[target.outputId] ?? {}),
        filters: {
          ...DEFAULT_DEVICE_PARAMS.filters,
          ...(ctx.deviceParams[target.outputId]?.filters ?? {}),
        },
      };
      if (!outParams.enabled) continue;
      if (!this.passesFilter(status, outParams)) continue;

      // Loopback guard: avoid echoing MIDI right back to same-family duplex hardware outputs
      // (including Windows MIDIIN2/MIDIOUT2 multi-port mirrors)
      if (
        inParams.loopbackGuard &&
        this.isMatchingDuplexPair(portName, target.outputName)
      ) {
        this.blockedLoopbackCount += 1;
        continue;
      }

      const transformed = this.transformMessage(data, inParams, outParams, target.channelOverride);
      if (!transformed) continue;

      const delay = Math.max(
        0,
        Math.round((inParams.latencyOffsetMs || 0) + (outParams.latencyOffsetMs || 0))
      );
      this.dispatchRaw(target.outputId, target.outputName, transformed, delay);
    }

    // Optional Cross-Mod / Control target override (independent of note routes)
    if (isModOrControl && inParams.crossModTargetOutputId) {
      const crossOut = this.getAllConnectedOutputs(ctx).find(
        (o) => o.id === inParams.crossModTargetOutputId
      );
      if (crossOut && !targets.some((t) => t.outputId === crossOut.id)) {
        const outParams: DeviceParameters = {
          ...DEFAULT_DEVICE_PARAMS,
          ...(ctx.deviceParams[crossOut.id] ?? {}),
        };
        const transformed = this.transformMessage(data, inParams, outParams, null);
        if (transformed) {
          this.dispatchRaw(crossOut.id, crossOut.name, transformed, 0, 'cc');
        }
      }
    }
  }

  private isMatchingDuplexPair(inputName: string, outputName: string): boolean {
    return areSameHardwareFamily(inputName, outputName);
  }

  private getAllConnectedOutputs(ctx: RoutingContext): { id: string; name: string }[] {
    const allOutputs: { id: string; name: string }[] = [];
    this.hwOutputs.forEach((out) => allOutputs.push({ id: out.id, name: out.name || out.id }));
    ctx.virtualOutputs.forEach((v) => {
      if (v.state === 'connected') allOutputs.push({ id: v.id, name: v.name });
    });
    return allOutputs;
  }

  private passesFilter(status: number, params: DeviceParameters): boolean {
    if (status === 0xf0) return params.filters.sysex;
    if (status === 0xf8 || status === 0xfa || status === 0xfb || status === 0xfc) {
      return params.filters.clock;
    }
    const nibble = status & 0xf0;
    if (nibble === 0x80 || nibble === 0x90) return params.filters.notes;
    if (nibble === 0xb0) return params.filters.cc;
    if (nibble === 0xc0) return params.filters.programChange;
    if (nibble === 0xe0) return params.filters.pitchBend;
    if (nibble === 0xa0 || nibble === 0xd0) return params.filters.aftertouch;
    return true;
  }

  private resolveOutputTargets(
    inputId: string,
    _portName: string,
    data: Uint8Array,
    ctx: RoutingContext,
    inParams: DeviceParameters
  ): { outputId: string; outputName: string; channelOverride: number | null }[] {
    const allOutputs = this.getAllConnectedOutputs(ctx);
    if (allOutputs.length === 0) return [];

    const status = data[0];
    const nibble = status & 0xf0;
    const isNote = nibble === 0x80 || nibble === 0x90;
    const isControl = nibble === 0xb0 || nibble === 0xe0 || nibble === 0xa0 || nibble === 0xd0;

    // Base personal targets from global routing mode
    let baseTargets: { outputId: string; outputName: string; channelOverride: number | null }[] = [];
    if (ctx.routingMode === 'solo') {
      if (ctx.soloInputId && ctx.soloInputId !== inputId) {
        return [];
      }
      const chosen = allOutputs.find((o) => o.id === ctx.soloOutputId) ?? allOutputs[0];
      if (chosen) {
        baseTargets = [{ outputId: chosen.id, outputName: chosen.name, channelOverride: null }];
      }
    } else if (ctx.routingMode === 'merged') {
      baseTargets = allOutputs.map((o) => ({
        outputId: o.id,
        outputName: o.name,
        channelOverride: null,
      }));
    } else {
      baseTargets = ctx.routes
        .filter((r) => r.enabled && r.inputId === inputId)
        .map((r) => {
          const out = allOutputs.find((o) => o.id === r.outputId);
          return out
            ? { outputId: out.id, outputName: out.name, channelOverride: r.channelOverride }
            : null;
        })
        .filter(
          (x): x is { outputId: string; outputName: string; channelOverride: number | null } =>
            x !== null
        );
    }

    // Apply LinkGroup togetherness rules if this device belongs to one
    const group =
      inParams.linkGroupId !== 'none'
        ? ctx.linkGroups.find((g) => g.id === inParams.linkGroupId)
        : undefined;

    if (!group || group.mode === 'separate' || group.mode === 'clockFollow') {
      return baseTargets;
    }

    const memberIndex = Math.max(0, group.memberInputIds.indexOf(inputId));
    const sharedOuts =
      group.sharedOutputIds.length > 0
        ? allOutputs.filter((o) => group.sharedOutputIds.includes(o.id))
        : allOutputs;

    if (group.mode === 'layer') {
      const merged = new Map<string, { outputId: string; outputName: string; channelOverride: number | null }>();
      [...baseTargets, ...sharedOuts.map((o) => ({ outputId: o.id, outputName: o.name, channelOverride: null }))].forEach((t) => {
        merged.set(t.outputId, t);
      });
      return Array.from(merged.values());
    }

    if (group.mode === 'channelMerge') {
      const assignedChannel = Math.min(16, memberIndex + 1);
      return sharedOuts.map((o) => ({
        outputId: o.id,
        outputName: o.name,
        channelOverride: assignedChannel,
      }));
    }

    if (group.mode === 'split' && isNote) {
      const note = data[1] ?? 0;
      const goLower = note < group.splitNote;
      const normalizedShared = sharedOuts.map((o) => ({
        outputId: o.id,
        outputName: o.name,
        channelOverride: null as number | null,
      }));
      const primaryOut = normalizedShared[0] ?? baseTargets[0];
      const secondaryOut = normalizedShared[1] ?? normalizedShared[0] ?? baseTargets[0];
      const chosen = goLower ? primaryOut : secondaryOut;
      if (!chosen) return [];
      return [{ outputId: chosen.outputId, outputName: chosen.outputName, channelOverride: goLower ? 1 : 2 }];
    }

    if (group.mode === 'crossMod' && isControl) {
      const merged = new Map<string, { outputId: string; outputName: string; channelOverride: number | null }>();
      baseTargets.forEach((t) => merged.set(t.outputId, t));
      sharedOuts.forEach((o) => {
        if (!merged.has(o.id)) {
          merged.set(o.id, { outputId: o.id, outputName: o.name, channelOverride: null });
        }
      });
      return Array.from(merged.values());
    }

    return baseTargets;
  }

  private transformMessage(
    data: Uint8Array,
    inParams: DeviceParameters,
    outParams: DeviceParameters,
    routeChannelOverride: number | null
  ): number[] | null {
    const copy = Array.from(data);
    const status = copy[0];
    if (status >= 0xf0) return copy;

    const nibble = status & 0xf0;
    const origChannel = (status & 0x0f) + 1;
    const finalChannel =
      routeChannelOverride && routeChannelOverride >= 1
        ? routeChannelOverride
        : outParams.channelOut >= 1
          ? outParams.channelOut
          : inParams.channelOut >= 1
            ? inParams.channelOut
            : origChannel;
    copy[0] = nibble | ((finalChannel - 1) & 0x0f);

    if (nibble === 0x90 || nibble === 0x80) {
      const transpose =
        (inParams.transpose || 0) +
        (inParams.semitoneShift || 0) +
        (outParams.transpose || 0);
      copy[1] = clampByte((copy[1] ?? 0) + transpose);
      if (nibble === 0x90 && (copy[2] ?? 0) > 0) {
        const curved = applyVelocityCurve(copy[2] ?? 0, inParams.velocityCurve);
        const scale = (inParams.velocityScale || 1) * (outParams.velocityScale || 1);
        const offset = (inParams.velocityOffset || 0) + (outParams.velocityOffset || 0);
        copy[2] = Math.max(1, clampByte(curved * scale + offset));
      }
    }

    return copy;
  }

  public dispatchRaw(
    outputId: string,
    outputName: string,
    bytes: number[],
    delayMs = 0,
    logCategory?: MidiLogEvent['category'],
    logSummary?: string
  ) {
    if (this.standby) return;
    const send = () => {
      if (this.standby) return;
      const hw = this.hwOutputs.get(outputId);
      if (hw) {
        try {
          hw.send(bytes);
        } catch {
          // Hardware may have disconnected mid-flight
        }
      }
      if (bytes[0] !== 0xf8) {
        this.emitLog('out', outputName, bytes, logCategory, logSummary);
      }
    };

    if (delayMs > 0) {
      const timer = window.setTimeout(() => {
        this.activeTimeouts.delete(timer);
        send();
      }, delayMs);
      this.activeTimeouts.add(timer);
    } else {
      send();
    }
  }

  public broadcastClockByte(
    byte: number,
    targetVirtualOutputs: MidiPortDevice[],
    deviceParams: Record<string, DeviceParameters>
  ) {
    if (this.standby) return;
    const isTransport = byte === 0xfa || byte === 0xfb || byte === 0xfc;
    this.hwOutputs.forEach((out) => {
      const params = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[out.id] ?? {}) };
      if (!params.enabled || params.clockIsolate) return;
      if (byte === 0xf8 && !params.sendClock) return;
      if (isTransport && !params.sendTransport) return;
      try {
        out.send([byte]);
      } catch {
        // Ignore transient disconnect
      }
      if (isTransport) {
        this.emitLog('out', out.name || out.id, [byte]);
      }
    });

    if (isTransport) {
      for (const virt of targetVirtualOutputs) {
        if (virt.state !== 'connected') continue;
        const params = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[virt.id] ?? {}) };
        if (!params.enabled || params.clockIsolate || !params.sendTransport) continue;
        this.emitLog('out', virt.name, [byte]);
      }
    }
  }

  public sendNote(
    targetOutputId: string,
    channel: number,
    note: number,
    velocity: number,
    gateMs: number,
    allOutputs: MidiPortDevice[],
    routingMode: RoutingMode,
    soloOutputId: string | null,
    category: MidiLogEvent['category'] = 'note'
  ) {
    const targets = this.resolveTargetPorts(targetOutputId, allOutputs, routingMode, soloOutputId);
    const ch = Math.max(1, Math.min(16, Math.round(channel))) - 1;
    const n = clampByte(note);
    const v = Math.max(1, clampByte(velocity));

    for (const port of targets) {
      this.dispatchRaw(port.id, port.name, [0x90 | ch, n, v], 0, category);
      const timer = window.setTimeout(() => {
        this.activeTimeouts.delete(timer);
        this.dispatchRaw(port.id, port.name, [0x80 | ch, n, 0], 0, category);
      }, Math.max(15, gateMs));
      this.activeTimeouts.add(timer);
    }
  }

  public sendCC(
    targetOutputId: string,
    channel: number,
    ccNumber: number,
    value: number,
    allOutputs: MidiPortDevice[],
    routingMode: RoutingMode,
    soloOutputId: string | null,
    category: MidiLogEvent['category'] = 'cc'
  ) {
    const targets = this.resolveTargetPorts(targetOutputId, allOutputs, routingMode, soloOutputId);
    const ch = Math.max(1, Math.min(16, Math.round(channel))) - 1;
    for (const port of targets) {
      this.dispatchRaw(
        port.id,
        port.name,
        [0xb0 | ch, clampByte(ccNumber), clampByte(value)],
        0,
        category
      );
    }
  }

  public sendProgramChange(
    targetOutputId: string,
    channel: number,
    program: number,
    allOutputs: MidiPortDevice[],
    routingMode: RoutingMode,
    soloOutputId: string | null,
    category: MidiLogEvent['category'] = 'program'
  ) {
    const targets = this.resolveTargetPorts(targetOutputId, allOutputs, routingMode, soloOutputId);
    const ch = Math.max(1, Math.min(16, Math.round(channel))) - 1;
    for (const port of targets) {
      this.dispatchRaw(port.id, port.name, [0xc0 | ch, clampByte(program)], 0, category);
    }
  }

  public sendClockPulseReset(
    targetOutputId: string,
    allOutputs: MidiPortDevice[],
    routingMode: RoutingMode,
    soloOutputId: string | null
  ) {
    const targets = this.resolveTargetPorts(targetOutputId, allOutputs, routingMode, soloOutputId);
    for (const port of targets) {
      this.dispatchRaw(port.id, port.name, [0xf2, 0x00, 0x00], 0, 'trigger', 'Song Position Reset (0)');
      this.dispatchRaw(port.id, port.name, [0xf8], 0, 'trigger', 'Divided Clock Pulse');
    }
  }

  public switchDeviceSoundMode(
    inputDevice: MidiPortDevice,
    mode: SoundEngineMode,
    params: DeviceParameters,
    allOutputs: MidiPortDevice[]
  ) {
    const ch = params.channelIn > 0 ? Math.min(15, params.channelIn - 1) : 0;

    // 1. Clean transition: send All Notes Off (CC #123 = 0) to every connected output
    for (const out of allOutputs.filter((o) => o.state === 'connected')) {
      this.dispatchRaw(
        out.id,
        out.name,
        [0xb0 | ch, 123, 0],
        0,
        'transport',
        `Mode Switch (${mode}): All Notes Off`
      );
    }

    // 2. Find matching hardware output port (e.g., Donner Starkey USB IN ↔ OUT) to send Local Control CC #122
    const pairedOut = allOutputs.find(
      (o) => o.state === 'connected' && this.isMatchingDuplexPair(inputDevice.name, o.name)
    );

    if (params.sendLocalControlCc && pairedOut) {
      const localVal = mode === 'nativeInternal' ? 127 : 0;
      this.dispatchRaw(
        pairedOut.id,
        pairedOut.name,
        [0xb0 | ch, 122, localVal],
        0,
        'cc',
        `Local Control ${localVal === 127 ? 'ON' : 'OFF'} (CC #122 = ${localVal})`
      );
      if (mode === 'nativeInternal') {
        this.dispatchRaw(
          pairedOut.id,
          pairedOut.name,
          [0xc0 | ch, clampByte(params.nativeProgramNumber || 0)],
          0,
          'program',
          `Native FM Patch #${params.nativeProgramNumber || 0}`
        );
      }
    }
  }

  public applyPluginToDevice(
    inputDevice: MidiPortDevice,
    plugin: MidiPluginEntry,
    targetOutputId: string | null,
    allOutputs: MidiPortDevice[],
    fallbackChannelIn = 0
  ): { sentCount: number; targetName: string | null } {
    const chNum = plugin.channelOut > 0 ? plugin.channelOut : fallbackChannelIn > 0 ? fallbackChannelIn : 1;
    const ch = Math.max(0, Math.min(15, chNum - 1));
    const connected = allOutputs.filter((o) => o.state === 'connected');

    const pairedOut =
      connected.find(
        (o) => !isSecondaryMirrorPort(o.name) && this.isMatchingDuplexPair(inputDevice.name, o.name)
      ) ?? connected.find((o) => this.isMatchingDuplexPair(inputDevice.name, o.name));
    const explicitOut = targetOutputId ? connected.find((o) => o.id === targetOutputId) ?? null : null;
    // For software VST/AU plugins without a separate DAW output selected, send Local Control/CC init
    // only to the paired duplex keyboard — never bounce arbitrary notes back blindly.
    const chosenOut = explicitOut ?? pairedOut ?? connected[0] ?? null;

    let sentCount = 0;

    // 1. Clean transition: All Notes Off on paired/target output
    if (chosenOut) {
      this.dispatchRaw(
        chosenOut.id,
        chosenOut.name,
        [0xb0 | ch, 123, 0],
        0,
        'transport',
        `Plugin Load (${plugin.name}): All Notes Off`
      );
      sentCount += 1;
    }

    // 2. Local Control CC #122 to duplex hardware keyboard if enabled
    if (plugin.sendLocalControlCc && pairedOut) {
      const localVal = plugin.soundMode === 'nativeInternal' ? 127 : 0;
      this.dispatchRaw(
        pairedOut.id,
        pairedOut.name,
        [0xb0 | ch, 122, localVal],
        0,
        'cc',
        `Plugin "${plugin.name}" → Local Control ${localVal === 127 ? 'ON' : 'OFF'}`
      );
      sentCount += 1;
    }

    if (!chosenOut) {
      return { sentCount, targetName: null };
    }

    // 3. Bank Select MSB (CC #0) & LSB (CC #32)
    if (plugin.bankMsb !== null && Number.isFinite(plugin.bankMsb)) {
      this.dispatchRaw(
        chosenOut.id,
        chosenOut.name,
        [0xb0 | ch, 0, clampByte(plugin.bankMsb)],
        10,
        'cc',
        `${plugin.name} · Bank MSB ${plugin.bankMsb}`
      );
      sentCount += 1;
    }
    if (plugin.bankLsb !== null && Number.isFinite(plugin.bankLsb)) {
      this.dispatchRaw(
        chosenOut.id,
        chosenOut.name,
        [0xb0 | ch, 32, clampByte(plugin.bankLsb)],
        18,
        'cc',
        `${plugin.name} · Bank LSB ${plugin.bankLsb}`
      );
      sentCount += 1;
    }

    // 4. Program Change
    if (plugin.programNumber !== null && Number.isFinite(plugin.programNumber)) {
      this.dispatchRaw(
        chosenOut.id,
        chosenOut.name,
        [0xc0 | ch, clampByte(plugin.programNumber)],
        28,
        'program',
        `${plugin.name} · Program #${plugin.programNumber}`
      );
      sentCount += 1;
    }

    // 5. Mapped Init CC Parameters (staggered gently by 6 ms so hardware synths don't drop packets)
    plugin.ccParams.forEach((param, idx) => {
      this.dispatchRaw(
        chosenOut.id,
        chosenOut.name,
        [0xb0 | ch, clampByte(param.cc), clampByte(param.value)],
        38 + idx * 6,
        'cc',
        `${plugin.name} · ${param.name} (CC #${param.cc}=${param.value})`
      );
      sentCount += 1;
    });

    // 6. Optional SysEx patch bytes (only valid F0...F7 dumps)
    if (plugin.sysexHex) {
      const syx = bytesFromHex(plugin.sysexHex);
      if (syx.length >= 2 && syx[0] === 0xf0 && syx[syx.length - 1] === 0xf7) {
        this.dispatchRaw(
          chosenOut.id,
          chosenOut.name,
          syx,
          60,
          'sysex',
          `${plugin.name} · SysEx Init (${syx.length} bytes)`
        );
        sentCount += 1;
      }
    }

    return { sentCount, targetName: chosenOut.name };
  }

  public panicAllNotesOff(allOutputs: MidiPortDevice[]) {
    for (const timer of this.activeTimeouts) {
      window.clearTimeout(timer);
    }
    this.activeTimeouts.clear();

    const targets = allOutputs.filter((o) => o.state === 'connected');
    for (const port of targets) {
      const hw = this.hwOutputs.get(port.id);
      for (let ch = 0; ch < 16; ch++) {
        if (hw) {
          try {
            hw.send([0xb0 | ch, 123, 0]);
            hw.send([0xb0 | ch, 120, 0]);
          } catch {
            // Ignore
          }
        }
      }
      this.emitLog('out', port.name, [0xb0, 123, 0], 'transport', 'Panic: All Notes Off (Ch 1–16)');
    }
  }

  private resolveTargetPorts(
    targetOutputId: string,
    allOutputs: MidiPortDevice[],
    routingMode: RoutingMode,
    soloOutputId: string | null
  ): MidiPortDevice[] {
    const connected = allOutputs.filter((o) => o.state === 'connected');
    if (connected.length === 0) return [];
    if (targetOutputId === 'solo' || (targetOutputId === 'all' && routingMode === 'solo')) {
      const chosen = connected.find((o) => o.id === soloOutputId) ?? connected[0];
      return chosen ? [chosen] : [];
    }
    if (targetOutputId === 'all') {
      return connected;
    }
    const specific = connected.find((o) => o.id === targetOutputId);
    return specific ? [specific] : [];
  }
}

export const midiEngine = new MidiEngine();
