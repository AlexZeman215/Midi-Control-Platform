import {
  ClockConfig,
  DeviceParameters,
  HubStatusSnapshot,
  MidiPluginEntry,
  MidiPortDevice,
  RoutingMode,
  SoundEngineMode,
  TriggerLane,
} from '../types/midi';
import { getTicksForLane } from '../data/presets';
import { midiEngine } from './midiEngine';
import { internalMidiBus } from './internalMidiBus';

export interface ClockRuntimeState {
  config: ClockConfig;
  triggerLanes: TriggerLane[];
  allOutputs: MidiPortDevice[];
  deviceParams: Record<string, DeviceParameters>;
  routingMode: RoutingMode;
  soloOutputId: string | null;
  plugins?: MidiPluginEntry[];
  activePluginId?: string | null;
  activeSoundMode?: SoundEngineMode;
}

class MidiClockEngine {
  private audioCtx: AudioContext | null = null;
  private isPlaying = false;
  private totalTicks = 0;
  private schedulerTimer: number | null = null;
  private nextTickTimeSec = 0;
  private readonly lookaheadSec = 0.08;
  private readonly scheduleIntervalMs = 20;

  private extTickTimes: number[] = [];
  private extDetectedBpm: number | null = null;
  private extLastTickAtMs = 0;
  private extPortId: string | null = null;
  private extPortName: string | null = null;
  private tapTimes: number[] = [];

  private laneSteps: Record<string, number> = {};
  private lanePulseMs: Record<string, number> = {};

  private getState: (() => ClockRuntimeState) | null = null;
  private onStatus: ((snapshot: HubStatusSnapshot) => void) | null = null;

