import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClockConfig,
  DeviceParameters,
  DevicePluginMapRule,
  HubPreset,
  HubStatusSnapshot,
  InferenceSuggestion,
  InputTelemetry,
  LinkGroup,
  LinkGroupId,
  LinkMode,
  MidiLogEvent,
  MidiPluginEntry,
  MidiPortDevice,
  NavTab,
  RoutePatch,
  RoutingMode,
  SoundEngineMode,
  TriggerLane,
  UsbDeviceRecord,
} from './types/midi';
import {
  DEFAULT_CLOCK_CONFIG,
  DEFAULT_DEVICE_PARAMS,
  DEFAULT_TRIGGER_LANES,
  LINK_GROUP_COLORS,
  SOUND_MODE_OPTIONS,
  buildVirtualPair,
  clonePreset,
  createEmptyTelemetry,
  createFactoryPresets,
  midiNoteToName,
} from './data/presets';
import {
  areSameHardwareFamily,
  getHardwareDeviceFamily,
  isSecondaryMirrorPort,
  isWebMidiSupported,
  isWebUsbSupported,
  midiEngine,
} from './audio/midiEngine';
import { midiClock } from './audio/midiClock';
import {
  DEFAULT_KICK_CONFIG,
  KickHardwareConfig,
  STORAGE_KICK_CONFIG_KEY,
  SignalHubRigBundle,
  buildCopilotKickBridgePrompt,
  buildCopilotKickPrompt,
  buildKickAdapterHeader,
  buildKickBridgeHeader,
  buildKickCheckCpp,
  buildKickCMakeLists,
  buildKickCppHeader,
  buildKickGuideMarkdown,
  buildKickLinkHtml,
  buildKickLinkUrlFile,
  buildRigBundle,
  computeRigSnapshot,
  normalizeKickConfig,
  triggerFileDownload,
  writeBruteSeqToStorage,
} from './data/kickRigBundle';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { HubOverview } from './components/HubOverview';
import { OfflineIndicator } from './components/PWAInstallButton';
import { findMatchingPluginRule } from './data/plugins';
import { liveSynth } from './audio/liveSynth';
import { internalMidiBus } from './audio/internalMidiBus';
import { bruteSeqEngine } from './audio/bruteSeqEngine';
import { bruteSeqSongEngine } from './audio/bruteSeqSongEngine';

const RoutingMatrix = lazy(() =>
  import('./components/RoutingMatrix').then((m) => ({ default: m.RoutingMatrix }))
);
const BruteSeqPanel = lazy(() =>
  import('./components/BruteSeqPanel').then((m) => ({ default: m.BruteSeqPanel }))
);
const TriggersPanel = lazy(() =>
  import('./components/TriggersPanel').then((m) => ({ default: m.TriggersPanel }))
);
const PluginManagerPanel = lazy(() =>
  import('./components/PluginManagerPanel').then((m) => ({ default: m.PluginManagerPanel }))
);
const UsbHubPanel = lazy(() =>
  import('./components/UsbHubPanel').then((m) => ({ default: m.UsbHubPanel }))
);
const MonitorPanel = lazy(() =>
  import('./components/MonitorPanel').then((m) => ({ default: m.MonitorPanel }))
);
const HumEliminatorPanel = lazy(() =>
  import('./components/HumEliminatorPanel').then((m) => ({ default: m.HumEliminatorPanel }))
);
const PresetModal = lazy(() =>
  import('./components/PresetModal').then((m) => ({ default: m.PresetModal }))
);
const MidiInfoSheet = lazy(() =>
  import('./components/MidiInfoSheet').then((m) => ({ default: m.MidiInfoSheet }))
);

const TabFallback: React.FC = () => (
  <div className="w-full py-16 flex items-center justify-center text-xs font-mono text-[#6C7587]">
    Loading module…
  </div>
);

const STORAGE_PRESETS_KEY = 'signalhub.presets.v1';
const STORAGE_ACTIVE_ID_KEY = 'signalhub.activePresetId.v1';
const STORAGE_VIRTUAL_DEVICES_KEY = 'signalhub.virtualDevices.v1';
const STORAGE_VIRTUAL_USB_KEY = 'signalhub.virtualUsb.v1';
const STORAGE_PLUGINS_KEY = 'signalhub.plugins.v1';
const STORAGE_PLUGIN_RULES_KEY = 'signalhub.pluginRules.v1';
const STORAGE_PLUGIN_AUTOLOAD_KEY = 'signalhub.pluginAutoLoad.v1';
const STORAGE_SYNTH_AUDIO_KEY = 'signalhub.synthAudio.v1';
const STORAGE_SYNTH_VOLUME_KEY = 'signalhub.synthVolume.v1';
const STORAGE_APP_POWER_KEY = 'signalhub.power.v1';
const STORAGE_KEEP_BG_KEY = 'signalhub.keepBgMidi.v1';

function loadPresetsFromStorage(): HubPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return createFactoryPresets();
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
    ) {
      return parsed as HubPreset[];
    }
  } catch {
    // Fallback to factory presets
  }
  return createFactoryPresets();
}

