import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Circle,
  Cable,
  Undo2,
  Redo2,
  Shuffle,
  Copy,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ShieldAlert,
  Trash2,
  Sparkles,
  ClipboardPaste,
  ArrowRightLeft,
  HelpCircle,
  X,
} from 'lucide-react';
import {
  AdvanceSettings,
  DEFAULT_BANK_OCTAVES,
  MAX_STEPS,
  MidiOutputTarget,
  MidiSettings,
  MultiOutSettings,
  NOTE_NAMES,
  PlaybackDirection,
  RigBundle,
  SCALE_LABELS,
  STEPS_PER_BANK,
  ScaleId,
  SequencePreset,
  SongArrangement,
  SongClip,
  BoxClipboard,
  StepData,
  StepDivision,
  SynthParams,
  createEmptyStep,
  normalizeBankOctaves,
} from './types/sequencer';
import { createDemoSong, FACTORY_PRESETS } from './data/presets';
import {
  ALL_MIDI_INPUTS_ID,
  midiManager,
  MidiIncomingMessage,
  MidiLogEntry,
  MidiPortInfo,
} from './lib/midi';
import { previewSynth } from './lib/audioSynth';
import { SequencerEngine } from './lib/sequencerEngine';
import { generateMusicalPattern, midiNoteToName, quantizeNoteToScale } from './lib/music';
import {
  exportSequenceToCsvBlob,
  exportSequenceToMidiBlob,
  exportSongToMidiBlob,
  buildPlayableClipPreset,
  resolveExportLoopCount,
  triggerFileDownload,
} from './lib/midiFileExport';
import { Overview128Strip } from './components/Overview128Strip';
import { StepGridView } from './components/StepGridView';
import { PianoRollView } from './components/PianoRollView';
import { StepInspector } from './components/StepInspector';
import { MidiConnectionDrawer } from './components/MidiConnectionDrawer';
import { SynthPreviewBar } from './components/SynthPreviewBar';
import { DrawerExportConfig, PresetDrawer } from './components/PresetDrawer';
import { LiveKeyboardBar } from './components/LiveKeyboardBar';
import { LastMidiEventInfo, RecordingStrip } from './components/RecordingStrip';
import { OctaveStereoBar } from './components/OctaveStereoBar';
import { SequenceSessionBar } from './components/SequenceSessionBar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  AudioRecorderPanel,
  RecorderLoopSetting,
  RecorderPhase,
} from './components/AudioRecorderPanel';
import {
  AudioInputDevice,
  RecordedTake,
  loopAudioRecorder,
} from './lib/audioRecorder';
import { SongmakerView } from './components/SongmakerView';
import { SongEngine, SongPlayhead } from './lib/songEngine';
import { QuickStartModal } from './components/QuickStartModal';
import { MultiOutRouterBar } from './components/MultiOutRouterBar';
import { StreamTargetStatus, normalizeMultiOut } from './lib/multiOut';

const STORAGE_PRESETS_KEY = 'bruteseq128_user_presets_v1';
const STORAGE_CURRENT_KEY = 'bruteseq128_current_state_v1';
const STORAGE_SONGS_KEY = 'bruteseq128_songs_v1';
const STORAGE_BOX_CLIPBOARD_KEY = 'bruteseq128_box_clipboard_v1';
const STORAGE_ONBOARDED_KEY = 'bruteseq128_onboarded_v1';

