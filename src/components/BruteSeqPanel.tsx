import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CircleDot,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  FileJson,
  Grid3X3,
  Layers,
  LayoutGrid,
  ListMusic,
  Mic,
  OctagonAlert,
  PenLine,
  Play,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import {
  AdvanceSettings,
  BRUTE_BANK_COUNT,
  BRUTE_NOTE_NAMES,
  BRUTE_SCALE_INTERVALS,
  BRUTE_SCALE_LABELS,
  BruteCcLane,
  BruteDirection,
  BruteDivision,
  BruteScaleId,
  BruteSequencePreset,
  BruteStep,
  DEFAULT_ADVANCE_SETTINGS,
  DEFAULT_BRUTE_BANK_OCTAVES,
  DEFAULT_MULTI_OUT_SETTINGS,
  MAX_BRUTE_CC_LANES,
  MAX_BRUTE_STEPS,
  MidiOutputTarget,
  MultiOutSettings,
  STEPS_PER_BRUTE_BANK,
  SongArrangement,
  SongClip,
  SongPlayhead,
  bruteNoteToName,
  cloneCcLanes,
  createEmptyBruteStep,
  createEmptyCcLane,
  getAutoLoopCount,
  isNoteInScale,
  normalizeBruteBankOctaves,
  normalizeCcLanes,
  quantizeNoteToScale,
} from '../types/bruteSeq';
import {
  BRUTE_FACTORY_PRESETS,
  cloneBruteSteps,
  exportBruteSeqToMidiBlob,
  generateMusicalPattern,
} from '../data/bruteSeqPresets';
import {
  DeviceParameters,
  MidiPluginEntry,
  MidiPortDevice,
  RoutingMode,
  SoundEngineMode,
} from '../types/midi';
import {
  StreamTargetStatus,
  bruteSeqEngine,
} from '../audio/bruteSeqEngine';
import {
  bruteSeqSongEngine,
  exportSongToMidiBlob,
} from '../audio/bruteSeqSongEngine';
import {
  AudioInputDevice,
  RecordedTake,
  loopAudioRecorder,
} from '../audio/loopAudioRecorder';
import { internalMidiBus } from '../audio/internalMidiBus';
import { liveSynth } from '../audio/liveSynth';
import { OctaveStereoBar } from './bruteseq/OctaveStereoBar';
import { MultiOutRouterBar } from './bruteseq/MultiOutRouterBar';
import { SongmakerView } from './bruteseq/SongmakerView';
import {
  AudioRecorderPanel,
  RecorderLoopSetting,
  RecorderPhase,
} from './bruteseq/AudioRecorderPanel';
import { LiveKeyboardBar } from './bruteseq/LiveKeyboardBar';
import { CcAutomationView } from './bruteseq/CcAutomationView';
import { EuclideanBar, EuclideanSettings } from './bruteseq/EuclideanBar';

const STORAGE_CURRENT_KEY = 'signalhub.bruteseq.current.v1';
const STORAGE_PRESETS_KEY = 'signalhub.bruteseq.presets.v1';
const STORAGE_SONG_KEY = 'signalhub.bruteseq.song.v1';
const STORAGE_SAVED_SONGS_KEY = 'signalhub.bruteseq.savedSongs.v1';
const MAX_HISTORY = 40;

const DIVISIONS: BruteDivision[] = ['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'];
const DIRECTIONS: { id: BruteDirection; label: string }[] = [
  { id: 'forward', label: 'Forward' },
  { id: 'reverse', label: 'Reverse' },
  { id: 'pendulum', label: 'Pendulum' },
  { id: 'random', label: 'Random' },
];
const GEN_STYLES: { id: 'bassline' | 'acid' | 'arpeggio' | 'sparse'; label: string }[] = [
  { id: 'acid', label: 'Acid' },
  { id: 'bassline', label: 'Bassline' },
  { id: 'arpeggio', label: 'Arpeggio' },
  { id: 'sparse', label: 'Sparse' },
];
const LENGTH_PRESETS = [16, 32, 64, 128];
const ALL_MIDI_NOTES = Array.from({ length: 85 }, (_, i) => i + 12);

interface BruteSeqPanelProps {
  outputs: MidiPortDevice[];
  plugins: MidiPluginEntry[];
  deviceParams: Record<string, DeviceParameters>;
  routingMode: RoutingMode;
  soloOutputId: string | null;
  onPanic: () => void;
  onNotify: (msg: string) => void;
}

interface BruteSeqWorkingState {
  id: string;
  name: string;
  bpm: number;
  length: number;
  division: BruteDivision;
  swing: number;
  direction: BruteDirection;
  rootNote: number;
  scale: BruteScaleId;
  octaveOffset: number;
  bankOctaves: number[];
  masterGate: number;
  channel: number;
  targetId: string;
  advance: AdvanceSettings;
  multiOut: MultiOutSettings;
  steps: BruteStep[];
  ccLanes: BruteCcLane[];
}

interface SeqHistoryEntry {
  steps: BruteStep[];
  ccLanes: BruteCcLane[];
}

function createEmptySong(): SongArrangement {
  return {
    id: `song-${Date.now()}`,
    name: 'New Arrangement',
    bpm: 120,
    useClipBpm: false,
    loopSong: true,
    clips: [],
    updatedAt: Date.now(),
  };
}

function presetToWorking(
  preset: BruteSequencePreset,
  targetId = 'internal',
  channel = 1
): BruteSeqWorkingState {
  const paddedSteps = Array.from({ length: MAX_BRUTE_STEPS }, (_, i) => {
    const src = preset.steps[i];
    return src
      ? { ...src, ratchet: src.ratchet ?? 1 }
      : createEmptyBruteStep(36 + (preset.rootNote || 0));
  });
  return {
    id: preset.id,
    name: preset.name,
    bpm: Math.max(30, Math.min(300, preset.bpm || 120)),
    length: Math.max(1, Math.min(MAX_BRUTE_STEPS, preset.length || 16)),
    division: DIVISIONS.includes(preset.division) ? preset.division : '1/16',
    swing: Math.max(0, Math.min(75, preset.swing || 0)),
    direction: preset.direction || 'forward',
    rootNote: Math.max(0, Math.min(11, preset.rootNote || 0)),
    scale: preset.scale in BRUTE_SCALE_LABELS ? preset.scale : 'minor',
    octaveOffset: Math.max(-2, Math.min(2, preset.octaveOffset || 0)),
    bankOctaves: normalizeBruteBankOctaves(preset.bankOctaves),
    masterGate: 1.0,
    channel: Math.max(1, Math.min(16, channel)),
    targetId,
    advance: preset.advance
      ? { ...DEFAULT_ADVANCE_SETTINGS, ...preset.advance }
      : { ...DEFAULT_ADVANCE_SETTINGS },
    multiOut: preset.multiOut
      ? {
          ...preset.multiOut,
          targets: preset.multiOut.targets.map((t) => ({ ...t, banks: [...t.banks] })),
        }
      : {
          ...DEFAULT_MULTI_OUT_SETTINGS,
          targets: DEFAULT_MULTI_OUT_SETTINGS.targets.map((t) => ({ ...t, banks: [...t.banks] })),
        },
    steps: paddedSteps,
    ccLanes: normalizeCcLanes(preset.ccLanes),
  };
}

function loadJsonSafe<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function loadInitialWorking(): BruteSeqWorkingState {
  const parsed = loadJsonSafe<Partial<BruteSeqWorkingState> | null>(STORAGE_CURRENT_KEY, null);
  if (parsed && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
    const base = presetToWorking(
      {
        id: typeof parsed.id === 'string' ? parsed.id : 'brute-session',
        name: typeof parsed.name === 'string' ? parsed.name : 'Custom Pattern',
        bpm: typeof parsed.bpm === 'number' ? parsed.bpm : 120,
        length: typeof parsed.length === 'number' ? parsed.length : 16,
        division: (parsed.division as BruteDivision) ?? '1/16',
        swing: typeof parsed.swing === 'number' ? parsed.swing : 0,
        direction: (parsed.direction as BruteDirection) ?? 'forward',
        rootNote: typeof parsed.rootNote === 'number' ? parsed.rootNote : 0,
        scale: (parsed.scale as BruteScaleId) ?? 'minor',
        octaveOffset: typeof parsed.octaveOffset === 'number' ? parsed.octaveOffset : 0,
        bankOctaves: normalizeBruteBankOctaves(parsed.bankOctaves),
        advance: parsed.advance,
        multiOut: parsed.multiOut,
        steps: parsed.steps as BruteStep[],
        ccLanes: normalizeCcLanes(parsed.ccLanes),
        updatedAt: Date.now(),
      },
      typeof parsed.targetId === 'string' ? parsed.targetId : 'internal',
      typeof parsed.channel === 'number' ? parsed.channel : 1
    );
    base.masterGate =
      typeof parsed.masterGate === 'number' ? Math.max(0.3, Math.min(1.6, parsed.masterGate)) : 1.0;
    return base;
  }
  return presetToWorking(BRUTE_FACTORY_PRESETS[0], 'internal', 1);
}

