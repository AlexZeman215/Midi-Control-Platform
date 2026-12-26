import {
  AdvanceSettings,
  BruteCcLane,
  BruteDirection,
  BruteDivision,
  BruteStep,
  DEFAULT_ADVANCE_SETTINGS,
  DEFAULT_MULTI_OUT_SETTINGS,
  DIVISION_MULTIPLIERS,
  MidiOutputTarget,
  MultiOutSettings,
  STEPS_PER_BRUTE_BANK,
  computeStereoPan,
  getOctaveOffsetForCycle,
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

export interface StreamTargetStatus {
  step: number;
  active: boolean;
}

export interface BruteSeqRuntimeState {
  steps: BruteStep[];
  length: number;
  bpm: number;
  division: BruteDivision;
  swing: number; // 0..75
  direction: BruteDirection;
  octaveOffset: number;
  bankOctaves: number[];
  masterGate: number; // 0.3..1.6
  channel: number; // 1..16
  targetId: string; // 'internal' | 'internal+all' | 'plugin:<id>' | 'all' | hwOutId
  advance?: AdvanceSettings;
  multiOut?: MultiOutSettings;
  ccLanes?: BruteCcLane[];
  allOutputs: MidiPortDevice[];
  routingMode: RoutingMode;
  soloOutputId: string | null;
  plugins: MidiPluginEntry[];
  activePluginId: string | null;
  activeSoundMode: SoundEngineMode;
}

export interface BruteSeqTickEvent {
  stepIdx: number;
  notePlayed: number | null;
  liveAutoOctave: number;
  livePan: number;
  activeTargetIds: string[];
  streamStatuses: Record<string, StreamTargetStatus>;
  ccLastSent?: Record<string, number>;
  loopCount: number;
  wrappedToStart: boolean;
}

interface StreamCursor {
  cursor: number;
  pendulumDir: 1 | -1;
}

/**
 * Integrated BruteSeq 128 engine with ratchets, Octave/Stereo Advance,
 * and Multi-Out Router supporting independent per-stream directions & zero-driver
 * routing directly to SignalHub's internal plugin host engine via internalMidiBus.
 */
class BruteSeqEngine {
  private timerId: number | null = null;
  private ratchetTimers: Set<number> = new Set();
  private ccRampTimers: Set<number> = new Set();
  private lastCcSent: Map<string, number> = new Map();
  private isPlaying = false;
  private stepCursor = 0;
  private totalStepsFired = 0;
  private loopCount = 0;
  private altRoundRobin = 0;
  private pendulumDir: 1 | -1 = 1;
  private streamCursors: Map<string, StreamCursor> = new Map();
  private lastTiedNote: number | null = null;
  private lastExternalTarget: string | null = null;
  private lastChannel = 1;
  private getState: (() => BruteSeqRuntimeState) | null = null;
  private onTick: ((event: BruteSeqTickEvent) => void) | null = null;
  private onPlayingChange: ((playing: boolean) => void) | null = null;
  private playingListeners: Set<(playing: boolean) => void> = new Set();

  public configure(handlers: {
    getState: () => BruteSeqRuntimeState;
    onTick: (event: BruteSeqTickEvent) => void;
    onPlayingChange: (playing: boolean) => void;
  }) {
    this.getState = handlers.getState;
    this.onTick = handlers.onTick;
    this.onPlayingChange = handlers.onPlayingChange;
  }

  public subscribePlaying(listener: (playing: boolean) => void): () => void {
    this.playingListeners.add(listener);
    listener(this.isPlaying);
    return () => {
      this.playingListeners.delete(listener);
    };
  }

  private notifyPlaying(playing: boolean): void {
    this.onPlayingChange?.(playing);
    this.playingListeners.forEach((fn) => {
      try {
        fn(playing);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public resetAdvanceCycle(): void {
    this.loopCount = 0;
    this.totalStepsFired = 0;
    this.stepCursor = 0;
    this.pendulumDir = 1;
    this.streamCursors.clear();
    this.lastCcSent.clear();
  }

  public start(): void {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.stepCursor = 0;
    this.totalStepsFired = 0;
    this.loopCount = 0;
    this.altRoundRobin = 0;
    this.pendulumDir = 1;
    this.streamCursors.clear();
    this.lastCcSent.clear();
    this.lastTiedNote = null;
    this.notifyPlaying(true);
    this.scheduleNext(0);
  }

  public stop(): void {
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.ratchetTimers.forEach((t) => window.clearTimeout(t));
    this.ratchetTimers.clear();
    this.ccRampTimers.forEach((t) => window.clearTimeout(t));
    this.ccRampTimers.clear();
    this.lastCcSent.clear();
    this.releaseTiedNote();
    this.isPlaying = false;
    internalMidiBus.allNotesOff('BruteSeq 128');
    this.onTick?.({
      stepIdx: -1,
      notePlayed: null,
      liveAutoOctave: 0,
      livePan: 0,
      activeTargetIds: [],
      streamStatuses: {},
      ccLastSent: {},
      loopCount: 0,
      wrappedToStart: false,
    });
    this.notifyPlaying(false);
  }

  public testTarget(state: BruteSeqRuntimeState, target: MidiOutputTarget): void {
    const note = Math.max(
      12,
      Math.min(108, 48 + state.octaveOffset * 12 + target.transpose)
    );
    const vel = Math.max(1, Math.min(127, Math.round(104 * (target.velocityScale / 100))));
    const routeId = target.outputId || state.targetId;
    if (target.ccOverrideEnabled) {
      this.sendCC(state, routeId, target.channel, target.ccNumber, target.ccValue, true);
    }
    this.sendNote(state, routeId, target.channel, note, vel, 220, false, false, target.name, true);
  }

  private releaseTiedNote(): void {
    if (this.lastTiedNote === null) return;
    const note = this.lastTiedNote;
    this.lastTiedNote = null;
    internalMidiBus.publish({
      type: 'noteOff',
      channel: this.lastChannel,
      note,
      source: 'BruteSeq 128',
    });
    const state = this.getState?.();
    if (state && this.lastExternalTarget) {
      midiEngine.sendNote(
        this.lastExternalTarget,
        this.lastChannel,
        note,
        0,
        15,
        state.allOutputs,
        state.routingMode,
        state.soloOutputId,
        'trigger'
      );
    }
  }

  private pickIndexForCursor(
    len: number,
    dir: BruteDirection,
    holder: StreamCursor
  ): { idx: number; wrapped: boolean } {
    if (len <= 1) return { idx: 0, wrapped: true };
    if (dir === 'reverse') {
      const idx = len - 1 - (holder.cursor % len);
      holder.cursor = (holder.cursor + 1) % len;
      return { idx, wrapped: holder.cursor === 0 };
    }
    if (dir === 'random') {
      const idx = Math.floor(Math.random() * len);
      holder.cursor = (holder.cursor + 1) % len;
      return { idx, wrapped: holder.cursor === 0 };
    }
    if (dir === 'pendulum') {
      const idx = Math.max(0, Math.min(len - 1, holder.cursor));
      holder.cursor += holder.pendulumDir;
      let wrapped = false;
      if (holder.cursor >= len - 1) {
        holder.cursor = len - 1;
        holder.pendulumDir = -1;
      } else if (holder.cursor <= 0) {
        holder.cursor = 0;
        holder.pendulumDir = 1;
        wrapped = true;
      }
      return { idx, wrapped };
    }
    const idx = holder.cursor % len;
    holder.cursor = (holder.cursor + 1) % len;
    return { idx, wrapped: idx === 0 && this.totalStepsFired > 0 };
  }

  private scheduleNext(delayMs: number): void {
    if (!this.isPlaying) return;
    this.timerId = window.setTimeout(() => this.tick(), Math.max(12, Math.round(delayMs)));
  }

  private tick(): void {
    if (!this.isPlaying) return;
    const state = this.getState?.();
    if (!state) {
      this.stop();
      return;
    }

    const len = Math.max(1, Math.min(state.steps.length, state.length));
    const mainHolder: StreamCursor = { cursor: this.stepCursor, pendulumDir: this.pendulumDir };
    const { idx, wrapped } = this.pickIndexForCursor(len, state.direction, mainHolder);
    this.stepCursor = mainHolder.cursor;
    this.pendulumDir = mainHolder.pendulumDir;

    if (wrapped) {
      this.loopCount += 1;
    }

    const adv = state.advance ?? DEFAULT_ADVANCE_SETTINGS;
    const cycleIndex =
      adv.octaveEvery === 'step'
        ? this.totalStepsFired
        : adv.octaveEvery === 'bar'
        ? Math.floor(this.totalStepsFired / 16)
        : this.loopCount;
    const liveAutoOctave = getOctaveOffsetForCycle(adv.octaveMode, cycleIndex);
    const livePan = computeStereoPan(
      adv.stereoMode,
      adv.stereoWidth,
      this.totalStepsFired,
      liveAutoOctave
    );

    const beatMs = 60_000 / Math.max(30, Math.min(300, state.bpm));
    const baseDurMs = beatMs * (DIVISION_MULTIPLIERS[state.division] ?? 0.25);
    const swingNorm = Math.max(0, Math.min(0.42, (state.swing / 100) * 0.45));
    const isEven = idx % 2 === 0;
    const stepDurMs = baseDurMs * (isEven ? 1 + swingNorm : 1 - swingNorm);

    const bankOcts = normalizeBruteBankOctaves(state.bankOctaves);
    const multiOut = state.multiOut ?? DEFAULT_MULTI_OUT_SETTINGS;

    let playedNote: number | null = null;
    const activeTargetIds: string[] = [];
    const streamStatuses: Record<string, StreamTargetStatus> = {};

    const panCcValue = Math.max(0, Math.min(127, Math.round(((livePan + 1) / 2) * 127)));

    if (!multiOut.enabled) {
      const step = state.steps[idx];
      if (step?.active && (step.probability >= 100 || Math.random() * 100 <= step.probability)) {
        const bankOct = bankOcts[Math.floor(idx / STEPS_PER_BRUTE_BANK)] ?? 0;
        const note = Math.max(
          12,
          Math.min(108, step.note + (state.octaveOffset + bankOct + liveAutoOctave) * 12)
        );
        const vel = Math.max(
          1,
          Math.min(127, step.accent ? Math.min(127, step.velocity + 20) : step.velocity)
        );
        const gateMs = Math.max(25, Math.round(stepDurMs * (step.gate / 100) * state.masterGate));

        if (adv.stereoMode !== 'off' && adv.sendMidiPanCC) {
          this.sendCC(state, state.targetId, state.channel, 10, panCcValue);
        }

        this.fireWithRatchets(
          state,
          state.targetId,
          state.channel,
          note,
          vel,
          gateMs,
          stepDurMs,
          Math.max(1, Math.min(4, step.ratchet ?? 1)),
          step.slide,
          step.tie,
          'BruteSeq 128'
        );
        playedNote = note;
      } else {
        this.releaseTiedNote();
      }
    } else {
      // Multi-Out Router Mode
      const activeTargets = multiOut.targets.filter((t) => t.enabled && !t.muted);
      const alternatePicked =
        multiOut.mode === 'alternate' && activeTargets.length > 0
          ? activeTargets[this.altRoundRobin % activeTargets.length]
          : null;
      let anyHitFired = false;

      for (const target of multiOut.targets) {
        const isTargetActive = target.enabled && !target.muted;
        const isCustomDir = target.direction && target.direction !== 'follow';
        let targetStepIdx = idx;

        if (isCustomDir) {
          const existing = this.streamCursors.get(target.id) ?? { cursor: 0, pendulumDir: 1 };
          const res = this.pickIndexForCursor(len, target.direction as BruteDirection, existing);
          this.streamCursors.set(target.id, existing);
          targetStepIdx = res.idx;
        }

        const step = state.steps[targetStepIdx];
        const stepActive =
          Boolean(step?.active) &&
          (step.probability >= 100 || Math.random() * 100 <= step.probability);

        let shouldFire = isTargetActive && stepActive;
        if (shouldFire && multiOut.mode === 'alternate' && alternatePicked?.id !== target.id) {
          shouldFire = false;
        }
        const targetBank = Math.floor(targetStepIdx / STEPS_PER_BRUTE_BANK);
        if (shouldFire && multiOut.mode === 'bankSplit' && !target.banks.includes(targetBank)) {
          shouldFire = false;
        }

        if (shouldFire && step) {
          const bankOct = bankOcts[targetBank] ?? 0;
          const baseNote = step.note + (state.octaveOffset + bankOct + liveAutoOctave) * 12;
          if (multiOut.mode === 'split' && (baseNote < target.noteMin || baseNote > target.noteMax)) {
            shouldFire = false;
          } else {
            const routedNote = Math.max(12, Math.min(108, baseNote + target.transpose));
            const rawVel = step.accent ? Math.min(127, step.velocity + 20) : step.velocity;
            const routedVel = Math.max(1, Math.min(127, Math.round(rawVel * (target.velocityScale / 100))));
            const gateMs = Math.max(25, Math.round(stepDurMs * (step.gate / 100) * state.masterGate));
            const routeId = target.outputId || state.targetId;

            if (adv.stereoMode !== 'off' && adv.sendMidiPanCC) {
              this.sendCC(state, routeId, target.channel, 10, panCcValue, true);
            }
            if (target.ccOverrideEnabled) {
              const ccVal = Math.max(
                0,
                Math.min(127, target.ccValue + (step.accent ? target.ccAccentBump : 0))
              );
              this.sendCC(state, routeId, target.channel, target.ccNumber, ccVal, true);
            }

            this.fireWithRatchets(
              state,
              routeId,
              target.channel,
              routedNote,
              routedVel,
              gateMs,
              stepDurMs,
              Math.max(1, Math.min(4, step.ratchet ?? 1)),
              step.slide,
              false,
              target.name,
              true
            );
            playedNote = playedNote ?? routedNote;
            activeTargetIds.push(target.id);
            anyHitFired = true;
          }
        }

        streamStatuses[target.id] = {
          step: targetStepIdx,
          active: shouldFire,
        };
      }

      if (anyHitFired && multiOut.mode === 'alternate') {
        this.altRoundRobin += 1;
      }
    }

    const ccLastSent = this.dispatchCcLanes(state, idx, len, stepDurMs, multiOut);

    this.totalStepsFired += 1;
    const t0 = performance.now();
    this.onTick?.({
      stepIdx: idx,
      notePlayed: playedNote,
      liveAutoOctave,
      livePan,
      activeTargetIds,
      streamStatuses,
      ccLastSent,
      loopCount: this.loopCount,
      wrappedToStart: wrapped,
    });
    this.scheduleNext(stepDurMs - Math.min(4, Math.max(0, performance.now() - t0)));
  }

  private dispatchCcLanes(
    state: BruteSeqRuntimeState,
    stepIdx: number,
    len: number,
    stepDurMs: number,
    multiOut: MultiOutSettings
  ): Record<string, number> {
    const reported: Record<string, number> = {};
    const lanes = state.ccLanes;
    if (!Array.isArray(lanes) || lanes.length === 0) return reported;

    const routes: Array<{ targetId: string; channel: number; isMultiOut: boolean }> =
      multiOut.enabled
        ? multiOut.targets
            .filter((t) => t.enabled && !t.muted)
            .map((t) => ({
              targetId: t.outputId || state.targetId,
              channel: t.channel,
              isMultiOut: true,
            }))
        : [{ targetId: state.targetId, channel: state.channel, isMultiOut: false }];

    if (routes.length === 0) return reported;

    for (const lane of lanes) {
      if (lane.muted) continue;
      const pt = lane.steps[stepIdx];
      if (!pt?.active) {
        const cached = this.lastCcSent.get(lane.id);
        if (cached !== undefined) reported[lane.id] = cached;
        continue;
      }

      const ccNum = Math.max(0, Math.min(127, Math.round(lane.cc)));
      const value = Math.max(0, Math.min(127, Math.round(pt.value)));
      const prev = this.lastCcSent.get(lane.id);

      if (prev !== value) {
        for (const rt of routes) {
          const ch = lane.channelOverride ?? rt.channel;
          this.sendCC(state, rt.targetId, ch, ccNum, value, rt.isMultiOut);
        }
        this.lastCcSent.set(lane.id, value);
      }
      reported[lane.id] = value;

      if (lane.smooth && stepDurMs >= 48) {
        let nextVal: number | null = null;
        for (let offset = 1; offset < len; offset++) {
          const candidate = lane.steps[(stepIdx + offset) % len];
          if (candidate?.active) {
            nextVal = Math.max(0, Math.min(127, Math.round(candidate.value)));
            break;
          }
        }
        if (nextVal !== null && Math.abs(nextVal - value) >= 2) {
          const subSteps = 4;
          let lastScheduled = value;
          for (let s = 1; s < subSteps; s++) {
            const frac = s / subSteps;
            const interp = Math.max(0, Math.min(127, Math.round(value + (nextVal - value) * frac)));
            if (interp === lastScheduled) continue;
            lastScheduled = interp;
            const delay = Math.round(stepDurMs * frac);
            const timer = window.setTimeout(() => {
              this.ccRampTimers.delete(timer);
              if (!this.isPlaying) return;
              const liveState = this.getState?.();
              if (!liveState) return;
              const liveLane = liveState.ccLanes?.find((l) => l.id === lane.id);
              if (!liveLane || liveLane.muted) return;
              for (const rt of routes) {
                const ch = liveLane.channelOverride ?? rt.channel;
                this.sendCC(liveState, rt.targetId, ch, ccNum, interp, rt.isMultiOut);
              }
              this.lastCcSent.set(lane.id, interp);
            }, delay);
            this.ccRampTimers.add(timer);
          }
        }
      }
    }

    return reported;
  }

  private fireWithRatchets(
    state: BruteSeqRuntimeState,
    targetId: string,
    channel: number,
    note: number,
    velocity: number,
    gateMs: number,
    stepDurMs: number,
    ratchetCount: number,
    slide: boolean,
    tie: boolean,
    sourceLabel: string,
    isMultiOut = false
  ): void {
    if (ratchetCount <= 1) {
      this.sendNote(state, targetId, channel, note, velocity, gateMs, slide, tie, sourceLabel, isMultiOut);
      return;
    }
    const subInterval = Math.max(25, stepDurMs / ratchetCount);
    const subGate = Math.max(20, Math.round(subInterval * 0.65));
    for (let r = 0; r < ratchetCount; r++) {
      if (r === 0) {
        this.sendNote(state, targetId, channel, note, velocity, subGate, slide, false, sourceLabel, isMultiOut);
      } else {
        const timer = window.setTimeout(() => {
          this.ratchetTimers.delete(timer);
          if (!this.isPlaying) return;
          this.sendNote(
            state,
            targetId,
            channel,
            note,
            Math.max(20, Math.round(velocity * 0.88)),
            subGate,
            false,
            false,
            sourceLabel,
            isMultiOut
          );
        }, Math.round(r * subInterval));
        this.ratchetTimers.add(timer);
      }
    }
  }

  private resolveTarget(state: BruteSeqRuntimeState, targetId: string) {
    const isSpecificPlugin = targetId.startsWith('plugin:');
    const sendInternal =
      targetId === 'internal' || targetId === 'internal+all' || isSpecificPlugin;
    const sendExternal = targetId !== 'internal' && !isSpecificPlugin;
    const extTarget = targetId === 'internal+all' ? 'all' : targetId;
    const pluginId = isSpecificPlugin ? targetId.slice('plugin:'.length) : state.activePluginId;
    const plugin = pluginId ? state.plugins.find((p) => p.id === pluginId) ?? null : null;
    const soundMode: SoundEngineMode = plugin?.soundMode ?? state.activeSoundMode ?? 'plugin';
    return { sendInternal, sendExternal, extTarget, plugin, soundMode };
  }

  private sendCC(
    state: BruteSeqRuntimeState,
    targetId: string,
    channel: number,
    cc: number,
    value: number,
    isMultiOut = false
  ): void {
    const ch = Math.max(1, Math.min(16, channel));
    const { sendInternal, sendExternal, extTarget, plugin } = this.resolveTarget(state, targetId);
    if (sendInternal) {
      internalMidiBus.sendCCToPlugin(ch, cc, value, plugin, 'BruteSeq 128');
    }
    if (sendExternal) {
      midiEngine.sendCC(
        extTarget,
        ch,
        cc,
        value,
        state.allOutputs,
        isMultiOut ? 'individual' : state.routingMode,
        state.soloOutputId,
        'trigger'
      );
    }
  }

  private sendNote(
    state: BruteSeqRuntimeState,
    targetId: string,
    channel: number,
    note: number,
    velocity: number,
    gateMs: number,
    slide: boolean,
    tie: boolean,
    sourceLabel: string,
    isMultiOut = false
  ): void {
    const ch = Math.max(1, Math.min(16, channel));
    const { sendInternal, sendExternal, extTarget, plugin, soundMode } = this.resolveTarget(
      state,
      targetId
    );

    if (!isMultiOut) {
      this.lastChannel = ch;
      this.lastExternalTarget = sendExternal ? extTarget : null;

      if (tie && this.lastTiedNote === note) {
        return;
      }
      this.releaseTiedNote();
    }

    const chByte = ch - 1;
    const portLabel = plugin ? `${sourceLabel} → ${plugin.name}` : `${sourceLabel} → Plugin Host`;

    if (sendInternal) {
      internalMidiBus.sendCCToPlugin(ch, 65, slide ? 127 : 0, plugin, 'BruteSeq 128');
      if (tie && !isMultiOut) {
        this.lastTiedNote = note;
        internalMidiBus.publish({
          type: 'noteOn',
          channel: ch,
          note,
          velocity,
          soundMode,
          plugin,
          source: 'BruteSeq 128',
        });
      } else {
        internalMidiBus.sendNoteToPlugin(
          ch,
          note,
          velocity,
          gateMs,
          soundMode,
          plugin,
          'BruteSeq 128'
        );
      }
      midiEngine.emitLog(
        'out',
        portLabel,
        [0x90 | chByte, note & 0x7f, velocity & 0x7f],
        'trigger'
      );
    }

    if (sendExternal) {
      const effectiveMode = isMultiOut ? 'individual' : state.routingMode;
      if (slide) {
        midiEngine.sendCC(
          extTarget,
          ch,
          65,
          127,
          state.allOutputs,
          effectiveMode,
          state.soloOutputId,
          'trigger'
        );
      }
      midiEngine.sendNote(
        extTarget,
        ch,
        note,
        velocity,
        gateMs,
        state.allOutputs,
        effectiveMode,
        state.soloOutputId,
        'trigger'
      );
    }
  }
}

export const bruteSeqEngine = new BruteSeqEngine();