function loadSavedSongs(): SongArrangement[] {
  try {
    const raw = localStorage.getItem(STORAGE_SONGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Fall back to demo song
  }
  return [createDemoSong()];
}

function loadHasOnboarded(): boolean {
  try {
    return localStorage.getItem(STORAGE_ONBOARDED_KEY) === '1';
  } catch {
    return false;
  }
}

function loadBoxClipboard(): BoxClipboard | null {
  try {
    const raw = localStorage.getItem(STORAGE_BOX_CLIPBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BoxClipboard;
    if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length !== STEPS_PER_BANK) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function createEmptySong(bpm = 120): SongArrangement {
  return {
    id: `song-${Date.now()}`,
    name: 'Untitled Song',
    bpm,
    useClipBpm: false,
    loopSong: true,
    clips: [],
    updatedAt: Date.now(),
  };
}

function getSequenceSignature(data: {
  name: string;
  bpm: number;
  length: number;
  division: StepDivision;
  swing: number;
  direction: PlaybackDirection;
  rootNote: number;
  scale: ScaleId;
  octaveOffset: number;
  bankOctaves?: number[];
  multiOut?: MultiOutSettings;
  steps: StepData[];
}): string {
  return JSON.stringify({
    name: data.name.trim(),
    bpm: data.bpm,
    length: data.length,
    division: data.division,
    swing: data.swing,
    direction: data.direction,
    rootNote: data.rootNote,
    scale: data.scale,
    octaveOffset: data.octaveOffset,
    bankOctaves: normalizeBankOctaves(data.bankOctaves),
    multiOut: normalizeMultiOut(data.multiOut),
    steps: data.steps,
  });
}

function cloneSteps(steps: StepData[]): StepData[] {
  return steps.map((s) => ({ ...s }));
}

function loadUserPresets(): SequencePreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadInitialPreset(): SequencePreset {
  try {
    const raw = localStorage.getItem(STORAGE_CURRENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SequencePreset;
      if (parsed && Array.isArray(parsed.steps) && parsed.steps.length === MAX_STEPS) {
        return parsed;
      }
    }
  } catch {
    // Fall back to factory preset
  }
  const starter = FACTORY_PRESETS[0];
  return { ...starter, steps: cloneSteps(starter.steps) };
}

export default function App() {
  const initial = useMemo(() => loadInitialPreset(), []);

  // Core sequence state
  const [sequenceName, setSequenceName] = useState(initial.name);
  const [steps, setSteps] = useState<StepData[]>(() => cloneSteps(initial.steps));
  const [length, setLength] = useState<number>(initial.length);
  const [bpm, setBpm] = useState<number>(initial.bpm);
  const [division, setDivision] = useState<StepDivision>(initial.division);
  const [swing, setSwing] = useState<number>(initial.swing);
  const [direction, setDirection] = useState<PlaybackDirection>(initial.direction);
  const [rootNote, setRootNote] = useState<number>(initial.rootNote);
  const [scale, setScale] = useState<ScaleId>(initial.scale);
  const [octaveOffset, setOctaveOffset] = useState<number>(initial.octaveOffset);
  const [bankOctaves, setBankOctaves] = useState<number[]>(() =>
    normalizeBankOctaves(initial.bankOctaves)
  );
  const [multiOut, setMultiOut] = useState<MultiOutSettings>(() =>
    normalizeMultiOut(initial.multiOut, 1)
  );
  const [activeTargetIds, setActiveTargetIds] = useState<string[]>([]);
  const [streamStatuses, setStreamStatuses] = useState<Record<string, StreamTargetStatus>>({});
  const [masterGate, setMasterGate] = useState<number>(1.0);

  // History
  const [historyPast, setHistoryPast] = useState<StepData[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<StepData[][]>([]);

  // Transport & UI state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadStep, setPlayheadStep] = useState(-1);
  const [activeBank, setActiveBank] = useState(0);
  const [selectedStep, setSelectedStep] = useState(0);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'piano' | 'song'>('grid');
  const [showSynthBar, setShowSynthBar] = useState(false);
  const [showMidiDrawer, setShowMidiDrawer] = useState(false);
  const [showPresetDrawer, setShowPresetDrawer] = useState(false);
  const [showQuickStart, setShowQuickStart] = useState(false);
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(() => !loadHasOnboarded());
  const [clipboardStep, setClipboardStep] = useState<StepData | null>(null);
  const [boxClipboard, setBoxClipboard] = useState<BoxClipboard | null>(() => loadBoxClipboard());
  const [showSendBoxPanel, setShowSendBoxPanel] = useState(false);
  const [sendTargetProjectId, setSendTargetProjectId] = useState('');
  const [sendTargetBank, setSendTargetBank] = useState(0);

  // Songmaker state
  const [savedSongs, setSavedSongs] = useState<SongArrangement[]>(() => loadSavedSongs());
  const [activeSong, setActiveSong] = useState<SongArrangement>(() => {
    const existing = loadSavedSongs();
    return existing[0] ?? createEmptySong(initial.bpm);
  });
  const [isSongPlaying, setIsSongPlaying] = useState(false);
  const [songPlayhead, setSongPlayhead] = useState<SongPlayhead | null>(null);
  const songEngineRef = useRef<SongEngine | null>(null);

  const [genStyle, setGenStyle] = useState<'bassline' | 'acid' | 'arpeggio' | 'sparse'>('bassline');
  const [toast, setToast] = useState<string | null>(null);
  const [liveMidiNote, setLiveMidiNote] = useState<number | null>(null);
  const [keyboardBaseOctave, setKeyboardBaseOctave] = useState<number>(1); // C2–E4 range
  const [autoAdvance, setAutoAdvance] = useState<boolean>(false);

  // Saved presets
  const [userPresets, setUserPresets] = useState<SequencePreset[]>(() => loadUserPresets());
  const [lastSavedSignature, setLastSavedSignature] = useState<string>(() =>
    getSequenceSignature(initial)
  );

  // Synth preview state
  const [synthParams, setSynthParams] = useState<SynthParams>({
    enabled: true,
    waveform: 'sawtooth',
    subMix: 0.35,
    cutoff: 1450,
    resonance: 5.5,
    envMod: 0.65,
    decay: 0.24,
    drive: 0.22,
    volume: 0.38,
  });

  // Web MIDI state
  const [midiSupported] = useState(() => midiManager.isSupported());
  const [midiEnabled, setMidiEnabled] = useState(false);
  const [midiError, setMidiError] = useState<string | null>(null);
  const [midiOutputs, setMidiOutputs] = useState<MidiPortInfo[]>([]);
  const [midiInputs, setMidiInputs] = useState<MidiPortInfo[]>([]);
  const [midiLog, setMidiLog] = useState<MidiLogEntry[]>([]);
  const [activityIn, setActivityIn] = useState(false);
  const [activityOut, setActivityOut] = useState(false);
  const [lastMidiIn, setLastMidiIn] = useState<LastMidiEventInfo | null>(null);
  const [externalBpm, setExternalBpm] = useState<number | null>(null);
  const [midiSettings, setMidiSettings] = useState<MidiSettings>({
    outputId: '',
    inputId: ALL_MIDI_INPUTS_ID,
    channel: 1,
    sendClock: true,
    sendTransport: true,
    clockSource: 'internal',
    recordFromInput: false,
    recordMode: 'overdub',
    metronomeEnabled: false,
    thruEnabled: false,
    modCcNumber: 74,
    slideCcNumber: 65,
  });

  // Octave & Stereo Advance state
  const [advanceSettings, setAdvanceSettings] = useState<AdvanceSettings>({
    octaveMode: 'off',
    octaveEvery: 'loop',
    stereoMode: 'off',
    stereoWidth: 75,
    sendMidiPanCC: false,
  });
  const [liveAutoOctave, setLiveAutoOctave] = useState(0);
  const [livePan, setLivePan] = useState(0);
  const [exportConfig, setExportConfig] = useState<DrawerExportConfig>({
    loops: 'auto',
    bakeOctaveAdvance: true,
    includePanCC: true,
    includeSlideCC: true,
  });

  // Loop-synced analog audio recorder state (collapsed on first load for clean layout)
  const [showAudioRecorder, setShowAudioRecorder] = useState(false);
  const [audioConnected, setAudioConnected] = useState(false);
  const [audioConnecting, setAudioConnecting] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioDevices, setAudioDevices] = useState<AudioInputDevice[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [audioChannels, setAudioChannels] = useState<1 | 2>(2);
  const [audioSampleRate, setAudioSampleRate] = useState(48000);
  const [audioMonitor, setAudioMonitor] = useState(false);
  const [recPhase, setRecPhase] = useState<RecorderPhase>('idle');
  const [recLoopSetting, setRecLoopSetting] = useState<RecorderLoopSetting>('auto');
  const [recTailMs, setRecTailMs] = useState<number>(500);
  const [recAutoStop, setRecAutoStop] = useState(true);
  const [recProgressPct, setRecProgressPct] = useState(0);
  const [recCurrentLoop, setRecCurrentLoop] = useState(1);
  const [recStepInLoop, setRecStepInLoop] = useState(1);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recordedTakes, setRecordedTakes] = useState<RecordedTake[]>([]);

  // Refs for callbacks
  const tapTimesRef = useRef<number[]>([]);
  const engineRef = useRef<SequencerEngine | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const midiInTimeoutRef = useRef<number | null>(null);
  const midiOutTimeoutRef = useRef<number | null>(null);
  const recordStepRef = useRef(0);
  const savePresetRef = useRef<(name: string) => void>(() => {});
  const recMetaRef = useRef<{
    phase: RecorderPhase;
    startStepCount: number;
    targetSteps: number | null;
    targetLoops: number | null;
    startedAtMs: number;
    tailTimerId: number | null;
    stopTransportTimerId: number | null;
    finishingAuto: boolean;
    takeCounter: number;
    loopSetting: RecorderLoopSetting;
    tailMs: number;
    autoStop: boolean;
    sequenceName: string;
    bpm: number;
    length: number;
    autoLoopCount: number;
  }>({
    phase: 'idle',
    startStepCount: 0,
    targetSteps: null,
    targetLoops: 1,
    startedAtMs: 0,
    tailTimerId: null,
    stopTransportTimerId: null,
    finishingAuto: false,
    takeCounter: 1,
    loopSetting: 'auto',
    tailMs: 500,
    autoStop: true,
    sequenceName: initial.name,
    bpm: initial.bpm,
    length: initial.length,
    autoLoopCount: 1,
  });
  const finalizeTakeRef = useRef<() => void>(() => {});
  const heldRecordNotesRef = useRef<
    Map<
      number,
      {
        quantizedNote: number;
        velocity: number;
        startStep: number;
        lastStep: number;
        lastStepStartPerfMs: number;
      }
    >
  >(new Map());
  const stateRef = useRef({
    steps,
    length,
    midiSettings,
    rootNote,
    scale,
    octaveOffset,
    followPlayhead,
    isPlaying,
  });

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    recordStepRef.current = selectedStep;
  }, [selectedStep]);

  useEffect(() => {
    stateRef.current = {
      steps,
      length,
      midiSettings,
      rootNote,
      scale,
      octaveOffset,
      followPlayhead,
      isPlaying,
    };
  }, [steps, length, midiSettings, rootNote, scale, octaveOffset, followPlayhead, isPlaying]);

  // Persist current session to localStorage
  useEffect(() => {
    const payload: SequencePreset = {
      id: 'session',
      name: sequenceName,
      bpm,
      length,
      division,
      swing,
      direction,
      rootNote,
      scale,
      octaveOffset,
      bankOctaves,
      multiOut,
      steps,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem(STORAGE_CURRENT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [sequenceName, bpm, length, division, swing, direction, rootNote, scale, octaveOffset, bankOctaves, multiOut, steps]);

  // Persist user presets
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(userPresets));
    } catch {
      // Ignore quota errors
    }
  }, [userPresets]);

  // Keep synth params synced
  useEffect(() => {
    previewSynth.updateParams(synthParams);
  }, [synthParams]);

  // Push history helper
  const commitSteps = useCallback((updater: (prev: StepData[]) => StepData[]) => {
    setSteps((prev) => {
      const next = updater(prev);
      setHistoryPast((past) => [...past.slice(-24), cloneSteps(prev)]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setSteps((curr) => {
        setHistoryFuture((future) => [cloneSteps(curr), ...future.slice(0, 24)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setSteps((curr) => {
        setHistoryPast((past) => [...past.slice(-24), cloneSteps(curr)]);
        return next;
      });
      return future.slice(1);
    });
  }, []);

  // Initialize SequencerEngine once
  useEffect(() => {
    const engine = new SequencerEngine({
      steps,
      length,
      bpm,
      division,
      swing,
      direction,
      octaveOffset,
      bankOctaves,
      masterGate,
      midiSettings,
      advance: advanceSettings,
      multiOut,
    });
    engine.onStepVisual = (idx) => {
      setPlayheadStep(idx);
      if (idx >= 0 && stateRef.current.followPlayhead) {
        const bank = Math.floor(idx / STEPS_PER_BANK);
        setActiveBank(bank);
      }
    };
    engine.onAdvanceStateChange = (autoOct, pan) => {
      setLiveAutoOctave(autoOct);
      setLivePan(pan);
    };
    engine.onTargetsTriggered = (ids) => {
      setActiveTargetIds(ids);
    };
    engine.onStreamStatus = (statuses) => {
      setStreamStatuses(statuses);
    };
    engine.onPlayingChange = (playing) => {
      setIsPlaying(playing);
      if (!playing) {
        setStreamStatuses({});
        heldRecordNotesRef.current.clear();
        const rm = recMetaRef.current;
        if (rm.phase === 'armed') {
          rm.phase = 'idle';
          setRecPhase('idle');
        } else if (rm.phase === 'recording' && !rm.finishingAuto) {
          finalizeTakeRef.current();
        }
      }
    };
    engine.onCycleStep = (stepCount, _stepIdx, seqLen, _perfMs, stepDurMs) => {
      const rm = recMetaRef.current;
      if (rm.phase === 'armed') {
        if (stepCount % Math.max(1, seqLen) === 0) {
          const started = loopAudioRecorder.startCapture();
          if (!started) {
            rm.phase = 'idle';
            setRecPhase('idle');
            return;
          }
          const resolvedLoops =
            rm.loopSetting === 'free'
              ? null
              : rm.loopSetting === 'auto'
                ? rm.autoLoopCount
                : rm.loopSetting;
          rm.phase = 'recording';
          rm.startStepCount = stepCount;
          rm.targetLoops = resolvedLoops;
          rm.targetSteps = resolvedLoops === null ? null : resolvedLoops * seqLen;
          rm.startedAtMs = performance.now();
          setRecPhase('recording');
          setRecCurrentLoop(1);
          setRecStepInLoop(1);
          setRecProgressPct(0);
          setRecElapsedSec(0);
        }
        return;
      }

      if (rm.phase === 'recording') {
        const recordedSteps = stepCount - rm.startStepCount + 1;
        if (recordedSteps < 1) return;
        const loopNum = Math.floor((recordedSteps - 1) / seqLen) + 1;
        const inLoop = ((recordedSteps - 1) % seqLen) + 1;
        setRecCurrentLoop(loopNum);
        setRecStepInLoop(inLoop);
        setRecElapsedSec((performance.now() - rm.startedAtMs) / 1000);
        if (rm.targetSteps !== null) {
          setRecProgressPct(Math.min(100, (recordedSteps / rm.targetSteps) * 100));
          if (recordedSteps >= rm.targetSteps) {
            rm.phase = 'tail';
            rm.finishingAuto = true;
            setRecPhase('tail');
            setRecProgressPct(100);
            const endStepDelayMs = Math.max(20, Math.round(stepDurMs));
            if (rm.stopTransportTimerId !== null) window.clearTimeout(rm.stopTransportTimerId);
            if (rm.tailTimerId !== null) window.clearTimeout(rm.tailTimerId);

            if (rm.autoStop) {
              rm.stopTransportTimerId = window.setTimeout(() => {
                rm.stopTransportTimerId = null;
                engineRef.current?.stop();
              }, endStepDelayMs);
            }
            rm.tailTimerId = window.setTimeout(() => {
              rm.tailTimerId = null;
              finalizeTakeRef.current();
            }, endStepDelayMs + rm.tailMs);
          }
        }
      }
    };
    engine.onExternalBpm = (extBpm) => {
      setExternalBpm(extBpm);
    };
    // Held-note length capture: sustain incoming MiniBrute 2 notes across steps as playhead advances
    engine.onStepAdvance = (stepIdx, perfMs) => {
      const current = stateRef.current;
      if (!current.midiSettings.recordFromInput) return;

      const heldMap = heldRecordNotesRef.current;
      if (heldMap.size === 0) return;

      const activeEntries = Array.from(heldMap.values());
      const latestHeld = activeEntries[activeEntries.length - 1];
      if (!latestHeld || latestHeld.lastStep === stepIdx) return;

      const prevStepIdx = latestHeld.lastStep;
      latestHeld.lastStep = stepIdx;
      latestHeld.lastStepStartPerfMs = perfMs;

      setSteps((prev) => {
        const next = cloneSteps(prev);
        next[prevStepIdx] = {
          ...next[prevStepIdx],
          active: true,
          note: latestHeld.quantizedNote,
          velocity: latestHeld.velocity,
          tie: true,
          gate: 100,
        };
        next[stepIdx] = {
          ...next[stepIdx],
          active: true,
          note: latestHeld.quantizedNote,
          velocity: latestHeld.velocity,
          tie: true,
          gate: 100,
        };
        return next;
      });
    };
    engineRef.current = engine;

    return () => {
      engine.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync live state changes to engine
  useEffect(() => {
    engineRef.current?.updateState({
      steps,
      length,
      bpm,
      division,
      swing,
      direction,
      octaveOffset,
      bankOctaves,
      masterGate,
      midiSettings,
      advance: advanceSettings,
      multiOut,
    });
  }, [steps, length, bpm, division, swing, direction, octaveOffset, bankOctaves, masterGate, midiSettings, advanceSettings, multiOut]);

  // MIDI port sync & auto-selection helper (prefers hardware interfaces, falls back to first port)
  const syncMidiPorts = useCallback(() => {
    const outs = midiManager.getOutputs();
    const ins = midiManager.getInputs();
    setMidiOutputs(outs);
    setMidiInputs(ins);

    setMidiSettings((prev) => {
      let nextOut = prev.outputId;
      let nextIn = prev.inputId;

      if (!nextOut || !outs.some((p) => p.id === nextOut)) {
        const preferred = outs.find((p) => p.isLikelyInterface) || outs[0];
        nextOut = preferred ? preferred.id : '';
      }
      if (nextIn !== ALL_MIDI_INPUTS_ID && nextIn !== '' && !ins.some((p) => p.id === nextIn)) {
        nextIn = ALL_MIDI_INPUTS_ID;
      }
      midiManager.setOutput(nextOut);
      midiManager.setInput(nextIn);
      if (nextOut === prev.outputId && nextIn === prev.inputId) return prev;
      return { ...prev, outputId: nextOut, inputId: nextIn };
    });
  }, []);

  const connectMidi = useCallback(async () => {
    setMidiError(null);
    const res = await midiManager.requestAccess();
    if (res.ok) {
      setMidiEnabled(true);
      syncMidiPorts();
      const outCount = midiManager.getOutputs().length;
      showToast(
        outCount > 0
          ? `MIDI ready · ${outCount} output${outCount === 1 ? '' : 's'} detected`
          : 'MIDI enabled · Connect your iMIDI Connect interface'
      );
    } else {
      setMidiEnabled(false);
      setMidiError(res.error || 'Could not access Web MIDI devices.');
    }
  }, [syncMidiPorts, showToast]);

  // Wire MIDI manager callbacks
  useEffect(() => {
    midiManager.onStateChange = () => {
      syncMidiPorts();
    };

    midiManager.onLog = (entry) => {
      setMidiLog((prev) => [entry, ...prev.slice(0, 19)]);
    };

    midiManager.onActivity = (dir) => {
      if (dir === 'in') {
        setActivityIn(true);
        if (midiInTimeoutRef.current) window.clearTimeout(midiInTimeoutRef.current);
        midiInTimeoutRef.current = window.setTimeout(() => setActivityIn(false), 110);
      } else {
        setActivityOut(true);
        if (midiOutTimeoutRef.current) window.clearTimeout(midiOutTimeoutRef.current);
        midiOutTimeoutRef.current = window.setTimeout(() => setActivityOut(false), 110);
      }
    };

    midiManager.onMidiMessage = (msg: MidiIncomingMessage) => {
      const current = stateRef.current;

      // External MIDI clock slave messages (24 PPQN)
      if (msg.type === 'clock') {
        engineRef.current?.handleExternalClockTick();
        return;
      }
      if (msg.type === 'start') {
        engineRef.current?.handleExternalStart();
        return;
      }
      if (msg.type === 'continue') {
        engineRef.current?.handleExternalContinue();
        return;
      }
      if (msg.type === 'stop') {
        engineRef.current?.handleExternalStop();
        return;
      }

      if (msg.type === 'noteon') {
        setLiveMidiNote(msg.data1);
        setLastMidiIn({
          note: msg.data1,
          velocity: msg.data2,
          channel: msg.channel,
          timestamp: Date.now(),
        });

        if (current.midiSettings.thruEnabled && current.midiSettings.outputId) {
          midiManager.sendNoteOn(current.midiSettings.channel, msg.data1, msg.data2);
        }

        if (current.midiSettings.recordFromInput) {
          const note =
            current.scale === 'chromatic'
              ? Math.max(12, Math.min(96, msg.data1))
              : quantizeNoteToScale(msg.data1, current.rootNote, current.scale);

          if (current.isPlaying && engineRef.current) {
            // LIVE OVERDUB / REPLACE RECORDING with nearest-step quantization
            const snap = engineRef.current.getTimingSnapshot();
            const nowPerf = performance.now();
            const elapsedMs = nowPerf - snap.stepStartPerfMs;
            const targetStep =
              elapsedMs > snap.stepDurationMs * 0.6 ? snap.nextStep : snap.currentStep;

            heldRecordNotesRef.current.set(msg.data1, {
              quantizedNote: note,
              velocity: msg.data2,
              startStep: targetStep,
              lastStep: targetStep,
              lastStepStartPerfMs: nowPerf,
            });

            commitSteps((prev) => {
              const next = cloneSteps(prev);
              const existing = next[targetStep];
              if (current.midiSettings.recordMode === 'replace') {
                next[targetStep] = {
                  ...createEmptyStep(note),
                  active: true,
                  note,
                  velocity: msg.data2,
                  gate: 70,
                };
              } else {
                next[targetStep] = {
                  ...existing,
                  active: true,
                  note,
                  velocity: msg.data2,
                  tie: false,
                };
              }
              return next;
            });
            setSelectedStep(targetStep);
          } else {
            // STEP RECORDING (Stopped)
            const stepIdx = recordStepRef.current;
            commitSteps((prev) => {
              const next = cloneSteps(prev);
              next[stepIdx] = {
                ...next[stepIdx],
                active: true,
                note,
                velocity: msg.data2,
                tie: false,
              };
              return next;
            });
            previewSynth.resume().then(() => {
              previewSynth.triggerNote({
                note: note + current.octaveOffset * 12,
                velocity: msg.data2,
                startTime: previewSynth.getContext().currentTime,
                durationSec: 0.18,
              });
            });
            const nextIdx = (stepIdx + 1) % current.length;
            recordStepRef.current = nextIdx;
            setSelectedStep(nextIdx);
            setActiveBank(Math.floor(nextIdx / STEPS_PER_BANK));
          }
        }
      } else if (msg.type === 'noteoff') {
        setLiveMidiNote((prev) => (prev === msg.data1 ? null : prev));

        if (current.midiSettings.thruEnabled && current.midiSettings.outputId) {
          midiManager.sendNoteOff(current.midiSettings.channel, msg.data1);
        }

        // Finalize held note gate % and close tie chain on note release
        const held = heldRecordNotesRef.current.get(msg.data1);
        if (held) {
          heldRecordNotesRef.current.delete(msg.data1);
          if (current.isPlaying && engineRef.current) {
            const snap = engineRef.current.getTimingSnapshot();
            const nowPerf = performance.now();
            const elapsedInLast = Math.max(20, nowPerf - held.lastStepStartPerfMs);
            const gatePct = Math.max(
              22,
              Math.min(95, Math.round((elapsedInLast / snap.stepDurationMs) * 100))
            );
            setSteps((prev) => {
              const next = cloneSteps(prev);
              if (next[held.lastStep] && next[held.lastStep].active) {
                next[held.lastStep] = {
                  ...next[held.lastStep],
                  tie: false,
                  gate: gatePct,
                };
              }
              return next;
            });
          }
        }
      }
    };

    return () => {
      midiManager.onStateChange = null;
      midiManager.onActivity = null;
      midiManager.onLog = null;
      midiManager.onMidiMessage = null;
    };
  }, [syncMidiPorts, commitSteps]);

  // Apply MIDI setting updates to manager
  const updateMidiSettings = useCallback((patch: Partial<MidiSettings>) => {
    setMidiSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.outputId !== undefined) midiManager.setOutput(patch.outputId);
      if (patch.inputId !== undefined) midiManager.setInput(patch.inputId);
      return next;
    });
  }, []);

  // Audition helper
  const auditionNote = useCallback(
    (note: number, velocity = 98, accent = false) => {
      const clamped = Math.max(12, Math.min(108, note));
      previewSynth.resume().then(() => {
        previewSynth.triggerNote({
          note: clamped,
          velocity,
          startTime: previewSynth.getContext().currentTime,
          durationSec: 0.22,
          accent,
        });
      });
      if (midiSettings.outputId) {
        midiManager.sendNoteOn(midiSettings.channel, clamped, velocity);
        window.setTimeout(() => {
          midiManager.sendNoteOff(midiSettings.channel, clamped);
        }, 200);
      }
    },
    [midiSettings.channel, midiSettings.outputId]
  );

  // Persist saved songs & box clipboard
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SONGS_KEY, JSON.stringify(savedSongs));
    } catch {
      // Ignore quota errors
    }
  }, [savedSongs]);

  useEffect(() => {
    try {
      if (boxClipboard) {
        localStorage.setItem(STORAGE_BOX_CLIPBOARD_KEY, JSON.stringify(boxClipboard));
      } else {
        localStorage.removeItem(STORAGE_BOX_CLIPBOARD_KEY);
      }
    } catch {
      // Ignore quota errors
    }
  }, [boxClipboard]);

  // Initialize SongEngine once
  useEffect(() => {
    const se = new SongEngine(activeSong);
    se.onPlayhead = (pos) => setSongPlayhead(pos);
    se.onPlayingChange = (playing) => setIsSongPlaying(playing);
    songEngineRef.current = se;
    return () => {
      se.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep SongEngine synced
  useEffect(() => {
    songEngineRef.current?.updateConfig({
      song: activeSong,
      channel: midiSettings.channel,
      sendClock: midiSettings.sendClock,
      outputId: midiSettings.outputId,
      slideCcNumber: midiSettings.slideCcNumber,
    });
  }, [
    activeSong,
    midiSettings.channel,
    midiSettings.sendClock,
    midiSettings.outputId,
    midiSettings.slideCcNumber,
  ]);

  // Transport controls
  const togglePlay = useCallback(async () => {
    if (isSongPlaying) {
      songEngineRef.current?.stop();
      setIsSongPlaying(false);
    }
    if (isPlaying) {
      engineRef.current?.stop();
      setIsPlaying(false);
    } else {
      await engineRef.current?.start();
      setIsPlaying(true);
    }
  }, [isPlaying, isSongPlaying]);

  const handlePanic = useCallback(() => {
    engineRef.current?.stop();
    songEngineRef.current?.stop();
    setIsPlaying(false);
    setIsSongPlaying(false);
    if (multiOut.enabled) {
      midiManager.panicAllPorts();
    } else {
      midiManager.panic(midiSettings.channel);
    }
    setActiveTargetIds([]);
    setStreamStatuses({});
    previewSynth.stopAll();
    showToast('All MIDI notes stopped');
  }, [midiSettings.channel, multiOut.enabled, showToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        savePresetRef.current(sequenceName);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        updateMidiSettings({ recordFromInput: !midiSettings.recordFromInput });
      } else if (e.key.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey) {
        updateMidiSettings({ metronomeEnabled: !midiSettings.metronomeEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    sequenceName,
    togglePlay,
    handleUndo,
    handleRedo,
    updateMidiSettings,
    midiSettings.recordFromInput,
    midiSettings.metronomeEnabled,
  ]);

  // Tap tempo
  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      const nextBpm = Math.max(30, Math.min(300, Math.round(60000 / avgMs)));
      setBpm(nextBpm);
    }
  };

  // Step mutations
  const handleToggleStepActive = (idx: number) => {
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      next[idx].active = !next[idx].active;
      return next;
    });
  };

  const handleUpdateStep = (idx: number, patch: Partial<StepData>) => {
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  // Pattern utilities
  const rotateSequence = (dir: -1 | 1) => {
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      const slice = next.slice(0, length);
      if (dir === -1) {
        const first = slice.shift()!;
        slice.push(first);
      } else {
        const last = slice.pop()!;
        slice.unshift(last);
      }
      for (let i = 0; i < length; i++) next[i] = slice[i];
      return next;
    });
  };

  const transposeSequence = (semitones: number) => {
    commitSteps((prev) =>
      prev.map((step, i) =>
        i < length ? { ...step, note: Math.max(12, Math.min(96, step.note + semitones)) } : step
      )
    );
  };

  const quantizeAllToScale = () => {
    commitSteps((prev) =>
      prev.map((step, i) =>
        i < length ? { ...step, note: quantizeNoteToScale(step.note, rootNote, scale) } : step
      )
    );
    showToast(`Quantized steps 1–${length} to ${NOTE_NAMES[rootNote]} ${SCALE_LABELS[scale]}`);
  };

  const copyBankToNext = () => {
    if (activeBank >= 7) return;
    const srcStart = activeBank * STEPS_PER_BANK;
    const dstStart = (activeBank + 1) * STEPS_PER_BANK;
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      for (let i = 0; i < STEPS_PER_BANK; i++) {
        next[dstStart + i] = { ...prev[srcStart + i] };
      }
      return next;
    });
    if (length < dstStart + STEPS_PER_BANK) {
      setLength(dstStart + STEPS_PER_BANK);
    }
    setActiveBank(activeBank + 1);
    showToast(`Copied bank ${activeBank + 1} to bank ${activeBank + 2}`);
  };

  const duplicateBankAcross128 = () => {
    const srcStart = activeBank * STEPS_PER_BANK;
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      for (let b = 0; b < 8; b++) {
        if (b === activeBank) continue;
        for (let i = 0; i < STEPS_PER_BANK; i++) {
          next[b * STEPS_PER_BANK + i] = { ...prev[srcStart + i] };
        }
      }
      return next;
    });
    setLength(128);
    showToast(`Tiled bank ${activeBank + 1} across all 128 steps`);
  };

  const clearCurrentBank = () => {
    const start = activeBank * STEPS_PER_BANK;
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      for (let i = start; i < start + STEPS_PER_BANK; i++) {
        next[i] = createEmptyStep(36 + rootNote);
      }
      return next;
    });
    showToast(`Cleared bank ${activeBank + 1} (${start + 1}–${start + 16})`);
  };

  const clearAllSteps = () => {
    commitSteps(() => Array.from({ length: MAX_STEPS }, () => createEmptyStep(36 + rootNote)));
    showToast('Cleared all 128 steps');
  };

  const handleGenerate = () => {
    commitSteps((prev) =>
      generateMusicalPattern({
        length,
        rootNote,
        scale,
        density: genStyle === 'sparse' ? 0.45 : genStyle === 'acid' ? 0.78 : 0.68,
        baseOctave: 2,
        octaveSpread: genStyle === 'arpeggio' ? 2 : 1,
        style: genStyle,
        existing: prev,
        rangeStart: 0,
        rangeEnd: length,
      })
    );
    showToast(`Generated ${length}-step ${genStyle} sequence`);
  };

  // Preset save/load/export
  const buildCurrentPreset = (name = sequenceName, id = `user-${Date.now()}`): SequencePreset => ({
    id,
    name,
    bpm,
    length,
    division,
    swing,
    direction,
    rootNote,
    scale,
    octaveOffset,
    bankOctaves: [...bankOctaves],
    multiOut: normalizeMultiOut(multiOut, midiSettings.channel),
    steps: cloneSteps(steps),
    updatedAt: Date.now(),
  });

  const currentSignature = useMemo(
    () =>
      getSequenceSignature({
        name: sequenceName,
        bpm,
        length,
        division,
        swing,
        direction,
        rootNote,
        scale,
        octaveOffset,
        bankOctaves,
        multiOut,
        steps,
      }),
    [sequenceName, bpm, length, division, swing, direction, rootNote, scale, octaveOffset, bankOctaves, multiOut, steps]
  );

  const isSequenceDirty = currentSignature !== lastSavedSignature;

  const handleLoadPreset = (preset: SequencePreset) => {
    const nextSteps = cloneSteps(preset.steps);
    const nextBankOctaves = normalizeBankOctaves(preset.bankOctaves);
    const nextMultiOut = normalizeMultiOut(preset.multiOut, midiSettings.channel);
    setSequenceName(preset.name);
    setSteps(nextSteps);
    setLength(preset.length);
    setBpm(preset.bpm);
    setDivision(preset.division);
    setSwing(preset.swing);
    setDirection(preset.direction);
    setRootNote(preset.rootNote);
    setScale(preset.scale);
    setOctaveOffset(preset.octaveOffset);
    setBankOctaves(nextBankOctaves);
    setMultiOut(nextMultiOut);
    setActiveBank(0);
    setSelectedStep(0);
    setHistoryPast([]);
    setHistoryFuture([]);
    setLastSavedSignature(
      getSequenceSignature({
        name: preset.name,
        bpm: preset.bpm,
        length: preset.length,
        division: preset.division,
        swing: preset.swing,
        direction: preset.direction,
        rootNote: preset.rootNote,
        scale: preset.scale,
        octaveOffset: preset.octaveOffset,
        bankOctaves: nextBankOctaves,
        multiOut: nextMultiOut,
        steps: nextSteps,
      })
    );
    showToast(`Loaded "${preset.name}"`);
  };

  const handleSavePreset = useCallback(
    (name: string) => {
      const cleanName = name.trim() || 'Untitled Sequence';
      setSequenceName(cleanName);
      const saved = {
        id: `user-${Date.now()}`,
        name: cleanName,
        bpm,
        length,
        division,
        swing,
        direction,
        rootNote,
        scale,
        octaveOffset,
        bankOctaves: [...bankOctaves],
        multiOut: normalizeMultiOut(multiOut, midiSettings.channel),
        steps: cloneSteps(steps),
        updatedAt: Date.now(),
      };
      setUserPresets((prev) => [saved, ...prev.filter((p) => p.name !== cleanName)]);
      setLastSavedSignature(
        getSequenceSignature({
          name: cleanName,
          bpm,
          length,
          division,
          swing,
          direction,
          rootNote,
          scale,
          octaveOffset,
          bankOctaves,
          multiOut,
          steps,
        })
      );
      showToast(`Saved "${cleanName}"`);
    },
    [bpm, length, division, swing, direction, rootNote, scale, octaveOffset, bankOctaves, multiOut, midiSettings.channel, steps, showToast]
  );

  savePresetRef.current = handleSavePreset;

  const handleNewSequence = useCallback(
    (nextLength = 16, existingNames: string[] = userPresets.map((p) => p.name)) => {
      if (isPlaying) {
        engineRef.current?.stop();
        setIsPlaying(false);
        midiManager.panic(midiSettings.channel);
        previewSynth.stopAll();
      }
      setPlayheadStep(-1);
      setLiveAutoOctave(0);
      setLivePan(0);

      let nextName = 'Untitled Sequence';
      let suffix = 2;
      while (existingNames.includes(nextName)) {
        nextName = `Untitled Sequence ${suffix}`;
        suffix += 1;
      }

      const blankSteps = Array.from({ length: MAX_STEPS }, () => createEmptyStep(36 + rootNote));
      const clampedLen = Math.max(1, Math.min(MAX_STEPS, nextLength));

      setSequenceName(nextName);
      setSteps(blankSteps);
      setLength(clampedLen);
      setOctaveOffset(0);
      setBankOctaves([...DEFAULT_BANK_OCTAVES]);
      setActiveBank(0);
      setSelectedStep(0);
      recordStepRef.current = 0;
      setHistoryPast([]);
      setHistoryFuture([]);
      setLastSavedSignature(
        getSequenceSignature({
          name: nextName,
          bpm,
          length: clampedLen,
          division,
          swing,
          direction,
          rootNote,
          scale,
          octaveOffset: 0,
          bankOctaves: DEFAULT_BANK_OCTAVES,
          steps: blankSteps,
        })
      );
      showToast(`Started new ${clampedLen}-step sequence`);
    },
    [bpm, direction, division, isPlaying, midiSettings.channel, rootNote, scale, showToast, swing, userPresets]
  );

  const handleSaveAndNew = useCallback(
    (name: string, nextLength: number) => {
      const cleanName = name.trim() || 'Untitled Sequence';
      handleSavePreset(cleanName);
      const nextNames = [cleanName, ...userPresets.map((p) => p.name)];
      handleNewSequence(nextLength, nextNames);
      showToast(`Saved "${cleanName}" & started new ${nextLength}-step sequence`);
    },
    [handleNewSequence, handleSavePreset, showToast, userPresets]
  );

  const handleDeletePreset = (id: string) => {
    setUserPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleExportJson = () => {
    const preset = buildCurrentPreset(sequenceName);
    const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' });
    const slug = sequenceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sequence';
    triggerFileDownload(blob, `${slug}-${length}steps.json`);
    showToast('Exported JSON sequence');
  };

  const handleExportRigBundle = () => {
    const bundle: RigBundle = {
      format: 'bruteseq128-rig',
      version: 1,
      exportedAt: Date.now(),
      sequences: userPresets,
      songs: savedSongs,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const dateSlug = new Date().toISOString().slice(0, 10);
    triggerFileDownload(blob, `bruteseq128-rig-pack-${dateSlug}.json`);
    showToast(`Exported Rig Pack (${userPresets.length} sequences · ${savedSongs.length} songs)`);
  };

  const resolvedExportLoops = useMemo(
    () =>
      resolveExportLoopCount(
        { length } as SequencePreset,
        advanceSettings,
        exportConfig.loops,
        exportConfig.bakeOctaveAdvance
      ),
    [length, advanceSettings, exportConfig.loops, exportConfig.bakeOctaveAdvance]
  );

  const autoRecordLoopCount = useMemo(
    () =>
      resolveExportLoopCount(
        { length } as SequencePreset,
        advanceSettings,
        'auto',
        true
      ),
    [length, advanceSettings]
  );

  // Keep recorder metadata ref fresh for SequencerEngine callbacks
  useEffect(() => {
    const rm = recMetaRef.current;
    rm.loopSetting = recLoopSetting;
    rm.tailMs = recTailMs;
    rm.autoStop = recAutoStop;
    rm.sequenceName = sequenceName;
    rm.bpm = bpm;
    rm.length = length;
    rm.autoLoopCount = autoRecordLoopCount;
  }, [recLoopSetting, recTailMs, recAutoStop, sequenceName, bpm, length, autoRecordLoopCount]);

  // Cleanup audio recorder resources on unmount
  useEffect(() => {
    return () => {
      const rm = recMetaRef.current;
      if (rm.tailTimerId !== null) window.clearTimeout(rm.tailTimerId);
      if (rm.stopTransportTimerId !== null) window.clearTimeout(rm.stopTransportTimerId);
      loopAudioRecorder.disconnect();
    };
  }, []);

  const finalizeAudioTake = useCallback(() => {
    const rm = recMetaRef.current;
    if (rm.tailTimerId !== null) {
      window.clearTimeout(rm.tailTimerId);
      rm.tailTimerId = null;
    }
    if (rm.stopTransportTimerId !== null) {
      window.clearTimeout(rm.stopTransportTimerId);
      rm.stopTransportTimerId = null;
    }

    const takeNumber = rm.takeCounter;
    const baseName = rm.sequenceName.trim() || 'Sequence';
    const take = loopAudioRecorder.stopCaptureAndBuildTake({
      name: `${baseName} Take ${takeNumber}`,
      loops: rm.targetLoops,
      lengthSteps: rm.length,
      bpm: rm.bpm,
      tailMs: rm.tailMs,
    });

    rm.phase = 'idle';
    rm.finishingAuto = false;
    setRecPhase('idle');
    setRecProgressPct(0);

    if (take) {
      rm.takeCounter += 1;
      setRecordedTakes((prev) => [take, ...prev]);
      showToast(`Saved audio take "${take.name}" (${take.durationSec.toFixed(1)}s .WAV)`);
    } else {
      showToast('No audio samples captured');
    }
  }, [showToast]);

  finalizeTakeRef.current = finalizeAudioTake;

  const refreshAudioDevices = useCallback(async () => {
    try {
      const list = await loopAudioRecorder.listInputDevices();
      setAudioDevices(list);
    } catch {
      // Ignore enumeration errors
    }
  }, []);

  const connectAudioInput = useCallback(
    async (deviceId?: string): Promise<boolean> => {
      setAudioConnecting(true);
      setAudioError(null);
      try {
        const result = await loopAudioRecorder.connect(deviceId);
        setAudioConnected(true);
        setAudioDeviceId(result.deviceId);
        setAudioChannels(result.channels === 2 ? 2 : 1);
        setAudioSampleRate(result.sampleRate);
        await refreshAudioDevices();
        showToast('Audio input connected');
        return true;
      } catch (err) {
        setAudioConnected(false);
        setAudioError(
          err instanceof Error
            ? err.message
            : 'Could not access audio input. Check browser microphone/line-in permissions.'
        );
        return false;
      } finally {
        setAudioConnecting(false);
      }
    },
    [refreshAudioDevices, showToast]
  );

  const handleDisconnectAudio = useCallback(() => {
    loopAudioRecorder.disconnect();
    setAudioConnected(false);
    setAudioMonitor(false);
    setRecPhase('idle');
    recMetaRef.current.phase = 'idle';
  }, []);

  const handleRecordOrStopAudio = useCallback(async () => {
    const rm = recMetaRef.current;
    if (rm.phase === 'recording') {
      finalizeAudioTake();
      return;
    }
    if (rm.phase === 'armed') {
      rm.phase = 'idle';
      setRecPhase('idle');
      return;
    }
    if (rm.phase === 'tail') return;

    if (!audioConnected) {
      const ok = await connectAudioInput(audioDeviceId || undefined);
      if (!ok) return;
    }

    rm.phase = 'armed';
    rm.finishingAuto = false;
    setRecPhase('armed');
    setRecProgressPct(0);
    setRecCurrentLoop(1);
    setRecStepInLoop(1);
    setRecElapsedSec(0);

    if (!isPlaying) {
      await engineRef.current?.start();
      setIsPlaying(true);
    } else {
      showToast('Armed — recording begins on the next Step 1');
    }
  }, [audioConnected, audioDeviceId, connectAudioInput, finalizeAudioTake, isPlaying, showToast]);

  const handleDownloadTake = useCallback(
    (take: RecordedTake) => {
      const slug =
        take.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'take';
      triggerFileDownload(take.blob, `${slug}-${take.bpm}bpm.wav`);
      showToast(`Downloaded ${slug}-${take.bpm}bpm.wav`);
    },
    [showToast]
  );

  const handleDeleteTake = useCallback((id: string) => {
    setRecordedTakes((prev) => {
      const target = prev.find((t) => t.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((t) => t.id !== id);
    });
  }, []);

  const handleRenameTake = useCallback((id: string, name: string) => {
    setRecordedTakes((prev) => prev.map((t) => (t.id === id ? { ...t, name } : t)));
  }, []);

  const handleExportMidi = () => {
    const preset = buildCurrentPreset(sequenceName);
    const { blob, totalLoops, totalSteps } = exportSequenceToMidiBlob(preset, {
      channel: midiSettings.channel,
      advance: advanceSettings,
      loops: exportConfig.loops,
      bakeOctaveAdvance: exportConfig.bakeOctaveAdvance,
      includePanCC: exportConfig.includePanCC,
      includeSlideCC: exportConfig.includeSlideCC,
      slideCcNumber: midiSettings.slideCcNumber,
    });
    const slug = sequenceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sequence';
    triggerFileDownload(blob, `${slug}-${totalSteps}steps${totalLoops > 1 ? `-${totalLoops}x` : ''}.mid`);
    showToast(`Exported .MID (${totalSteps} steps · ${totalLoops}x)`);
  };

  const handleExportCsv = () => {
    const preset = buildCurrentPreset(sequenceName);
    const { blob, totalLoops, totalSteps } = exportSequenceToCsvBlob(preset, {
      channel: midiSettings.channel,
      advance: advanceSettings,
      loops: exportConfig.loops,
      bakeOctaveAdvance: exportConfig.bakeOctaveAdvance,
      includePanCC: exportConfig.includePanCC,
      includeSlideCC: exportConfig.includeSlideCC,
      slideCcNumber: midiSettings.slideCcNumber,
    });
    const slug = sequenceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sequence';
    triggerFileDownload(blob, `${slug}-${totalSteps}steps${totalLoops > 1 ? `-${totalLoops}x` : ''}.csv`);
    showToast(`Exported .CSV (${totalSteps} steps · ${totalLoops}x)`);
  };

  const handleImportJson = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as Partial<RigBundle> & Partial<SequencePreset>;
      if (parsed && parsed.format === 'bruteseq128-rig') {
        const incomingSeqs = Array.isArray(parsed.sequences) ? parsed.sequences : [];
        const incomingSongs = Array.isArray(parsed.songs) ? parsed.songs : [];

        if (incomingSeqs.length > 0) {
          setUserPresets((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            for (const seq of incomingSeqs) {
              if (!seq || !Array.isArray(seq.steps)) continue;
              const paddedSteps = Array.from({ length: MAX_STEPS }, (_, i) => ({
                ...createEmptyStep(36),
                ...(seq.steps[i] || {}),
              }));
              const normalized: SequencePreset = {
                ...seq,
                id: seq.id || `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: seq.name || 'Imported Sequence',
                length: Math.max(1, Math.min(128, seq.length || 16)),
                bankOctaves: normalizeBankOctaves(seq.bankOctaves),
                steps: paddedSteps,
              };
              byId.set(normalized.id, normalized);
            }
            return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          });
        }

        if (incomingSongs.length > 0) {
          setSavedSongs((prev) => {
            const byId = new Map(prev.map((s) => [s.id, s]));
            for (const song of incomingSongs) {
              if (!song || !Array.isArray(song.clips)) continue;
              const normalized: SongArrangement = {
                ...song,
                id: song.id || `song-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: song.name || 'Imported Song',
              };
              byId.set(normalized.id, normalized);
            }
            return Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          });
        }

        showToast(
          `Imported Rig Pack (${incomingSeqs.length} sequences · ${incomingSongs.length} songs)`
        );
        return;
      }

      if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length < 1) {
        showToast('Invalid sequence or Rig Pack JSON file');
        return;
      }
      const incomingSteps = parsed.steps;
      const paddedSteps = Array.from({ length: MAX_STEPS }, (_, i) => ({
        ...createEmptyStep(36),
        ...(incomingSteps[i] || {}),
      }));
      handleLoadPreset({
        ...(parsed as SequencePreset),
        length: Math.max(1, Math.min(128, parsed.length || 16)),
        bankOctaves: normalizeBankOctaves(parsed.bankOctaves),
        steps: paddedSteps,
      });
    } catch {
      showToast('Could not parse JSON file');
    }
  };

  const dismissWelcomeBanner = () => {
    setShowWelcomeBanner(false);
    try {
      localStorage.setItem(STORAGE_ONBOARDED_KEY, '1');
    } catch {
      // Ignore storage error
    }
  };

  const selectedOutputName = midiOutputs.find((o) => o.id === midiSettings.outputId)?.name;

  // Derive effective octave offsets per active box / selected step / playhead step
  const activeBankOctave = bankOctaves[activeBank] ?? 0;
  const selectedBankOctave = bankOctaves[Math.floor(selectedStep / STEPS_PER_BANK)] ?? 0;
  const triggeredBankOctave =
    playheadStep >= 0 ? (bankOctaves[Math.floor(playheadStep / STEPS_PER_BANK)] ?? 0) : 0;

  const handleChangeBankOctave = useCallback(
    (bankIdx: number, nextOct: number) => {
      const clamped = Math.max(-3, Math.min(3, nextOct));
      setBankOctaves((prev) => {
        const next = normalizeBankOctaves(prev);
        next[bankIdx] = clamped;
        return next;
      });
    },
    []
  );

  const handleResetBankOctaves = useCallback(() => {
    setBankOctaves([...DEFAULT_BANK_OCTAVES]);
    showToast('Reset all 8 box octaves to 0');
  }, [showToast]);

  // Derive the currently triggered sequence note (including per-box octave + live Octave Advance)
  const triggeredStepData = playheadStep >= 0 ? steps[playheadStep] : null;
  const triggeredNote =
    triggeredStepData && triggeredStepData.active
      ? Math.max(
          12,
          Math.min(
            108,
            triggeredStepData.note + (octaveOffset + triggeredBankOctave + liveAutoOctave) * 12
          )
        )
      : null;

  // Keep the live mini-keyboard octave in view when a note triggers outside the current range
  useEffect(() => {
    const activeNote = liveMidiNote ?? (followPlayhead ? triggeredNote : null);
    if (activeNote === null) return;
    const low = (keyboardBaseOctave + 1) * 12;
    const high = low + 28;
    if (activeNote < low || activeNote > high) {
      const nextBase = Math.max(0, Math.min(5, Math.floor(activeNote / 12) - 2));
      setKeyboardBaseOctave(nextBase);
    }
  }, [liveMidiNote, triggeredNote, followPlayhead, keyboardBaseOctave]);

  const handleKeyboardPickNote = (note: number) => {
    const clamped = Math.max(12, Math.min(96, note));
    const currentStepObj = steps[selectedStep];
    handleUpdateStep(selectedStep, { active: true, note: clamped });
    auditionNote(
      clamped + (octaveOffset + selectedBankOctave) * 12,
      currentStepObj.velocity,
      currentStepObj.accent
    );
    if (autoAdvance) {
      const nextIdx = (selectedStep + 1) % length;
      setSelectedStep(nextIdx);
      setActiveBank(Math.floor(nextIdx / STEPS_PER_BANK));
    }
  };

  // Cross-project 16-step Box Copy / Paste / Send handlers
  const handleCopyBox = (bankIdx = activeBank) => {
    const start = bankIdx * STEPS_PER_BANK;
    const copied: BoxClipboard = {
      sourceProject: sequenceName.trim() || 'Untitled Sequence',
      sourceBank: bankIdx,
      boxOctave: bankOctaves[bankIdx] ?? 0,
      steps: cloneSteps(steps.slice(start, start + STEPS_PER_BANK)),
      copiedAt: Date.now(),
    };
    setBoxClipboard(copied);
    const octTxt = copied.boxOctave === 0 ? '0' : copied.boxOctave > 0 ? `+${copied.boxOctave}` : `${copied.boxOctave}`;
    showToast(`Copied Box ${bankIdx + 1} (${start + 1}–${start + 16}, Oct ${octTxt}) — paste in any project`);
  };

  const handlePasteBox = (bankIdx = activeBank) => {
    if (!boxClipboard) return;
    const start = bankIdx * STEPS_PER_BANK;
    commitSteps((prev) => {
      const next = cloneSteps(prev);
      for (let i = 0; i < STEPS_PER_BANK; i++) {
        next[start + i] = { ...boxClipboard.steps[i] };
      }
      return next;
    });
    handleChangeBankOctave(bankIdx, boxClipboard.boxOctave);
    if (length < start + STEPS_PER_BANK) {
      setLength(start + STEPS_PER_BANK);
    }
    showToast(
      `Pasted "${boxClipboard.sourceProject}" B${boxClipboard.sourceBank + 1} into Box ${bankIdx + 1}`
    );
  };

  const handleSendBoxToProject = () => {
    const targetProject = userPresets.find((p) => p.id === sendTargetProjectId);
    if (!targetProject) {
      showToast('Select a saved project first');
      return;
    }
    const srcStart = activeBank * STEPS_PER_BANK;
    const dstStart = sendTargetBank * STEPS_PER_BANK;
    const copiedSteps = cloneSteps(steps.slice(srcStart, srcStart + STEPS_PER_BANK));
    const srcOct = bankOctaves[activeBank] ?? 0;

    setUserPresets((prev) =>
      prev.map((p) => {
        if (p.id !== targetProject.id) return p;
        const nextSteps = cloneSteps(p.steps);
        for (let i = 0; i < STEPS_PER_BANK; i++) {
          nextSteps[dstStart + i] = { ...copiedSteps[i] };
        }
        const nextBankOcts = normalizeBankOctaves(p.bankOctaves);
        nextBankOcts[sendTargetBank] = srcOct;
        return {
          ...p,
          length: Math.max(p.length, dstStart + STEPS_PER_BANK),
          steps: nextSteps,
          bankOctaves: nextBankOcts,
          updatedAt: Date.now(),
        };
      })
    );
    setShowSendBoxPanel(false);
    showToast(
      `Copied Box ${activeBank + 1} → "${targetProject.name}" Box ${sendTargetBank + 1}`
    );
  };

  // Songmaker handlers
  const handleUpdateSong = (patch: Partial<SongArrangement>) => {
    setActiveSong((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }));
  };

  const handleSaveSong = () => {
    const cleanName = activeSong.name.trim() || 'Untitled Song';
    const nextSong = { ...activeSong, name: cleanName, updatedAt: Date.now() };
    setActiveSong(nextSong);
    setSavedSongs((prev) => [nextSong, ...prev.filter((s) => s.id !== nextSong.id)]);
    showToast(`Saved song "${cleanName}"`);
  };

  const handleNewSong = () => {
    songEngineRef.current?.stop();
    setActiveSong(createEmptySong(bpm));
    showToast('Started new song arrangement');
  };

  const handleLoadSong = (song: SongArrangement) => {
    songEngineRef.current?.stop();
    setActiveSong({
      ...song,
      clips: song.clips.map((c) => ({
        ...c,
        snapshot: { ...c.snapshot, steps: cloneSteps(c.snapshot.steps) },
      })),
    });
    showToast(`Loaded song "${song.name}"`);
  };

  const handleDeleteSong = (id: string) => {
    setSavedSongs((prev) => prev.filter((s) => s.id !== id));
    if (activeSong.id === id) {
      setActiveSong(createEmptySong(bpm));
    }
    showToast('Deleted saved song');
  };

  const handleAddSongClip = (preset: SequencePreset, startBank?: number) => {
    const snapshot: SequencePreset = {
      ...preset,
      steps: cloneSteps(preset.steps),
      bankOctaves: normalizeBankOctaves(preset.bankOctaves),
    };
    const label =
      startBank !== undefined ? `${preset.name} · B${startBank + 1}` : preset.name;
    const newClip: SongClip = {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      presetId: preset.id,
      label,
      snapshot,
      repeats: 1,
      octaveShift: 0,
      muted: false,
      colorIndex: activeSong.clips.length % 6,
      ...(startBank !== undefined ? { startBank, endBank: startBank } : {}),
    };
    setActiveSong((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
      updatedAt: Date.now(),
    }));
    showToast(`Added "${label}" to song`);
  };

  const handleInsertSongClipAt = (
    preset: SequencePreset,
    atIndex: number,
    startBank?: number
  ) => {
    const snapshot: SequencePreset = {
      ...preset,
      steps: cloneSteps(preset.steps),
      bankOctaves: normalizeBankOctaves(preset.bankOctaves),
    };
    const label =
      startBank !== undefined ? `${preset.name} · B${startBank + 1}` : preset.name;
    const newClip: SongClip = {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      presetId: preset.id,
      label,
      snapshot,
      repeats: 1,
      octaveShift: 0,
      muted: false,
      colorIndex: activeSong.clips.length % 6,
      ...(startBank !== undefined ? { startBank, endBank: startBank } : {}),
    };
    setActiveSong((prev) => {
      const next = [...prev.clips];
      const clamped = Math.max(0, Math.min(next.length, atIndex));
      next.splice(clamped, 0, newClip);
      return { ...prev, clips: next, updatedAt: Date.now() };
    });
    showToast(`Placed "${label}" at slot ${atIndex + 1}`);
  };

  const handleReorderSongClip = (fromIdx: number, toIdx: number) => {
    setActiveSong((prev) => {
      if (
        fromIdx < 0 ||
        fromIdx >= prev.clips.length ||
        toIdx < 0 ||
        toIdx >= prev.clips.length ||
        fromIdx === toIdx
      ) {
        return prev;
      }
      const next = [...prev.clips];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, clips: next, updatedAt: Date.now() };
    });
  };

  const handleClearSongClips = () => {
    songEngineRef.current?.stop();
    setActiveSong((prev) => ({
      ...prev,
      clips: [],
      updatedAt: Date.now(),
    }));
    showToast('Cleared song grid');
  };

  const handleUpdateSongClip = (clipId: string, patch: Partial<SongClip>) => {
    setActiveSong((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
      updatedAt: Date.now(),
    }));
  };

  const handleMoveSongClip = (idx: number, delta: -1 | 1) => {
    setActiveSong((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.clips.length) return prev;
      const next = [...prev.clips];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, clips: next, updatedAt: Date.now() };
    });
  };

  const handleDuplicateSongClip = (idx: number) => {
    setActiveSong((prev) => {
      const src = prev.clips[idx];
      if (!src) return prev;
      const copy: SongClip = {
        ...src,
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        snapshot: { ...src.snapshot, steps: cloneSteps(src.snapshot.steps) },
      };
      const next = [...prev.clips];
      next.splice(idx + 1, 0, copy);
      return { ...prev, clips: next, updatedAt: Date.now() };
    });
  };

  const handleRemoveSongClip = (clipId: string) => {
    setActiveSong((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== clipId),
      updatedAt: Date.now(),
    }));
  };

  const handlePlaySongFrom = async (clipIndex: number) => {
    if (isPlaying) {
      engineRef.current?.stop();
      setIsPlaying(false);
    }
    const ok = await songEngineRef.current?.start(clipIndex);
    if (!ok) {
      showToast('Add an unmuted clip before playing the song');
    }
  };

  const handleLoadClipToEditor = (clip: SongClip) => {
    songEngineRef.current?.stop();
    const playable = buildPlayableClipPreset(clip);
    handleLoadPreset(playable);
    setViewMode('grid');
  };

  const handleMergeSongIntoEditor = () => {
    const activeClips = activeSong.clips.filter((c) => !c.muted);
    if (activeClips.length === 0) return;

    const mergedSteps: StepData[] = Array.from({ length: MAX_STEPS }, () =>
      createEmptyStep(36 + rootNote)
    );
    const mergedOcts: number[] = [...DEFAULT_BANK_OCTAVES];
    let cursor = 0;

    for (const clip of activeClips) {
      const playable = buildPlayableClipPreset(clip);
      const srcBankOcts = normalizeBankOctaves(playable.bankOctaves);
      const clipLen = Math.max(1, Math.min(128, playable.length));

      for (let rep = 0; rep < Math.max(1, clip.repeats); rep++) {
        for (let i = 0; i < clipLen; i++) {
          if (cursor >= MAX_STEPS) break;
          mergedSteps[cursor] = { ...playable.steps[i] };
          const dstBank = Math.floor(cursor / STEPS_PER_BANK);
          const srcBank = Math.floor(i / STEPS_PER_BANK);
          mergedOcts[dstBank] = Math.max(
            -3,
            Math.min(3, (srcBankOcts[srcBank] ?? 0) + clip.octaveShift)
          );
          cursor++;
        }
        if (cursor >= MAX_STEPS) break;
      }
      if (cursor >= MAX_STEPS) break;
    }

    const finalLen = Math.max(16, Math.min(MAX_STEPS, cursor));
    songEngineRef.current?.stop();
    setSequenceName(`${activeSong.name || 'Merged Song'} (Merged)`);
    setSteps(mergedSteps);
    setLength(finalLen);
    setBankOctaves(mergedOcts);
    if (!activeSong.useClipBpm) setBpm(activeSong.bpm);
    setActiveBank(0);
    setSelectedStep(0);
    setViewMode('grid');
    showToast(`Merged ${finalLen} steps into the Step Grid editor`);
  };

  const handleExportSongMidi = () => {
    const { blob, totalSteps, activeClips } = exportSongToMidiBlob(
      activeSong,
      midiSettings.channel,
      midiSettings.slideCcNumber
    );
    if (activeClips === 0) {
      showToast('Add at least one unmuted clip to export');
      return;
    }
    const slug =
      activeSong.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'song';
    triggerFileDownload(blob, `${slug}-${totalSteps}steps.mid`);
    showToast(`Exported Song .MID (${activeClips} clips · ${totalSteps} steps)`);
  };

  return (
    <div className="min-h-screen bg-[#0e1013] text-[#eceef2]">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-[#222731] bg-[#111419]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <span className="font-display text-lg font-bold tracking-tight text-[#eceef2] whitespace-nowrap shrink-0">
            BruteSeq 128
          </span>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9aa2b1]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                viewMode === 'grid'
                  ? 'border-[#f07623] text-[#eceef2]'
                  : 'border-transparent hover:text-[#eceef2]'
              }`}
            >
              Step Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('piano')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                viewMode === 'piano'
                  ? 'border-[#f07623] text-[#eceef2]'
                  : 'border-transparent hover:text-[#eceef2]'
              }`}
            >
              Piano Roll
            </button>
            <button
              type="button"
              onClick={() => setViewMode('song')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                isSongPlaying
                  ? 'border-[#f07623] text-[#ff9852]'
                  : viewMode === 'song'
                    ? 'border-[#f07623] text-[#eceef2]'
                    : 'border-transparent hover:text-[#eceef2]'
              }`}
            >
              Songmaker
            </button>
            <button
              type="button"
              onClick={() => setShowAudioRecorder((v) => !v)}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                recPhase === 'recording'
                  ? 'border-[#e65353] text-[#ffb0b0]'
                  : showAudioRecorder
                    ? 'border-[#f07623]/60 text-[#eceef2]'
                    : 'border-transparent hover:text-[#eceef2]'
              }`}
            >
              Audio Rec
            </button>
            <button
              type="button"
              onClick={() => setShowSynthBar((v) => !v)}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                showSynthBar
                  ? 'border-[#f07623]/60 text-[#eceef2]'
                  : 'border-transparent hover:text-[#eceef2]'
              }`}
            >
              Preview Synth
            </button>
            <button
              type="button"
              onClick={() => setShowPresetDrawer(true)}
              className="whitespace-nowrap shrink-0 border-b-2 border-transparent py-0.5 transition-colors hover:text-[#eceef2]"
            >
              Sequences
            </button>
          </nav>

          {/* Zone 3: Help, Install & Primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowQuickStart(true)}
              title="Quick-Start Guide & Routing Tips"
              aria-label="Open Quick-Start Guide"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[#2a303c] bg-[#14171c] text-[#9aa2b1] transition-colors hover:border-[#3c4556] hover:text-white"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowMidiDrawer(true)}
              className={`flex h-8 items-center gap-2 whitespace-nowrap shrink-0 rounded-md px-3.5 text-xs font-semibold transition-colors ${
                selectedOutputName
                  ? 'bg-[#202a22] text-[#9de09d] ring-1 ring-inset ring-[#3c6e42]'
                  : 'bg-[#f07623] text-[#0e1013] hover:bg-[#ff8c3a]'
              }`}
            >
              <Cable className="h-3.5 w-3.5" />
              <span className="max-w-[160px] truncate">
                {selectedOutputName ? selectedOutputName : 'MIDI Connect'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Console */}
      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        {showWelcomeBanner && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#f07623]/40 bg-[#1c1510] px-4 py-2.5">
            <div className="min-w-0 flex-1 text-xs text-[#dfd5cc]">
              <strong className="font-semibold text-[#ff9e5a]">New here?</strong>{' '}
              1) Plug in your USB MIDI synth & hit <strong>MIDI Connect</strong> · 2) Press <strong>Space</strong> to audition · 3) Open <strong>Songmaker</strong> to play the demo arrangement.
              {!midiSupported && (
                <span className="ml-2 text-[#f2cb82]">(Use Chrome or Edge for direct USB MIDI.)</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowQuickStart(true)}
                className="rounded border border-[#f07623]/60 bg-[#2a1d14] px-2.5 py-1 text-[11px] font-semibold text-[#ffb074] hover:border-[#f07623] hover:text-white"
              >
                Quick Guide
              </button>
              <button
                type="button"
                onClick={() => setViewMode('song')}
                className="rounded border border-[#323a48] bg-[#1a1f28] px-2.5 py-1 text-[11px] font-medium text-[#dce1ea] hover:text-white"
              >
                Try Demo Song
              </button>
              <button
                type="button"
                onClick={dismissWelcomeBanner}
                aria-label="Dismiss welcome banner"
                className="rounded p-1 text-[#9aa2b1] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        {viewMode === 'song' && (
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="flex items-center rounded-md border border-[#2a303c] bg-[#14171c] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className="rounded px-2.5 py-1 text-xs font-medium text-[#8b93a1]"
              >
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('piano')}
                className="rounded px-2.5 py-1 text-xs font-medium text-[#8b93a1]"
              >
                Roll
              </button>
              <button
                type="button"
                onClick={() => setViewMode('song')}
                className="rounded bg-[#2e3543] px-2.5 py-1 text-xs font-medium text-white"
              >
                Song
              </button>
            </div>
          </div>
        )}

        {viewMode !== 'song' && (
          <>
        {/* Clear Main-Page Sequence Name / Save / New Bar */}
        <SequenceSessionBar
          name={sequenceName}
          length={length}
          savedCount={userPresets.length}
          isDirty={isSequenceDirty}
          onRename={setSequenceName}
          onSave={handleSavePreset}
          onNewSequence={handleNewSequence}
          onSaveAndNew={handleSaveAndNew}
          onOpenLibrary={() => setShowPresetDrawer(true)}
        />

        {/* Transport & Sequence Length Toolbar */}
        <section className="rounded-lg border border-[#252a33] bg-[#14171c] p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Transport Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className={`flex h-10 items-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-semibold transition-colors ${
                  isPlaying
                    ? 'bg-[#f07623] text-[#0e1013] hover:bg-[#ff8c3a]'
                    : 'bg-[#eceef2] text-[#0e1013] hover:bg-white'
                }`}
              >
                {isPlaying ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                {isPlaying ? 'Stop' : 'Play'}
              </button>

              <button
                type="button"
                onClick={() =>
                  updateMidiSettings({ recordFromInput: !midiSettings.recordFromInput })
                }
                title="Step-record incoming MIDI notes from MiniBrute 2 (shortcut: R)"
                className={`flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-medium transition-colors ${
                  midiSettings.recordFromInput
                    ? 'border-[#d44d4d] bg-[#361b1b] text-[#ffb0b0]'
                    : 'border-[#2a303c] bg-[#1a1e26] text-[#c5cbd6] hover:bg-[#222732]'
                }`}
              >
                <Circle
                  className={`h-3 w-3 ${midiSettings.recordFromInput ? 'fill-[#e65353] text-[#e65353]' : ''}`}
                />
                Step Rec
              </button>

              <button
                type="button"
                onClick={handlePanic}
                title="Send All Notes Off (Panic)"
                className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2a303c] bg-[#1a1e26] px-3 text-xs font-medium text-[#c5cbd6] transition-colors hover:border-[#693a38] hover:text-[#f7a8a5]"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Panic
              </button>

              <div className="mx-1 hidden h-6 w-px bg-[#262c37] sm:block" />

              <button
                type="button"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Undo (Ctrl+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-md bg-[#1a1e26] text-[#b5bcc8] transition-colors hover:bg-[#242a35] hover:text-white disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Redo (Ctrl+Shift+Z)"
                className="flex h-9 w-9 items-center justify-center rounded-md bg-[#1a1e26] text-[#b5bcc8] transition-colors hover:bg-[#242a35] hover:text-white disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>

            {/* Live Triggered Note Readout + Mobile View Switch */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b93a1]">
                <span className="font-mono tabular-nums">MIDI Ch {midiSettings.channel}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    triggeredNote !== null || liveMidiNote !== null
                      ? 'text-[#ff9852]'
                      : 'text-[#b5bcc8]'
                  }`}
                >
                  {liveMidiNote !== null
                    ? `MIDI In: ${midiNoteToName(liveMidiNote)}`
                    : playheadStep >= 0
                      ? `Step ${String(playheadStep + 1).padStart(3, '0')}/${String(length).padStart(3, '0')} · ${
                          triggeredNote !== null ? midiNoteToName(triggeredNote) : 'Rest'
                        }`
                      : `${length} Steps`}
                </span>
              </div>

              <div className="flex items-center gap-1 rounded-md bg-[#1b1f27] p-0.5 md:hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    viewMode === 'grid' ? 'bg-[#2e3543] text-white' : 'text-[#8b93a1]'
                  }`}
                >
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('piano')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    viewMode === 'piano' ? 'bg-[#2e3543] text-white' : 'text-[#8b93a1]'
                  }`}
                >
                  Roll
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('song')}
                  className="rounded px-2.5 py-1 text-xs font-medium text-[#8b93a1]"
                >
                  Song
                </button>
                <button
                  type="button"
                  onClick={() => setShowPresetDrawer(true)}
                  className="rounded px-2.5 py-1 text-xs font-medium text-[#8b93a1]"
                >
                  Saved
                </button>
              </div>
            </div>
          </div>

          {/* Core Parameter Strip: BPM, Length (1-128), Division, Direction, Swing, Gate, Scale */}
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#20252e] pt-4 sm:grid-cols-2 lg:grid-cols-12">
            {/* BPM */}
            <div className="flex flex-col gap-1.5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#9aa2b1]">Tempo (BPM)</label>
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className="rounded bg-[#1e232c] px-1.5 py-0.5 text-[10px] font-medium text-[#ff9852] hover:bg-[#2a313e]"
                >
                  Tap
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.max(30, b - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded bg-[#1d222b] font-mono text-sm text-[#c7cdd8] hover:bg-[#2a313e]"
                >
                  −
                </button>
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={bpm}
                  onChange={(e) => setBpm(Math.max(30, Math.min(300, Number(e.target.value) || 120)))}
                  className="h-8 w-full rounded border border-[#2a303c] bg-[#101318] text-center font-mono text-sm font-semibold tabular-nums text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.min(300, b + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded bg-[#1d222b] font-mono text-sm text-[#c7cdd8] hover:bg-[#2a313e]"
                >
                  +
                </button>
              </div>
            </div>

            {/* Adjustable 1–128 Sequence Length */}
            <div className="flex flex-col gap-1.5 lg:col-span-3">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#9aa2b1]">Sequence Length</label>
                <div className="flex items-center gap-1">
                  {[16, 32, 64, 128].map((presetLen) => (
                    <button
                      key={presetLen}
                      type="button"
                      onClick={() => setLength(presetLen)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums transition-colors ${
                        length === presetLen
                          ? 'bg-[#f07623] text-[#0e1013]'
                          : 'bg-[#1d222b] text-[#9aa2b1] hover:text-white'
                      }`}
                    >
                      {presetLen}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex h-8 items-center gap-2.5">
                <input
                  type="range"
                  min={1}
                  max={128}
                  value={length}
                  onChange={(e) => setLength(Number(e.target.value))}
                  className="studio-slider flex-1"
                />
                <input
                  type="number"
                  min={1}
                  max={128}
                  value={length}
                  onChange={(e) => setLength(Math.max(1, Math.min(128, Number(e.target.value) || 1)))}
                  className="h-8 w-14 rounded border border-[#2a303c] bg-[#101318] text-center font-mono text-xs font-semibold tabular-nums text-[#ff9852] focus:border-[#f07623] focus:outline-none"
                />
              </div>
            </div>

            {/* Division & Direction */}
            <div className="grid grid-cols-2 gap-2 lg:col-span-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-[#9aa2b1]">Division</label>
                <select
                  value={division}
                  onChange={(e) => setDivision(e.target.value as StepDivision)}
                  className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  {(['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'] as StepDivision[]).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-[#9aa2b1]">Direction</label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as PlaybackDirection)}
                  className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  <option value="forward">Forward</option>
                  <option value="reverse">Reverse</option>
                  <option value="pendulum">Pendulum</option>
                  <option value="random">Random</option>
                </select>
              </div>
            </div>

            {/* Swing & Master Gate */}
            <div className="grid grid-cols-2 gap-3 lg:col-span-2">
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa2b1]">Swing</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">{swing}%</span>
                </div>
                <div className="flex h-8 items-center">
                  <input
                    type="range"
                    min={0}
                    max={75}
                    value={swing}
                    onChange={(e) => setSwing(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9aa2b1]">Gate ×</span>
                  <span className="font-mono tabular-nums text-[#eceef2]">
                    {Math.round(masterGate * 100)}%
                  </span>
                </div>
                <div className="flex h-8 items-center">
                  <input
                    type="range"
                    min={0.3}
                    max={1.6}
                    step={0.05}
                    value={masterGate}
                    onChange={(e) => setMasterGate(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </div>

            {/* Scale Lock & Octave */}
            <div className="flex flex-col gap-1.5 lg:col-span-3">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#9aa2b1]">Scale & Octave</label>
                <button
                  type="button"
                  onClick={quantizeAllToScale}
                  className="rounded bg-[#1e232c] px-1.5 py-0.5 text-[10px] font-medium text-[#b8c1d1] hover:bg-[#2a313e] hover:text-white"
                >
                  Quantize All
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={rootNote}
                  onChange={(e) => setRootNote(Number(e.target.value))}
                  className="h-8 w-14 rounded border border-[#2a303c] bg-[#101318] px-1.5 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  {NOTE_NAMES.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </select>
                <select
                  value={scale}
                  onChange={(e) => setScale(e.target.value as ScaleId)}
                  className="h-8 flex-1 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  {(Object.keys(SCALE_LABELS) as ScaleId[]).map((s) => (
                    <option key={s} value={s}>
                      {SCALE_LABELS[s]}
                    </option>
                  ))}
                </select>
                <div className="flex h-8 items-center rounded border border-[#2a303c] bg-[#101318]">
                  <button
                    type="button"
                    onClick={() => setOctaveOffset((o) => Math.max(-2, o - 1))}
                    className="h-full px-2 font-mono text-xs text-[#b5bcc8] hover:text-white"
                    title="Octave down"
                  >
                    −
                  </button>
                  <span className="min-w-[26px] text-center font-mono text-[11px] tabular-nums text-[#d2d6de]">
                    {octaveOffset > 0 ? `+${octaveOffset}` : octaveOffset}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOctaveOffset((o) => Math.min(2, o + 1))}
                    className="h-full px-2 font-mono text-xs text-[#b5bcc8] hover:text-white"
                    title="Octave up"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Dedicated Live Overdub & Step Recording Strip */}
        <RecordingStrip
          isPlaying={isPlaying}
          recordEnabled={midiSettings.recordFromInput}
          recordMode={midiSettings.recordMode}
          metronomeEnabled={midiSettings.metronomeEnabled}
          thruEnabled={midiSettings.thruEnabled}
          clockSource={midiSettings.clockSource}
          externalBpm={externalBpm}
          activeInputName={
            midiSettings.inputId === ALL_MIDI_INPUTS_ID
              ? midiInputs.length > 0
                ? `All Inputs (${midiInputs.length})`
                : null
              : midiInputs.find((i) => i.id === midiSettings.inputId)?.name ?? null
          }
          activityIn={activityIn}
          activityOut={activityOut}
          lastMidiIn={lastMidiIn}
          selectedStep={selectedStep}
          playheadStep={playheadStep}
          onToggleRecord={() => {
            const next = !midiSettings.recordFromInput;
            updateMidiSettings({ recordFromInput: next });
            showToast(
              next
                ? isPlaying
                  ? 'Live recording armed — play your MiniBrute 2'
                  : 'Step recording armed — play a key to enter a note'
                : 'Recording disarmed'
            );
          }}
          onChangeRecordMode={(mode) => {
            updateMidiSettings({ recordMode: mode });
            showToast(mode === 'overdub' ? 'Overdub mode' : 'Replace mode');
          }}
          onStepBack={() => {
            const prevIdx = (selectedStep - 1 + length) % length;
            setSelectedStep(prevIdx);
            recordStepRef.current = prevIdx;
            setActiveBank(Math.floor(prevIdx / STEPS_PER_BANK));
          }}
          onInsertRest={() => {
            const idx = selectedStep;
            commitSteps((prev) => {
              const next = cloneSteps(prev);
              next[idx] = { ...next[idx], active: false, tie: false };
              return next;
            });
            const nextIdx = (idx + 1) % length;
            setSelectedStep(nextIdx);
            recordStepRef.current = nextIdx;
            setActiveBank(Math.floor(nextIdx / STEPS_PER_BANK));
          }}
          onInsertTie={() => {
            const idx = selectedStep;
            const prevIdx = (idx - 1 + length) % length;
            commitSteps((prev) => {
              const next = cloneSteps(prev);
              const sourceNote = next[prevIdx].active ? next[prevIdx].note : next[idx].note;
              const sourceVel = next[prevIdx].active ? next[prevIdx].velocity : next[idx].velocity;
              if (next[prevIdx].active) {
                next[prevIdx] = { ...next[prevIdx], tie: true, gate: 100 };
              }
              next[idx] = {
                ...next[idx],
                active: true,
                note: sourceNote,
                velocity: sourceVel,
                tie: true,
                gate: 100,
              };
              return next;
            });
            const nextIdx = (idx + 1) % length;
            setSelectedStep(nextIdx);
            recordStepRef.current = nextIdx;
            setActiveBank(Math.floor(nextIdx / STEPS_PER_BANK));
            showToast(`Tied note into Step ${idx + 1}`);
          }}
          onClearActiveStep={() => {
            const target = isPlaying && playheadStep >= 0 ? playheadStep : selectedStep;
            commitSteps((prev) => {
              const next = cloneSteps(prev);
              next[target] = createEmptyStep(next[target].note);
              return next;
            });
            showToast(`Cleared Step ${target + 1}`);
          }}
          onToggleMetronome={() => {
            const next = !midiSettings.metronomeEnabled;
            updateMidiSettings({ metronomeEnabled: next });
            showToast(next ? 'Metronome click on' : 'Metronome click off');
          }}
          onToggleThru={() => {
            const next = !midiSettings.thruEnabled;
            updateMidiSettings({ thruEnabled: next });
            showToast(
              next
                ? 'Soft Thru ON (for MiniBrute 2 Local Control Off)'
                : 'Soft Thru OFF (prevents doubles when Local Control is On)'
            );
          }}
          onChangeClockSource={(source) => {
            updateMidiSettings({ clockSource: source });
            showToast(
              source === 'external'
                ? 'Syncing to external MIDI clock (MiniBrute 2 master)'
                : 'Switched to internal clock'
            );
          }}
          onOpenMidiDrawer={() => setShowMidiDrawer(true)}
        />

        {/* Octave & Stereo Advance Control Bar */}
        <OctaveStereoBar
          settings={advanceSettings}
          liveAutoOctave={liveAutoOctave}
          livePan={livePan}
          onChange={(patch) => setAdvanceSettings((prev) => ({ ...prev, ...patch }))}
          onResetCycle={() => {
            engineRef.current?.resetAutoOctave();
            showToast('Octave advance reset to 0');
          }}
        />

        {/* Multi-Out MIDI Instrument Router */}
        <MultiOutRouterBar
          multiOut={multiOut}
          midiOutputs={midiOutputs}
          primaryOutputId={midiSettings.outputId}
          primaryChannel={midiSettings.channel}
          mainDirection={direction}
          activeTargetIds={activeTargetIds}
          streamStatuses={streamStatuses}
          onChange={setMultiOut}
          onTestTarget={(target: MidiOutputTarget) => {
            const outPort = target.outputId || midiSettings.outputId;
            const testNote = Math.max(12, Math.min(108, 48 + rootNote + target.transpose));
            const testVel = Math.max(1, Math.min(127, Math.round(98 * (target.velocityScale / 100))));
            if (target.ccOverrideEnabled) {
              midiManager.sendCCTo(outPort, target.channel, target.ccNumber, target.ccValue);
            }
            if (outPort) {
              midiManager.sendNoteOnTo(outPort, target.channel, testNote, testVel);
              window.setTimeout(() => {
                midiManager.sendNoteOffTo(outPort, target.channel, testNote);
              }, 240);
            }
            setActiveTargetIds([target.id]);
            window.setTimeout(() => {
              setActiveTargetIds((prev) => prev.filter((id) => id !== target.id));
            }, 260);
            previewSynth.resume().then(() => {
              previewSynth.triggerNote({
                note: testNote,
                velocity: testVel,
                startTime: previewSynth.getContext().currentTime,
                durationSec: 0.22,
              });
            });
            showToast(`Tested ${target.name} (Ch ${target.channel})`);
          }}
        />

        {/* 128-Step Sequence Contour & Bank Selector */}
        <Overview128Strip
          steps={steps}
          length={length}
          activeBank={activeBank}
          playheadStep={playheadStep}
          selectedStep={selectedStep}
          followPlayhead={followPlayhead}
          bankOctaves={bankOctaves}
          onSelectBank={(bank) => {
            setActiveBank(bank);
            if (Math.floor(selectedStep / STEPS_PER_BANK) !== bank) {
              setSelectedStep(bank * STEPS_PER_BANK);
            }
          }}
          onSelectStep={(idx) => setSelectedStep(idx)}
          onToggleFollow={() => setFollowPlayhead((f) => !f)}
          onChangeBankOctave={handleChangeBankOctave}
          onResetBankOctaves={handleResetBankOctaves}
        />

        {/* Bank Controls & Pattern Transform Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#232832] bg-[#13161c] px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveBank((b) => Math.max(0, b - 1))}
              disabled={activeBank === 0}
              className="flex h-7 w-7 items-center justify-center rounded bg-[#1d222b] text-[#c5cbd6] hover:bg-[#2a313e] disabled:opacity-35"
              aria-label="Previous bank"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[128px] text-center font-mono text-xs font-medium tabular-nums text-[#eceef2]">
              Bank {activeBank + 1}/8 · {activeBank * 16 + 1}–{activeBank * 16 + 16}
            </span>
            <button
              type="button"
              onClick={() => setActiveBank((b) => Math.min(7, b + 1))}
              disabled={activeBank === 7}
              className="flex h-7 w-7 items-center justify-center rounded bg-[#1d222b] text-[#c5cbd6] hover:bg-[#2a313e] disabled:opacity-35"
              aria-label="Next bank"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="flex h-7 items-center gap-1 rounded border border-[#2a303c] bg-[#101318] px-1">
              <span className="px-1 text-[10px] font-medium text-[#8b93a1]">
                B{activeBank + 1} Oct
              </span>
              <button
                type="button"
                disabled={activeBankOctave <= -3}
                onClick={() => handleChangeBankOctave(activeBank, activeBankOctave - 1)}
                className="h-5 w-5 rounded font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white disabled:opacity-30"
                title={`Lower Bank ${activeBank + 1} octave`}
              >
                −
              </button>
              <button
                type="button"
                onClick={() => handleChangeBankOctave(activeBank, 0)}
                className={`min-w-[26px] text-center font-mono text-[11px] font-semibold tabular-nums ${
                  activeBankOctave !== 0 ? 'text-[#ff9852]' : 'text-[#c5cbd6]'
                }`}
                title="Click to reset this bank's octave to 0"
              >
                {activeBankOctave > 0 ? `+${activeBankOctave}` : activeBankOctave}
              </button>
              <button
                type="button"
                disabled={activeBankOctave >= 3}
                onClick={() => handleChangeBankOctave(activeBank, activeBankOctave + 1)}
                className="h-5 w-5 rounded font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white disabled:opacity-30"
                title={`Raise Bank ${activeBank + 1} octave`}
              >
                +
              </button>
            </div>

            <div className="mx-1 hidden h-4 w-px bg-[#282e39] sm:block" />

            <button
              type="button"
              onClick={() => rotateSequence(-1)}
              className="rounded bg-[#1d222b] px-2 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              Shift ←
            </button>
            <button
              type="button"
              onClick={() => rotateSequence(1)}
              className="rounded bg-[#1d222b] px-2 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              Shift →
            </button>
            <button
              type="button"
              onClick={() => transposeSequence(-1)}
              className="rounded bg-[#1d222b] px-2 py-1 font-mono text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              −1 st
            </button>
            <button
              type="button"
              onClick={() => transposeSequence(1)}
              className="rounded bg-[#1d222b] px-2 py-1 font-mono text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              +1 st
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCopyBox(activeBank)}
              title="Copy this 16-step box & its octave to paste into any project"
              className="flex items-center gap-1 rounded bg-[#1d222b] px-2.5 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              <Copy className="h-3 w-3" />
              Copy B{activeBank + 1}
            </button>
            <button
              type="button"
              disabled={!boxClipboard}
              onClick={() => handlePasteBox(activeBank)}
              title={
                boxClipboard
                  ? `Paste "${boxClipboard.sourceProject}" Box ${boxClipboard.sourceBank + 1} (Oct ${boxClipboard.boxOctave > 0 ? `+${boxClipboard.boxOctave}` : boxClipboard.boxOctave}) into Box ${activeBank + 1}`
                  : 'Copy a 16-step box first'
              }
              className="flex items-center gap-1 rounded bg-[#1d222b] px-2.5 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-[#ff9852] disabled:opacity-35"
            >
              <ClipboardPaste className="h-3 w-3" />
              Paste B{activeBank + 1}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!showSendBoxPanel && !sendTargetProjectId && userPresets[0]) {
                  setSendTargetProjectId(userPresets[0].id);
                }
                setShowSendBoxPanel((v) => !v);
              }}
              title="Copy this 16-step box directly into another saved project"
              className={`flex items-center gap-1 rounded px-2.5 py-1 text-xs transition-colors ${
                showSendBoxPanel
                  ? 'bg-[#2a1d14] text-[#ffb074] ring-1 ring-inset ring-[#f07623]/60'
                  : 'bg-[#1d222b] text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white'
              }`}
            >
              <ArrowRightLeft className="h-3 w-3" />
              Send Box
            </button>
            <button
              type="button"
              onClick={copyBankToNext}
              disabled={activeBank >= 7}
              className="flex items-center gap-1 rounded bg-[#1d222b] px-2.5 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white disabled:opacity-35"
            >
              Copy → B{Math.min(8, activeBank + 2)}
            </button>
            <button
              type="button"
              onClick={duplicateBankAcross128}
              className="flex items-center gap-1 rounded bg-[#1d222b] px-2.5 py-1 text-xs text-[#c5cbd6] hover:bg-[#282f3c] hover:text-white"
            >
              <Sparkles className="h-3 w-3" />
              Tile to 128
            </button>

            <div className="mx-1 hidden h-4 w-px bg-[#282e39] sm:block" />

            <select
              value={genStyle}
              onChange={(e) =>
                setGenStyle(e.target.value as 'bassline' | 'acid' | 'arpeggio' | 'sparse')
              }
              className="h-7 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#d2d6de] focus:border-[#f07623] focus:outline-none"
            >
              <option value="bassline">Bassline</option>
              <option value="acid">Acid</option>
              <option value="arpeggio">Arpeggio</option>
              <option value="sparse">Sparse</option>
            </select>
            <button
              type="button"
              onClick={handleGenerate}
              className="flex items-center gap-1 rounded bg-[#f07623]/15 px-2.5 py-1 text-xs font-medium text-[#ff9852] ring-1 ring-inset ring-[#f07623]/40 hover:bg-[#f07623]/25"
            >
              <Shuffle className="h-3 w-3" />
              Generate
            </button>

            <button
              type="button"
              onClick={clearCurrentBank}
              className="rounded bg-[#1d222b] px-2 py-1 text-xs text-[#b5bcc8] hover:bg-[#2e2020] hover:text-[#f5a29e]"
            >
              Clear Bank
            </button>
            <button
              type="button"
              onClick={clearAllSteps}
              title="Clear all 128 steps"
              className="flex items-center gap-1 rounded bg-[#1d222b] px-2 py-1 text-xs text-[#b5bcc8] hover:bg-[#2e2020] hover:text-[#f5a29e]"
            >
              <Trash2 className="h-3 w-3" />
              Clear All
            </button>
          </div>
        </div>

        {/* Inline Send 16-Step Box to Another Project Strip */}
        {showSendBoxPanel && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#f07623]/40 bg-[#1a1511] px-3.5 py-2.5 text-xs">
            <span className="text-[#f2b380]">
              Send <strong>Box {activeBank + 1}</strong> ({activeBank * 16 + 1}–{activeBank * 16 + 16}, Oct{' '}
              {activeBankOctave > 0 ? `+${activeBankOctave}` : activeBankOctave}) directly into another project:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {userPresets.length === 0 ? (
                <span className="text-[#9aa2b1]">Save another project first to copy into it.</span>
              ) : (
                <>
                  <select
                    aria-label="Target project"
                    value={sendTargetProjectId}
                    onChange={(e) => setSendTargetProjectId(e.target.value)}
                    className="h-7 rounded border border-[#3a3028] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                  >
                    <option value="">Choose Project...</option>
                    {userPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.length}st)
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Target 16-step box"
                    value={sendTargetBank}
                    onChange={(e) => setSendTargetBank(Number(e.target.value))}
                    className="h-7 rounded border border-[#3a3028] bg-[#101318] px-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                  >
                    {Array.from({ length: 8 }, (_, b) => (
                      <option key={b} value={b}>
                        Box {b + 1} ({b * 16 + 1}–{b * 16 + 16})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSendBoxToProject}
                    className="h-7 rounded bg-[#f07623] px-3 text-xs font-semibold text-[#0e1013] hover:bg-[#ff8c3a]"
                  >
                    Copy to Project
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowSendBoxPanel(false)}
                className="px-2 py-1 text-xs text-[#9aa2b1] hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}

        </>
        )}

        {/* Main Editor: Step Grid, Piano Roll, or Songmaker */}
        {viewMode === 'song' ? (
          <SongmakerView
            song={activeSong}
            savedSongs={savedSongs}
            currentSessionPreset={buildCurrentPreset(sequenceName, '__live_session__')}
            userPresets={userPresets}
            factoryPresets={FACTORY_PRESETS}
            isPlaying={isSongPlaying}
            playhead={songPlayhead}
            onUpdateSong={handleUpdateSong}
            onSaveSong={handleSaveSong}
            onNewSong={handleNewSong}
            onLoadSong={handleLoadSong}
            onDeleteSong={handleDeleteSong}
            onAddClip={handleAddSongClip}
            onInsertClipAt={handleInsertSongClipAt}
            onReorderClip={handleReorderSongClip}
            onUpdateClip={handleUpdateSongClip}
            onMoveClip={handleMoveSongClip}
            onDuplicateClip={handleDuplicateSongClip}
            onRemoveClip={handleRemoveSongClip}
            onClearSongClips={handleClearSongClips}
            onPlayFrom={(idx) => {
              void handlePlaySongFrom(idx);
            }}
            onStop={() => songEngineRef.current?.stop()}
            onLoadClipToEditor={handleLoadClipToEditor}
            onMergeIntoEditor={handleMergeSongIntoEditor}
            onExportSongMidi={handleExportSongMidi}
          />
        ) : viewMode === 'grid' ? (
          <StepGridView
            steps={steps}
            length={length}
            activeBank={activeBank}
            selectedStep={selectedStep}
            playheadStep={playheadStep}
            rootNote={rootNote}
            scale={scale}
            octaveOffset={octaveOffset + activeBankOctave}
            recordMode={midiSettings.recordFromInput}
            onToggleStepActive={handleToggleStepActive}
            onSelectStep={setSelectedStep}
            onUpdateStep={handleUpdateStep}
            onAuditionNote={auditionNote}
          />
        ) : (
          <PianoRollView
            steps={steps}
            length={length}
            activeBank={activeBank}
            selectedStep={selectedStep}
            playheadStep={playheadStep}
            triggeredNote={triggeredNote}
            followPlayhead={followPlayhead}
            rootNote={rootNote}
            scale={scale}
            octaveOffset={octaveOffset + activeBankOctave}
            onUpdateStep={handleUpdateStep}
            onSelectStep={setSelectedStep}
            onAuditionNote={auditionNote}
          />
        )}

        {viewMode !== 'song' && (
          <>
        {/* Live Triggered Note Keyboard (click any key to set selected step's note) */}
        <LiveKeyboardBar
          selectedStep={selectedStep}
          selectedStepNote={steps[selectedStep].note}
          selectedStepActive={steps[selectedStep].active}
          triggeredNote={triggeredNote}
          liveMidiNote={liveMidiNote}
          octaveOffset={octaveOffset + selectedBankOctave}
          rootNote={rootNote}
          scale={scale}
          baseOctave={keyboardBaseOctave}
          autoAdvance={autoAdvance}
          onShiftOctave={(delta) =>
            setKeyboardBaseOctave((o) => Math.max(0, Math.min(5, o + delta)))
          }
          onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
          onPickNote={handleKeyboardPickNote}
        />

        {/* Selected Step Inspector */}
        <StepInspector
          stepIndex={selectedStep}
          step={steps[selectedStep]}
          octaveOffset={octaveOffset + selectedBankOctave}
          hasClipboard={Boolean(clipboardStep)}
          onUpdate={(patch) => handleUpdateStep(selectedStep, patch)}
          onCopy={() => {
            setClipboardStep({ ...steps[selectedStep] });
            showToast(`Copied step ${selectedStep + 1}`);
          }}
          onPaste={() => {
            if (!clipboardStep) return;
            handleUpdateStep(selectedStep, { ...clipboardStep });
            showToast(`Pasted into step ${selectedStep + 1}`);
          }}
          onReset={() => handleUpdateStep(selectedStep, createEmptyStep(36 + rootNote))}
          onAudition={() => {
            const st = steps[selectedStep];
            auditionNote(st.note + (octaveOffset + selectedBankOctave) * 12, st.velocity, st.accent);
          }}
        />
          </>
        )}

        {/* Loop-Synced Analog Audio Recorder */}
        {showAudioRecorder && (
          <AudioRecorderPanel
            connected={audioConnected}
            connecting={audioConnecting}
            error={audioError}
            devices={audioDevices}
            selectedDeviceId={audioDeviceId}
            channels={audioChannels}
            sampleRate={audioSampleRate}
            monitorEnabled={audioMonitor}
            synthEnabled={synthParams.enabled}
            phase={recPhase}
            loopSetting={recLoopSetting}
            autoLoopCount={autoRecordLoopCount}
            tailMs={recTailMs}
            autoStopTransport={recAutoStop}
            progressPct={recProgressPct}
            currentLoop={recCurrentLoop}
            targetLoopTotal={
              recLoopSetting === 'free'
                ? null
                : recLoopSetting === 'auto'
                  ? autoRecordLoopCount
                  : recLoopSetting
            }
            stepInLoop={recStepInLoop}
            sequenceLength={length}
            elapsedSec={recElapsedSec}
            takes={recordedTakes}
            onConnect={(id) => {
              void connectAudioInput(id);
            }}
            onDisconnect={handleDisconnectAudio}
            onRefreshDevices={() => {
              void refreshAudioDevices();
              showToast('Rescanned audio inputs');
            }}
            onChangeDevice={(id) => {
              setAudioDeviceId(id);
              void connectAudioInput(id);
            }}
            onChangeChannels={(ch) => {
              setAudioChannels(ch);
              loopAudioRecorder.setChannels(ch);
            }}
            onToggleMonitor={() => {
              const next = !audioMonitor;
              setAudioMonitor(next);
              loopAudioRecorder.setMonitor(next);
            }}
            onMutePreviewSynth={() => {
              setSynthParams((prev) => ({ ...prev, enabled: false }));
              showToast('Muted internal preview synth');
            }}
            onChangeLoopSetting={setRecLoopSetting}
            onChangeTailMs={setRecTailMs}
            onToggleAutoStop={() => setRecAutoStop((v) => !v)}
            onRecordOrStop={() => {
              void handleRecordOrStopAudio();
            }}
            onCancelArmed={() => {
              recMetaRef.current.phase = 'idle';
              setRecPhase('idle');
            }}
            onRenameTake={handleRenameTake}
            onDownloadTake={handleDownloadTake}
            onDeleteTake={handleDeleteTake}
          />
        )}

        {/* Optional Internal Analog Synth Preview Strip */}
        {showSynthBar && (
          <SynthPreviewBar
            params={synthParams}
            onChange={(patch) => setSynthParams((prev) => ({ ...prev, ...patch }))}
          />
        )}

        {/* Subtle Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 pb-4 text-xs text-[#6d7686]">
          <div className="flex items-center gap-2">
            <span>Shortcuts: Space Play/Stop · R Record · M Metronome · Ctrl+S Save · Ctrl+Z Undo</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowMidiDrawer(true)}
              className="flex items-center gap-1 hover:text-[#c5cbd6]"
            >
              <SlidersHorizontal className="h-3 w-3" />
              MIDI Setup & CC
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleExportMidi}
              className="hover:text-[#ff9852]"
            >
              Export .MID
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="hover:text-[#ff9852]"
            >
              Export .CSV
            </button>
          </div>
        </footer>
      </main>

      {/* Drawers */}
      <MidiConnectionDrawer
        open={showMidiDrawer}
        onClose={() => setShowMidiDrawer(false)}
        midiSupported={midiSupported}
        midiEnabled={midiEnabled}
        midiError={midiError}
        outputs={midiOutputs}
        inputs={midiInputs}
        midiLog={midiLog}
        settings={midiSettings}
        activityIn={activityIn}
        activityOut={activityOut}
        onRequestAccess={connectMidi}
        onRefresh={() => {
          midiManager.refreshPorts();
          syncMidiPorts();
          showToast('Rescanned MIDI ports');
        }}
        onClearLog={() => setMidiLog([])}
        onUpdateSettings={updateMidiSettings}
        onSendTestNote={() => {
          auditionNote(36, 110, true);
          showToast(`Sent ${midiNoteToName(36)} on channel ${midiSettings.channel}`);
        }}
        onSendCC={(cc, value) => {
          midiManager.sendCC(midiSettings.channel, cc, value);
        }}
        onPanic={handlePanic}
      />

      <PresetDrawer
        open={showPresetDrawer}
        onClose={() => setShowPresetDrawer(false)}
        currentName={sequenceName}
        currentLength={length}
        advanceSettings={advanceSettings}
        exportConfig={exportConfig}
        resolvedLoops={resolvedExportLoops}
        factoryPresets={FACTORY_PRESETS}
        userPresets={userPresets}
        savedSongsCount={savedSongs.length}
        onLoadPreset={handleLoadPreset}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onChangeExportConfig={(patch) => setExportConfig((prev) => ({ ...prev, ...patch }))}
        onExportJson={handleExportJson}
        onExportRigBundle={handleExportRigBundle}
        onExportMidi={handleExportMidi}
        onExportCsv={handleExportCsv}
        onImportJson={handleImportJson}
      />

      <QuickStartModal
        open={showQuickStart}
        midiSupported={midiSupported}
        hasMidiOutput={Boolean(selectedOutputName)}
        onClose={() => setShowQuickStart(false)}
        onOpenMidi={() => setShowMidiDrawer(true)}
        onOpenSongmaker={() => setViewMode('song')}
        onOpenLibrary={() => setShowPresetDrawer(true)}
      />

      <OfflineIndicator />

      {/* Lightweight Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md border border-[#3a4252] bg-[#1a1f28] px-4 py-2 text-xs font-medium text-[#eceef2] shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