  public configure(handlers: {
    getState: () => ClockRuntimeState;
    onStatus: (snapshot: HubStatusSnapshot) => void;
  }) {
    this.getState = handlers.getState;
    this.onStatus = handlers.onStatus;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public start() {
    const state = this.getState?.();
    if (!state) return;
    if (this.isPlaying) return;

    this.ensureAudioContext();
    this.isPlaying = true;

    const nowSec = this.audioCtx ? this.audioCtx.currentTime : performance.now() / 1000;
    this.nextTickTimeSec = nowSec + 0.015;

    if (state.config.sendStartStop) {
      const byte = this.totalTicks === 0 ? 0xfa : 0xfb;
      midiEngine.broadcastClockByte(byte, state.allOutputs, state.deviceParams);
    }

    if (this.schedulerTimer === null) {
      this.schedulerTimer = window.setInterval(() => this.schedulerLoop(), this.scheduleIntervalMs);
    }

    this.emitStatus();
  }

  public stop(resetPosition = false) {
    const state = this.getState?.();
    this.isPlaying = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (resetPosition) {
      this.totalTicks = 0;
      this.laneSteps = {};
    }
    if (state?.config.sendStartStop) {
      midiEngine.broadcastClockByte(0xfc, state.allOutputs, state.deviceParams);
    }
    this.emitStatus();
  }

  public resetPhase() {
    this.totalTicks = 0;
    this.laneSteps = {};
    const state = this.getState?.();
    if (state) {
      midiEngine.sendClockPulseReset('all', state.allOutputs, state.routingMode, state.soloOutputId);
    }
    this.emitStatus();
  }

  public tapTempo(): number | null {
    const now = performance.now();
    if (this.tapTimes.length > 0 && now - this.tapTimes[this.tapTimes.length - 1] > 2200) {
      this.tapTimes = [];
    }
    this.tapTimes.push(now);
    if (this.tapTimes.length > 6) this.tapTimes.shift();
    if (this.tapTimes.length < 2) return null;

    let sum = 0;
    for (let i = 1; i < this.tapTimes.length; i++) {
      sum += this.tapTimes[i] - this.tapTimes[i - 1];
    }
    const avgMs = sum / (this.tapTimes.length - 1);
    const bpm = Math.max(40, Math.min(240, Math.round((60000 / avgMs) * 10) / 10));
    return bpm;
  }

  public handleExternalClockByte(
    inputId: string,
    portName: string,
    byte: number,
    timestampMs: number
  ) {
    const state = this.getState?.();
    if (!state) return;

    if (state.config.source === 'internal') return;
    if (
      state.config.source === 'external' &&
      state.config.externalInputId &&
      state.config.externalInputId !== inputId
    ) {
      return;
    }

    if (byte === 0xf8) {
      this.extPortId = inputId;
      this.extPortName = portName;
      if (this.extLastTickAtMs > 0) {
        const delta = timestampMs - this.extLastTickAtMs;
        if (delta > 3 && delta < 120) {
          this.extTickTimes.push(delta);
          if (this.extTickTimes.length > 24) this.extTickTimes.shift();
          const avgDelta =
            this.extTickTimes.reduce((a, b) => a + b, 0) / this.extTickTimes.length;
          const bpm = 60000 / (avgDelta * 24);
          if (bpm >= 30 && bpm <= 300) {
            this.extDetectedBpm = Math.round(bpm * 10) / 10;
          }
        }
      }
      this.extLastTickAtMs = timestampMs;

      if (this.isPlaying) {
        this.processTick(this.totalTicks, state, null);
        this.totalTicks += 1;
        if (this.totalTicks % 6 === 0) {
          this.emitStatus();
        }
      }
    } else if (byte === 0xfa) {
      this.totalTicks = 0;
      this.laneSteps = {};
      this.isPlaying = true;
      this.emitStatus();
    } else if (byte === 0xfb) {
      this.isPlaying = true;
      this.emitStatus();
    } else if (byte === 0xfc) {
      this.isPlaying = false;
      this.emitStatus();
    }
  }

  public fireLaneManual(lane: TriggerLane) {
    const state = this.getState?.();
    if (!state) return;
    this.ensureAudioContext();
    this.executeLaneTrigger(lane, state, true);
    this.lanePulseMs[lane.id] = performance.now();
    this.emitStatus();
  }

  private isExternalLocked(state: ClockRuntimeState): boolean {
    if (state.config.source === 'internal') return false;
    const age = performance.now() - this.extLastTickAtMs;
    return this.extLastTickAtMs > 0 && age < 1200;
  }

  private schedulerLoop() {
    const state = this.getState?.();
    if (!state || !this.isPlaying) return;

    const extLocked = this.isExternalLocked(state);
    if (extLocked) {
      // External clock drives ticks directly in handleExternalClockByte
      this.emitStatus();
      return;
    }

    if (state.config.source === 'external' && !state.config.autoResumeInternal) {
      this.emitStatus();
      return;
    }

    const nowSec = this.audioCtx ? this.audioCtx.currentTime : performance.now() / 1000;
    const secondsPerBeat = 60 / Math.max(40, Math.min(240, state.config.bpm));
    const baseTickSec = secondsPerBeat / 24;

    if (nowSec - this.nextTickTimeSec > 0.35) {
      this.nextTickTimeSec = nowSec;
    }

    let emitted = false;
    while (this.nextTickTimeSec < nowSec + this.lookaheadSec) {
      // Compute swing offset for odd 16th-note subdivisions (ticks 6..11, 18..23)
      const tickInBeat = this.totalTicks % 24;
      const swingRatio = Math.max(0, Math.min(0.25, (state.config.swingPercent - 50) / 100));
      let tickDur = baseTickSec;
      if (swingRatio > 0) {
        if (tickInBeat >= 0 && tickInBeat < 6) {
          tickDur = baseTickSec * (1 + swingRatio * 2);
        } else if (tickInBeat >= 6 && tickInBeat < 12) {
          tickDur = baseTickSec * (1 - swingRatio * 2);
        } else if (tickInBeat >= 12 && tickInBeat < 18) {
          tickDur = baseTickSec * (1 + swingRatio * 2);
        } else {
          tickDur = baseTickSec * (1 - swingRatio * 2);
        }
      }

      this.processTick(this.totalTicks, state, this.nextTickTimeSec);
      this.totalTicks += 1;
      this.nextTickTimeSec += tickDur;
      emitted = true;
    }

    if (emitted) {
      this.emitStatus();
    }
  }

  private processTick(tick: number, state: ClockRuntimeState, audioTimeSec: number | null) {
    // Broadcast real MIDI clock pulse 0xF8
    midiEngine.broadcastClockByte(0xf8, state.allOutputs, state.deviceParams);

    const ticksPerBar =
      state.config.timeSignatureNum * (state.config.timeSignatureDen === 8 ? 12 : 24);
    const ticksPerBeat = state.config.timeSignatureDen === 8 ? 12 : 24;

    // Optional metronome click
    if (state.config.metronomeEnabled && tick % ticksPerBeat === 0) {
      const isDownbeat = tick % ticksPerBar === 0;
      this.playPreviewTone(isDownbeat ? 1120 : 760, 0.045, state.config.metronomeVolume * 0.35, 'triangle', audioTimeSec);
    }

    // Check solo state across lanes
    const hasSolo = state.triggerLanes.some((l) => l.enabled && l.solo);

    for (const lane of state.triggerLanes) {
      if (!lane.enabled) continue;
      const ticksPerStep = getTicksForLane(lane);
      if (tick % ticksPerStep !== 0) continue;

      const stepCount = Math.max(1, Math.min(16, lane.stepCount));
      const rawStep = Math.floor(tick / ticksPerStep);
      const stepIdx = (rawStep + (lane.phaseOffsetSteps || 0)) % stepCount;
      this.laneSteps[lane.id] = stepIdx;

      const isAudible = hasSolo ? lane.solo : !lane.muted;
      if (!isAudible) continue;
      if (!lane.steps[stepIdx]) continue;

      if (lane.probability < 100 && Math.random() * 100 > lane.probability) {
        continue;
      }

      this.executeLaneTrigger(lane, state, false, audioTimeSec);
      this.lanePulseMs[lane.id] = performance.now();
    }
  }

  private executeLaneTrigger(
    lane: TriggerLane,
    state: ClockRuntimeState,
    manual: boolean,
    audioTimeSec: number | null = null
  ) {
    const target = lane.targetOutputId;
    const isSpecificPlugin = target.startsWith('plugin:');
    const sendInternal =
      target === 'internal' || target === 'internal+all' || isSpecificPlugin;
    const sendExternal =
      target !== 'internal' && !isSpecificPlugin;

    const targetPluginId = isSpecificPlugin
      ? target.slice('plugin:'.length)
      : state.activePluginId ?? null;
    const resolvedPlugin =
      (targetPluginId
        ? state.plugins?.find((p) => p.id === targetPluginId) ?? null
        : null) ?? null;
    const resolvedSoundMode: SoundEngineMode =
      resolvedPlugin?.soundMode ??
      (lane.previewPitchHz < 120 ? 'plugin' : state.activeSoundMode ?? 'plugin');
    const sourceLabel = lane.name || lane.id;
    const internalPortLabel = resolvedPlugin
      ? `Internal Bus → ${resolvedPlugin.name}`
      : 'Internal Bus → Plugin Host';
    const chByte = Math.max(0, Math.min(15, lane.channel - 1));

    if (sendInternal) {
      if (lane.actionType === 'note') {
        internalMidiBus.sendNoteToPlugin(
          lane.channel,
          lane.noteNumber,
          lane.velocity,
          lane.gateMs,
          resolvedSoundMode,
          resolvedPlugin,
          sourceLabel
        );
        midiEngine.emitLog(
          'out',
          internalPortLabel,
          [0x90 | chByte, lane.noteNumber & 0x7f, lane.velocity & 0x7f],
          'trigger'
        );
      } else if (lane.actionType === 'cc') {
        internalMidiBus.sendCCToPlugin(
          lane.channel,
          lane.ccNumber,
          lane.ccValue,
          resolvedPlugin,
          sourceLabel
        );
        midiEngine.emitLog(
          'out',
          internalPortLabel,
          [0xb0 | chByte, lane.ccNumber & 0x7f, lane.ccValue & 0x7f],
          'trigger'
        );
      } else if (lane.actionType === 'program') {
        internalMidiBus.sendProgramToPlugin(
          lane.channel,
          lane.programNumber,
          resolvedPlugin,
          sourceLabel
        );
        midiEngine.emitLog(
          'out',
          internalPortLabel,
          [0xc0 | chByte, lane.programNumber & 0x7f],
          'trigger'
        );
      }
    }

    if (sendExternal) {
      const extTarget = target === 'internal+all' ? 'all' : target;
      if (lane.actionType === 'note') {
        midiEngine.sendNote(
          extTarget,
          lane.channel,
          lane.noteNumber,
          lane.velocity,
          lane.gateMs,
          state.allOutputs,
          state.routingMode,
          state.soloOutputId,
          'trigger'
        );
      } else if (lane.actionType === 'cc') {
        midiEngine.sendCC(
          extTarget,
          lane.channel,
          lane.ccNumber,
          lane.ccValue,
          state.allOutputs,
          state.routingMode,
          state.soloOutputId,
          'trigger'
        );
      } else if (lane.actionType === 'program') {
        midiEngine.sendProgramChange(
          extTarget,
          lane.channel,
          lane.programNumber,
          state.allOutputs,
          state.routingMode,
          state.soloOutputId,
          'trigger'
        );
      } else if (lane.actionType === 'clockPulse') {
        midiEngine.sendClockPulseReset(
          extTarget,
          state.allOutputs,
          state.routingMode,
          state.soloOutputId
        );
      }
    }

    // Play tiny generic preview click only when NOT already routed to the full internal plugin synth
    if (!sendInternal && (state.config.triggerAudioPreview || manual)) {
      const vol = Math.max(0.05, state.config.metronomeVolume * 0.28 * (lane.velocity / 127));
      const wave: OscillatorType = lane.previewPitchHz < 120 ? 'sine' : lane.previewPitchHz > 900 ? 'square' : 'triangle';
      const dur = lane.previewPitchHz < 120 ? 0.11 : lane.previewPitchHz > 900 ? 0.025 : 0.055;
      this.playPreviewTone(lane.previewPitchHz, dur, vol, wave, audioTimeSec);
    }
  }

  private playPreviewTone(
    freqHz: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType,
    whenSec: number | null
  ) {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const start = whenSec !== null && whenSec > ctx.currentTime ? whenSec : ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqHz, start);
      if (freqHz < 120) {
        osc.frequency.exponentialRampToValueAtTime(38, start + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainPeak, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + durationSec + 0.01);
    } catch {
      // Audio context may be locked prior to user gesture
    }
  }