function loadJson<T>(key: string, fallback: T): T {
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

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('hub');
  const [presets, setPresets] = useState<HubPreset[]>(() => loadPresetsFromStorage());
  const [activePresetId, setActivePresetId] = useState<string>(() => {
    const initial = loadPresetsFromStorage();
    try {
      const savedId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
      return initial.some((p) => p.id === savedId) ? (savedId as string) : initial[0].id;
    } catch {
      return initial[0].id;
    }
  });

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? presets[0],
    [presets, activePresetId]
  );

  // Live working parameters (derived from active preset, editable & saveable)
  const [routingMode, setRoutingMode] = useState<RoutingMode>(activePreset?.routingMode ?? 'merged');
  const [soloInputId, setSoloInputId] = useState<string | null>(activePreset?.soloInputId ?? null);
  const [soloOutputId, setSoloOutputId] = useState<string | null>(activePreset?.soloOutputId ?? null);
  const [autoConnectSingular, setAutoConnectSingular] = useState<boolean>(
    activePreset?.autoConnectSingular ?? true
  );
  const [deviceParams, setDeviceParams] = useState<Record<string, DeviceParameters>>(
    activePreset?.deviceParams ?? {}
  );
  const [routes, setRoutes] = useState<RoutePatch[]>(activePreset?.routes ?? []);
  const [linkGroups, setLinkGroups] = useState<LinkGroup[]>(activePreset?.linkGroups ?? []);
  const [clock, setClock] = useState<ClockConfig>(activePreset?.clock ?? DEFAULT_CLOCK_CONFIG);
  const [triggerLanes, setTriggerLanes] = useState<TriggerLane[]>(
    activePreset?.triggerLanes ?? DEFAULT_TRIGGER_LANES
  );
  const [isDirty, setIsDirty] = useState(false);

  // Devices state (real hardware + user-mounted virtual devices)
  const [hwInputs, setHwInputs] = useState<MidiPortDevice[]>([]);
  const [hwOutputs, setHwOutputs] = useState<MidiPortDevice[]>([]);
  const [virtualDevices, setVirtualDevices] = useState<MidiPortDevice[]>(() =>
    loadJson<MidiPortDevice[]>(STORAGE_VIRTUAL_DEVICES_KEY, [])
  );
  const [hwUsbDevices, setHwUsbDevices] = useState<UsbDeviceRecord[]>([]);
  const [virtualUsbDevices, setVirtualUsbDevices] = useState<UsbDeviceRecord[]>(() =>
    loadJson<UsbDeviceRecord[]>(STORAGE_VIRTUAL_USB_KEY, [])
  );
  const [telemetryMap, setTelemetryMap] = useState<Record<string, InputTelemetry>>({});
  const telemetryMapRef = useRef<Record<string, InputTelemetry>>({});
  useEffect(() => {
    telemetryMapRef.current = telemetryMap;
  }, [telemetryMap]);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(() => new Set());

  const [isScanning, setIsScanning] = useState(false);
  const [midiSupported] = useState<boolean>(() => isWebMidiSupported());
  const [usbSupported] = useState<boolean>(() => isWebUsbSupported());
  const [midiError, setMidiError] = useState<string | null>(null);
  const [usbError, setUsbError] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [isInfoSheetOpen, setIsInfoSheetOpen] = useState(false);
  const [swUpdateFn, setSwUpdateFn] = useState<(() => Promise<void>) | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // MIDI Plugin Manager & Auto-Load Map state
  const [plugins, setPlugins] = useState<MidiPluginEntry[]>(() =>
    loadJson<MidiPluginEntry[]>(STORAGE_PLUGINS_KEY, [])
  );
  const [pluginRules, setPluginRules] = useState<DevicePluginMapRule[]>(() =>
    loadJson<DevicePluginMapRule[]>(STORAGE_PLUGIN_RULES_KEY, [])
  );
  const [autoLoadPlugins, setAutoLoadPlugins] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_PLUGIN_AUTOLOAD_KEY, true)
  );
  const [synthAudioEnabled, setSynthAudioEnabled] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_SYNTH_AUDIO_KEY, true)
  );
  const [synthVolume, setSynthVolume] = useState<number>(() => {
    const raw = loadJson<number>(STORAGE_SYNTH_VOLUME_KEY, 0.85);
    return typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, Math.min(1, raw))
      : 0.85;
  });
  const [kickConfig, setKickConfig] = useState<KickHardwareConfig>(() =>
    normalizeKickConfig(loadJson<unknown>(STORAGE_KICK_CONFIG_KEY, DEFAULT_KICK_CONFIG))
  );
  const [rigRevision, setRigRevision] = useState(0);
  const [seqPlaying, setSeqPlaying] = useState<boolean>(() => bruteSeqEngine.getIsPlaying());
  useEffect(() => bruteSeqEngine.subscribePlaying(setSeqPlaying), []);
  const autoLoadedIdsRef = useRef<Set<string>>(new Set());
  // Maps `${familyKey}:${rawNote}` -> exact playedNote sent to liveSynth so Note Off always kills the right voice
  const heldPhysicalNotesRef = useRef<Map<string, number>>(new Map());

  // Detect standalone installed Desktop App vs. temporary ais-dev preview host
  const { isPreviewHost, isInstalledFromDevHost } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { isPreviewHost: false, isInstalledFromDevHost: false };
    }
    let standalone = false;
    try {
      standalone =
        Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
        Boolean((window.navigator as { standalone?: boolean }).standalone);
    } catch {
      standalone = false;
    }
    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }
    const devHost = window.location.hostname.startsWith('ais-dev-');
    return {
      isPreviewHost: !standalone && (inIframe || devHost),
      isInstalledFromDevHost: standalone && !inIframe && devHost,
    };
  }, []);

  // Single-instance power & conflict protection
  const [appPoweredOn, setAppPoweredOn] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_APP_POWER_KEY, true)
  );
  const [keepActiveInBackground, setKeepActiveInBackground] = useState<boolean>(() =>
    loadJson<boolean>(STORAGE_KEEP_BG_KEY, !isPreviewHost)
  );
  const [standbyTab, setStandbyTab] = useState<boolean>(false);
  const [standbyBackground, setStandbyBackground] = useState<boolean>(false);
  const instanceIdRef = useRef<string>(
    `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`
  );
  const tabChannelRef = useRef<BroadcastChannel | null>(null);

  const standbyReason: 'off' | 'tab' | 'background' | null = !appPoweredOn
    ? 'off'
    : standbyTab
      ? 'tab'
      : standbyBackground
        ? 'background'
        : null;
  const effectivePowerOn = standbyReason === null;

  // Logs & transport snapshot (batched per frame so rapid MIDI never blocks audio callbacks)
  const [logs, setLogs] = useState<MidiLogEvent[]>([]);
  const [logsPaused, setLogsPaused] = useState(false);
  const logsPausedRef = useRef(false);
  logsPausedRef.current = logsPaused;
  const pendingLogsRef = useRef<MidiLogEvent[]>([]);
  const logRafRef = useRef<number | null>(null);
  const pendingTelemetryRef = useRef<Record<string, InputTelemetry>>({});
  const telemetryRafRef = useRef<number | null>(null);

  const [status, setStatus] = useState<HubStatusSnapshot>({
    isPlaying: false,
    bar: 1,
    beat: 1,
    step16: 1,
    totalTicks: 0,
    effectiveBpm: clock.bpm,
    clockLockState: 'stopped',
    detectedClockPortName: null,
    laneSteps: {},
    lanePulseMs: {},
  });

  const allInputs = useMemo(
    () => [...hwInputs, ...virtualDevices.filter((d) => d.direction === 'input')],
    [hwInputs, virtualDevices]
  );
  const allOutputs = useMemo(
    () => [...hwOutputs, ...virtualDevices.filter((d) => d.direction === 'output')],
    [hwOutputs, virtualDevices]
  );
  const allUsbDevices = useMemo(
    () => [...hwUsbDevices, ...virtualUsbDevices],
    [hwUsbDevices, virtualUsbDevices]
  );

  // Refs for real-time audio/MIDI callbacks without re-binding listeners
  const runtimeRef = useRef({
    routingMode,
    soloInputId,
    soloOutputId,
    deviceParams,
    routes,
    linkGroups,
    clock,
    triggerLanes,
    allInputs,
    allOutputs,
    plugins,
    virtualOutputs: virtualDevices.filter((d) => d.direction === 'output'),
    effectivePowerOn,
  });
  runtimeRef.current = {
    routingMode,
    soloInputId,
    soloOutputId,
    deviceParams,
    routes,
    linkGroups,
    clock,
    triggerLanes,
    allInputs,
    allOutputs,
    plugins,
    virtualOutputs: virtualDevices.filter((d) => d.direction === 'output'),
    effectivePowerOn,
  };

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Listen for auto-update service worker notifications
  useEffect(() => {
    const onSwUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ applyUpdate?: () => Promise<void> }>).detail;
      if (detail?.applyUpdate) {
        setSwUpdateFn(() => detail.applyUpdate!);
      }
    };
    window.addEventListener('signalhub:sw-update', onSwUpdate);
    return () => window.removeEventListener('signalhub:sw-update', onSwUpdate);
  }, []);

  // Persist presets and virtual devices
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // Ignore storage quota errors
    }
  }, [presets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_ID_KEY, activePresetId);
    } catch {
      // Ignore
    }
  }, [activePresetId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VIRTUAL_DEVICES_KEY, JSON.stringify(virtualDevices));
    } catch {
      // Ignore
    }
  }, [virtualDevices]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VIRTUAL_USB_KEY, JSON.stringify(virtualUsbDevices));
    } catch {
      // Ignore
    }
  }, [virtualUsbDevices]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLUGINS_KEY, JSON.stringify(plugins));
    } catch {
      // Ignore
    }
  }, [plugins]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLUGIN_RULES_KEY, JSON.stringify(pluginRules));
    } catch {
      // Ignore
    }
  }, [pluginRules]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PLUGIN_AUTOLOAD_KEY, JSON.stringify(autoLoadPlugins));
    } catch {
      // Ignore
    }
  }, [autoLoadPlugins]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KICK_CONFIG_KEY, JSON.stringify(kickConfig));
    } catch {
      // Ignore
    }
  }, [kickConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_APP_POWER_KEY, JSON.stringify(appPoweredOn));
    } catch {
      // Ignore
    }
  }, [appPoweredOn]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEEP_BG_KEY, JSON.stringify(keepActiveInBackground));
    } catch {
      // Ignore
    }
    if (keepActiveInBackground) {
      setStandbyBackground(false);
    }
  }, [keepActiveInBackground]);

  // Same-origin multi-tab ownership lock so two tabs on the same URL never double-trigger MIDI
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('signalhub-midi-lock');
      tabChannelRef.current = ch;
      const myId = instanceIdRef.current;

      ch.onmessage = (evt: MessageEvent) => {
        const msg = evt.data as { type?: string; id?: string } | null;
        if (!msg || msg.id === myId) return;
        if (msg.type === 'claim') {
          setStandbyTab(true);
        }
      };

      // Claim ownership when this window opens so the older tab drops safely into standby
      ch.postMessage({ type: 'claim', id: myId });
    } catch {
      // Never break startup if BroadcastChannel is blocked in this WebView/context
      tabChannelRef.current = null;
    }

    return () => {
      try {
        ch?.close();
      } catch {
        // Ignore close errors
      }
      tabChannelRef.current = null;
    };
  }, []);

  // Cross-origin Preview vs. Desktop App guard: pause MIDI OUT & in-app synth when hidden
  useEffect(() => {
    const syncVisibility = () => {
      if (document.visibilityState === 'hidden' && !keepActiveInBackground) {
        setStandbyBackground(true);
      } else if (document.visibilityState === 'visible') {
        setStandbyBackground(false);
      }
    };
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, [keepActiveInBackground]);

  const handleTakeControlHere = useCallback(() => {
    setAppPoweredOn(true);
    setStandbyTab(false);
    setStandbyBackground(false);
    try {
      tabChannelRef.current?.postMessage({ type: 'claim', id: instanceIdRef.current });
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  // Enforce unified Power / Standby state across MIDI engine, clock, sequencers, and live synth
  useEffect(() => {
    midiEngine.setStandby(!effectivePowerOn);
    if (!effectivePowerOn) {
      heldPhysicalNotesRef.current.clear();
      liveSynth.allNotesOff();
      liveSynth.setEnabled(false);
      midiClock.stop(false);
      bruteSeqEngine.stop();
      bruteSeqSongEngine.stop();
    } else {
      liveSynth.setEnabled(synthAudioEnabled);
    }
  }, [effectivePowerOn, synthAudioEnabled]);

  useEffect(() => {
    liveSynth.setEnabled(synthAudioEnabled && effectivePowerOn);
    try {
      localStorage.setItem(STORAGE_SYNTH_AUDIO_KEY, JSON.stringify(synthAudioEnabled));
    } catch {
      // Ignore
    }
  }, [synthAudioEnabled, effectivePowerOn]);

  useEffect(() => {
    liveSynth.setMasterVolume(synthVolume);
    try {
      localStorage.setItem(STORAGE_SYNTH_VOLUME_KEY, JSON.stringify(synthVolume));
    } catch {
      // Ignore
    }
  }, [synthVolume]);

  // Subscribe the internal plugin host synth directly to the zero-driver internal MIDI bus
  useEffect(() => {
    const unsubscribe = internalMidiBus.subscribe((ev) => {
      if (ev.type === 'noteOn') {
        if (!runtimeRef.current.effectivePowerOn) return;
        liveSynth.unlock();
        liveSynth.noteOn(
          `__seq__:${ev.source}`,
          ev.note,
          ev.velocity,
          ev.soundMode,
          ev.plugin,
          ev.plugin?.programNumber ?? 0
        );
      } else if (ev.type === 'noteOff') {
        liveSynth.noteOff(`__seq__:${ev.source}`, ev.note);
      } else if (ev.type === 'cc') {
        if (!runtimeRef.current.effectivePowerOn) return;
        liveSynth.handleCC(ev.cc, ev.value);
      } else if (ev.type === 'allNotesOff') {
        liveSynth.allNotesOff();
      }
    });
    return unsubscribe;
  }, []);

  // Unlock browser Web Audio on first user gesture so physical MIDI keyboards play immediately.
  // Also release any held in-app synth notes if the window loses focus so keys never hang.
  useEffect(() => {
    const unlock = () => liveSynth.unlock();
    const releaseAllOnBlur = () => {
      heldPhysicalNotesRef.current.clear();
      liveSynth.allNotesOff();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') releaseAllOnBlur();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('blur', releaseAllOnBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('blur', releaseAllOnBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Auto-detect singular connected device and pair automatically
  useEffect(() => {
    if (!autoConnectSingular) return;
    if (allInputs.length === 1 && soloInputId !== allInputs[0].id) {
      setSoloInputId(allInputs[0].id);
    }
    if (allOutputs.length === 1 && soloOutputId !== allOutputs[0].id) {
      setSoloOutputId(allOutputs[0].id);
    }
  }, [autoConnectSingular, allInputs, allOutputs, soloInputId, soloOutputId]);

  // Configure MIDI engine & clock engine once
  useEffect(() => {
    midiEngine.configure({
      onLog: (event) => {
        if (logsPausedRef.current) return;
        pendingLogsRef.current.push(event);
        if (pendingLogsRef.current.length > 80) {
          pendingLogsRef.current.splice(0, pendingLogsRef.current.length - 80);
        }
        if (logRafRef.current === null) {
          logRafRef.current = window.requestAnimationFrame(() => {
            logRafRef.current = null;
            const batch = pendingLogsRef.current;
            if (batch.length === 0) return;
            pendingLogsRef.current = [];
            batch.reverse();
            setLogs((prev) => {
              const next = [...batch, ...prev];
              return next.length > 160 ? next.slice(0, 160) : next;
            });
          });
        }
      },
      onPortsChanged: (inputs, outputs) => {
        setHwInputs(inputs);
        setHwOutputs(outputs);
      },
      onExternalClock: (inputId, portName, byte, ts) => {
        midiClock.handleExternalClockByte(inputId, portName, byte, ts);
      },
      onUsbChanged: (devices) => {
        setHwUsbDevices(devices);
      },
      onInputActivity: (inputId, data, _ts, portName) => {
        if (data.length === 0) return;
        const statusByte = data[0];
        if (statusByte === 0xf8) return; // Keep telemetry smooth; clock ticks handled separately
        const nibble = statusByte & 0xf0;
        const ch = statusByte < 0xf0 ? (statusByte & 0x0f) + 1 : null;
        const nowMs = Date.now();
        const isNoteOn = nibble === 0x90 && (data[2] ?? 0) > 0;
        const isNoteOff = nibble === 0x80 || (nibble === 0x90 && (data[2] ?? 0) === 0);

        // Key voices by hardware device family (so STARRYKEY-37 + MIDIIN2 share one voice ID
        // and cross-port Note Offs NEVER leave a note hanging forever!)
        const resolvedName =
          portName ??
          runtimeRef.current.allInputs.find((d) => d.id === inputId)?.name ??
          inputId;
        const familyKey = `fam:${getHardwareDeviceFamily(resolvedName).slice(0, 14) || inputId}`;

        // Drive built-in polyphonic Web Audio synth from real physical MIDI IN keyboards.
        // Mirror ports (e.g. MIDIIN2 / MIDIIN3 of STARRYKEY-37 PLAY Midi) strictly inherit
        // the primary port's channel filter, enabled state, loopback guard, volume, and plugin
        // so a stale Omni mirror can never bypass the selected MIDI channel or cross-trigger.
        const isMirror = isSecondaryMirrorPort(resolvedName);
        const primarySibling = isMirror
          ? runtimeRef.current.allInputs.find(
              (d) =>
                d.id !== inputId &&
                !isSecondaryMirrorPort(d.name) &&
                areSameHardwareFamily(d.name, resolvedName)
            )
          : undefined;
        const ownParams = runtimeRef.current.deviceParams[inputId];
        const primaryParams = primarySibling
          ? runtimeRef.current.deviceParams[primarySibling.id]
          : undefined;
        const siblingWithPlugin =
          !ownParams?.activePluginId && !primaryParams?.activePluginId
            ? runtimeRef.current.allInputs.find(
                (d) =>
                  d.id !== inputId &&
                  areSameHardwareFamily(d.name, resolvedName) &&
                  Boolean(runtimeRef.current.deviceParams[d.id]?.activePluginId)
              )
            : undefined;
        const pluginSiblingParams = siblingWithPlugin
          ? runtimeRef.current.deviceParams[siblingWithPlugin.id]
          : undefined;
        const pIn = {
          ...DEFAULT_DEVICE_PARAMS,
          ...(pluginSiblingParams ?? {}),
          ...(ownParams ?? {}),
          ...(primaryParams ?? {}),
          activePluginId:
            primaryParams?.activePluginId ??
            ownParams?.activePluginId ??
            pluginSiblingParams?.activePluginId ??
            null,
        };
        const activePlg = pIn.activePluginId
          ? runtimeRef.current.plugins.find((pl) => pl.id === pIn.activePluginId) ?? null
          : null;
        const effectiveSoundMode: SoundEngineMode =
          activePlg && pIn.soundMode === 'midiControl'
            ? activePlg.soundMode || 'plugin'
            : pIn.soundMode;
        const effectiveInputId = primarySibling?.id ?? inputId;
        const soloBlocked =
          runtimeRef.current.routingMode === 'solo' &&
          runtimeRef.current.soloInputId !== null &&
          runtimeRef.current.soloInputId !== inputId &&
          runtimeRef.current.soloInputId !== effectiveInputId;

        if (isNoteOff) {
          // ALWAYS release matching held voice regardless of enabled/solo/channel/transpose changes
          const rawNote = data[1] ?? 0;
          const heldKey = `${familyKey}:${rawNote}`;
          const startedNote = heldPhysicalNotesRef.current.get(heldKey);
          heldPhysicalNotesRef.current.delete(heldKey);
          if (startedNote !== undefined) {
            liveSynth.noteOff(familyKey, startedNote);
          }
          // Fallback release for current computed note & raw note
          const fallbackNote = Math.max(
            0,
            Math.min(127, rawNote + (pIn.transpose || 0) + (pIn.semitoneShift || 0))
          );
          if (fallbackNote !== startedNote) {
            liveSynth.noteOff(familyKey, fallbackNote);
          }
          if (rawNote !== startedNote && rawNote !== fallbackNote) {
            liveSynth.noteOff(familyKey, rawNote);
          }
          internalMidiBus.emitHardwareNote({
            type: 'noteOff',
            note: startedNote ?? rawNote,
            velocity: 0,
            deviceName: resolvedName,
          });
        } else if (isNoteOn && !runtimeRef.current.effectivePowerOn) {
          liveSynth.setLastBlockReason('Blocked: SignalHub Power is OFF or in Standby');
        } else if (isNoteOn && !pIn.enabled) {
          liveSynth.setLastBlockReason(`Blocked: ${resolvedName} is disabled`);
        } else if (isNoteOn && soloBlocked) {
          liveSynth.setLastBlockReason('Blocked: Solo mode is focused on another keyboard');
        } else if (runtimeRef.current.effectivePowerOn && pIn.enabled && !soloBlocked) {
          const chMatches = pIn.channelIn === 0 || ch === null || ch === pIn.channelIn;
          if (!chMatches && isNoteOn) {
            liveSynth.setLastBlockReason(
              `Blocked: ${resolvedName} sends Ch ${ch}, Hub filter is Ch ${pIn.channelIn}`
            );
          } else if (chMatches) {
            if (isNoteOn) {
              const rawNote = data[1] ?? 0;
              const low = Number.isFinite(pIn.zoneLowNote) ? pIn.zoneLowNote : 0;
              const high = Number.isFinite(pIn.zoneHighNote) ? pIn.zoneHighNote : 127;
              const zLow = Math.min(low, high);
              const zHigh = Math.max(low, high);
              if (rawNote < zLow || rawNote > zHigh) {
                liveSynth.setLastBlockReason(
                  `Blocked: ${midiNoteToName(rawNote)} is outside key zone (${midiNoteToName(zLow)}–${midiNoteToName(zHigh)})`
                );
              } else {
                const effVol = pIn.outputMuted ? 0 : Math.max(0, Math.min(1, pIn.outputVolume ?? 1));
                if (effVol <= 0.001) {
                  liveSynth.setLastBlockReason(
                    `Blocked: ${resolvedName} volume is ${pIn.outputMuted ? 'Muted' : '0%'}`
                  );
                }
                const playedNote = Math.max(
                  0,
                  Math.min(127, rawNote + (pIn.transpose || 0) + (pIn.semitoneShift || 0))
                );
                heldPhysicalNotesRef.current.set(`${familyKey}:${rawNote}`, playedNote);
                liveSynth.setSourceVolume(familyKey, effVol);
                liveSynth.noteOn(
                  familyKey,
                  playedNote,
                  data[2] ?? 100,
                  effectiveSoundMode,
                  activePlg,
                  pIn.nativeProgramNumber
                );
                if (effVol <= 0.001) {
                  liveSynth.setLastBlockReason(
                    `Blocked: ${resolvedName} volume is ${pIn.outputMuted ? 'Muted' : '0%'}`
                  );
                }
                internalMidiBus.emitHardwareNote({
                  type: 'noteOn',
                  note: playedNote,
                  velocity: data[2] ?? 100,
                  deviceName: resolvedName,
                });
              }
            } else if (nibble === 0xb0) {
              liveSynth.handleCC(data[1] ?? 0, data[2] ?? 0);
            } else if (nibble === 0xe0) {
              const raw = (((data[2] ?? 64) << 7) | (data[1] ?? 0)) - 8192;
              liveSynth.handlePitchBend(Math.max(-1, Math.min(1, raw / 8192)));
            }
          }
        }

        // Coalesce telemetry UI updates to at most 1 React render per animation frame
        const base =
          pendingTelemetryRef.current[inputId] ??
          telemetryMapRef.current[inputId] ??
          createEmptyTelemetry();
        let activeNotes = base.activeNotes;
        let lastVelocity = base.lastVelocity;
        let pitchBend = base.pitchBend;
        let modWheel = base.modWheel;
        let lastCommand = base.lastCommand;
        let lastNoteAtMs = base.lastNoteAtMs;

        if (nibble === 0x90 && (data[2] ?? 0) > 0) {
          const note = data[1] ?? 0;
          const vel = data[2] ?? 0;
          activeNotes = activeNotes.includes(note) ? activeNotes : [...activeNotes, note];
          lastVelocity = vel;
          lastCommand = `Note On ${midiNoteToName(note)} · v${vel}${ch ? ` · Ch ${ch}` : ''}`;
          lastNoteAtMs = nowMs;
        } else if (nibble === 0x80 || (nibble === 0x90 && (data[2] ?? 0) === 0)) {
          const note = data[1] ?? 0;
          activeNotes = activeNotes.filter((n) => n !== note);
          lastCommand = `Note Off ${midiNoteToName(note)}${ch ? ` · Ch ${ch}` : ''}`;
        } else if (nibble === 0xb0) {
          const cc = data[1] ?? 0;
          const val = data[2] ?? 0;
          if (cc === 1) modWheel = val;
          lastCommand = `CC #${cc} = ${val}${ch ? ` · Ch ${ch}` : ''}`;
        } else if (nibble === 0xe0) {
          const raw = (((data[2] ?? 64) << 7) | (data[1] ?? 0)) - 8192;
          pitchBend = Math.max(-1, Math.min(1, raw / 8192));
          lastCommand = `Bend ${raw >= 0 ? `+${raw}` : raw}`;
        } else if (nibble === 0xc0) {
          lastCommand = `Program #${data[1] ?? 0}`;
        } else if (statusByte === 0xfa) {
          lastCommand = 'Clock Start';
        } else if (statusByte === 0xfc) {
          lastCommand = 'Clock Stop';
        }

        const nextEntry: InputTelemetry = {
          activeNotes,
          lastVelocity,
          pitchBend,
          modWheel,
          lastCommand,
          lastNoteAtMs,
          lastPulseAtMs: nowMs,
          lastRawChannel: ch ?? base.lastRawChannel ?? null,
        };
        pendingTelemetryRef.current[inputId] = nextEntry;
        telemetryMapRef.current[inputId] = nextEntry;
        if (primarySibling && ch !== null) {
          const pBase =
            pendingTelemetryRef.current[primarySibling.id] ??
            telemetryMapRef.current[primarySibling.id] ??
            createEmptyTelemetry();
          const pEntry: InputTelemetry = {
            ...pBase,
            lastRawChannel: ch,
            lastPulseAtMs: nowMs,
          };
          pendingTelemetryRef.current[primarySibling.id] = pEntry;
          telemetryMapRef.current[primarySibling.id] = pEntry;
        }

        if (telemetryRafRef.current === null) {
          telemetryRafRef.current = window.requestAnimationFrame(() => {
            telemetryRafRef.current = null;
            const batch = pendingTelemetryRef.current;
            if (Object.keys(batch).length === 0) return;
            pendingTelemetryRef.current = {};
            setTelemetryMap((prev) => ({ ...prev, ...batch }));
          });
        }
      },
      getRoutingContext: () => ({
        routingMode: runtimeRef.current.routingMode,
        soloInputId: runtimeRef.current.soloInputId,
        soloOutputId: runtimeRef.current.soloOutputId,
        deviceParams: runtimeRef.current.deviceParams,
        routes: runtimeRef.current.routes,
        linkGroups: runtimeRef.current.linkGroups,
        allInputs: runtimeRef.current.allInputs,
        virtualOutputs: runtimeRef.current.virtualOutputs,
      }),
    });

    midiClock.configure({
      getState: () => {
        const activeEntry = Object.values(runtimeRef.current.deviceParams).find(
          (p) => p.activePluginId
        );
        return {
          config: runtimeRef.current.clock,
          triggerLanes: runtimeRef.current.triggerLanes,
          allOutputs: runtimeRef.current.allOutputs,
          deviceParams: runtimeRef.current.deviceParams,
          routingMode: runtimeRef.current.routingMode,
          soloOutputId: runtimeRef.current.soloOutputId,
          plugins: runtimeRef.current.plugins,
          activePluginId: activeEntry?.activePluginId ?? null,
          activeSoundMode: activeEntry?.soundMode ?? 'plugin',
        };
      },
      onStatus: (snapshot) => {
        setStatus(snapshot);
      },
    });

    // Silent initial auto-detection scan
    void (async () => {
      if (isWebMidiSupported()) {
        const res = await midiEngine.scanMidi(false);
        if (res.error) setMidiError(res.error);
      }
      if (isWebUsbSupported()) {
        await midiEngine.scanUsbDevices();
      }
    })();

    return () => {
      if (logRafRef.current !== null) {
        window.cancelAnimationFrame(logRafRef.current);
        logRafRef.current = null;
      }
      if (telemetryRafRef.current !== null) {
        window.cancelAnimationFrame(telemetryRafRef.current);
        telemetryRafRef.current = null;
      }
      midiClock.dispose();
    };
  }, []);

  // Keyboard shortcuts: Space = Play/Pause, Shift+Esc = Panic
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (e.key === 'Escape' && isPresetModalOpen) {
        setIsPresetModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && e.shiftKey) {
        bruteSeqEngine.stop();
        bruteSeqSongEngine.stop();
        internalMidiBus.allNotesOff('panic');
        liveSynth.allNotesOff();
        midiEngine.panicAllNotesOff(runtimeRef.current.allOutputs);
        showToast('Sent All Notes Off to every connected port');
        return;
      }
      if (!isInput && e.code === 'Space') {
        e.preventDefault();
        if (midiClock.getStatusSnapshot().isPlaying) {
          midiClock.stop(false);
        } else {
          midiClock.start();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPresetModalOpen, showToast]);

  const handleScanDevices = useCallback(async () => {
    setIsScanning(true);
    setMidiError(null);
    setUsbError(null);
    try {
      const midiRes = await midiEngine.scanMidi(false);
      if (midiRes.error) setMidiError(midiRes.error);
      const usbRes = await midiEngine.scanUsbDevices();
      if (usbRes.error && usbRes.supported) setUsbError(usbRes.error);
      const count = midiRes.inputs.length + midiRes.outputs.length;
      showToast(
        count > 0
          ? `Detected ${count} hardware MIDI port${count === 1 ? '' : 's'}`
          : 'Scan complete — no hardware MIDI ports detected'
      );
    } finally {
      setIsScanning(false);
    }
  }, [showToast]);

  const handleScanUsbOnly = useCallback(async () => {
    setUsbError(null);
    const res = await midiEngine.scanUsbDevices();
    if (res.error) setUsbError(res.error);
    else showToast(`USB bus refreshed (${res.devices.length} authorized)`);
  }, [showToast]);

  const handleAuthorizeUsb = useCallback(async () => {
    setUsbError(null);
    const res = await midiEngine.requestUsbDevice();
    if (res.error) {
      setUsbError(res.error);
    } else if (res.device) {
      showToast(`Connected ${res.device.productName}`);
    }
  }, [showToast]);

  const handleAddVirtualDevice = useCallback(
    (templateKey: string) => {
      const suffix = Math.random().toString(36).slice(2, 5);
      const { devices, usb } = buildVirtualPair(templateKey, suffix);
      setVirtualDevices((prev) => [...prev, ...devices]);
      setVirtualUsbDevices((prev) => [...prev, usb]);
      // Automatically create a route if in individual mode and both sides exist
      const addedIn = devices.find((d) => d.direction === 'input');
      const addedOut = devices.find((d) => d.direction === 'output');
      if (addedIn && addedOut) {
        setRoutes((prev) => [
          ...prev,
          {
            id: `rt-${addedIn.id}-${addedOut.id}`,
            inputId: addedIn.id,
            outputId: addedOut.id,
            enabled: true,
            channelOverride: null,
          },
        ]);
      }
      showToast(`Mounted virtual device: ${usb.productName}`);
    },
    [showToast]
  );

  const handleRemoveVirtualDevice = useCallback((deviceId: string) => {
    setVirtualDevices((prev) => prev.filter((d) => d.id !== deviceId));
    setRoutes((prev) =>
      prev.filter((r) => r.inputId !== deviceId && r.outputId !== deviceId)
    );
    setLinkGroups((prev) =>
      prev
        .map((g) => ({
          ...g,
          memberInputIds: g.memberInputIds.filter((id) => id !== deviceId),
          sharedOutputIds: g.sharedOutputIds.filter((id) => id !== deviceId),
          primaryInputId: g.primaryInputId === deviceId ? null : g.primaryInputId,
        }))
        .filter((g) => g.memberInputIds.length > 0)
    );
    const baseKey = deviceId.replace(/-(in|out)$/, '');
    setVirtualUsbDevices((prev) => prev.filter((u) => !u.id.includes(baseKey)));
  }, []);

  const handleUpdateUsbDevice = useCallback(
    (id: string, patch: Partial<UsbDeviceRecord>) => {
      setHwUsbDevices((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
      setVirtualUsbDevices((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
      if (patch.appBridgeLabel && patch.pairedMidiPortId) {
        setVirtualDevices((prev) =>
          prev.map((p) =>
            p.id === patch.pairedMidiPortId
              ? { ...p, appBridge: patch.appBridgeLabel }
              : p
          )
        );
      }
    },
    []
  );

  const handleRemoveUsbDevice = useCallback((id: string) => {
    setVirtualUsbDevices((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const handlePingUsbDevice = useCallback(
    (device: UsbDeviceRecord) => {
      const targetId = device.pairedMidiPortId || 'all';
      midiEngine.sendNote(targetId, 1, 60, 100, 160, allOutputs, routingMode, soloOutputId);
      showToast(`Sent test pulse to ${device.productName}`);
    },
    [allOutputs, routingMode, soloOutputId, showToast]
  );

  // Preset loading / saving
  const applyPreset = useCallback((preset: HubPreset) => {
    const copy = clonePreset(preset);
    setActivePresetId(copy.id);
    setRoutingMode(copy.routingMode);
    setSoloInputId(copy.soloInputId);
    setSoloOutputId(copy.soloOutputId);
    setAutoConnectSingular(copy.autoConnectSingular);
    setDeviceParams(copy.deviceParams);
    setRoutes(copy.routes);
    setLinkGroups(copy.linkGroups ?? []);
    setClock(copy.clock);
    setTriggerLanes(copy.triggerLanes);
    setIsDirty(false);
  }, []);

  const handleSaveCurrentPreset = useCallback(() => {
    setPresets((prev) =>
      prev.map((p) =>
        p.id === activePresetId
          ? {
              ...p,
              updatedAt: new Date().toISOString(),
              routingMode,
              soloInputId,
              soloOutputId,
              autoConnectSingular,
              deviceParams,
              routes,
              linkGroups,
              clock,
              triggerLanes,
            }
          : p
      )
    );
    setIsDirty(false);
    showToast(`Saved "${activePreset?.name ?? 'Preset'}"`);
  }, [
    activePresetId,
    activePreset,
    routingMode,
    soloInputId,
    soloOutputId,
    autoConnectSingular,
    deviceParams,
    routes,
    linkGroups,
    clock,
    triggerLanes,
    showToast,
  ]);

  const handleSaveAsNewPreset = useCallback(
    (name: string, description: string) => {
      const id = `preset-${Date.now()}`;
      const newPreset: HubPreset = {
        id,
        name,
        description,
        updatedAt: new Date().toISOString(),
        routingMode,
        soloInputId,
        soloOutputId,
        autoConnectSingular,
        deviceParams: { ...deviceParams },
        routes: routes.map((r) => ({ ...r })),
        linkGroups: linkGroups.map((g) => ({
          ...g,
          memberInputIds: [...g.memberInputIds],
          sharedOutputIds: [...g.sharedOutputIds],
        })),
        clock: { ...clock },
        triggerLanes: triggerLanes.map((l) => ({ ...l, steps: [...l.steps] })),
      };
      setPresets((prev) => [...prev, newPreset]);
      setActivePresetId(id);
      setIsDirty(false);
      showToast(`Created preset "${name}"`);
    },
    [
      routingMode,
      soloInputId,
      soloOutputId,
      autoConnectSingular,
      deviceParams,
      routes,
      linkGroups,
      clock,
      triggerLanes,
      showToast,
    ]
  );

  const handleDuplicatePreset = useCallback(
    (id: string) => {
      const src = presets.find((p) => p.id === id);
      if (!src) return;
      const copy = clonePreset(src);
      copy.id = `preset-${Date.now()}`;
      copy.name = `${src.name} Copy`;
      copy.updatedAt = new Date().toISOString();
      setPresets((prev) => [...prev, copy]);
      showToast(`Duplicated "${src.name}"`);
    },
    [presets, showToast]
  );

  const handleRenamePreset = useCallback((id: string, name: string) => {
    setPresets((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p))
    );
  }, []);

  const handleDeletePreset = useCallback(
    (id: string) => {
      setPresets((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((p) => p.id !== id);
        if (activePresetId === id && next[0]) {
          applyPreset(next[0]);
        }
        return next;
      });
    },
    [activePresetId, applyPreset]
  );

  const handleImportPresets = useCallback(
    (imported: HubPreset[]) => {
      setPresets((prev) => [...prev, ...imported.map((p, idx) => ({ ...p, id: `${p.id}-${Date.now()}-${idx}` }))]);
    },
    []
  );

  const createCurrentRigBundle = useCallback(() => {
    const active = presets.find((p) => p.id === activePresetId);
    return buildRigBundle({
      rigName: active?.name ?? 'SignalHub Rig',
      presets,
      activePresetId,
      virtualDevices,
      virtualUsbDevices,
      plugins,
      pluginRules,
      autoLoadPlugins,
      synthAudioEnabled,
      synthVolume,
      kick: kickConfig,
    });
  }, [
    presets,
    activePresetId,
    virtualDevices,
    virtualUsbDevices,
    plugins,
    pluginRules,
    autoLoadPlugins,
    synthAudioEnabled,
    synthVolume,
    kickConfig,
  ]);

  const handleExportRigBundle = useCallback(() => {
    const bundle = createCurrentRigBundle();
    const slug = bundle.rigName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'signalhub-rig';
    triggerFileDownload(
      JSON.stringify(bundle, null, 2),
      `${slug}.shrig.json`,
      'application/json;charset=utf-8'
    );
    showToast(`Exported rig bundle "${slug}.shrig.json"`);
  }, [createCurrentRigBundle, showToast]);

  const handleImportRigBundle = useCallback(
    (bundle: SignalHubRigBundle) => {
      setPresets(bundle.hub.presets);
      const nextActive =
        bundle.hub.presets.find((p) => p.id === bundle.hub.activePresetId) ??
        bundle.hub.presets[0];
      if (nextActive) {
        applyPreset(nextActive);
      }
      setVirtualDevices(bundle.hub.virtualDevices);
      setVirtualUsbDevices(bundle.hub.virtualUsbDevices);
      setPlugins(bundle.hub.plugins);
      setPluginRules(bundle.hub.pluginRules);
      setAutoLoadPlugins(bundle.hub.autoLoadPlugins);
      setSynthAudioEnabled(bundle.hub.synthAudioEnabled);
      setSynthVolume(bundle.hub.synthVolume);
      setKickConfig(normalizeKickConfig(bundle.kick));
      writeBruteSeqToStorage(bundle.bruteSeq);
      setRigRevision((r) => r + 1);
      showToast(`Imported full rig "${bundle.rigName}"`);
    },
    [applyPreset, showToast]
  );

  const handleExportKickHeader = useCallback(() => {
    const bundle = createCurrentRigBundle();
    const header = buildKickCppHeader(bundle);
    triggerFileDownload(header, 'signalhub_kick_rig.h', 'text/plain;charset=utf-8');
    showToast('Exported signalhub_kick_rig.h for Behringer KICK (0700-AAM)');
  }, [createCurrentRigBundle, showToast]);

  const handleExportKickGuide = useCallback(() => {
    const bundle = createCurrentRigBundle();
    const md = buildKickGuideMarkdown(bundle);
    triggerFileDownload(md, 'SIGNALHUB_KICK_SETUP.md', 'text/markdown;charset=utf-8');
    showToast('Downloaded SIGNALHUB_KICK_SETUP.md');
  }, [createCurrentRigBundle, showToast]);

  const handleExportKickLinkHtml = useCallback(() => {
    const active = presets.find((p) => p.id === activePresetId);
    const html = buildKickLinkHtml(active?.name ?? 'SignalHub Rig');
    triggerFileDownload(html, 'SignalHub-MIDI-App.html', 'text/html;charset=utf-8');
    showToast('Downloaded clickable app link (SignalHub-MIDI-App.html)');
  }, [presets, activePresetId, showToast]);

  const handleExportKickLinkUrl = useCallback(() => {
    const shortcut = buildKickLinkUrlFile();
    triggerFileDownload(shortcut, 'SignalHub-MIDI-App.url', 'text/plain;charset=utf-8');
    showToast('Downloaded Windows shortcut (SignalHub-MIDI-App.url)');
  }, [showToast]);

  const handleExportKickAdapter = useCallback(() => {
    triggerFileDownload(buildKickAdapterHeader(), 'signalhub_kick_adapter.h', 'text/plain;charset=utf-8');
    showToast('Downloaded isolated adapter (signalhub_kick_adapter.h)');
  }, [showToast]);

  const handleExportKickCheck = useCallback(() => {
    triggerFileDownload(buildKickCheckCpp(), 'signalhub_kick_check.cpp', 'text/plain;charset=utf-8');
    showToast('Downloaded verification program (signalhub_kick_check.cpp)');
  }, [showToast]);

  const handleExportKickCMake = useCallback(() => {
    triggerFileDownload(buildKickCMakeLists(), 'CMakeLists.signalhub.txt', 'text/plain;charset=utf-8');
    showToast('Downloaded CMake check (save as signalhub/CMakeLists.txt)');
  }, [showToast]);

  const handleExportCopilotPrompt = useCallback(() => {
    const bundle = createCurrentRigBundle();
    triggerFileDownload(buildCopilotKickPrompt(bundle), 'COPILOT_KICK_PROMPT.md', 'text/markdown;charset=utf-8');
    showToast('Downloaded COPILOT_KICK_PROMPT.md');
  }, [createCurrentRigBundle, showToast]);

  const handleGetCopilotPrompt = useCallback(() => {
    const bundle = createCurrentRigBundle();
    return buildCopilotKickPrompt(bundle);
  }, [createCurrentRigBundle]);

  const handleExportKickBridge = useCallback(() => {
    triggerFileDownload(buildKickBridgeHeader(), 'signalhub_kick_bridge.h', 'text/plain;charset=utf-8');
    showToast('Downloaded live bridge (signalhub_kick_bridge.h)');
  }, [showToast]);

  const handleExportCopilotBridgePrompt = useCallback(() => {
    const bundle = createCurrentRigBundle();
    triggerFileDownload(
      buildCopilotKickBridgePrompt(bundle),
      'COPILOT_KICK_BRIDGE_PROMPT.md',
      'text/markdown;charset=utf-8'
    );
    showToast('Downloaded COPILOT_KICK_BRIDGE_PROMPT.md');
  }, [createCurrentRigBundle, showToast]);

  const handleGetCopilotBridgePrompt = useCallback(() => {
    const bundle = createCurrentRigBundle();
    return buildCopilotKickBridgePrompt(bundle);
  }, [createCurrentRigBundle]);

  const handleGetRigSnapshot = useCallback(() => {
    const bundle = createCurrentRigBundle();
    return computeRigSnapshot(bundle);
  }, [createCurrentRigBundle]);

  // Device parameter & route updates
  const handleUpdateDeviceParams = useCallback(
    (deviceId: string, patch: Partial<DeviceParameters>) => {
      const prevParams = {
        ...DEFAULT_DEVICE_PARAMS,
        ...(runtimeRef.current.deviceParams[deviceId] ?? {}),
      };
      const nextParams: DeviceParameters = {
        ...prevParams,
        ...patch,
        filters: patch.filters ? { ...patch.filters } : { ...prevParams.filters },
      };

      // Mirror channel/isolation/volume/performance settings across Windows multi-port
      // siblings in the same hardware family (e.g. STARRYKEY-37 PLAY Midi + MIDIIN2/MIDIIN3)
      const inpForFamily = runtimeRef.current.allInputs.find((d) => d.id === deviceId);
      const siblingIds = inpForFamily
        ? runtimeRef.current.allInputs
            .filter((d) => d.id !== deviceId && areSameHardwareFamily(d.name, inpForFamily.name))
            .map((d) => d.id)
        : [];
      const syncedPatch: Partial<DeviceParameters> = {};
      if (patch.channelIn !== undefined) syncedPatch.channelIn = patch.channelIn;
      if (patch.channelOut !== undefined) syncedPatch.channelOut = patch.channelOut;
      if (patch.enabled !== undefined) syncedPatch.enabled = patch.enabled;
      if (patch.loopbackGuard !== undefined) syncedPatch.loopbackGuard = patch.loopbackGuard;
      if (patch.outputVolume !== undefined) syncedPatch.outputVolume = patch.outputVolume;
      if (patch.outputMuted !== undefined) syncedPatch.outputMuted = patch.outputMuted;
      if (patch.zoneLowNote !== undefined) syncedPatch.zoneLowNote = patch.zoneLowNote;
      if (patch.zoneHighNote !== undefined) syncedPatch.zoneHighNote = patch.zoneHighNote;
      if (patch.transpose !== undefined) syncedPatch.transpose = patch.transpose;
      if (patch.semitoneShift !== undefined) syncedPatch.semitoneShift = patch.semitoneShift;
      if (patch.soundMode !== undefined) syncedPatch.soundMode = patch.soundMode;
      if (patch.filters !== undefined) syncedPatch.filters = { ...patch.filters };
      const hasSyncedKeys = Object.keys(syncedPatch).length > 0;

      setDeviceParams((prev) => {
        const current = prev[deviceId] ?? DEFAULT_DEVICE_PARAMS;
        const nextMap: Record<string, DeviceParameters> = {
          ...prev,
          [deviceId]: {
            ...current,
            ...patch,
            filters: patch.filters ? { ...patch.filters } : { ...current.filters },
          },
        };
        if (hasSyncedKeys && siblingIds.length > 0) {
          for (const sibId of siblingIds) {
            const sibCur = nextMap[sibId] ?? DEFAULT_DEVICE_PARAMS;
            nextMap[sibId] = {
              ...sibCur,
              ...syncedPatch,
              filters: syncedPatch.filters
                ? { ...syncedPatch.filters }
                : { ...sibCur.filters },
            };
          }
        }
        return nextMap;
      });

      if (patch.outputVolume !== undefined || patch.outputMuted !== undefined) {
        const effVol = nextParams.outputMuted
          ? 0
          : Math.max(0, Math.min(1, nextParams.outputVolume ?? 1));
        const cc7 = Math.round(effVol * 127);
        const inpDev = runtimeRef.current.allInputs.find((d) => d.id === deviceId);
        const outDev = runtimeRef.current.allOutputs.find((d) => d.id === deviceId);
        const ch = nextParams.channelOut > 0 ? nextParams.channelOut : 1;

        if (inpDev) {
          const family = getHardwareDeviceFamily(inpDev.name);
          const familyKey = `fam:${family.slice(0, 14) || inpDev.id}`;
          liveSynth.setSourceVolume(familyKey, effVol);

          // Mirror volume as MIDI CC #7 to routed hardware outputs (respecting loopbackGuard)
          const targetIds = new Set<string>();
          if (nextParams.pluginTargetOutputId) {
            targetIds.add(nextParams.pluginTargetOutputId);
          }
          for (const rt of runtimeRef.current.routes) {
            if (rt.enabled && rt.inputId === inpDev.id) {
              targetIds.add(rt.outputId);
            }
          }
          targetIds.forEach((outId) => {
            const targetPort = runtimeRef.current.allOutputs.find((o) => o.id === outId);
            if (!targetPort) return;
            if (
              nextParams.loopbackGuard &&
              family &&
              getHardwareDeviceFamily(targetPort.name) === family
            ) {
              return;
            }
            const rt = runtimeRef.current.routes.find(
              (r) => r.enabled && r.inputId === inpDev.id && r.outputId === outId
            );
            const routeCh = rt?.channelOverride && rt.channelOverride > 0 ? rt.channelOverride : ch;
            midiEngine.sendCC(
              outId,
              routeCh,
              7,
              cc7,
              runtimeRef.current.allOutputs,
              'individual',
              null
            );
          });
        } else if (outDev) {
          midiEngine.sendCC(
            outDev.id,
            ch,
            7,
            cc7,
            runtimeRef.current.allOutputs,
            'individual',
            null
          );
        }
      }

      setIsDirty(true);
    },
    []
  );

  const handleResetDeviceParams = useCallback((deviceId: string) => {
    const inpDev = runtimeRef.current.allInputs.find((d) => d.id === deviceId);
    if (inpDev) {
      const familyKey = `fam:${getHardwareDeviceFamily(inpDev.name).slice(0, 14) || inpDev.id}`;
      liveSynth.setSourceVolume(familyKey, 1);
    }
    setDeviceParams((prev) => ({
      ...prev,
      [deviceId]: {
        ...DEFAULT_DEVICE_PARAMS,
        filters: { ...DEFAULT_DEVICE_PARAMS.filters },
      },
    }));
    setIsDirty(true);
  }, []);

  const handleToggleRoute = useCallback((inputId: string, outputId: string) => {
    setRoutes((prev) => {
      const idx = prev.findIndex((r) => r.inputId === inputId && r.outputId === outputId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], enabled: !copy[idx].enabled };
        return copy;
      }
      return [
        ...prev,
        {
          id: `rt-${inputId}-${outputId}`,
          inputId,
          outputId,
          enabled: true,
          channelOverride: null,
        },
      ];
    });
    setIsDirty(true);
  }, []);

  const handleUpdateRouteChannel = useCallback(
    (inputId: string, outputId: string, channel: number | null) => {
      setRoutes((prev) =>
        prev.map((r) =>
          r.inputId === inputId && r.outputId === outputId
            ? { ...r, channelOverride: channel }
            : r
        )
      );
      setIsDirty(true);
    },
    []
  );

  const handleConnectAllRoutes = useCallback(() => {
    const next: RoutePatch[] = [];
    for (const inp of allInputs) {
      for (const out of allOutputs) {
        next.push({
          id: `rt-${inp.id}-${out.id}`,
          inputId: inp.id,
          outputId: out.id,
          enabled: true,
          channelOverride: null,
        });
      }
    }
    setRoutes(next);
    setIsDirty(true);
  }, [allInputs, allOutputs]);

  const handleClearAllRoutes = useCallback(() => {
    setRoutes([]);
    setIsDirty(true);
  }, []);

  // Clock & trigger handlers
  const handleUpdateClock = useCallback((patch: Partial<ClockConfig>) => {
    setClock((prev) => ({ ...prev, ...patch }));
    setIsDirty(true);
  }, []);

  const handleTapTempo = useCallback(() => {
    const bpm = midiClock.tapTempo();
    if (bpm !== null) {
      setClock((prev) => ({ ...prev, bpm }));
      setIsDirty(true);
    }
  }, []);

  const handleUpdateLane = useCallback((laneId: string, patch: Partial<TriggerLane>) => {
    setTriggerLanes((prev) => prev.map((l) => (l.id === laneId ? { ...l, ...patch } : l)));
    setIsDirty(true);
  }, []);

  const handleToggleStep = useCallback((laneId: string, stepIndex: number) => {
    setTriggerLanes((prev) =>
      prev.map((l) => {
        if (l.id !== laneId) return l;
        const nextSteps = [...l.steps];
        nextSteps[stepIndex] = !nextSteps[stepIndex];
        return { ...l, steps: nextSteps };
      })
    );
    setIsDirty(true);
  }, []);

  const handleFillPattern = useCallback(
    (laneId: string, mode: 'every' | 'alternate' | 'clear') => {
      setTriggerLanes((prev) =>
        prev.map((l) => {
          if (l.id !== laneId) return l;
          const steps = Array.from({ length: 16 }, (_, idx) => {
            if (mode === 'clear') return false;
            if (mode === 'every') return idx < l.stepCount;
            return idx < l.stepCount && idx % 2 === 0;
          });
          return { ...l, steps };
        })
      );
      setIsDirty(true);
    },
    []
  );

  const handleAddLane = useCallback(() => {
    const idx = triggerLanes.length + 1;
    const newLane: TriggerLane = {
      id: `lane-${Date.now()}`,
      name: `Trigger ${idx}`,
      enabled: true,
      muted: false,
      solo: false,
      targetOutputId: 'all',
      channel: 1,
      actionType: 'note',
      noteNumber: 48 + ((idx * 3) % 24),
      velocity: 96,
      gateMs: 100,
      ccNumber: 74,
      ccValue: 100,
      programNumber: 0,
      divisionKey: '1/8',
      customPulsesPerBeat: 2,
      customTickDivider: 12,
      stepCount: 8,
      steps: [true, false, false, false, true, false, false, false, false, false, false, false, false, false, false, false],
      phaseOffsetSteps: 0,
      probability: 100,
      previewPitchHz: 220 + (idx % 6) * 110,
    };
    setTriggerLanes((prev) => [...prev, newLane]);
    setIsDirty(true);
  }, [triggerLanes.length]);

  const handleRemoveLane = useCallback((laneId: string) => {
    setTriggerLanes((prev) => prev.filter((l) => l.id !== laneId));
    setIsDirty(true);
  }, []);

  const keybedAudioCtxRef = useRef<AudioContext | null>(null);
  const sustainedVoicesRef = useRef<Map<number, { osc: OscillatorNode; gain: GainNode }>>(new Map());

  const silenceAllKeybedVoices = useCallback(() => {
    internalMidiBus.allNotesOff('panic');
    liveSynth.allNotesOff();
    const ctx = keybedAudioCtxRef.current;
    sustainedVoicesRef.current.forEach((voice) => {
      try {
        if (ctx) {
          voice.gain.gain.cancelScheduledValues(ctx.currentTime);
          voice.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
          voice.osc.stop(ctx.currentTime + 0.08);
        } else {
          voice.osc.stop();
        }
      } catch {
        // Ignore cleanup
      }
    });
    sustainedVoicesRef.current.clear();
  }, []);

  const handlePanic = useCallback(() => {
    bruteSeqEngine.stop();
    bruteSeqSongEngine.stop();
    silenceAllKeybedVoices();
    setTelemetryMap((prev) => {
      const next: Record<string, InputTelemetry> = {};
      Object.entries(prev).forEach(([k, v]) => {
        next[k] = { ...v, activeNotes: [], pitchBend: 0, lastCommand: 'Panic · All Off' };
      });
      return next;
    });
    midiEngine.panicAllNotesOff(allOutputs);
    showToast('All Notes Off sent on channels 1–16');
  }, [allOutputs, showToast, silenceAllKeybedVoices]);

  const handleSendTestNote = useCallback(
    (note: number) => {
      midiEngine.sendNote('all', 1, note, 108, 200, allOutputs, routingMode, soloOutputId);
      const freq = 440 * Math.pow(2, (note - 69) / 12);
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          if (!keybedAudioCtxRef.current) keybedAudioCtxRef.current = new Ctx();
          const ctx = keybedAudioCtxRef.current;
          if (ctx.state === 'suspended') void ctx.resume();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.08, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.2);
        }
      } catch {
        // Ignore audio errors
      }
    },
    [allOutputs, routingMode, soloOutputId]
  );

  // Per-device center keybed presses feed straight through the real MIDI IN engine pipeline
  // (audio is produced via onInputActivity -> liveSynth so mouse & hardware share one clean voice path)
  const handlePlayKeybedNote = useCallback(
    (inputDevice: MidiPortDevice, note: number, isNoteOn: boolean, velocity: number) => {
      liveSynth.unlock();
      const p = deviceParams[inputDevice.id] ?? DEFAULT_DEVICE_PARAMS;
      const ch = p.channelIn > 0 ? p.channelIn - 1 : 0;
      const statusByte = (isNoteOn ? 0x90 : 0x80) | ch;
      const velByte = isNoteOn ? Math.max(1, Math.min(127, Math.round(velocity))) : 0;
      midiEngine.handleIncomingMessage(
        inputDevice.id,
        inputDevice.name,
        new Uint8Array([statusByte, note, velByte]),
        performance.now()
      );
    },
    [deviceParams]
  );

  // 3-Way Sound Mode Switcher: MIDI Control | Plugin/VST | Native FM
  const handleSwitchSoundMode = useCallback(
    (inputDevice: MidiPortDevice, mode: SoundEngineMode) => {
      silenceAllKeybedVoices();
      const curParams = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[inputDevice.id] ?? {}) };
      const nextParams: DeviceParameters = {
        ...curParams,
        soundMode: mode,
        filters: { ...DEFAULT_DEVICE_PARAMS.filters, ...curParams.filters },
      };
      const fam = getHardwareDeviceFamily(inputDevice.name);
      setDeviceParams((prev) => {
        const copy: Record<string, DeviceParameters> = { ...prev, [inputDevice.id]: nextParams };
        if (fam) {
          for (const sib of runtimeRef.current.allInputs) {
            if (sib.id !== inputDevice.id && getHardwareDeviceFamily(sib.name) === fam) {
              const sibCur = { ...DEFAULT_DEVICE_PARAMS, ...(prev[sib.id] ?? {}) };
              copy[sib.id] = {
                ...sibCur,
                soundMode: mode,
                filters: { ...DEFAULT_DEVICE_PARAMS.filters, ...sibCur.filters },
              };
            }
          }
        }
        return copy;
      });
      midiEngine.switchDeviceSoundMode(inputDevice, mode, nextParams, allOutputs);
      setTelemetryMap((prev) => {
        const cur = prev[inputDevice.id] ?? createEmptyTelemetry();
        const modeMeta = SOUND_MODE_OPTIONS.find((m) => m.id === mode);
        return {
          ...prev,
          [inputDevice.id]: {
            ...cur,
            activeNotes: [],
            lastCommand: `${modeMeta?.label ?? mode} · CC122 ${mode === 'nativeInternal' ? 'ON' : 'OFF'}`,
            lastPulseAtMs: Date.now(),
          },
        };
      });
      setIsDirty(true);
      const label = SOUND_MODE_OPTIONS.find((m) => m.id === mode)?.label ?? mode;
      showToast(
        `${inputDevice.name} → ${label} (Local Control ${mode === 'nativeInternal' ? 'ON' : 'OFF'})`
      );
    },
    [deviceParams, allOutputs, silenceAllKeybedVoices, showToast]
  );

  // MIDI Plugin Manager & Auto-Load handlers
  const handleLoadPluginToDevice = useCallback(
    (
      inputDevice: MidiPortDevice,
      plugin: MidiPluginEntry,
      targetOutputId: string | null,
      silent = false
    ) => {
      const curParams = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[inputDevice.id] ?? {}) };
      const rawLow = Number.isFinite(plugin.zoneLowNote) ? plugin.zoneLowNote : 0;
      const rawHigh = Number.isFinite(plugin.zoneHighNote) ? plugin.zoneHighNote : 127;
      const safeLow = rawLow <= rawHigh ? rawLow : 0;
      const safeHigh = rawLow <= rawHigh ? rawHigh : 127;
      const nextParams: DeviceParameters = {
        ...curParams,
        enabled: true,
        outputMuted: false,
        outputVolume:
          curParams.outputVolume !== undefined && curParams.outputVolume > 0
            ? curParams.outputVolume
            : 1,
        soundMode: plugin.soundMode,
        channelOut: plugin.channelOut,
        octaveShift: plugin.octaveShift,
        transpose: plugin.transpose,
        zoneLowNote: safeLow,
        zoneHighNote: safeHigh,
        velocityCurve: plugin.velocityCurve,
        sendLocalControlCc: plugin.sendLocalControlCc,
        nativeProgramNumber:
          plugin.soundMode === 'nativeInternal' && plugin.programNumber !== null
            ? plugin.programNumber
            : curParams.nativeProgramNumber,
        pluginTargetOutputId: targetOutputId ?? curParams.pluginTargetOutputId,
        activePluginId: plugin.id,
        filters: { ...DEFAULT_DEVICE_PARAMS.filters, ...curParams.filters },
      };
      const fam = getHardwareDeviceFamily(inputDevice.name);
      const famKey = `fam:${fam.slice(0, 14) || inputDevice.id}`;
      liveSynth.releaseSource(famKey);
      liveSynth.setSourceVolume(famKey, nextParams.outputVolume ?? 1);
      setDeviceParams((prev) => {
        const copy: Record<string, DeviceParameters> = { ...prev, [inputDevice.id]: nextParams };
        // Mirror loaded plugin state to sibling multi-port entries (e.g. MIDIIN2/MIDIIN3)
        // so every physical port in the device family plays the pre-loaded plugin.
        for (const sib of runtimeRef.current.allInputs) {
          if (sib.id !== inputDevice.id && areSameHardwareFamily(sib.name, inputDevice.name)) {
            const sibCur = { ...DEFAULT_DEVICE_PARAMS, ...(prev[sib.id] ?? {}) };
            copy[sib.id] = {
              ...sibCur,
              enabled: true,
              outputMuted: false,
              outputVolume: nextParams.outputVolume,
              soundMode: plugin.soundMode,
              channelOut: plugin.channelOut,
              octaveShift: plugin.octaveShift,
              transpose: plugin.transpose,
              zoneLowNote: safeLow,
              zoneHighNote: safeHigh,
              velocityCurve: plugin.velocityCurve,
              sendLocalControlCc: plugin.sendLocalControlCc,
              nativeProgramNumber: nextParams.nativeProgramNumber,
              pluginTargetOutputId: targetOutputId ?? sibCur.pluginTargetOutputId,
              activePluginId: plugin.id,
              filters: { ...DEFAULT_DEVICE_PARAMS.filters, ...sibCur.filters },
            };
          }
        }
        return copy;
      });
      const res = midiEngine.applyPluginToDevice(
        inputDevice,
        plugin,
        targetOutputId,
        allOutputs,
        curParams.channelIn
      );
      if (!silent) {
        liveSynth.unlock();
        liveSynth.playShortPreview(60, plugin.soundMode, plugin);
      }
      const nowIso = new Date().toISOString();
      setPluginRules((prev) =>
        prev.map((r) =>
          r.pluginId === plugin.id &&
          inputDevice.name.toLowerCase().includes(r.deviceMatch.trim().toLowerCase())
            ? { ...r, lastLoadedAt: nowIso }
            : r
        )
      );
      setTelemetryMap((prev) => {
        const cur = prev[inputDevice.id] ?? createEmptyTelemetry();
        return {
          ...prev,
          [inputDevice.id]: {
            ...cur,
            lastCommand: `Loaded ${plugin.name}${plugin.programNumber !== null ? ` · PC #${plugin.programNumber}` : ''}`,
            lastPulseAtMs: Date.now(),
          },
        };
      });
      setIsDirty(true);
      const lastCh = telemetryMapRef.current[inputDevice.id]?.lastRawChannel;
      if (!silent) {
        if (curParams.channelIn > 0 && lastCh != null && lastCh !== curParams.channelIn) {
          showToast(
            `Loaded "${plugin.name}" — note: ${inputDevice.name} sends Ch ${lastCh}, Hub filter is Ch ${curParams.channelIn}`
          );
        } else {
          showToast(
            `Loaded "${plugin.name}" → ${inputDevice.name}${
              res.targetName ? ` (${res.sentCount} MIDI msg${res.sentCount === 1 ? '' : 's'})` : ''
            }`
          );
        }
      }
      return res;
    },
    [deviceParams, allOutputs, showToast]
  );

  const handleUpsertPlugin = useCallback((plugin: MidiPluginEntry) => {
    setPlugins((prev) => {
      const idx = prev.findIndex((p) => p.id === plugin.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = plugin;
        return copy;
      }
      return [plugin, ...prev];
    });
  }, []);

  const handleImportPluginBundle = useCallback(
    (incomingPlugins: MidiPluginEntry[], incomingRules: DevicePluginMapRule[]) => {
      setPlugins((prev) => {
        const byKey = new Map<string, MidiPluginEntry>();
        prev.forEach((p) => byKey.set(`${p.format}::${p.name.toLowerCase()}`, p));
        incomingPlugins.forEach((p) => {
          const key = `${p.format}::${p.name.toLowerCase()}`;
          if (!byKey.has(key)) byKey.set(key, p);
        });
        return Array.from(byKey.values());
      });
      if (incomingRules.length > 0) {
        setPluginRules((prev) => {
          const ids = new Set(prev.map((r) => r.id));
          return [...prev, ...incomingRules.filter((r) => !ids.has(r.id))];
        });
      }
    },
    []
  );

  const handleDeletePlugin = useCallback((pluginId: string) => {
    setPlugins((prev) => prev.filter((p) => p.id !== pluginId));
    setPluginRules((prev) => prev.filter((r) => r.pluginId !== pluginId));
    setDeviceParams((prev) => {
      const copy = { ...prev };
      Object.keys(copy).forEach((devId) => {
        if (copy[devId].activePluginId === pluginId) {
          copy[devId] = { ...copy[devId], activePluginId: null };
        }
      });
      return copy;
    });
  }, []);

  const handleUpsertPluginRule = useCallback((rule: DevicePluginMapRule) => {
    setPluginRules((prev) => {
      const idx = prev.findIndex((r) => r.id === rule.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = rule;
        return copy;
      }
      return [...prev, rule];
    });
  }, []);

  const handleDeletePluginRule = useCallback((ruleId: string) => {
    setPluginRules((prev) => prev.filter((r) => r.id !== ruleId));
  }, []);

  const handleLoadAllMappedPlugins = useCallback(() => {
    let loaded = 0;
    allInputs.forEach((inp) => {
      if (inp.state !== 'connected') return;
      const match = findMatchingPluginRule(inp, pluginRules, plugins);
      if (match) {
        handleLoadPluginToDevice(inp, match.plugin, match.rule.targetOutputId, true);
        loaded += 1;
      }
    });
    showToast(
      loaded > 0
        ? `Auto-loaded ${loaded} mapped plugin${loaded === 1 ? '' : 's'} onto connected devices`
        : 'No connected devices match an active plugin map rule'
    );
  }, [allInputs, pluginRules, plugins, handleLoadPluginToDevice, showToast]);

  // Auto-load mapped plugins when a MIDI IN device connects (and reset tracking on unplug).
  // Skip secondary Windows multi-port mirrors (MIDIIN2/MIDIIN3) when a primary port exists
  // for the same hardware family so All Notes Off / Local Control CC only fire once.
  useEffect(() => {
    const connectedInputs = allInputs.filter((d) => d.state === 'connected');
    const connectedIds = new Set(connectedInputs.map((d) => d.id));
    autoLoadedIdsRef.current.forEach((id) => {
      if (!connectedIds.has(id)) autoLoadedIdsRef.current.delete(id);
    });
    if (!autoLoadPlugins || pluginRules.length === 0 || plugins.length === 0) return;

    const primaryFamilies = new Set(
      connectedInputs
        .filter((d) => !isSecondaryMirrorPort(d.name))
        .map((d) => getHardwareDeviceFamily(d.name).slice(0, 14))
    );
    const loadedFamiliesThisPass = new Set<string>();

    connectedInputs.forEach((inp) => {
      if (autoLoadedIdsRef.current.has(inp.id)) return;
      const fam = getHardwareDeviceFamily(inp.name).slice(0, 14);
      if (isSecondaryMirrorPort(inp.name) && primaryFamilies.has(fam)) {
        autoLoadedIdsRef.current.add(inp.id);
        return;
      }
      if (loadedFamiliesThisPass.has(fam)) {
        autoLoadedIdsRef.current.add(inp.id);
        return;
      }
      const match = findMatchingPluginRule(inp, pluginRules, plugins);
      if (match && match.rule.autoLoadOnConnect) {
        autoLoadedIdsRef.current.add(inp.id);
        loadedFamiliesThisPass.add(fam);
        handleLoadPluginToDevice(inp, match.plugin, match.rule.targetOutputId, false);
      }
    });
  }, [allInputs, autoLoadPlugins, pluginRules, plugins, handleLoadPluginToDevice]);

  // Link Group / Separation & Togetherness handlers
  const handleAssignLinkGroup = useCallback(
    (inputId: string, groupId: LinkGroupId) => {
      setDeviceParams((prev) => {
        const cur = prev[inputId] ?? DEFAULT_DEVICE_PARAMS;
        return {
          ...prev,
          [inputId]: { ...cur, linkGroupId: groupId },
        };
      });
      setLinkGroups((prev) => {
        const cleaned = prev.map((g) => ({
          ...g,
          memberInputIds: g.memberInputIds.filter((id) => id !== inputId),
        }));
        if (groupId === 'none') {
          return cleaned.filter((g) => g.memberInputIds.length > 0);
        }
        const existing = cleaned.find((g) => g.id === groupId);
        if (existing) {
          return cleaned.map((g) =>
            g.id === groupId
              ? {
                  ...g,
                  memberInputIds: [...g.memberInputIds, inputId],
                  primaryInputId: g.primaryInputId ?? inputId,
                }
              : g
          );
        }
        const accent = groupId === 'link-a' ? 'amber' : groupId === 'link-b' ? 'green' : 'sky';
        return [
          ...cleaned,
          {
            id: groupId,
            name: LINK_GROUP_COLORS[groupId].label,
            accent,
            mode: 'split',
            splitNote: 60,
            primaryInputId: inputId,
            memberInputIds: [inputId],
            sharedOutputIds: allOutputs.slice(0, 2).map((o) => o.id),
          },
        ];
      });
      setIsDirty(true);
    },
    [allOutputs]
  );

  const handleLinkPair = useCallback(
    (inputAId: string, inputBId: string, mode: LinkMode) => {
      // Reuse existing group containing A or B, otherwise allocate first free slot
      const existing = linkGroups.find(
        (g) => g.memberInputIds.includes(inputAId) || g.memberInputIds.includes(inputBId)
      );
      const used = new Set(linkGroups.map((g) => g.id));
      const slot: Exclude<LinkGroupId, 'none'> =
        existing?.id ??
        (!used.has('link-a') ? 'link-a' : !used.has('link-b') ? 'link-b' : 'link-c');
      const accent = slot === 'link-a' ? 'amber' : slot === 'link-b' ? 'green' : 'sky';
      const nextMembers = Array.from(new Set([inputAId, inputBId]));

      setLinkGroups((prev) => {
        const filtered = prev.filter((g) => g.id !== slot).map((g) => ({
          ...g,
          memberInputIds: g.memberInputIds.filter((id) => id !== inputAId && id !== inputBId),
        }));
        return [
          ...filtered.filter((g) => g.memberInputIds.length > 0),
          {
            id: slot,
            name: LINK_GROUP_COLORS[slot].label,
            accent,
            mode,
            splitNote: 60,
            primaryInputId: inputAId,
            memberInputIds: nextMembers,
            sharedOutputIds: allOutputs.map((o) => o.id),
          },
        ];
      });

      setDeviceParams((prev) => ({
        ...prev,
        [inputAId]: { ...(prev[inputAId] ?? DEFAULT_DEVICE_PARAMS), linkGroupId: slot },
        [inputBId]: { ...(prev[inputBId] ?? DEFAULT_DEVICE_PARAMS), linkGroupId: slot },
      }));
      setIsDirty(true);
      const nameA = allInputs.find((i) => i.id === inputAId)?.name ?? 'Device A';
      const nameB = allInputs.find((i) => i.id === inputBId)?.name ?? 'Device B';
      showToast(`Linked ${nameA} ↔ ${nameB} as ${LINK_GROUP_COLORS[slot].label}`);
    },
    [linkGroups, allOutputs, allInputs, showToast]
  );

  const handleUpdateLinkGroup = useCallback(
    (groupId: LinkGroup['id'], patch: Partial<LinkGroup>) => {
      setLinkGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
      );
      setIsDirty(true);
    },
    []
  );

  const handleUnlinkGroup = useCallback(
    (groupId: LinkGroup['id']) => {
      const target = linkGroups.find((g) => g.id === groupId);
      setLinkGroups((prev) => prev.filter((g) => g.id !== groupId));
      if (target) {
        setDeviceParams((prev) => {
          const copy = { ...prev };
          target.memberInputIds.forEach((id) => {
            copy[id] = { ...(copy[id] ?? DEFAULT_DEVICE_PARAMS), linkGroupId: 'none' };
          });
          return copy;
        });
      }
      setIsDirty(true);
      showToast(`Unlinked ${LINK_GROUP_COLORS[groupId].label} — devices are now independent`);
    },
    [linkGroups, showToast]
  );

  // Smart Togetherness Inference (suggests pairing when devices share outputs, play together, or share clock)
  const inferenceSuggestions = useMemo<InferenceSuggestion[]>(() => {
    if (allInputs.length < 2) return [];
    const list: InferenceSuggestion[] = [];

    for (let i = 0; i < allInputs.length; i++) {
      for (let j = i + 1; j < allInputs.length; j++) {
        const a = allInputs[i];
        const b = allInputs[j];
        // Never suggest linking Windows mirror ports of the exact same physical keyboard
        if (areSameHardwareFamily(a.name, b.name)) continue;
        const pA = deviceParams[a.id] ?? DEFAULT_DEVICE_PARAMS;
        const pB = deviceParams[b.id] ?? DEFAULT_DEVICE_PARAMS;
        if (pA.linkGroupId !== 'none' && pA.linkGroupId === pB.linkGroupId) continue;

        const pairKey = `${a.id}::${b.id}`;
        const tA = telemetryMap[a.id];
        const tB = telemetryMap[b.id];

        // 1. Simultaneous play within 2.5s window
        if (
          tA?.lastNoteAtMs &&
          tB?.lastNoteAtMs &&
          Math.abs(tA.lastNoteAtMs - tB.lastNoteAtMs) < 2500 &&
          !dismissedSuggestions.has(`sim-${pairKey}`)
        ) {
          list.push({
            id: `sim-${pairKey}`,
            reason: 'simultaneousPlay',
            inputAId: a.id,
            inputBId: b.id,
            inputAName: a.name,
            inputBName: b.name,
            message: `${a.name} and ${b.name} are playing together — link them?`,
            recommendedMode: 'split',
          });
          continue;
        }

        // 2. Shared output target in individual routing
        const outsA = new Set(
          routes.filter((r) => r.enabled && r.inputId === a.id).map((r) => r.outputId)
        );
        const hasShared = routes.some(
          (r) => r.enabled && r.inputId === b.id && outsA.has(r.outputId)
        );
        if (hasShared && !dismissedSuggestions.has(`shared-${pairKey}`)) {
          list.push({
            id: `shared-${pairKey}`,
            reason: 'sharedTarget',
            inputAId: a.id,
            inputBId: b.id,
            inputAName: a.name,
            inputBName: b.name,
            message: `${a.name} and ${b.name} share an output target — choose how they combine:`,
            recommendedMode: 'layer',
          });
        }
      }
    }
    return list;
  }, [allInputs, deviceParams, telemetryMap, routes, dismissedSuggestions]);

  const handleDismissSuggestion = useCallback((id: string) => {
    setDismissedSuggestions((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const handleSendGlobalChord = useCallback(() => {
    [60, 64, 67].forEach((n) => handleSendTestNote(n));
    showToast('Triggered C Major chord');
  }, [handleSendTestNote, showToast]);

  const handleManualSend = useCallback(
    (payload: {
      targetOutputId: string;
      type: 'note' | 'cc' | 'program';
      channel: number;
      data1: number;
      data2: number;
    }) => {
      if (!effectivePowerOn) {
        showToast('SignalHub is powered OFF — turn Power ON to send MIDI');
        return;
      }
      if (payload.type === 'note') {
        midiEngine.sendNote(
          payload.targetOutputId,
          payload.channel,
          payload.data1,
          payload.data2,
          220,
          allOutputs,
          routingMode,
          soloOutputId
        );
      } else if (payload.type === 'cc') {
        midiEngine.sendCC(
          payload.targetOutputId,
          payload.channel,
          payload.data1,
          payload.data2,
          allOutputs,
          routingMode,
          soloOutputId
        );
      } else {
        midiEngine.sendProgramChange(
          payload.targetOutputId,
          payload.channel,
          payload.data1,
          allOutputs,
          routingMode,
          soloOutputId
        );
      }
    },
    [allOutputs, routingMode, soloOutputId, effectivePowerOn, showToast]
  );

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#E8ECF2] flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onScanDevices={handleScanDevices}
        onOpenInfoSheet={() => setIsInfoSheetOpen(true)}
        isScanning={isScanning}
        poweredOn={appPoweredOn}
        standbyReason={standbyReason}
        onTogglePower={() => {
          setAppPoweredOn((prev) => {
            const next = !prev;
            if (next) {
              setStandbyTab(false);
              setStandbyBackground(false);
              try {
                tabChannelRef.current?.postMessage({ type: 'claim', id: instanceIdRef.current });
              } catch {
                // Ignore BroadcastChannel errors
              }
              showToast('SignalHub powered ON');
            } else {
              showToast('SignalHub powered OFF — MIDI & audio suspended');
            }
            return next;
          });
        }}
      />

      {isInstalledFromDevHost && (
        <div className="w-full px-4 lg:px-8 py-2.5 bg-[#2A1912] border-b border-[#F59E0B]/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-[#FDE68A]">
            This desktop shortcut is linked to the temporary AI Studio dev URL — it shuts down whenever AI Studio is closed. Open and install the standalone published app instead.
          </span>
          <a
            href="https://ais-pre-av4n2ltz7ox2wlr56wrl4h-669159600013.us-west2.run.app"
            target="_blank"
            rel="noopener noreferrer"
            className="h-7 px-3 inline-flex items-center rounded bg-[#F59E0B] text-[#0F1115] font-semibold hover:bg-[#FBBF24] shrink-0"
          >
            Open Standalone App
          </a>
        </div>
      )}

      {standbyReason === 'off' ? (
        <div className="w-full px-4 lg:px-8 py-2 bg-[#111827] border-b border-[#38BDF8]/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#BAE6FD]">
            SignalHub is powered <strong className="font-semibold text-[#38BDF8]">OFF</strong> — MIDI routing, clock, and in-app audio are completely suspended so another app can run cleanly.
          </span>
          <button
            type="button"
            onClick={() => {
              setAppPoweredOn(true);
              setStandbyTab(false);
              setStandbyBackground(false);
              try {
                tabChannelRef.current?.postMessage({ type: 'claim', id: instanceIdRef.current });
              } catch {
                // Ignore BroadcastChannel errors
              }
            }}
            className="h-7 px-3 rounded bg-[#38BDF8] text-[#0F1115] font-semibold hover:bg-[#7DD3FC] cursor-pointer shrink-0"
          >
            Power ON
          </button>
        </div>
      ) : standbyReason === 'tab' ? (
        <div className="w-full px-4 lg:px-8 py-2 bg-[#1A1610] border-b border-[#F59E0B]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#FDE68A]">
            Another SignalHub window has MIDI control — this window is in standby to prevent double-triggering.
          </span>
          <button
            type="button"
            onClick={handleTakeControlHere}
            className="h-7 px-3 rounded bg-[#F59E0B] text-[#0F1115] font-semibold hover:bg-[#FBBF24] cursor-pointer shrink-0"
          >
            Take Control Here
          </button>
        </div>
      ) : standbyReason === 'background' ? (
        <div className="w-full px-4 lg:px-8 py-2 bg-[#1A1610] border-b border-[#F59E0B]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#FDE68A]">
            Paused while in the background to prevent cross-talk with your other SignalHub window.
          </span>
          <button
            type="button"
            onClick={() => setStandbyBackground(false)}
            className="h-7 px-3 rounded bg-[#F59E0B] text-[#0F1115] font-semibold hover:bg-[#FBBF24] cursor-pointer shrink-0"
          >
            Resume Here
          </button>
        </div>
      ) : isPreviewHost ? (
        <div className="w-full px-4 lg:px-8 py-1.5 bg-[#12161F] border-b border-[#272C38] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9AA3B2]">
          <span>
            <strong className="text-[#38BDF8] font-medium">Preview window</strong> — if your installed desktop app is also open, pause this preview to avoid MIDI cross-talk.
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepActiveInBackground}
                onChange={(e) => setKeepActiveInBackground(e.target.checked)}
                className="accent-[#38BDF8] cursor-pointer"
              />
              Keep active in background
            </label>
            <button
              type="button"
              onClick={() => setAppPoweredOn(false)}
              className="h-6 px-2 rounded border border-[#38BDF8]/50 bg-[#38BDF8]/12 text-[#38BDF8] hover:bg-[#38BDF8]/22 font-semibold cursor-pointer"
            >
              Power Off Preview
            </button>
          </div>
        </div>
      ) : null}

      <TransportBar
        clock={clock}
        status={status}
        routingMode={routingMode}
        presets={presets}
        activePresetId={activePresetId}
        isDirty={isDirty}
        onTogglePlay={() => {
          if (!effectivePowerOn) {
            showToast('SignalHub is powered OFF — turn Power ON first');
            return;
          }
          if (status.isPlaying) midiClock.stop(false);
          else midiClock.start();
        }}
        onStop={() => midiClock.stop(true)}
        onResetPhase={() => midiClock.resetPhase()}
        onPanic={handlePanic}
        onTapTempo={handleTapTempo}
        onUpdateClock={handleUpdateClock}
        onChangeRoutingMode={(m) => {
          setRoutingMode(m);
          setIsDirty(true);
        }}
        onSelectPreset={(id) => {
          const found = presets.find((p) => p.id === id);
          if (found) {
            applyPreset(found);
            showToast(`Loaded "${found.name}"`);
          }
        }}
        onSavePreset={handleSaveCurrentPreset}
        onOpenPresetModal={() => setIsPresetModalOpen(true)}
        synthAudioEnabled={synthAudioEnabled}
        onToggleSynthAudio={() => {
          liveSynth.unlock();
          setSynthAudioEnabled((v) => !v);
        }}
        synthVolume={synthVolume}
        onChangeSynthVolume={(vol) => {
          liveSynth.unlock();
          setSynthVolume(Math.max(0, Math.min(1, vol)));
        }}
      />

      <main className={`flex-1 w-full max-w-[1440px] mx-auto px-5 lg:px-8 py-6 transition-opacity ${effectivePowerOn ? 'opacity-100' : 'opacity-55'}`}>
        {activeTab === 'hub' && (
          <HubOverview
            inputs={allInputs}
            outputs={allOutputs}
            usbDevices={allUsbDevices}
            deviceParams={deviceParams}
            telemetryMap={telemetryMap}
            routes={routes}
            linkGroups={linkGroups}
            inferenceSuggestions={inferenceSuggestions}
            routingMode={routingMode}
            soloInputId={soloInputId}
            soloOutputId={soloOutputId}
            autoConnectSingular={autoConnectSingular}
            clock={clock}
            status={status}
            triggerLanes={triggerLanes}
            midiError={midiError}
            midiSupported={midiSupported}
            onScanDevices={handleScanDevices}
            onToggleAutoConnect={() => {
              setAutoConnectSingular((v) => !v);
              setIsDirty(true);
            }}
            onChangeRoutingMode={(m) => {
              setRoutingMode(m);
              setIsDirty(true);
            }}
            onAddVirtualDevice={handleAddVirtualDevice}
            onRemoveVirtualDevice={handleRemoveVirtualDevice}
            onUpdateDeviceParams={handleUpdateDeviceParams}
            onSwitchSoundMode={handleSwitchSoundMode}
            onToggleRoute={handleToggleRoute}
            onSetSoloDevice={(dir, id) => {
              if (dir === 'input') setSoloInputId(id);
              else setSoloOutputId(id);
              setIsDirty(true);
            }}
            onAssignLinkGroup={handleAssignLinkGroup}
            onLinkPair={handleLinkPair}
            onUpdateLinkGroup={handleUpdateLinkGroup}
            onUnlinkGroup={handleUnlinkGroup}
            onDismissSuggestion={handleDismissSuggestion}
            onUpdateClock={handleUpdateClock}
            onPlayKeybedNote={handlePlayKeybedNote}
            onFireLane={(lane) => midiClock.fireLaneManual(lane)}
            onNavigate={setActiveTab}
            onConfigureDevice={(id) => {
              setSelectedDeviceId(id);
              setActiveTab('routing');
            }}
            plugins={plugins}
            seqPlaying={seqPlaying}
            onStopSeq={() => bruteSeqEngine.stop()}
            onLoadPluginToDevice={(inp, plg, outId) =>
              handleLoadPluginToDevice(inp, plg, outId, false)
            }
          />
        )}

        <Suspense fallback={<TabFallback />}>
          {activeTab === 'routing' && (
            <RoutingMatrix
              inputs={allInputs}
              outputs={allOutputs}
              routingMode={routingMode}
              soloInputId={soloInputId}
              soloOutputId={soloOutputId}
              deviceParams={deviceParams}
              routes={routes}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={setSelectedDeviceId}
              onChangeRoutingMode={(m) => {
                setRoutingMode(m);
                setIsDirty(true);
              }}
              onSetSoloDevice={(dir, id) => {
                if (dir === 'input') setSoloInputId(id);
                else setSoloOutputId(id);
                setIsDirty(true);
              }}
              onToggleRoute={handleToggleRoute}
              onUpdateRouteChannel={handleUpdateRouteChannel}
              onUpdateDeviceParams={handleUpdateDeviceParams}
              onResetDeviceParams={handleResetDeviceParams}
              onConnectAllRoutes={handleConnectAllRoutes}
              onClearAllRoutes={handleClearAllRoutes}
              plugins={plugins}
              onLoadPluginToDevice={(inp, plg, outId) =>
                handleLoadPluginToDevice(inp, plg, outId, false)
              }
              onSwitchSoundMode={handleSwitchSoundMode}
            />
          )}

          {activeTab === 'sequencer' && (
            <BruteSeqPanel
              key={rigRevision}
              outputs={allOutputs}
              plugins={plugins}
              deviceParams={deviceParams}
              routingMode={routingMode}
              soloOutputId={soloOutputId}
              onPanic={handlePanic}
              onNotify={showToast}
            />
          )}

          {activeTab === 'triggers' && (
            <TriggersPanel
              lanes={triggerLanes}
              outputs={allOutputs}
              plugins={plugins}
              clock={clock}
              status={status}
              onUpdateLane={handleUpdateLane}
              onToggleStep={handleToggleStep}
              onFillPattern={handleFillPattern}
              onAddLane={handleAddLane}
              onRemoveLane={handleRemoveLane}
              onFireLane={(lane) => {
                liveSynth.unlock();
                midiClock.fireLaneManual(lane);
              }}
              onUpdateClock={handleUpdateClock}
              onResetPhase={() => midiClock.resetPhase()}
              onPanic={handlePanic}
              onSendGlobalChord={handleSendGlobalChord}
              onRouteAllToInternal={() => {
                liveSynth.unlock();
                setTriggerLanes((prev) =>
                  prev.map((l) => ({ ...l, targetOutputId: 'internal' }))
                );
                setIsDirty(true);
                showToast('All sequencer lanes now feed the internal plugin host directly (no MIDI drivers)');
              }}
            />
          )}

          {activeTab === 'plugins' && (
            <PluginManagerPanel
              plugins={plugins}
              rules={pluginRules}
              inputs={allInputs}
              outputs={allOutputs}
              deviceParams={deviceParams}
              autoLoadEnabled={autoLoadPlugins}
              onToggleAutoLoad={() => setAutoLoadPlugins((v) => !v)}
              onUpsertPlugin={handleUpsertPlugin}
              onImportBundle={handleImportPluginBundle}
              onDeletePlugin={handleDeletePlugin}
              onUpsertRule={handleUpsertPluginRule}
              onDeleteRule={handleDeletePluginRule}
              onLoadPluginToDevice={(inp, plg, outId) =>
                handleLoadPluginToDevice(inp, plg, outId, false)
              }
              onLoadAllMapped={handleLoadAllMappedPlugins}
              onNotify={showToast}
            />
          )}

          {activeTab === 'usb' && (
            <UsbHubPanel
              usbDevices={allUsbDevices}
              allMidiPorts={[...allInputs, ...allOutputs]}
              usbSupported={usbSupported}
              usbError={usbError}
              onScanUsb={handleScanUsbOnly}
              onAuthorizeUsbDevice={handleAuthorizeUsb}
              onAddVirtualUsb={handleAddVirtualDevice}
              onUpdateUsbDevice={handleUpdateUsbDevice}
              onRemoveUsbDevice={handleRemoveUsbDevice}
              onPingUsbDevice={handlePingUsbDevice}
            />
          )}

          {activeTab === 'monitor' && (
            <MonitorPanel
              logs={logs}
              outputs={allOutputs}
              paused={logsPaused}
              synthAudioEnabled={synthAudioEnabled}
              onEnableSynthAudio={() => {
                liveSynth.unlock();
                setSynthAudioEnabled(true);
              }}
              onTogglePause={() => setLogsPaused((v) => !v)}
              onClearLogs={() => setLogs([])}
              onManualSend={handleManualSend}
            />
          )}

          {activeTab === 'hum' && <HumEliminatorPanel />}
        </Suspense>
      </main>

      {isInfoSheetOpen && (
        <Suspense fallback={null}>
          <MidiInfoSheet
            isOpen={isInfoSheetOpen}
            onClose={() => setIsInfoSheetOpen(false)}
            inputs={allInputs}
            outputs={allOutputs}
            usbDevices={allUsbDevices}
            deviceParams={deviceParams}
            routes={routes}
            linkGroups={linkGroups}
            routingMode={routingMode}
            clock={clock}
            status={status}
            triggerLanes={triggerLanes}
            logs={logs}
            plugins={plugins}
            onPanic={handlePanic}
          />
        </Suspense>
      )}

      {isPresetModalOpen && (
        <Suspense fallback={null}>
          <PresetModal
            isOpen={isPresetModalOpen}
            onClose={() => setIsPresetModalOpen(false)}
            presets={presets}
            activePresetId={activePresetId}
            pluginCount={plugins.length}
            ruleCount={pluginRules.length}
            kickConfig={kickConfig}
            onUpdateKickConfig={setKickConfig}
            onExportRigBundle={handleExportRigBundle}
            onImportRigBundle={handleImportRigBundle}
            onExportKickHeader={handleExportKickHeader}
            onExportKickGuide={handleExportKickGuide}
            onExportKickLinkHtml={handleExportKickLinkHtml}
            onExportKickLinkUrl={handleExportKickLinkUrl}
            onExportKickAdapter={handleExportKickAdapter}
            onExportKickCheck={handleExportKickCheck}
            onExportKickCMake={handleExportKickCMake}
            onExportCopilotPrompt={handleExportCopilotPrompt}
            onGetCopilotPrompt={handleGetCopilotPrompt}
            onExportKickBridge={handleExportKickBridge}
            onExportCopilotBridgePrompt={handleExportCopilotBridgePrompt}
            onGetCopilotBridgePrompt={handleGetCopilotBridgePrompt}
            onGetRigSnapshot={handleGetRigSnapshot}
            connectedMidiInCount={hwInputs.filter((d) => d.state === 'connected').length}
            connectedMidiOutCount={hwOutputs.filter((d) => d.state === 'connected').length}
            onSelectPreset={(id) => {
              const found = presets.find((p) => p.id === id);
              if (found) {
                applyPreset(found);
                showToast(`Loaded "${found.name}"`);
              }
            }}
            onSaveAsNew={handleSaveAsNewPreset}
            onDuplicatePreset={handleDuplicatePreset}
            onRenamePreset={handleRenamePreset}
            onDeletePreset={handleDeletePreset}
            onImportPresets={handleImportPresets}
          />
        </Suspense>
      )}

      <OfflineIndicator />

      {swUpdateFn && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 flex items-center gap-3 px-4 py-2.5 text-xs font-medium bg-[#1B1F29] border border-[#22C55E]/60 text-[#E8ECF2] rounded-md shadow-lg"
        >
          <span>A new desktop update is ready.</span>
          <button
            type="button"
            onClick={() => {
              void swUpdateFn();
            }}
            className="px-2.5 py-1 text-[11px] font-semibold bg-[#22C55E] text-[#0F1115] rounded hover:bg-[#4ADE80] transition-colors cursor-pointer"
          >
            Update Now
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 text-xs font-medium bg-[#1B1F29] border border-[#353C4D] text-[#E8ECF2] rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
