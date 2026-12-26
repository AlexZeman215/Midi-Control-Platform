import { MidiPluginEntry, SoundEngineMode } from '../types/midi';

export type InternalMidiEvent =
  | {
      type: 'noteOn';
      channel: number;
      note: number;
      velocity: number;
      soundMode: SoundEngineMode;
      plugin: MidiPluginEntry | null;
      source: string;
    }
  | {
      type: 'noteOff';
      channel: number;
      note: number;
      source: string;
    }
  | {
      type: 'cc';
      channel: number;
      cc: number;
      value: number;
      plugin: MidiPluginEntry | null;
      source: string;
    }
  | {
      type: 'program';
      channel: number;
      program: number;
      plugin: MidiPluginEntry | null;
      source: string;
    }
  | {
      type: 'allNotesOff';
      source: string;
    };

export type InternalMidiListener = (event: InternalMidiEvent) => void;

export interface HardwareNoteEvent {
  type: 'noteOn' | 'noteOff';
  note: number;
  velocity: number;
  deviceName: string;
}

export type HardwareNoteListener = (event: HardwareNoteEvent) => void;

/**
 * Zero-driver in-memory MIDI bus connecting the built-in step sequencer
 * directly to the internal plugin host synth engine via code.
 */
class InternalMidiBus {
  private listeners: Set<InternalMidiListener> = new Set();
  private hardwareListeners: Set<HardwareNoteListener> = new Set();
  private activeGateTimers: Set<number> = new Set();
  private totalEvents = 0;
  private lastTargetLabel: string | null = null;
  private lastEventAtMs = 0;

  public subscribe(listener: InternalMidiListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeHardwareNote(listener: HardwareNoteListener): () => void {
    this.hardwareListeners.add(listener);
    return () => {
      this.hardwareListeners.delete(listener);
    };
  }

  public emitHardwareNote(event: HardwareNoteEvent): void {
    if (this.hardwareListeners.size === 0) return;
    this.hardwareListeners.forEach((fn) => {
      try {
        fn(event);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  public getStats() {
    return {
      totalEvents: this.totalEvents,
      lastTargetLabel: this.lastTargetLabel,
      lastEventAtMs: this.lastEventAtMs,
      subscriberCount: this.listeners.size,
    };
  }

  public publish(event: InternalMidiEvent): void {
    this.totalEvents += 1;
    this.lastEventAtMs = Date.now();
    if ('plugin' in event && event.plugin) {
      this.lastTargetLabel = event.plugin.name;
    } else if (event.type !== 'allNotesOff') {
      this.lastTargetLabel = event.source;
    }
    this.listeners.forEach((fn) => {
      try {
        fn(event);
      } catch {
        // Isolate subscriber errors so clock timing stays steady
      }
    });
  }

  public sendNoteToPlugin(
    channel: number,
    note: number,
    velocity: number,
    gateMs: number,
    soundMode: SoundEngineMode,
    plugin: MidiPluginEntry | null,
    source: string
  ): void {
    const ch = Math.max(1, Math.min(16, Math.round(channel)));
    const n = Math.max(0, Math.min(127, Math.round(note)));
    const v = Math.max(1, Math.min(127, Math.round(velocity)));
    this.publish({ type: 'noteOn', channel: ch, note: n, velocity: v, soundMode, plugin, source });

    const timer = window.setTimeout(() => {
      this.activeGateTimers.delete(timer);
      this.publish({ type: 'noteOff', channel: ch, note: n, source });
    }, Math.max(18, gateMs));
    this.activeGateTimers.add(timer);
  }

  public sendCCToPlugin(
    channel: number,
    cc: number,
    value: number,
    plugin: MidiPluginEntry | null,
    source: string
  ): void {
    this.publish({
      type: 'cc',
      channel: Math.max(1, Math.min(16, Math.round(channel))),
      cc: Math.max(0, Math.min(127, Math.round(cc))),
      value: Math.max(0, Math.min(127, Math.round(value))),
      plugin,
      source,
    });
  }

  public sendProgramToPlugin(
    channel: number,
    program: number,
    plugin: MidiPluginEntry | null,
    source: string
  ): void {
    this.publish({
      type: 'program',
      channel: Math.max(1, Math.min(16, Math.round(channel))),
      program: Math.max(0, Math.min(127, Math.round(program))),
      plugin,
      source,
    });
  }

  public allNotesOff(source = 'panic'): void {
    this.activeGateTimers.forEach((t) => window.clearTimeout(t));
    this.activeGateTimers.clear();
    this.publish({ type: 'allNotesOff', source });
  }
}

export const internalMidiBus = new InternalMidiBus();