export const BruteSeqPanel: React.FC<BruteSeqPanelProps> = ({
  outputs,
  plugins,
  deviceParams,
  routingMode,
  soloOutputId,
  onPanic,
  onNotify,
}) => {
  const [workspace, setWorkspace] = useState<'sequencer' | 'songmaker'>('sequencer');
  const [showRecorder, setShowRecorder] = useState(false);

  const [seq, setSeq] = useState<BruteSeqWorkingState>(() => loadInitialWorking());
  const [userPresets, setUserPresets] = useState<BruteSequencePreset[]>(() =>
    loadJsonSafe<BruteSequencePreset[]>(STORAGE_PRESETS_KEY, []).filter(
      (p) => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.steps)
    )
  );
  const [song, setSong] = useState<SongArrangement>(() => {
    const loaded = loadJsonSafe<SongArrangement | null>(STORAGE_SONG_KEY, null);
    return loaded && Array.isArray(loaded.clips) ? loaded : createEmptySong();
  });
  const [savedSongs, setSavedSongs] = useState<SongArrangement[]>(() =>
    loadJsonSafe<SongArrangement[]>(STORAGE_SAVED_SONGS_KEY, []).filter(
      (s) => s && typeof s.id === 'string' && Array.isArray(s.clips)
    )
  );

  const [history, setHistory] = useState<SeqHistoryEntry[]>([]);
  const [future, setFuture] = useState<SeqHistoryEntry[]>([]);

  const [activeBank, setActiveBank] = useState(0);
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'pianoroll' | 'cc'>('grid');
  const [showEuclidean, setShowEuclidean] = useState(false);
  const [euclideanSettings, setEuclideanSettings] = useState<EuclideanSettings>({
    scope: 'bank',
    hits: 5,
    steps: STEPS_PER_BRUTE_BANK,
    rotate: 0,
  });
  const [lastCcValues, setLastCcValues] = useState<Record<string, number>>({});
  const [genStyle, setGenStyle] = useState<'bassline' | 'acid' | 'arpeggio' | 'sparse'>('acid');
  const [bankClipboard, setBankClipboard] = useState<BruteStep[] | null>(null);
  const [rollBaseOctave, setRollBaseOctave] = useState(2);
  const [kbBaseOctave, setKbBaseOctave] = useState(2);
  const [kbAutoAdvance, setKbAutoAdvance] = useState(true);
  const [kbMidiRecord, setKbMidiRecord] = useState(false);
  const [liveMidiNote, setLiveMidiNote] = useState<number | null>(null);
  const [liveMidiDevice, setLiveMidiDevice] = useState<string | null>(null);

  // Live playback telemetry
  const [isPlaying, setIsPlaying] = useState(() => bruteSeqEngine.getIsPlaying());
  const [isSongPlaying, setIsSongPlaying] = useState(() => bruteSeqSongEngine.getIsPlaying());
  const [playheadStep, setPlayheadStep] = useState(-1);
  const [songPlayhead, setSongPlayhead] = useState<SongPlayhead | null>(null);
  const [lastNotePlayed, setLastNotePlayed] = useState<number | null>(null);
  const [liveAutoOctave, setLiveAutoOctave] = useState(0);
  const [livePan, setLivePan] = useState(0);
  const [activeTargetIds, setActiveTargetIds] = useState<string[]>([]);
  const [streamStatuses, setStreamStatuses] = useState<Record<string, StreamTargetStatus>>({});
  const [busEvents, setBusEvents] = useState(() => internalMidiBus.getStats().totalEvents);
  const tapTimesRef = useRef<number[]>([]);

  // Audio Recorder state
  const [recConnected, setRecConnected] = useState(() => loopAudioRecorder.isConnected());
  const [recConnecting, setRecConnecting] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [recDevices, setRecDevices] = useState<AudioInputDevice[]>([]);
  const [recDeviceId, setRecDeviceId] = useState('');
  const [recChannels, setRecChannels] = useState<1 | 2>(2);
  const [recSampleRate, setRecSampleRate] = useState(() => loopAudioRecorder.getSampleRate());
  const [recMonitor, setRecMonitor] = useState(false);
  const [recPhase, setRecPhase] = useState<RecorderPhase>('idle');
  const [recLoopSetting, setRecLoopSetting] = useState<RecorderLoopSetting>('auto');
  const [recTailMs, setRecTailMs] = useState(500);
  const [recAutoStop, setRecAutoStop] = useState(true);
  const [recCurrentLoop, setRecCurrentLoop] = useState(1);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recTakes, setRecTakes] = useState<RecordedTake[]>([]);
  const recPhaseRef = useRef<RecorderPhase>('idle');
  recPhaseRef.current = recPhase;
  const recStartedAtRef = useRef(0);
  const recLoopsDoneRef = useRef(0);
  const recTailTimerRef = useRef<number | null>(null);

  const autoLoopCount = useMemo(
    () => getAutoLoopCount(seq.advance.octaveMode),
    [seq.advance.octaveMode]
  );
  const targetLoopTotal =
    recLoopSetting === 'free'
      ? null
      : recLoopSetting === 'auto'
      ? autoLoopCount
      : recLoopSetting;
  const targetLoopRef = useRef<number | null>(targetLoopTotal);
  targetLoopRef.current = targetLoopTotal;

  const activeHostPlugin = useMemo(() => {
    const entry = Object.values(deviceParams).find((p) => p.activePluginId);
    const id = entry?.activePluginId ?? null;
    return {
      pluginId: id,
      soundMode: (entry?.soundMode ?? 'plugin') as SoundEngineMode,
      plugin: id ? plugins.find((p) => p.id === id) ?? null : null,
    };
  }, [deviceParams, plugins]);

  const allPresets = useMemo(() => [...BRUTE_FACTORY_PRESETS, ...userPresets], [userPresets]);

  const toPresetObject = useCallback((): BruteSequencePreset => {
    return {
      id: seq.id,
      name: seq.name.trim() || 'BruteSeq Pattern',
      bpm: seq.bpm,
      length: seq.length,
      division: seq.division,
      swing: seq.swing,
      direction: seq.direction,
      rootNote: seq.rootNote,
      scale: seq.scale,
      octaveOffset: seq.octaveOffset,
      bankOctaves: [...seq.bankOctaves],
      advance: { ...seq.advance },
      multiOut: {
        ...seq.multiOut,
        targets: seq.multiOut.targets.map((t) => ({ ...t, banks: [...t.banks] })),
      },
      steps: cloneBruteSteps(seq.steps),
      ccLanes: cloneCcLanes(seq.ccLanes),
      updatedAt: Date.now(),
    };
  }, [seq]);

  const currentSessionPreset = useMemo(() => toPresetObject(), [toPresetObject]);

  // Persist session, presets, and song arrangements
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CURRENT_KEY, JSON.stringify(seq));
    } catch {
      // Ignore quota errors
    }
  }, [seq]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(userPresets));
    } catch {
      // Ignore quota errors
    }
  }, [userPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SONG_KEY, JSON.stringify(song));
    } catch {
      // Ignore quota errors
    }
  }, [song]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED_SONGS_KEY, JSON.stringify(savedSongs));
    } catch {
      // Ignore quota errors
    }
  }, [savedSongs]);

  // Live runtime ref for engine ticks
  const runtimeRef = useRef({
    seq,
    song,
    outputs,
    routingMode,
    soloOutputId,
    plugins,
    activePluginId: activeHostPlugin.pluginId,
    activeSoundMode: activeHostPlugin.soundMode,
    recTailMs,
    recAutoStop,
  });
  runtimeRef.current = {
    seq,
    song,
    outputs,
    routingMode,
    soloOutputId,
    plugins,
    activePluginId: activeHostPlugin.pluginId,
    activeSoundMode: activeHostPlugin.soundMode,
    recTailMs,
    recAutoStop,
  };

  const followRef = useRef(followPlayhead);
  followRef.current = followPlayhead;

  const finalizeRecording = useCallback(
    (stopTransportAfter: boolean) => {
      if (recTailTimerRef.current !== null) {
        window.clearTimeout(recTailTimerRef.current);
        recTailTimerRef.current = null;
      }
      const r = runtimeRef.current;
      const take = loopAudioRecorder.stopCapture({
        name: `${r.seq.name || 'Take'} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        loops: targetLoopRef.current,
        lengthSteps: r.seq.length,
        bpm: r.seq.bpm,
      });
      setRecPhase('idle');
      setRecCurrentLoop(1);
      setRecElapsedSec(0);
      recLoopsDoneRef.current = 0;
      if (take) {
        setRecTakes((prev) => [take, ...prev]);
        onNotify(`Saved WAV take "${take.name}"`);
      }
      if (stopTransportAfter && bruteSeqEngine.getIsPlaying()) {
        bruteSeqEngine.stop();
      }
    },
    [onNotify]
  );

  // Configure sequencer engine (persists playback across SignalHub tab switches)
  useEffect(() => {
    bruteSeqEngine.configure({
      getState: () => {
        const r = runtimeRef.current;
        return {
          steps: r.seq.steps,
          length: r.seq.length,
          bpm: r.seq.bpm,
          division: r.seq.division,
          swing: r.seq.swing,
          direction: r.seq.direction,
          octaveOffset: r.seq.octaveOffset,
          bankOctaves: r.seq.bankOctaves,
          masterGate: r.seq.masterGate,
          channel: r.seq.channel,
          targetId: r.seq.targetId,
          advance: r.seq.advance,
          multiOut: r.seq.multiOut,
          ccLanes: r.seq.ccLanes,
          allOutputs: r.outputs,
          routingMode: r.routingMode,
          soloOutputId: r.soloOutputId,
          plugins: r.plugins,
          activePluginId: r.activePluginId,
          activeSoundMode: r.activeSoundMode,
        };
      },
      onTick: (ev) => {
        setPlayheadStep(ev.stepIdx);
        setLastNotePlayed(ev.notePlayed);
        setLiveAutoOctave(ev.liveAutoOctave);
        setLivePan(ev.livePan);
        setActiveTargetIds(ev.activeTargetIds);
        setStreamStatuses(ev.streamStatuses);
        if (ev.ccLastSent) {
          setLastCcValues(ev.ccLastSent);
        }
        if (followRef.current && ev.stepIdx >= 0) {
          setActiveBank(Math.floor(ev.stepIdx / STEPS_PER_BRUTE_BANK));
        }

        // Loop-synced WAV recorder state machine
        const phase = recPhaseRef.current;
        if (phase === 'armed' && ev.stepIdx === 0) {
          loopAudioRecorder.startCapture();
          recStartedAtRef.current = performance.now();
          recLoopsDoneRef.current = 0;
          setRecCurrentLoop(1);
          setRecPhase('recording');
        } else if (phase === 'recording') {
          setRecElapsedSec((performance.now() - recStartedAtRef.current) / 1000);
          if (ev.wrappedToStart) {
            recLoopsDoneRef.current += 1;
            const total = targetLoopRef.current;
            if (total !== null && recLoopsDoneRef.current >= total) {
              const tail = runtimeRef.current.recTailMs;
              const autoStop = runtimeRef.current.recAutoStop;
              if (tail > 0) {
                setRecPhase('tail');
                recTailTimerRef.current = window.setTimeout(
                  () => finalizeRecording(autoStop),
                  tail
                );
              } else {
                finalizeRecording(autoStop);
              }
            } else {
              setRecCurrentLoop(recLoopsDoneRef.current + 1);
            }
          }
        }
      },
      onPlayingChange: (playing) => {
        setIsPlaying(playing);
      },
    });
    setIsPlaying(bruteSeqEngine.getIsPlaying());
  }, [finalizeRecording]);

  // Configure song engine
  useEffect(() => {
    bruteSeqSongEngine.configure({
      getSong: () => runtimeRef.current.song,
      getContext: () => {
        const r = runtimeRef.current;
        return {
          targetId: r.seq.targetId,
          channel: r.seq.channel,
          allOutputs: r.outputs,
          routingMode: r.routingMode,
          soloOutputId: r.soloOutputId,
          plugins: r.plugins,
          activePluginId: r.activePluginId,
          activeSoundMode: r.activeSoundMode,
        };
      },
      onPlayhead: (ph) => {
        setSongPlayhead(ph);
        if (ph?.note !== null && ph?.note !== undefined) setLastNotePlayed(ph.note);
      },
      onPlayingChange: (playing) => setIsSongPlaying(playing),
    });
    setIsSongPlaying(bruteSeqSongEngine.getIsPlaying());
  }, []);

  // Poll internal bus count
  useEffect(() => {
    const id = window.setInterval(() => {
      setBusEvents(internalMidiBus.getStats().totalEvents);
    }, 350);
    return () => window.clearInterval(id);
  }, []);

  const pushUndoSnapshot = useCallback((prev: BruteSeqWorkingState) => {
    const snapshot: SeqHistoryEntry = {
      steps: cloneBruteSteps(prev.steps),
      ccLanes: cloneCcLanes(prev.ccLanes),
    };
    setHistory((h) => {
      const next = [...h, snapshot];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
    setFuture([]);
  }, []);

  const commitSteps = useCallback(
    (mutator: (prev: BruteStep[]) => BruteStep[]) => {
      setSeq((prev) => {
        pushUndoSnapshot(prev);
        return { ...prev, steps: mutator(cloneBruteSteps(prev.steps)) };
      });
    },
    [pushUndoSnapshot]
  );

  const commitCcLanes = useCallback(
    (mutator: (prev: BruteCcLane[]) => BruteCcLane[]) => {
      setSeq((prev) => {
        pushUndoSnapshot(prev);
        return { ...prev, ccLanes: mutator(cloneCcLanes(prev.ccLanes)) };
      });
    },
    [pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setSeq((cur) => {
        setFuture((f) => [
          { steps: cloneBruteSteps(cur.steps), ccLanes: cloneCcLanes(cur.ccLanes) },
          ...f.slice(0, MAX_HISTORY - 1),
        ]);
        return { ...cur, steps: previous.steps, ccLanes: previous.ccLanes };
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const nextEntry = f[0];
      setSeq((cur) => {
        setHistory((h) => [
          ...h.slice(-(MAX_HISTORY - 1)),
          { steps: cloneBruteSteps(cur.steps), ccLanes: cloneCcLanes(cur.ccLanes) },
        ]);
        return { ...cur, steps: nextEntry.steps, ccLanes: nextEntry.ccLanes };
      });
      return f.slice(1);
    });
  }, []);

  const updateStep = useCallback(
    (idx: number, patch: Partial<BruteStep>, recordHistory = true) => {
      if (recordHistory) {
        commitSteps((steps) => {
          steps[idx] = { ...steps[idx], ...patch };
          return steps;
        });
      } else {
        setSeq((prev) => {
          const steps = cloneBruteSteps(prev.steps);
          steps[idx] = { ...steps[idx], ...patch };
          return { ...prev, steps };
        });
      }
    },
    [commitSteps]
  );

  const nudgeStepPitch = useCallback(
    (stepIdx: number, delta: number) => {
      const step = seq.steps[stepIdx];
      if (!step) return;
      let nextNote = Math.max(12, Math.min(96, step.note + delta));
      if (seq.scale !== 'chromatic' && Math.abs(delta) === 1) {
        const dir = delta > 0 ? 1 : -1;
        while (nextNote >= 12 && nextNote <= 96 && !isNoteInScale(nextNote, seq.rootNote, seq.scale)) {
          nextNote += dir;
        }
        nextNote = Math.max(12, Math.min(96, nextNote));
      }
      updateStep(stepIdx, { note: nextNote, active: true });
      liveSynth.unlock();
      const bankOct = seq.bankOctaves[Math.floor(stepIdx / STEPS_PER_BRUTE_BANK)] ?? 0;
      internalMidiBus.sendNoteToPlugin(
        seq.channel,
        Math.max(12, Math.min(108, nextNote + (seq.octaveOffset + bankOct) * 12)),
        step.accent ? Math.min(127, step.velocity + 20) : step.velocity,
        160,
        activeHostPlugin.soundMode,
        activeHostPlugin.plugin,
        'BruteSeq Audition'
      );
    },
    [seq, updateStep, activeHostPlugin]
  );

  const encodeNoteToSelectedStep = useCallback(
    (note: number, velocity?: number, shouldAudition = true) => {
      const clampedNote = Math.max(12, Math.min(96, Math.round(note)));
      const targetIdx = selectedStepIdx;
      const patch: Partial<BruteStep> = { active: true, note: clampedNote };
      if (velocity !== undefined) {
        patch.velocity = Math.max(1, Math.min(127, Math.round(velocity)));
      }
      updateStep(targetIdx, patch);

      if (shouldAudition) {
        liveSynth.unlock();
        const bankOct = seq.bankOctaves[Math.floor(targetIdx / STEPS_PER_BRUTE_BANK)] ?? 0;
        const target = seq.targetId;
        const specificPluginId = target.startsWith('plugin:') ? target.slice('plugin:'.length) : null;
        const plugin = specificPluginId
          ? plugins.find((p) => p.id === specificPluginId) ?? null
          : activeHostPlugin.plugin;
        const mode: SoundEngineMode = plugin?.soundMode ?? activeHostPlugin.soundMode ?? 'plugin';
        internalMidiBus.sendNoteToPlugin(
          seq.channel,
          Math.max(12, Math.min(108, clampedNote + (seq.octaveOffset + bankOct) * 12)),
          velocity ?? seq.steps[targetIdx]?.velocity ?? 100,
          180,
          mode,
          plugin,
          'Live Keyboard'
        );
      }

      if (kbAutoAdvance) {
        const len = Math.max(1, Math.min(MAX_BRUTE_STEPS, seq.length));
        const nextIdx = (targetIdx + 1) % len;
        setSelectedStepIdx(nextIdx);
        const nextBank = Math.floor(nextIdx / STEPS_PER_BRUTE_BANK);
        if (nextBank !== activeBank) {
          setActiveBank(nextBank);
        }
      }
    },
    [
      selectedStepIdx,
      updateStep,
      seq.bankOctaves,
      seq.targetId,
      seq.channel,
      seq.octaveOffset,
      seq.steps,
      seq.length,
      plugins,
      activeHostPlugin,
      kbAutoAdvance,
      activeBank,
    ]
  );

  // Keep latest hardware-MIDI encoding callback in a ref so subscription stays zero-overhead
  const hwEncodeRef = useRef({
    kbMidiRecord,
    workspace,
    octaveOffset: seq.octaveOffset,
    encodeNoteToSelectedStep,
  });
  hwEncodeRef.current = {
    kbMidiRecord,
    workspace,
    octaveOffset: seq.octaveOffset,
    encodeNoteToSelectedStep,
  };

  useEffect(() => {
    const unsubscribe = internalMidiBus.subscribeHardwareNote((ev) => {
      if (ev.type === 'noteOn') {
        setLiveMidiNote(ev.note);
        setLiveMidiDevice(ev.deviceName);
        const cur = hwEncodeRef.current;
        if (cur.workspace === 'sequencer' && cur.kbMidiRecord) {
          // Physical MIDI note already triggered liveSynth in App.tsx — encode without double-triggering
          cur.encodeNoteToSelectedStep(ev.note - cur.octaveOffset * 12, ev.velocity, false);
        }
      } else {
        setLiveMidiNote((prev) => (prev === ev.note ? null : prev));
      }
    });
    return unsubscribe;
  }, []);

  const auditionNote = useCallback(
    (note: number, velocity = 100, gateMs = 200) => {
      liveSynth.unlock();
      const target = seq.targetId;
      const specificPluginId = target.startsWith('plugin:') ? target.slice('plugin:'.length) : null;
      const plugin = specificPluginId
        ? plugins.find((p) => p.id === specificPluginId) ?? null
        : activeHostPlugin.plugin;
      const mode: SoundEngineMode = plugin?.soundMode ?? activeHostPlugin.soundMode ?? 'plugin';
      internalMidiBus.sendNoteToPlugin(
        seq.channel,
        note,
        velocity,
        gateMs,
        mode,
        plugin,
        'BruteSeq Audition'
      );
      setLastNotePlayed(note);
    },
    [seq.targetId, seq.channel, plugins, activeHostPlugin]
  );

  const handleToggleWrite = useCallback(() => {
    setKbMidiRecord((prev) => {
      const next = !prev;
      onNotify(
        next
          ? 'Write armed — played MIDI notes will record into steps'
          : 'Write OFF — live MIDI plays in tandem without overwriting steps'
      );
      return next;
    });
  }, [onNotify]);

  const handleTogglePlay = useCallback(() => {
    if (bruteSeqEngine.getIsPlaying()) {
      bruteSeqEngine.stop();
    } else {
      bruteSeqSongEngine.stop();
      liveSynth.unlock();
      bruteSeqEngine.start();
    }
  }, []);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const bpm = Math.max(30, Math.min(300, Math.round(60_000 / (sum / (recent.length - 1)))));
      setSeq((prev) => ({ ...prev, bpm }));
    }
  }, []);

  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const found = allPresets.find((p) => p.id === presetId);
      if (!found) return;
      setHistory([]);
      setFuture([]);
      setSeq(presetToWorking(found, seq.targetId, seq.channel));
      setActiveBank(0);
      setSelectedStepIdx(0);
      onNotify(`Loaded BruteSeq preset "${found.name}"`);
    },
    [allPresets, seq.targetId, seq.channel, onNotify]
  );

  const handleSavePreset = useCallback(() => {
    const now = Date.now();
    const preset = toPresetObject();
    preset.id = seq.id.startsWith('brute-user-') ? seq.id : `brute-user-${now}`;
    preset.updatedAt = now;
    setUserPresets((prev) => {
      const idx = prev.findIndex((p) => p.id === preset.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = preset;
        return copy;
      }
      return [preset, ...prev];
    });
    setSeq((prev) => ({ ...prev, id: preset.id, name: preset.name }));
    onNotify(`Saved "${preset.name}" to BruteSeq presets`);
  }, [seq.id, toPresetObject, onNotify]);

  const handleNewPattern = useCallback(() => {
    setHistory([]);
    setFuture([]);
    setSeq((prev) => ({
      ...prev,
      id: `brute-user-${Date.now()}`,
      name: 'New Pattern',
      length: 16,
      bankOctaves: [...DEFAULT_BRUTE_BANK_OCTAVES],
      steps: Array.from({ length: MAX_BRUTE_STEPS }, () => createEmptyBruteStep(36 + prev.rootNote)),
      ccLanes: [],
    }));
    setActiveBank(0);
    setSelectedStepIdx(0);
    setLastCcValues({});
    onNotify('Created blank 128-step pattern');
  }, [onNotify]);

  const handleExportMidi = useCallback(() => {
    const preset = toPresetObject();
    const blob = exportBruteSeqToMidiBlob(preset, seq.channel);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'bruteseq'}.mid`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported MIDI file "${a.download}"`);
  }, [toPresetObject, seq.channel, onNotify]);

  const handleExportJson = useCallback(() => {
    const preset = toPresetObject();
    const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'bruteseq'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported JSON "${a.download}"`);
  }, [toPresetObject, onNotify]);

  // Multi-Out test target
  const handleTestMultiOutTarget = useCallback(
    (target: MidiOutputTarget) => {
      liveSynth.unlock();
      bruteSeqEngine.testTarget(
        {
          steps: seq.steps,
          length: seq.length,
          bpm: seq.bpm,
          division: seq.division,
          swing: seq.swing,
          direction: seq.direction,
          octaveOffset: seq.octaveOffset,
          bankOctaves: seq.bankOctaves,
          masterGate: seq.masterGate,
          channel: seq.channel,
          targetId: seq.targetId,
          advance: seq.advance,
          multiOut: seq.multiOut,
          allOutputs: outputs,
          routingMode,
          soloOutputId,
          plugins,
          activePluginId: activeHostPlugin.pluginId,
          activeSoundMode: activeHostPlugin.soundMode,
        },
        target
      );
    },
    [seq, outputs, routingMode, soloOutputId, plugins, activeHostPlugin]
  );

  // Recorder handlers
  const handleRecConnect = useCallback(
    async (deviceId?: string) => {
      setRecConnecting(true);
      setRecError(null);
      try {
        const res = await loopAudioRecorder.connect(deviceId, recChannels, recMonitor);
        setRecConnected(true);
        setRecSampleRate(res.sampleRate);
        setRecDevices(res.devices);
        if (deviceId) setRecDeviceId(deviceId);
        else if (res.devices[0]) setRecDeviceId(res.devices[0].deviceId);
      } catch (err) {
        setRecError(err instanceof Error ? err.message : 'Could not access audio input.');
      } finally {
        setRecConnecting(false);
      }
    },
    [recChannels, recMonitor]
  );

  const handleRecRecordOrStop = useCallback(async () => {
    if (!loopAudioRecorder.isConnected()) {
      await handleRecConnect(recDeviceId || undefined);
      if (!loopAudioRecorder.isConnected()) return;
    }
    if (recPhase === 'recording') {
      finalizeRecording(false);
      return;
    }
    if (recPhase === 'idle') {
      setRecPhase('armed');
      if (!bruteSeqEngine.getIsPlaying()) {
        bruteSeqSongEngine.stop();
        liveSynth.unlock();
        bruteSeqEngine.start();
      }
    }
  }, [handleRecConnect, recDeviceId, recPhase, finalizeRecording]);

  // Songmaker handlers
  const createClipFromPreset = (preset: BruteSequencePreset, startBank?: number): SongClip => ({
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    presetId: preset.id,
    label: startBank !== undefined ? `${preset.name} · B${startBank + 1}` : preset.name,
    snapshot: {
      ...preset,
      bankOctaves: [...normalizeBruteBankOctaves(preset.bankOctaves)],
      steps: cloneBruteSteps(preset.steps),
    },
    startBank,
    endBank: startBank,
    repeats: 1,
    octaveShift: 0,
    muted: false,
  });

  const handleMergeSongIntoEditor = useCallback(() => {
    const merged: BruteStep[] = [];
    for (const clip of song.clips) {
      if (clip.muted) continue;
      const start = clip.startBank !== undefined ? clip.startBank * STEPS_PER_BRUTE_BANK : 0;
      const len =
        clip.startBank !== undefined
          ? STEPS_PER_BRUTE_BANK
          : Math.max(1, Math.min(MAX_BRUTE_STEPS, clip.snapshot.length));
      const bankOcts = normalizeBruteBankOctaves(clip.snapshot.bankOctaves);
      for (let r = 0; r < Math.max(1, clip.repeats); r++) {
        for (let i = 0; i < len && merged.length < MAX_BRUTE_STEPS; i++) {
          const absIdx = start + i;
          const st = clip.snapshot.steps[absIdx] ?? createEmptyBruteStep(36);
          const bOct = bankOcts[Math.floor(absIdx / STEPS_PER_BRUTE_BANK)] ?? 0;
          merged.push({
            ...st,
            note: Math.max(12, Math.min(96, st.note + (bOct + clip.octaveShift) * 12)),
          });
        }
      }
    }
    if (merged.length === 0) return;
    while (merged.length < MAX_BRUTE_STEPS) merged.push(createEmptyBruteStep(36));
    setSeq((prev) => ({
      ...prev,
      name: `${song.name || 'Merged Song'}`,
      length: Math.max(16, Math.min(MAX_BRUTE_STEPS, merged.findLastIndex((s) => s.active) + 1 || 16)),
      bankOctaves: [...DEFAULT_BRUTE_BANK_OCTAVES],
      steps: merged,
    }));
    setWorkspace('sequencer');
    onNotify('Merged active Songmaker clips into 128-step editor');
  }, [song, onNotify]);

  // Bank tools
  const bankStart = activeBank * STEPS_PER_BRUTE_BANK;
  const bankEnd = bankStart + STEPS_PER_BRUTE_BANK;

  const handleShiftBank = (dir: -1 | 1) => {
    commitSteps((steps) => {
      const slice = steps.slice(bankStart, bankEnd);
      if (dir === -1) {
        const first = slice.shift();
        if (first) slice.push(first);
      } else {
        const last = slice.pop();
        if (last) slice.unshift(last);
      }
      steps.splice(bankStart, STEPS_PER_BRUTE_BANK, ...slice);
      return steps;
    });
  };

  const handleTransposeBank = (semitones: number) => {
    commitSteps((steps) => {
      for (let i = bankStart; i < bankEnd; i++) {
        steps[i].note = Math.max(12, Math.min(96, steps[i].note + semitones));
      }
      return steps;
    });
  };

  const handleCopyBank = () => {
    setBankClipboard(cloneBruteSteps(seq.steps.slice(bankStart, bankEnd)));
    onNotify(`Copied Bank B${activeBank + 1}`);
  };

  const handlePasteBank = () => {
    if (!bankClipboard) {
      onNotify('Copy a bank first');
      return;
    }
    commitSteps((steps) => {
      for (let i = 0; i < STEPS_PER_BRUTE_BANK; i++) {
        steps[bankStart + i] = { ...bankClipboard[i] };
      }
      return steps;
    });
    onNotify(`Pasted into Bank B${activeBank + 1}`);
  };

  const handleCopyToNextBank = () => {
    if (activeBank >= BRUTE_BANK_COUNT - 1) return;
    const nextBank = activeBank + 1;
    const nextStart = nextBank * STEPS_PER_BRUTE_BANK;
    commitSteps((steps) => {
      for (let i = 0; i < STEPS_PER_BRUTE_BANK; i++) {
        steps[nextStart + i] = { ...steps[bankStart + i] };
      }
      return steps;
    });
    if (seq.length < nextStart + STEPS_PER_BRUTE_BANK) {
      setSeq((prev) => ({ ...prev, length: nextStart + STEPS_PER_BRUTE_BANK }));
    }
    setActiveBank(nextBank);
    onNotify(`Copied B${activeBank + 1} → B${nextBank + 1}`);
  };

  const handleTileTo128 = () => {
    commitSteps((steps) => {
      const source = cloneBruteSteps(steps.slice(bankStart, bankEnd));
      for (let i = 0; i < MAX_BRUTE_STEPS; i++) {
        steps[i] = { ...source[i % STEPS_PER_BRUTE_BANK] };
      }
      return steps;
    });
    setSeq((prev) => ({ ...prev, length: MAX_BRUTE_STEPS }));
    onNotify(`Tiled B${activeBank + 1} across all 128 steps`);
  };

  const handleGenerateBank = () => {
    const generated = generateMusicalPattern({
      length: STEPS_PER_BRUTE_BANK,
      rootNote: seq.rootNote,
      scale: seq.scale,
      style: genStyle,
    });
    commitSteps((steps) => {
      for (let i = 0; i < STEPS_PER_BRUTE_BANK; i++) {
        steps[bankStart + i] = { ...generated[i], ratchet: 1 };
      }
      return steps;
    });
    onNotify(`Generated ${genStyle} pattern in B${activeBank + 1}`);
  };

  // CC automation lane handlers
  const handleAddCcLane = useCallback(
    (cc: number, label?: string) => {
      if (seq.ccLanes.length >= MAX_BRUTE_CC_LANES) {
        onNotify(`Maximum of ${MAX_BRUTE_CC_LANES} CC lanes reached`);
        return;
      }
      const lane = createEmptyCcLane(cc, label, 64);
      commitCcLanes((lanes) => [...lanes, lane]);
      onNotify(`Added ${lane.label} (CC ${lane.cc}) lane`);
    },
    [seq.ccLanes.length, commitCcLanes, onNotify]
  );

  const handleRemoveCcLane = useCallback(
    (laneId: string) => {
      commitCcLanes((lanes) => lanes.filter((l) => l.id !== laneId));
      setLastCcValues((prev) => {
        const next = { ...prev };
        delete next[laneId];
        return next;
      });
      onNotify('Removed CC lane');
    },
    [commitCcLanes, onNotify]
  );

  const handleUpdateCcLaneMeta = useCallback(
    (
      laneId: string,
      patch: Partial<Pick<BruteCcLane, 'cc' | 'label' | 'muted' | 'smooth' | 'channelOverride'>>
    ) => {
      commitCcLanes((lanes) =>
        lanes.map((l) => (l.id === laneId ? { ...l, ...patch } : l))
      );
    },
    [commitCcLanes]
  );

  const handleBeginCcDrag = useCallback(() => {
    pushUndoSnapshot(runtimeRef.current.seq);
  }, [pushUndoSnapshot]);

  const handlePaintCcStep = useCallback((laneId: string, absIdx: number, value: number) => {
    const clampedVal = Math.max(0, Math.min(127, Math.round(value)));
    setSeq((prev) => {
      const lanes = prev.ccLanes.map((l) => {
        if (l.id !== laneId) return l;
        const steps = l.steps.slice();
        steps[absIdx] = { active: true, value: clampedVal };
        return { ...l, steps };
      });
      return { ...prev, ccLanes: lanes };
    });
  }, []);

  const handleToggleCcStep = useCallback(
    (laneId: string, absIdx: number) => {
      commitCcLanes((lanes) =>
        lanes.map((l) => {
          if (l.id !== laneId) return l;
          const steps = l.steps.slice();
          const cur = steps[absIdx] ?? { active: false, value: 64 };
          steps[absIdx] = { ...cur, active: !cur.active };
          return { ...l, steps };
        })
      );
    },
    [commitCcLanes]
  );

  const handleApplyCcShape = useCallback(
    (
      laneId: string,
      shape: 'rampUp' | 'rampDown' | 'triangle' | 'random' | 'clear'
    ) => {
      commitCcLanes((lanes) =>
        lanes.map((l) => {
          if (l.id !== laneId) return l;
          const steps = l.steps.slice();
          for (let i = 0; i < STEPS_PER_BRUTE_BANK; i++) {
            const absIdx = bankStart + i;
            if (shape === 'clear') {
              steps[absIdx] = { ...steps[absIdx], active: false };
            } else if (shape === 'rampUp') {
              steps[absIdx] = {
                active: true,
                value: Math.round((i / (STEPS_PER_BRUTE_BANK - 1)) * 127),
              };
            } else if (shape === 'rampDown') {
              steps[absIdx] = {
                active: true,
                value: Math.round((1 - i / (STEPS_PER_BRUTE_BANK - 1)) * 127),
              };
            } else if (shape === 'triangle') {
              const half = (STEPS_PER_BRUTE_BANK - 1) / 2;
              const dist = 1 - Math.abs(i - half) / half;
              steps[absIdx] = { active: true, value: Math.round(dist * 127) };
            } else {
              steps[absIdx] = {
                active: true,
                value: Math.round(Math.random() * 127),
              };
            }
          }
          return { ...l, steps };
        })
      );
      onNotify(
        shape === 'clear'
          ? `Cleared CC lane locks in B${activeBank + 1}`
          : `Applied ${shape} shape to CC lane in B${activeBank + 1}`
      );
    },
    [commitCcLanes, bankStart, activeBank, onNotify]
  );

  // Euclidean generator apply handlers
  const handleApplyEuclideanMask = useCallback(
    (pattern: boolean[], scope: 'bank' | 'full') => {
      if (pattern.length === 0) return;
      commitSteps((steps) => {
        if (scope === 'bank') {
          for (let i = 0; i < STEPS_PER_BRUTE_BANK; i++) {
            const absIdx = bankStart + i;
            steps[absIdx] = {
              ...steps[absIdx],
              active: Boolean(pattern[i % pattern.length]),
            };
          }
        } else {
          const len = Math.max(1, Math.min(MAX_BRUTE_STEPS, seq.length));
          for (let i = 0; i < len; i++) {
            steps[i] = {
              ...steps[i],
              active: Boolean(pattern[i % pattern.length]),
            };
          }
        }
        return steps;
      });
      const hits = pattern.filter(Boolean).length;
      onNotify(
        `Applied Euclidean rhythm (${hits}/${pattern.length}) to ${
          scope === 'bank' ? `B${activeBank + 1}` : `full ${seq.length} steps`
        }`
      );
    },
    [commitSteps, bankStart, seq.length, activeBank, onNotify]
  );

  const handleApplyEuclideanNotes = useCallback(
    (pattern: boolean[], scope: 'bank' | 'full') => {
      if (pattern.length === 0) return;
      const intervals = BRUTE_SCALE_INTERVALS[seq.scale];
      const baseNote = 36 + seq.rootNote;
      commitSteps((steps) => {
        const total =
          scope === 'bank'
            ? STEPS_PER_BRUTE_BANK
            : Math.max(1, Math.min(MAX_BRUTE_STEPS, seq.length));
        const offset = scope === 'bank' ? bankStart : 0;
        let hitCounter = 0;
        for (let i = 0; i < total; i++) {
          const absIdx = offset + i;
          const isHit = Boolean(pattern[i % pattern.length]);
          if (!isHit) {
            steps[absIdx] = createEmptyBruteStep(baseNote);
          } else {
            const deg = intervals[hitCounter % intervals.length];
            const octJump = hitCounter % 5 === 3 ? 12 : 0;
            const accent = hitCounter % 3 === 0;
            steps[absIdx] = {
              active: true,
              note: Math.max(12, Math.min(96, baseNote + deg + octJump)),
              velocity: accent ? 116 : 86 + (hitCounter % 3) * 8,
              gate: accent ? 70 : 56,
              accent,
              slide: false,
              tie: false,
              probability: 100,
              ratchet: 1,
            };
            hitCounter += 1;
          }
        }
        return steps;
      });
      const hits = pattern.filter(Boolean).length;
      onNotify(
        `Generated Euclidean notes (${hits}/${pattern.length}) in ${
          scope === 'bank' ? `B${activeBank + 1}` : `full ${seq.length} steps`
        }`
      );
    },
    [commitSteps, seq.scale, seq.rootNote, seq.length, bankStart, activeBank, onNotify]
  );

  const handleClearBank = () => {
    commitSteps((steps) => {
      for (let i = bankStart; i < bankEnd; i++) {
        steps[i] = createEmptyBruteStep(36 + seq.rootNote);
      }
      return steps;
    });
    onNotify(`Cleared Bank B${activeBank + 1}`);
  };

  const handleClearAll = () => {
    commitSteps(() =>
      Array.from({ length: MAX_BRUTE_STEPS }, () => createEmptyBruteStep(36 + seq.rootNote))
    );
    onNotify('Cleared all 128 steps');
  };

  const handleQuantizeAll = () => {
    commitSteps((steps) => {
      for (let i = 0; i < steps.length; i++) {
        steps[i].note = quantizeNoteToScale(steps[i].note, seq.rootNote, seq.scale);
      }
      return steps;
    });
    onNotify(`Quantized all steps to ${BRUTE_NOTE_NAMES[seq.rootNote]} ${BRUTE_SCALE_LABELS[seq.scale]}`);
  };

  const handleBankOctave = (bankIdx: number, delta: number) => {
    setSeq((prev) => {
      const nextOcts = normalizeBruteBankOctaves(prev.bankOctaves);
      nextOcts[bankIdx] = Math.max(-3, Math.min(3, nextOcts[bankIdx] + delta));
      return { ...prev, bankOctaves: nextOcts };
    });
  };

  const selectedStep = seq.steps[selectedStepIdx] ?? createEmptyBruteStep(36);
  const currentBankSteps = seq.steps.slice(bankStart, bankEnd);
  const rollNotes = useMemo(() => {
    const start = Math.max(12, Math.min(72, (rollBaseOctave + 1) * 12));
    return Array.from({ length: 24 }, (_, i) => start + 23 - i);
  }, [rollBaseOctave]);

  const targetSummary = useMemo(() => {
    if (seq.multiOut.enabled) return `Multi-Out (${seq.multiOut.targets.filter((t) => t.enabled && !t.muted).length})`;
    if (seq.targetId === 'internal') {
      return activeHostPlugin.plugin ? activeHostPlugin.plugin.name : 'Internal Plugin Host';
    }
    if (seq.targetId === 'internal+all') return 'Internal + All MIDI Out';
    if (seq.targetId.startsWith('plugin:')) {
      return plugins.find((pl) => pl.id === seq.targetId.slice(7))?.name ?? 'Plugin';
    }
    if (seq.targetId === 'all') return 'All Hardware MIDI Out';
    if (seq.targetId === 'solo') return 'Solo Output';
    return outputs.find((o) => o.id === seq.targetId)?.name ?? 'Output';
  }, [seq.multiOut, seq.targetId, activeHostPlugin.plugin, plugins, outputs]);

  const recProgressPct = useMemo(() => {
    if (targetLoopTotal === null || seq.length <= 0) return 0;
    const totalSteps = targetLoopTotal * seq.length;
    const done = recLoopsDoneRef.current * seq.length + Math.max(0, playheadStep);
    return Math.min(100, Math.round((done / totalSteps) * 100));
  }, [targetLoopTotal, seq.length, playheadStep]);

  return (
    <div className="space-y-3.5">
      {/* Header / Session / Mode Bar */}
      <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2 border-r border-[#272C38]">
            <span className="text-sm font-semibold text-[#E8ECF2] tracking-tight whitespace-nowrap">
              BruteSeq 128
            </span>
            <span className="text-[11px] text-[#22C55E] font-mono bg-[#22C55E]/10 border border-[#22C55E]/30 px-2 py-0.5 rounded whitespace-nowrap">
              Bus: {busEvents}
            </span>
          </div>

          <div className="flex items-center rounded-md border border-[#272C38] bg-[#0F1115] p-0.5">
            <button
              type="button"
              onClick={() => setWorkspace('sequencer')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                workspace === 'sequencer'
                  ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                  : 'text-[#8C96A8] hover:text-[#E8ECF2]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Sequencer
            </button>
            <button
              type="button"
              onClick={() => setWorkspace('songmaker')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                workspace === 'songmaker'
                  ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                  : 'text-[#8C96A8] hover:text-[#E8ECF2]'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              Songmaker
              {song.clips.length > 0 && (
                <span className="ml-0.5 font-mono text-[10px] opacity-80">({song.clips.length})</span>
              )}
            </button>
          </div>

          <input
            type="text"
            value={seq.name}
            onChange={(e) => setSeq((prev) => ({ ...prev, name: e.target.value }))}
            aria-label="Sequence name"
            className="w-40 bg-[#0F1115] border border-[#272C38] focus:border-[#F59E0B] outline-none rounded-md px-2.5 py-1.5 text-xs font-medium text-[#E8ECF2]"
          />

          <select
            value={allPresets.some((p) => p.id === seq.id) ? seq.id : ''}
            onChange={(e) => {
              if (e.target.value) handleLoadPreset(e.target.value);
            }}
            aria-label="Load BruteSeq preset"
            className="bg-[#0F1115] border border-[#272C38] focus:border-[#F59E0B] outline-none rounded-md px-2.5 py-1.5 text-xs text-[#E8ECF2]"
          >
            <option value="" disabled>
              Load Preset...
            </option>
            <optgroup label="Factory">
              {BRUTE_FACTORY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.length})
                </option>
              ))}
            </optgroup>
            {userPresets.length > 0 && (
              <optgroup label="Saved">
                {userPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.length})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRecorder((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-md cursor-pointer transition-colors ${
              showRecorder || recPhase !== 'idle'
                ? 'bg-[#3A1E1E] border-[#EF4444]/60 text-[#FCA5A5]'
                : 'bg-[#1B1F29] hover:bg-[#252B38] border-[#2F3646] text-[#E8ECF2]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            Audio Rec
          </button>
          <button
            type="button"
            onClick={handleSavePreset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1B1F29] hover:bg-[#252B38] border border-[#2F3646] text-[#E8ECF2] rounded-md cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#F59E0B]" />
            Save
          </button>
          <button
            type="button"
            onClick={handleNewPattern}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1B1F29] hover:bg-[#252B38] border border-[#2F3646] text-[#E8ECF2] rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={handleExportMidi}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1B1F29] hover:bg-[#252B38] border border-[#2F3646] text-[#E8ECF2] rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            .MID
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1B1F29] hover:bg-[#252B38] border border-[#2F3646] text-[#E8ECF2] rounded-md cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#8C96A8]" />
            JSON
          </button>
        </div>
      </section>

      {/* Collapsible Loop-Synced Audio Recorder */}
      {showRecorder && (
        <AudioRecorderPanel
          connected={recConnected}
          connecting={recConnecting}
          error={recError}
          devices={recDevices}
          selectedDeviceId={recDeviceId}
          channels={recChannels}
          sampleRate={recSampleRate}
          monitorEnabled={recMonitor}
          phase={recPhase}
          loopSetting={recLoopSetting}
          autoLoopCount={autoLoopCount}
          tailMs={recTailMs}
          autoStopTransport={recAutoStop}
          progressPct={recProgressPct}
          currentLoop={recCurrentLoop}
          targetLoopTotal={targetLoopTotal}
          stepInLoop={playheadStep >= 0 ? playheadStep + 1 : 0}
          sequenceLength={seq.length}
          elapsedSec={recElapsedSec}
          takes={recTakes}
          onConnect={handleRecConnect}
          onDisconnect={() => {
            loopAudioRecorder.disconnect();
            setRecConnected(false);
            setRecPhase('idle');
          }}
          onRefreshDevices={async () => setRecDevices(await loopAudioRecorder.listInputDevices())}
          onChangeDevice={(id) => {
            setRecDeviceId(id);
            void handleRecConnect(id);
          }}
          onChangeChannels={(ch) => {
            setRecChannels(ch);
            if (recConnected) void handleRecConnect(recDeviceId || undefined);
          }}
          onToggleMonitor={() => {
            setRecMonitor((m) => {
              loopAudioRecorder.setMonitorEnabled(!m);
              return !m;
            });
          }}
          onChangeLoopSetting={setRecLoopSetting}
          onChangeTailMs={setRecTailMs}
          onToggleAutoStop={() => setRecAutoStop((v) => !v)}
          onRecordOrStop={handleRecRecordOrStop}
          onCancelArmed={() => setRecPhase('idle')}
          onRenameTake={(id, name) =>
            setRecTakes((prev) => prev.map((t) => (t.id === id ? { ...t, name } : t)))
          }
          onDownloadTake={(take) => {
            const a = document.createElement('a');
            a.href = take.url;
            a.download = `${take.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'take'}.wav`;
            a.click();
          }}
          onDeleteTake={(id) => {
            setRecTakes((prev) => {
              const target = prev.find((t) => t.id === id);
              if (target) URL.revokeObjectURL(target.url);
              return prev.filter((t) => t.id !== id);
            });
          }}
        />
      )}

      {/* Transport & Internal Routing Bar */}
      <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-[#22C55E] text-[#0F1115] hover:bg-[#4ADE80]'
                : 'bg-[#F59E0B] text-[#0F1115] hover:bg-[#FBBF24]'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {isPlaying ? 'Stop' : 'Play'}
          </button>

          <button
            type="button"
            onClick={handleToggleWrite}
            aria-pressed={kbMidiRecord}
            title={
              kbMidiRecord
                ? 'Write ON — played MIDI notes record into the selected step. Click to disarm and play in tandem.'
                : 'Write OFF — live MIDI notes play in tandem without writing to the sequencer. Click to arm step writing.'
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border cursor-pointer transition-colors ${
              kbMidiRecord
                ? 'bg-[#EF4444]/20 hover:bg-[#EF4444]/30 border-[#EF4444] text-[#FCA5A5]'
                : 'bg-[#1B1F29] hover:bg-[#252B38] border-[#2F3646] text-[#9AA3B2] hover:text-[#E8ECF2]'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>{kbMidiRecord ? 'Write ON' : 'Write'}</span>
          </button>

          <button
            type="button"
            onClick={onPanic}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/50 text-[#FCA5A5] rounded-md cursor-pointer"
          >
            <OctagonAlert className="w-3.5 h-3.5" />
            Panic
          </button>

          <div className="flex items-center border border-[#272C38] rounded-md overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo"
              className="px-2.5 py-2 bg-[#1B1F29] hover:bg-[#252B38] disabled:opacity-40 text-[#E8ECF2] border-r border-[#272C38] cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo"
              className="px-2.5 py-2 bg-[#1B1F29] hover:bg-[#252B38] disabled:opacity-40 text-[#E8ECF2] cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3 px-3 py-1.5 bg-[#0F1115] border border-[#272C38] rounded-md font-mono text-xs">
            <span className="text-[#8C96A8]">
              Step{' '}
              <span className="text-[#F59E0B] font-semibold">
                {playheadStep >= 0 ? String(playheadStep + 1).padStart(3, '0') : '---'}
              </span>
              /{seq.length}
            </span>
            <span className="text-[#272C38]">|</span>
            <span className="text-[#8C96A8]">
              Note{' '}
              <span className="text-[#38BDF8] font-semibold">
                {lastNotePlayed !== null ? bruteNoteToName(lastNotePlayed) : '---'}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor="bruteseq-target" className="text-[11px] uppercase tracking-wider text-[#8C96A8]">
              Target
            </label>
            <select
              id="bruteseq-target"
              value={seq.targetId}
              onChange={(e) => setSeq((prev) => ({ ...prev, targetId: e.target.value }))}
              className="bg-[#0F1115] border border-[#2F3646] focus:border-[#22C55E] outline-none rounded-md px-2.5 py-1.5 text-xs font-medium text-[#E8ECF2]"
            >
              <option value="internal">Internal Plugin Host (Zero Driver)</option>
              <option value="internal+all">Internal + All MIDI Out</option>
              {plugins.length > 0 && (
                <optgroup label="Loaded Plugins (Direct Bus)">
                  {plugins.map((pl) => (
                    <option key={pl.id} value={`plugin:${pl.id}`}>
                      Plugin: {pl.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="External Hardware MIDI">
                <option value="all">All Hardware Outputs</option>
                <option value="solo">Solo Target Output</option>
                {outputs.map((out) => (
                  <option key={out.id} value={out.id}>
                    {out.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="bruteseq-ch" className="text-[11px] uppercase tracking-wider text-[#8C96A8]">
              Ch
            </label>
            <select
              id="bruteseq-ch"
              value={seq.channel}
              onChange={(e) => setSeq((prev) => ({ ...prev, channel: Number(e.target.value) }))}
              className="bg-[#0F1115] border border-[#2F3646] focus:border-[#F59E0B] outline-none rounded-md px-2 py-1.5 text-xs font-mono text-[#E8ECF2]"
            >
              {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <span className="hidden xl:inline text-[11px] text-[#8C96A8] truncate max-w-[180px]" title={targetSummary}>
            → <span className="text-[#22C55E]">{targetSummary}</span>
          </span>
        </div>
      </section>

      {/* Multi-Out Router Bar */}
      <MultiOutRouterBar
        multiOut={seq.multiOut}
        mainDirection={seq.direction}
        midiOutputs={outputs}
        plugins={plugins}
        primaryChannel={seq.channel}
        activeTargetIds={activeTargetIds}
        streamStatuses={streamStatuses}
        onChange={(next) => setSeq((prev) => ({ ...prev, multiOut: next }))}
        onTestTarget={handleTestMultiOutTarget}
      />

      {workspace === 'songmaker' ? (
        <SongmakerView
          song={song}
          savedSongs={savedSongs}
          currentSessionPreset={currentSessionPreset}
          userPresets={userPresets}
          factoryPresets={BRUTE_FACTORY_PRESETS}
          isPlaying={isSongPlaying}
          playhead={songPlayhead}
          onUpdateSong={(patch) => setSong((prev) => ({ ...prev, ...patch, updatedAt: Date.now() }))}
          onSaveSong={() => {
            const stamped = { ...song, updatedAt: Date.now() };
            setSavedSongs((prev) => {
              const idx = prev.findIndex((s) => s.id === stamped.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = stamped;
                return copy;
              }
              return [stamped, ...prev];
            });
            onNotify(`Saved song "${stamped.name}"`);
          }}
          onNewSong={() => setSong(createEmptySong())}
          onLoadSong={(loaded) => {
            setSong({ ...loaded, clips: loaded.clips.map((c) => ({ ...c })) });
            onNotify(`Loaded song "${loaded.name}"`);
          }}
          onDeleteSong={(id) => {
            setSavedSongs((prev) => prev.filter((s) => s.id !== id));
            onNotify('Deleted saved song');
          }}
          onAddClip={(preset, startBank) =>
            setSong((prev) => ({
              ...prev,
              clips: [...prev.clips, createClipFromPreset(preset, startBank)],
              updatedAt: Date.now(),
            }))
          }
          onInsertClipAt={(preset, atIndex, startBank) =>
            setSong((prev) => {
              const clips = [...prev.clips];
              clips.splice(atIndex, 0, createClipFromPreset(preset, startBank));
              return { ...prev, clips, updatedAt: Date.now() };
            })
          }
          onReorderClip={(fromIndex, toIndex) =>
            setSong((prev) => {
              const clips = [...prev.clips];
              const [moved] = clips.splice(fromIndex, 1);
              if (!moved) return prev;
              clips.splice(toIndex, 0, moved);
              return { ...prev, clips, updatedAt: Date.now() };
            })
          }
          onUpdateClip={(clipId, patch) =>
            setSong((prev) => ({
              ...prev,
              clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              updatedAt: Date.now(),
            }))
          }
          onMoveClip={(index, delta) =>
            setSong((prev) => {
              const target = index + delta;
              if (target < 0 || target >= prev.clips.length) return prev;
              const clips = [...prev.clips];
              const [moved] = clips.splice(index, 1);
              clips.splice(target, 0, moved);
              return { ...prev, clips, updatedAt: Date.now() };
            })
          }
          onDuplicateClip={(index) =>
            setSong((prev) => {
              const src = prev.clips[index];
              if (!src) return prev;
              const copy: SongClip = {
                ...src,
                id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                snapshot: {
                  ...src.snapshot,
                  bankOctaves: [...normalizeBruteBankOctaves(src.snapshot.bankOctaves)],
                  steps: cloneBruteSteps(src.snapshot.steps),
                },
              };
              const clips = [...prev.clips];
              clips.splice(index + 1, 0, copy);
              return { ...prev, clips, updatedAt: Date.now() };
            })
          }
          onRemoveClip={(clipId) =>
            setSong((prev) => ({
              ...prev,
              clips: prev.clips.filter((c) => c.id !== clipId),
              updatedAt: Date.now(),
            }))
          }
          onClearSongClips={() => setSong((prev) => ({ ...prev, clips: [], updatedAt: Date.now() }))}
          onPlayFrom={(clipIdx) => {
            bruteSeqEngine.stop();
            liveSynth.unlock();
            bruteSeqSongEngine.startFrom(clipIdx);
          }}
          onStop={() => bruteSeqSongEngine.stop()}
          onLoadClipToEditor={(clip) => {
            setSeq(presetToWorking(clip.snapshot, seq.targetId, seq.channel));
            if (clip.startBank !== undefined) setActiveBank(clip.startBank);
            setWorkspace('sequencer');
            onNotify(`Loaded "${clip.label}" into Step Grid`);
          }}
          onMergeIntoEditor={handleMergeSongIntoEditor}
          onExportSongMidi={() => {
            const blob = exportSongToMidiBlob(song, seq.channel);
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${song.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'song'}.mid`;
            a.click();
            URL.revokeObjectURL(url);
            onNotify(`Exported song MIDI "${a.download}"`);
          }}
        />
      ) : (
        <>
          {/* Core Parameter Strip */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-center">
            {/* BPM */}
            <div className="xl:col-span-2 flex items-center gap-1.5">
              <span className="text-[11px] uppercase tracking-wider text-[#8C96A8] mr-1">BPM</span>
              <button
                type="button"
                onClick={() => setSeq((p) => ({ ...p, bpm: Math.max(30, p.bpm - 1) }))}
                className="w-6 h-7 bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-xs text-[#E8ECF2] cursor-pointer"
              >
                −
              </button>
              <input
                type="number"
                min={30}
                max={300}
                value={seq.bpm}
                onChange={(e) =>
                  setSeq((p) => ({ ...p, bpm: Math.max(30, Math.min(300, Number(e.target.value) || 120)) }))
                }
                aria-label="BPM"
                className="w-14 h-7 bg-[#0F1115] border border-[#272C38] rounded text-center font-mono text-xs font-semibold text-[#F59E0B] outline-none"
              />
              <button
                type="button"
                onClick={() => setSeq((p) => ({ ...p, bpm: Math.min(300, p.bpm + 1) }))}
                className="w-6 h-7 bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-xs text-[#E8ECF2] cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                onClick={handleTapTempo}
                className="px-2 h-7 bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[11px] text-[#E8ECF2] cursor-pointer"
              >
                Tap
              </button>
            </div>

            {/* Length */}
            <div className="xl:col-span-3 flex items-center gap-2">
              <span className="text-[11px] uppercase tracking-wider text-[#8C96A8] whitespace-nowrap">
                Len <span className="font-mono text-[#E8ECF2]">{seq.length}</span>
              </span>
              <input
                type="range"
                min={1}
                max={MAX_BRUTE_STEPS}
                value={seq.length}
                onChange={(e) => setSeq((p) => ({ ...p, length: Number(e.target.value) }))}
                className="flex-1 accent-[#F59E0B]"
              />
              <div className="flex items-center gap-1">
                {LENGTH_PRESETS.map((len) => (
                  <button
                    key={len}
                    type="button"
                    onClick={() => setSeq((p) => ({ ...p, length: len }))}
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                      seq.length === len
                        ? 'bg-[#F59E0B] text-[#0F1115] border-[#F59E0B] font-semibold'
                        : 'bg-[#1B1F29] text-[#8C96A8] border-[#272C38] hover:text-[#E8ECF2]'
                    }`}
                  >
                    {len}
                  </button>
                ))}
              </div>
            </div>

            {/* Division & Direction */}
            <div className="xl:col-span-2 flex items-center gap-2">
              <select
                value={seq.division}
                onChange={(e) => setSeq((p) => ({ ...p, division: e.target.value as BruteDivision }))}
                aria-label="Division"
                className="bg-[#0F1115] border border-[#272C38] rounded px-2 py-1.5 text-xs font-mono text-[#E8ECF2] outline-none"
              >
                {DIVISIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={seq.direction}
                onChange={(e) => setSeq((p) => ({ ...p, direction: e.target.value as BruteDirection }))}
                aria-label="Direction"
                className="bg-[#0F1115] border border-[#272C38] rounded px-2 py-1.5 text-xs text-[#E8ECF2] outline-none flex-1"
              >
                {DIRECTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Swing & Gate */}
            <div className="xl:col-span-2 flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-[11px] text-[#8C96A8] flex-1">
                Swing
                <input
                  type="range"
                  min={0}
                  max={75}
                  value={seq.swing}
                  onChange={(e) => setSeq((p) => ({ ...p, swing: Number(e.target.value) }))}
                  className="w-full accent-[#38BDF8]"
                />
                <span className="font-mono text-[#E8ECF2] w-7 text-right">{seq.swing}%</span>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#8C96A8] flex-1">
                Gate
                <input
                  type="range"
                  min={0.3}
                  max={1.6}
                  step={0.05}
                  value={seq.masterGate}
                  onChange={(e) => setSeq((p) => ({ ...p, masterGate: Number(e.target.value) }))}
                  className="w-full accent-[#22C55E]"
                />
                <span className="font-mono text-[#E8ECF2] w-8 text-right">{seq.masterGate.toFixed(1)}×</span>
              </label>
            </div>

            {/* Root / Scale / Quant / Global Oct */}
            <div className="xl:col-span-3 flex flex-wrap items-center justify-end gap-1.5">
              <select
                value={seq.rootNote}
                onChange={(e) => setSeq((p) => ({ ...p, rootNote: Number(e.target.value) }))}
                aria-label="Root note"
                className="bg-[#0F1115] border border-[#272C38] rounded px-1.5 py-1.5 text-xs font-mono text-[#E8ECF2] outline-none"
              >
                {BRUTE_NOTE_NAMES.map((n, i) => (
                  <option key={n} value={i}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                value={seq.scale}
                onChange={(e) => setSeq((p) => ({ ...p, scale: e.target.value as BruteScaleId }))}
                aria-label="Scale"
                className="bg-[#0F1115] border border-[#272C38] rounded px-2 py-1.5 text-xs text-[#E8ECF2] outline-none"
              >
                {Object.entries(BRUTE_SCALE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleQuantizeAll}
                className="px-2 py-1.5 text-[11px] font-medium bg-[#1B1F29] hover:bg-[#252B38] border border-[#2F3646] rounded text-[#38BDF8] cursor-pointer"
              >
                Quant
              </button>
              <div className="flex items-center border border-[#272C38] rounded overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSeq((p) => ({ ...p, octaveOffset: Math.max(-2, p.octaveOffset - 1) }))}
                  className="px-1.5 py-1 bg-[#1B1F29] hover:bg-[#252B38] text-[11px] text-[#E8ECF2] cursor-pointer"
                >
                  −
                </button>
                <span className="px-1.5 py-1 bg-[#0F1115] font-mono text-[10px] text-[#E8ECF2]">
                  O{seq.octaveOffset >= 0 ? `+${seq.octaveOffset}` : seq.octaveOffset}
                </span>
                <button
                  type="button"
                  onClick={() => setSeq((p) => ({ ...p, octaveOffset: Math.min(2, p.octaveOffset + 1) }))}
                  className="px-1.5 py-1 bg-[#1B1F29] hover:bg-[#252B38] text-[11px] text-[#E8ECF2] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </section>

          {/* Octave & Stereo Advance Bar */}
          <OctaveStereoBar
            settings={seq.advance}
            liveAutoOctave={liveAutoOctave}
            livePan={livePan}
            onChange={(patch) => setSeq((p) => ({ ...p, advance: { ...p.advance, ...patch } }))}
            onResetCycle={() => {
              bruteSeqEngine.resetAdvanceCycle();
              setLiveAutoOctave(0);
              setLivePan(0);
            }}
          />

          {/* 8-Bank Overview Strip */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-[#8C96A8]">
                <Layers className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>8 Banks × 16 Steps (128 Total)</span>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#8C96A8] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={followPlayhead}
                  onChange={(e) => setFollowPlayhead(e.target.checked)}
                  className="accent-[#F59E0B]"
                />
                Follow Playhead
              </label>
            </div>

            <div className="grid grid-cols-4 lg:grid-cols-8 gap-2">
              {Array.from({ length: BRUTE_BANK_COUNT }, (_, bIdx) => {
                const start = bIdx * STEPS_PER_BRUTE_BANK;
                const end = start + STEPS_PER_BRUTE_BANK;
                const slice = seq.steps.slice(start, end);
                const activeCount = slice.filter((s) => s.active).length;
                const isSelected = activeBank === bIdx;
                const hasPlayhead = playheadStep >= start && playheadStep < end;
                const inRange = start < seq.length;
                const bankOct = seq.bankOctaves[bIdx] ?? 0;

                return (
                  <div
                    key={bIdx}
                    className={`rounded-md border p-2 transition-colors ${
                      isSelected
                        ? 'bg-[#1F2430] border-[#F59E0B]'
                        : inRange
                        ? 'bg-[#0F1115] border-[#272C38] hover:border-[#3A4254]'
                        : 'bg-[#0F1115]/60 border-[#1E222D] opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveBank(bIdx);
                        setSelectedStepIdx(start);
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className={`font-mono text-xs font-semibold ${isSelected ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'}`}>
                          B{bIdx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          {hasPlayhead && <span className="w-2 h-2 rounded-full bg-[#22C55E]" />}
                          <span className="font-mono text-[10px] text-[#8C96A8]">{activeCount}/16</span>
                        </div>
                      </div>
                      <div className="h-5 flex items-end gap-[2px]">
                        {slice.map((st, idx) => {
                          const heightPct = st.active ? Math.max(25, Math.round((st.velocity / 127) * 100)) : 12;
                          const isPlayStep = playheadStep === start + idx;
                          return (
                            <div
                              key={idx}
                              className={`flex-1 rounded-[1px] ${
                                isPlayStep
                                  ? 'bg-[#22C55E]'
                                  : st.active
                                  ? st.accent
                                    ? 'bg-[#F59E0B]'
                                    : 'bg-[#38BDF8]/80'
                                  : 'bg-[#272C38]'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          );
                        })}
                      </div>
                    </button>
                    <div className="mt-1.5 pt-1 border-t border-[#272C38]/80 flex items-center justify-between text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => handleBankOctave(bIdx, -1)}
                        className="px-1 text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        −
                      </button>
                      <span className={bankOct !== 0 ? 'text-[#F59E0B]' : 'text-[#8C96A8]'}>
                        Oct {bankOct >= 0 ? `+${bankOct}` : bankOct}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleBankOctave(bIdx, 1)}
                        className="px-1 text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Bank Tools & View Switch */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono font-semibold text-[#F59E0B] mr-1">
                B{activeBank + 1} ({bankStart + 1}–{bankEnd})
              </span>
              <button type="button" onClick={() => handleShiftBank(-1)} className="px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => handleShiftBank(1)} className="px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                <ArrowRight className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => handleTransposeBank(-1)} className="px-2 py-1 text-[11px] font-mono bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                −1 st
              </button>
              <button type="button" onClick={() => handleTransposeBank(1)} className="px-2 py-1 text-[11px] font-mono bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                +1 st
              </button>
              <button type="button" onClick={handleCopyBank} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                <ClipboardCopy className="w-3 h-3" />
                Copy
              </button>
              <button type="button" onClick={handlePasteBank} disabled={!bankClipboard} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] disabled:opacity-40 border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                <ClipboardPaste className="w-3 h-3" />
                Paste
              </button>
              <button type="button" onClick={handleCopyToNextBank} disabled={activeBank >= BRUTE_BANK_COUNT - 1} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] disabled:opacity-40 border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer">
                <Copy className="w-3 h-3" />
                Copy → Next
              </button>
              <button type="button" onClick={handleTileTo128} className="px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] rounded text-[#38BDF8] cursor-pointer">
                Tile → 128
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <select
                  value={genStyle}
                  onChange={(e) => setGenStyle(e.target.value as typeof genStyle)}
                  className="bg-[#0F1115] border border-[#272C38] rounded px-2 py-1 text-[11px] text-[#E8ECF2] outline-none"
                >
                  {GEN_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGenerateBank}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/40 text-[#38BDF8] rounded cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Generate
                </button>
                <button
                  type="button"
                  onClick={() => setShowEuclidean((v) => !v)}
                  aria-pressed={showEuclidean}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                    showEuclidean
                      ? 'bg-[#F59E0B]/20 border-[#F59E0B]/60 text-[#FBBF24]'
                      : 'bg-[#1B1F29] hover:bg-[#252B38] border-[#272C38] text-[#CBD5E1]'
                  }`}
                >
                  <CircleDot className="w-3 h-3" />
                  Euclidean
                </button>
              </div>

              <button type="button" onClick={handleClearBank} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#252B38] border border-[#272C38] text-[#FCA5A5] rounded cursor-pointer">
                <Trash2 className="w-3 h-3" />
                Clear B{activeBank + 1}
              </button>
              <button type="button" onClick={handleClearAll} className="px-2 py-1 text-[11px] bg-[#1B1F29] hover:bg-[#EF4444]/20 border border-[#272C38] text-[#8C96A8] hover:text-[#FCA5A5] rounded cursor-pointer">
                Clear All
              </button>

              <div className="flex items-center border border-[#272C38] rounded overflow-hidden ml-1">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    viewMode === 'grid' ? 'bg-[#F59E0B] text-[#0F1115]' : 'bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('pianoroll')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    viewMode === 'pianoroll' ? 'bg-[#F59E0B] text-[#0F1115]' : 'bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  <Grid3X3 className="w-3 h-3" />
                  Piano Roll
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cc')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    viewMode === 'cc' ? 'bg-[#38BDF8] text-[#0F1115]' : 'bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  <Activity className="w-3 h-3" />
                  CC Lanes
                  {seq.ccLanes.length > 0 && (
                    <span className="font-mono text-[10px] opacity-80">({seq.ccLanes.length})</span>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Inline Euclidean Pattern Generator */}
          {showEuclidean && (
            <EuclideanBar
              settings={euclideanSettings}
              activeBank={activeBank}
              sequenceLength={seq.length}
              onChange={setEuclideanSettings}
              onApplyMask={handleApplyEuclideanMask}
              onApplyNotes={handleApplyEuclideanNotes}
              onClose={() => setShowEuclidean(false)}
            />
          )}

          {/* Upgraded BruteSeq Step Grid, Piano Roll, OR CC Automation Lanes */}
          {viewMode === 'cc' ? (
            <CcAutomationView
              lanes={seq.ccLanes}
              activeBank={activeBank}
              bankStart={bankStart}
              sequenceLength={seq.length}
              playheadStep={playheadStep}
              defaultChannel={seq.channel}
              lastCcValues={lastCcValues}
              onAddLane={handleAddCcLane}
              onRemoveLane={handleRemoveCcLane}
              onUpdateLaneMeta={handleUpdateCcLaneMeta}
              onBeginLaneDrag={handleBeginCcDrag}
              onPaintLaneStep={handlePaintCcStep}
              onToggleLaneStep={handleToggleCcStep}
              onApplyLaneShape={handleApplyCcShape}
            />
          ) : viewMode === 'grid' ? (
            <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 xl:grid-cols-16 gap-2">
                {currentBankSteps.map((step, localIdx) => {
                  const absIdx = bankStart + localIdx;
                  const isPlayhead = playheadStep === absIdx;
                  const isSelected = selectedStepIdx === absIdx;
                  const isOutOfBounds = absIdx >= seq.length;
                  const isQuarterBeat = localIdx % 4 === 0;
                  const bankOct = seq.bankOctaves[activeBank] ?? 0;
                  const displayNote = bruteNoteToName(
                    step.note + (seq.octaveOffset + bankOct + liveAutoOctave) * 12
                  );
                  const velocityPct = Math.round((step.velocity / 127) * 100);
                  const pitchPct = Math.max(6, Math.min(100, Math.round(((step.note - 24) / 60) * 100)));
                  const ratchet = step.ratchet ?? 1;

                  return (
                    <div
                      key={absIdx}
                      onClick={() => setSelectedStepIdx(absIdx)}
                      className={`flex flex-col rounded-md border p-2 transition-colors select-none cursor-pointer ${
                        isPlayhead
                          ? 'border-[#F59E0B] bg-[#261E12]'
                          : isSelected
                          ? 'border-[#38BDF8] bg-[#1A202C]'
                          : isOutOfBounds
                          ? 'border-[#1E222D] bg-[#0F1115] opacity-40'
                          : isQuarterBeat
                          ? 'border-[#2F3646] bg-[#181C24]'
                          : 'border-[#232834] bg-[#12151C]'
                      }`}
                    >
                      {/* Step # & Ratchet */}
                      <div className="mb-1.5 flex items-center justify-between">
                        <span
                          className={`font-mono text-[10px] font-medium tabular-nums ${
                            isPlayhead ? 'text-[#FBBF24]' : isQuarterBeat ? 'text-[#E8ECF2]' : 'text-[#8C96A8]'
                          }`}
                        >
                          {String(absIdx + 1).padStart(2, '0')}
                        </span>
                        {ratchet > 1 && step.active && (
                          <span className="font-mono text-[9px] font-bold text-[#F59E0B]">
                            {ratchet}x
                          </span>
                        )}
                      </div>

                      {/* Primary Pad Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedStepIdx(absIdx);
                          updateStep(absIdx, { active: !step.active });
                        }}
                        className={`mb-2 flex h-11 w-full flex-col items-center justify-center rounded transition-all cursor-pointer ${
                          step.active
                            ? isPlayhead
                              ? 'bg-[#FBBF24] text-[#0F1115] shadow-[0_0_12px_rgba(245,158,11,0.45)]'
                              : step.accent
                              ? 'bg-[#F59E0B] text-[#0F1115]'
                              : 'bg-[#D97706]/90 text-[#0F1115] hover:bg-[#F59E0B]'
                            : isPlayhead
                            ? 'bg-[#353C4D] text-[#E8ECF2]'
                            : 'bg-[#1F2430] text-[#8C96A8] hover:bg-[#2A3140]'
                        }`}
                      >
                        <span className="font-mono text-[11px] font-bold tabular-nums">
                          {step.active ? displayNote : '—'}
                        </span>
                        {step.active && step.probability < 100 && (
                          <span className="font-mono text-[9px] leading-none opacity-80">
                            {step.probability}%
                          </span>
                        )}
                      </button>

                      {/* Direct Note Selector + Scale-Aware Nudge */}
                      <div className="mb-2 flex flex-col gap-1">
                        <select
                          value={step.note}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const nextNote = Number(e.target.value);
                            setSelectedStepIdx(absIdx);
                            updateStep(absIdx, { note: nextNote, active: true });
                            auditionNote(nextNote + (seq.octaveOffset + bankOct) * 12, step.velocity, 160);
                          }}
                          className="h-5 w-full rounded border border-[#2F3646] bg-[#0F1115] px-0.5 text-center font-mono text-[9px] text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
                        >
                          {ALL_MIDI_NOTES.map((n) => (
                            <option key={n} value={n}>
                              {bruteNoteToName(n + (seq.octaveOffset + bankOct) * 12)}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStepIdx(absIdx);
                              nudgeStepPitch(absIdx, -1);
                            }}
                            className="flex h-5 flex-1 items-center justify-center rounded bg-[#1F2430] font-mono text-[11px] text-[#CBD5E1] hover:bg-[#2C3344] hover:text-white cursor-pointer"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStepIdx(absIdx);
                              nudgeStepPitch(absIdx, 1);
                            }}
                            className="flex h-5 flex-1 items-center justify-center rounded bg-[#1F2430] font-mono text-[11px] text-[#CBD5E1] hover:bg-[#2C3344] hover:text-white cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Dual Pitch & Velocity Visual Meters */}
                      <div className="mb-2 flex h-11 gap-1 rounded bg-[#0F1115] p-1">
                        <div className="flex flex-1 items-end overflow-hidden rounded-[2px] bg-[#181C24]" title={`Pitch: ${displayNote}`}>
                          <div
                            className={`w-full rounded-[2px] ${step.active ? 'bg-[#38BDF8]' : 'bg-[#272C38]'}`}
                            style={{ height: `${step.active ? pitchPct : 12}%` }}
                          />
                        </div>
                        <div className="flex flex-1 items-end overflow-hidden rounded-[2px] bg-[#181C24]" title={`Velocity: ${step.velocity}`}>
                          <div
                            className={`w-full rounded-[2px] ${
                              step.active ? (step.accent ? 'bg-[#FBBF24]' : 'bg-[#F59E0B]/80') : 'bg-[#272C38]'
                            }`}
                            style={{ height: `${step.active ? velocityPct : 12}%` }}
                          />
                        </div>
                      </div>

                      {/* T / A / S toggles */}
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateStep(absIdx, { tie: !step.tie, active: step.active || !step.tie });
                          }}
                          title="Tie (legato hold)"
                          className={`rounded py-0.5 font-mono text-[9px] font-bold cursor-pointer ${
                            step.tie && step.active ? 'bg-[#38BDF8] text-[#0F1115]' : 'bg-[#1F2430] text-[#8C96A8] hover:text-white'
                          }`}
                        >
                          T
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateStep(absIdx, { accent: !step.accent, active: step.active || !step.accent });
                          }}
                          title="Accent"
                          className={`rounded py-0.5 font-mono text-[9px] font-bold cursor-pointer ${
                            step.accent && step.active ? 'bg-[#F59E0B] text-[#0F1115]' : 'bg-[#1F2430] text-[#8C96A8] hover:text-white'
                          }`}
                        >
                          A
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateStep(absIdx, { slide: !step.slide, active: step.active || !step.slide });
                          }}
                          title="Slide (CC #65)"
                          className={`rounded py-0.5 font-mono text-[9px] font-bold cursor-pointer ${
                            step.slide && step.active ? 'bg-[#22C55E] text-[#0F1115]' : 'bg-[#1F2430] text-[#8C96A8] hover:text-white'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5 space-y-2.5 overflow-x-auto">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-[#8C96A8]">
                  <span>Piano Roll · Bank B{activeBank + 1}</span>
                  <span className="text-[11px] text-[#38BDF8]">
                    ({BRUTE_NOTE_NAMES[seq.rootNote]} {BRUTE_SCALE_LABELS[seq.scale]} highlighted)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRollBaseOctave((o) => Math.max(0, o - 1))}
                    className="px-2 py-0.5 text-[11px] bg-[#1B1F29] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    Oct −
                  </button>
                  <span className="font-mono text-[11px] text-[#E8ECF2]">
                    C{rollBaseOctave}–B{rollBaseOctave + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRollBaseOctave((o) => Math.min(5, o + 1))}
                    className="px-2 py-0.5 text-[11px] bg-[#1B1F29] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    Oct +
                  </button>
                </div>
              </div>

              <div className="min-w-[680px] border border-[#272C38] rounded overflow-hidden">
                <div className="grid grid-cols-[56px_repeat(16,minmax(0,1fr))] bg-[#0F1115] border-b border-[#272C38]">
                  <div className="px-1.5 py-1 text-[10px] font-mono text-[#8C96A8] border-r border-[#272C38]">
                    Pitch
                  </div>
                  {Array.from({ length: STEPS_PER_BRUTE_BANK }, (_, i) => {
                    const absIdx = bankStart + i;
                    const isPlay = playheadStep === absIdx;
                    return (
                      <button
                        key={absIdx}
                        type="button"
                        onClick={() => setSelectedStepIdx(absIdx)}
                        className={`py-1 text-[10px] font-mono border-r border-[#202530] last:border-r-0 cursor-pointer ${
                          isPlay
                            ? 'bg-[#F59E0B] text-[#0F1115] font-bold'
                            : selectedStepIdx === absIdx
                            ? 'bg-[#38BDF8]/20 text-[#38BDF8] font-semibold'
                            : i % 4 === 0
                            ? 'text-[#E8ECF2]'
                            : 'text-[#647084]'
                        }`}
                      >
                        {absIdx + 1}
                      </button>
                    );
                  })}
                </div>

                {rollNotes.map((pitch) => {
                  const inScale = isNoteInScale(pitch, seq.rootNote, seq.scale);
                  const isRoot = ((pitch - seq.rootNote) % 12 + 12) % 12 === 0;
                  return (
                    <div
                      key={pitch}
                      className="grid grid-cols-[56px_repeat(16,minmax(0,1fr))] border-b border-[#1E222D] last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => auditionNote(pitch, 100, 180)}
                        className={`px-1.5 py-0.5 text-left font-mono text-[10px] border-r border-[#272C38] cursor-pointer hover:bg-[#252B38] ${
                          isRoot
                            ? 'bg-[#1D2432] text-[#F59E0B] font-semibold'
                            : inScale
                            ? 'bg-[#141820] text-[#CBD5E1]'
                            : 'bg-[#0C0E12] text-[#525D70]'
                        }`}
                      >
                        {bruteNoteToName(pitch)}
                      </button>
                      {Array.from({ length: STEPS_PER_BRUTE_BANK }, (_, i) => {
                        const absIdx = bankStart + i;
                        const st = seq.steps[absIdx];
                        const isHere = st?.active && st.note === pitch;
                        const isPlayCol = playheadStep === absIdx;
                        return (
                          <button
                            key={absIdx}
                            type="button"
                            onClick={() => {
                              setSelectedStepIdx(absIdx);
                              if (isHere) updateStep(absIdx, { active: false });
                              else {
                                updateStep(absIdx, { active: true, note: pitch });
                                auditionNote(pitch, st?.velocity ?? 100, 160);
                              }
                            }}
                            className={`h-5 border-r border-[#1E222D] last:border-r-0 cursor-pointer ${
                              isHere
                                ? st.accent
                                  ? 'bg-[#F59E0B]'
                                  : st.slide
                                  ? 'bg-[#38BDF8]'
                                  : 'bg-[#22C55E]'
                                : isPlayCol
                                ? 'bg-[#F59E0B]/15'
                                : inScale
                                ? i % 4 === 0
                                  ? 'bg-[#1B202B] hover:bg-[#262D3B]'
                                  : 'bg-[#151820] hover:bg-[#232936]'
                                : 'bg-[#0C0E12] hover:bg-[#191D26]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Live Note Keyboard — click keys or play any connected MIDI keyboard to encode steps */}
          <LiveKeyboardBar
            selectedStep={selectedStepIdx}
            selectedStepNote={selectedStep.note}
            selectedStepActive={selectedStep.active}
            triggeredNote={isPlaying ? lastNotePlayed : null}
            liveMidiNote={liveMidiNote}
            liveMidiDevice={liveMidiDevice}
            octaveOffset={seq.octaveOffset}
            rootNote={seq.rootNote}
            scale={seq.scale}
            baseOctave={kbBaseOctave}
            autoAdvance={kbAutoAdvance}
            midiRecordEnabled={kbMidiRecord}
            onShiftOctave={(delta) =>
              setKbBaseOctave((o) => Math.max(0, Math.min(5, o + delta)))
            }
            onToggleAutoAdvance={() => setKbAutoAdvance((v) => !v)}
            onToggleMidiRecord={handleToggleWrite}
            onPickNote={(midiNote) => encodeNoteToSelectedStep(midiNote, undefined, true)}
          />

          {/* Selected Step Inspector with Ratchets */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="pr-3 border-r border-[#272C38]">
                <div className="text-[10px] uppercase tracking-wider text-[#8C96A8]">Selected Step</div>
                <div className="font-mono text-sm font-semibold text-[#F59E0B]">
                  Step {selectedStepIdx + 1} · {bruteNoteToName(selectedStep.note)}
                </div>
              </div>

              <label className="flex items-center gap-1.5 text-xs text-[#E8ECF2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedStep.active}
                  onChange={(e) => updateStep(selectedStepIdx, { active: e.target.checked })}
                  className="accent-[#22C55E]"
                />
                Active
              </label>

              <label className="flex items-center gap-1.5 text-xs text-[#8C96A8]">
                Vel
                <input
                  type="range"
                  min={1}
                  max={127}
                  value={selectedStep.velocity}
                  onChange={(e) => updateStep(selectedStepIdx, { velocity: Number(e.target.value) }, false)}
                  className="w-20 accent-[#F59E0B]"
                />
                <span className="font-mono text-[#E8ECF2] w-7">{selectedStep.velocity}</span>
              </label>

              <label className="flex items-center gap-1.5 text-xs text-[#8C96A8]">
                Gate
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={selectedStep.gate}
                  onChange={(e) => updateStep(selectedStepIdx, { gate: Number(e.target.value) }, false)}
                  className="w-20 accent-[#22C55E]"
                />
                <span className="font-mono text-[#E8ECF2] w-8">{selectedStep.gate}%</span>
              </label>

              <label className="flex items-center gap-1.5 text-xs text-[#8C96A8]">
                Prob
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={selectedStep.probability}
                  onChange={(e) => updateStep(selectedStepIdx, { probability: Number(e.target.value) }, false)}
                  className="w-20 accent-[#38BDF8]"
                />
                <span className="font-mono text-[#E8ECF2] w-8">{selectedStep.probability}%</span>
              </label>

              <div className="flex items-center gap-1">
                <span className="text-xs text-[#8C96A8] mr-1">Ratchet</span>
                {[1, 2, 3, 4].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => updateStep(selectedStepIdx, { ratchet: r })}
                    className={`px-2 py-0.5 font-mono text-[11px] rounded border cursor-pointer ${
                      (selectedStep.ratchet ?? 1) === r
                        ? 'bg-[#F59E0B] text-[#0F1115] border-[#F59E0B] font-semibold'
                        : 'bg-[#0F1115] text-[#8C96A8] border-[#272C38] hover:text-white'
                    }`}
                  >
                    {r}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => updateStep(selectedStepIdx, { accent: !selectedStep.accent })}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                  selectedStep.accent ? 'bg-[#F59E0B] text-[#0F1115] border-[#F59E0B]' : 'bg-[#1B1F29] text-[#8C96A8] border-[#272C38]'
                }`}
              >
                Accent
              </button>
              <button
                type="button"
                onClick={() => updateStep(selectedStepIdx, { slide: !selectedStep.slide })}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                  selectedStep.slide ? 'bg-[#38BDF8] text-[#0F1115] border-[#38BDF8]' : 'bg-[#1B1F29] text-[#8C96A8] border-[#272C38]'
                }`}
              >
                Slide
              </button>
              <button
                type="button"
                onClick={() => updateStep(selectedStepIdx, { tie: !selectedStep.tie })}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                  selectedStep.tie ? 'bg-[#22C55E] text-[#0F1115] border-[#22C55E]' : 'bg-[#1B1F29] text-[#8C96A8] border-[#272C38]'
                }`}
              >
                Tie
              </button>
              <button
                type="button"
                onClick={() => auditionNote(selectedStep.note, selectedStep.velocity, 220)}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/40 text-[#4ADE80] rounded cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Audition
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
