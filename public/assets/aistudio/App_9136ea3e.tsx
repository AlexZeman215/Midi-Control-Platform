import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  getHardwareDeviceFamily,
  isSecondaryMirrorPort,
  isWebMidiSupported,
  isWebUsbSupported,
  midiEngine,
} from './audio/midiEngine';
import { midiClock } from './audio/midiClock';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { HubOverview } from './components/HubOverview';
import { RoutingMatrix } from './components/RoutingMatrix';
import { TriggersPanel } from './components/TriggersPanel';
import { UsbHubPanel } from './components/UsbHubPanel';
import { MonitorPanel } from './components/MonitorPanel';
import { PresetModal } from './components/PresetModal';
import { HumEliminatorPanel } from './components/HumEliminatorPanel';
import { MidiInfoSheet } from './components/MidiInfoSheet';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PluginManagerPanel } from './components/PluginManagerPanel';
import { findMatchingPluginRule } from './data/plugins';
import { liveSynth } from './audio/liveSynth';
import { internalMidiBus } from './audio/internalMidiBus';

const STORAGE_PRESETS_KEY = 'signalhub.presets.v1';
const STORAGE_ACTIVE_ID_KEY = 'signalhub.activePresetId.v1';
const STORAGE_VIRTUAL_DEVICES_KEY = 'signalhub.virtualDevices.v1';
const STORAGE_VIRTUAL_USB_KEY = 'signalhub.virtualUsb.v1';
const STORAGE_PLUGINS_KEY = 'signalhub.plugins.v1';
const STORAGE_PLUGIN_RULES_KEY = 'signalhub.pluginRules.v1';
const STORAGE_PLUGIN_AUTOLOAD_KEY = 'signalhub.pluginAutoLoad.v1';
const STORAGE_SYNTH_AUDIO_KEY = 'signalhub.synthAudio.v1';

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
    const savedId = localStorage.getItem(STORAGE_ACTIVE_ID_KEY);
    return initial.some((p) => p.id === savedId) ? (savedId as string) : initial[0].id;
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
  const autoLoadedIdsRef = useRef<Set<string>>(new Set());

  // Logs & transport snapshot
  const [logs, setLogs] = useState<MidiLogEvent[]>([]);
  const [logsPaused, setLogsPaused] = useState(false);
  const logsPausedRef = useRef(false);
  logsPausedRef.current = logsPaused;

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
    liveSynth.setEnabled(synthAudioEnabled);
    try {
      localStorage.setItem(STORAGE_SYNTH_AUDIO_KEY, JSON.stringify(synthAudioEnabled));
    } catch {
      // Ignore
    }
  }, [synthAudioEnabled]);

  // Subscribe the internal plugin host synth directly to the zero-driver internal MIDI bus
  useEffect(() => {
    const unsubscribe = internalMidiBus.subscribe((ev) => {
      if (ev.type === 'noteOn') {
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
        liveSynth.handleCC(ev.cc, ev.value);
      } else if (ev.type === 'allNotesOff') {
        liveSynth.allNotesOff();
      }
    });
    return unsubscribe;
  }, []);

  // Unlock browser Web Audio on first user gesture so physical MIDI keyboards play immediately
  useEffect(() => {
    const unlock = () => liveSynth.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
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
        setLogs((prev) => {
          const next = [event, ...prev];
          return next.length > 220 ? next.slice(0, 220) : next;
        });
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
      onInputActivity: (inputId, data) => {
        if (data.length === 0) return;
        const statusByte = data[0];
        if (statusByte === 0xf8) return; // Keep telemetry smooth; clock ticks handled separately
        const nibble = statusByte & 0xf0;
        const ch = statusByte < 0xf0 ? (statusByte & 0x0f) + 1 : null;
        const nowMs = Date.now();
        // Drive built-in polyphonic Web Audio synth from real physical MIDI IN keyboards
        const pIn = {
          ...DEFAULT_DEVICE_PARAMS,
          ...(runtimeRef.current.deviceParams[inputId] ?? {}),
        };
        const activePlg = pIn.activePluginId
          ? runtimeRef.current.plugins.find((pl) => pl.id === pIn.activePluginId) ?? null
          : null;
        const soloBlocked =
          runtimeRef.current.routingMode === 'solo' &&
          runtimeRef.current.soloInputId !== null &&
          runtimeRef.current.soloInputId !== inputId;
        if (pIn.enabled && !soloBlocked) {
          const chMatches = pIn.channelIn === 0 || ch === null || ch === pIn.channelIn;
          if (chMatches) {
            if (nibble === 0x90 && (data[2] ?? 0) > 0) {
              const rawNote = data[1] ?? 0;
              if (rawNote >= pIn.zoneLowNote && rawNote <= pIn.zoneHighNote) {
                const playedNote = Math.max(
                  0,
                  Math.min(127, rawNote + (pIn.transpose || 0) + (pIn.semitoneShift || 0))
                );
                liveSynth.noteOn(
                  inputId,
                  playedNote,
                  data[2] ?? 100,
                  pIn.soundMode,
                  activePlg,
                  pIn.nativeProgramNumber
                );
              }
            } else if (nibble === 0x80 || (nibble === 0x90 && (data[2] ?? 0) === 0)) {
              const rawNote = data[1] ?? 0;
              const playedNote = Math.max(
                0,
                Math.min(127, rawNote + (pIn.transpose || 0) + (pIn.semitoneShift || 0))
              );
              liveSynth.noteOff(inputId, playedNote);
            } else if (nibble === 0xb0) {
              liveSynth.handleCC(data[1] ?? 0, data[2] ?? 0);
            } else if (nibble === 0xe0) {
              const raw = (((data[2] ?? 64) << 7) | (data[1] ?? 0)) - 8192;
              liveSynth.handlePitchBend(Math.max(-1, Math.min(1, raw / 8192)));
            }
          }
        }

        setTelemetryMap((prev) => {
          const cur = prev[inputId] ?? createEmptyTelemetry();
          let activeNotes = cur.activeNotes;
          let lastVelocity = cur.lastVelocity;
          let pitchBend = cur.pitchBend;
          let modWheel = cur.modWheel;
          let lastCommand = cur.lastCommand;
          let lastNoteAtMs = cur.lastNoteAtMs;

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

          return {
            ...prev,
            [inputId]: {
              activeNotes,
              lastVelocity,
              pitchBend,
              modWheel,
              lastCommand,
              lastNoteAtMs,
              lastPulseAtMs: nowMs,
            },
          };
        });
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

  // Device parameter & route updates
  const handleUpdateDeviceParams = useCallback(
    (deviceId: string, patch: Partial<DeviceParameters>) => {
      setDeviceParams((prev) => {
        const current = prev[deviceId] ?? DEFAULT_DEVICE_PARAMS;
        return {
          ...prev,
          [deviceId]: {
            ...current,
            ...patch,
            filters: patch.filters ? { ...patch.filters } : { ...current.filters },
          },
        };
      });
      setIsDirty(true);
    },
    []
  );

  const handleResetDeviceParams = useCallback((deviceId: string) => {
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
      setDeviceParams((prev) => ({
        ...prev,
        [inputDevice.id]: nextParams,
      }));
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
      const nextParams: DeviceParameters = {
        ...curParams,
        soundMode: plugin.soundMode,
        channelOut: plugin.channelOut,
        octaveShift: plugin.octaveShift,
        transpose: plugin.transpose,
        zoneLowNote: plugin.zoneLowNote,
        zoneHighNote: plugin.zoneHighNote,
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
      setDeviceParams((prev) => ({
        ...prev,
        [inputDevice.id]: nextParams,
      }));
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
      if (!silent) {
        showToast(
          `Loaded "${plugin.name}" → ${inputDevice.name}${
            res.targetName ? ` (${res.sentCount} MIDI msg${res.sentCount === 1 ? '' : 's'})` : ''
          }`
        );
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
    [allOutputs, routingMode, soloOutputId]
  );

  return (
    <div className="min-h-screen bg-[#0F1115] text-[#E8ECF2] flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onScanDevices={handleScanDevices}
        onOpenInfoSheet={() => setIsInfoSheetOpen(true)}
        isScanning={isScanning}
      />

      <TransportBar
        clock={clock}
        status={status}
        routingMode={routingMode}
        presets={presets}
        activePresetId={activePresetId}
        isDirty={isDirty}
        onTogglePlay={() => (status.isPlaying ? midiClock.stop(false) : midiClock.start())}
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
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 lg:px-8 py-6">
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
            onLoadPluginToDevice={(inp, plg, outId) =>
              handleLoadPluginToDevice(inp, plg, outId, false)
            }
          />
        )}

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
      </main>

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

      <PresetModal
        isOpen={isPresetModalOpen}
        onClose={() => setIsPresetModalOpen(false)}
        presets={presets}
        activePresetId={activePresetId}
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