  public getStatusSnapshot(): HubStatusSnapshot {
    const state = this.getState?.();
    const num = state?.config.timeSignatureNum ?? 4;
    const den = state?.config.timeSignatureDen ?? 4;
    const ticksPerBeat = den === 8 ? 12 : 24;
    const ticksPerBar = num * ticksPerBeat;
    const ticks = Math.max(0, this.totalTicks);

    const bar = Math.floor(ticks / ticksPerBar) + 1;
    const beat = Math.floor((ticks % ticksPerBar) / ticksPerBeat) + 1;
    const step16 = Math.floor((ticks % 24) / 6) + 1;

    const extLocked = state ? this.isExternalLocked(state) : false;
    let clockLockState: HubStatusSnapshot['clockLockState'] = 'internal';
    if (!this.isPlaying && !extLocked) {
      clockLockState = state?.config.source === 'external' ? 'searching' : 'stopped';
    } else if (extLocked) {
      clockLockState = 'locked';
    } else if (state?.config.source === 'external') {
      clockLockState = 'searching';
    } else {
      clockLockState = 'internal';
    }

    return {
      isPlaying: this.isPlaying,
      bar,
      beat,
      step16,
      totalTicks: ticks,
      effectiveBpm: extLocked && this.extDetectedBpm ? this.extDetectedBpm : (state?.config.bpm ?? 120),
      clockLockState,
      detectedClockPortName: extLocked ? this.extPortName : null,
      laneSteps: { ...this.laneSteps },
      lanePulseMs: { ...this.lanePulseMs },
    };
  }

  private emitStatus() {
    this.onStatus?.(this.getStatusSnapshot());
  }

  public dispose() {
    this.stop(false);
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

export const midiClock = new MidiClockEngine();
