import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Clock3,
  SlidersHorizontal,
  Usb,
  Zap,
  Check,
  ShieldCheck,
  Link2,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ClockConfig,
  DeviceParameters,
  HubStatusSnapshot,
  InputTelemetry,
  KeybedPlayMode,
  KeybedVelocityCurve,
  LinkGroup,
  LinkGroupId,
  MidiPluginEntry,
  MidiPortDevice,
  NavTab,
  RoutePatch,
  RoutingMode,
  SoundEngineMode,
  TriggerLane,
  UsbDeviceRecord,
} from '../types/midi';
import {
  DEFAULT_DEVICE_PARAMS,
  LINK_GROUP_COLORS,
  LINK_MODE_OPTIONS,
  SOUND_MODE_OPTIONS,
  createEmptyTelemetry,
  getDivisionShortLabel,
  midiNoteToName,
} from '../data/presets';

interface DeviceSpiderwebCardProps {
  device: MidiPortDevice;
  allInputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  usbDevices: UsbDeviceRecord[];
  params: DeviceParameters;
  telemetry: InputTelemetry;
  routes: RoutePatch[];
  linkGroups: LinkGroup[];
  routingMode: RoutingMode;
  soloInputId: string | null;
  soloOutputId: string | null;
  clock: ClockConfig;
  status: HubStatusSnapshot;
  triggerLanes: TriggerLane[];
  isFocused: boolean;
  onToggleFocus?: () => void;
  onUpdateParams: (patch: Partial<DeviceParameters>) => void;
  onSwitchSoundMode: (mode: SoundEngineMode) => void;
  onToggleRoute: (outputId: string) => void;
  onSetSoloDevice: (direction: 'input' | 'output', id: string | null) => void;
  onAssignLinkGroup: (groupId: LinkGroupId) => void;
  onQuickLinkWithPartner: (partnerId: string) => void;
  onPlayKeybedNote: (inputDevice: MidiPortDevice, note: number, isNoteOn: boolean, velocity: number) => void;
  onUpdateClock: (patch: Partial<ClockConfig>) => void;
  onConfigureDevice: (deviceId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onFireLane: (lane: TriggerLane) => void;
  plugins?: MidiPluginEntry[];
  onLoadPlugin?: (plugin: MidiPluginEntry) => void;
}

const WHITE_KEYS = [
  { offset: 0, label: 'C' },
  { offset: 2, label: 'D' },
  { offset: 4, label: 'E' },
  { offset: 5, label: 'F' },
  { offset: 7, label: 'G' },
  { offset: 9, label: 'A' },
  { offset: 11, label: 'B' },
  { offset: 12, label: 'C' },
];

const BLACK_KEYS = [
  { offset: 1, leftPct: 9.2 },
  { offset: 3, leftPct: 21.8 },
  { offset: 6, leftPct: 46.8 },
  { offset: 8, leftPct: 59.3 },
  { offset: 10, leftPct: 71.9 },
];

const CX = 500;
const CY = 260;

function polarPoint(angleDeg: number, rx: number, ry: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: CX + Math.cos(rad) * rx, y: CY + Math.sin(rad) * ry };
}

function buildRingPolygon(rx: number, ry: number, spokes = 10): string {
  return Array.from({ length: spokes }, (_, i) => {
    const p = polarPoint((i * 360) / spokes, rx, ry);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
}

export const DeviceSpiderwebCard: React.FC<DeviceSpiderwebCardProps> = ({
  device,
  allInputs,
  outputs,
  usbDevices,
  params,
  telemetry,
  routes,
  linkGroups,
  routingMode,
  soloInputId,
  soloOutputId,
  clock,
  status,
  triggerLanes,
  isFocused,
  onToggleFocus,
  onUpdateParams,
  onSwitchSoundMode,
  onToggleRoute,
  onSetSoloDevice,
  onAssignLinkGroup,
  onQuickLinkWithPartner,
  onPlayKeybedNote,
  onUpdateClock,
  onConfigureDevice,
  onNavigate,
  onFireLane,
  plugins = [],
  onLoadPlugin,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [localPressed, setLocalPressed] = useState<Set<number>>(() => new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);

  const safeTelemetry = telemetry ?? createEmptyTelemetry();
  const mergedParams = { ...DEFAULT_DEVICE_PARAMS, ...params };

  const activeGroup =
    mergedParams.linkGroupId !== 'none'
      ? linkGroups.find((g) => g.id === mergedParams.linkGroupId) ?? null
      : null;

  const groupMeta =
    mergedParams.linkGroupId !== 'none' ? LINK_GROUP_COLORS[mergedParams.linkGroupId] : null;

  const accentHex = groupMeta ? groupMeta.hex : '#F59E0B';
  const isSoloDimmed = routingMode === 'solo' && soloInputId !== null && soloInputId !== device.id;
  const isClockLeader = status.detectedClockPortName === device.name || clock.externalInputId === device.id;

  const matchedUsb = useMemo(
    () =>
      usbDevices.find(
        (u) =>
          u.pairedMidiPortId === device.id ||
          u.productName.toLowerCase() === device.name.toLowerCase()
      ) ?? null,
    [usbDevices, device.id, device.name]
  );

  // Close dropdown on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // Which visual keys (pitch classes 0..12) are highlighted from live MIDI IN or local click
  const highlightedOffsets = useMemo(() => {
    const set = new Set<number>();
    localPressed.forEach((o) => set.add(o));
    const baseOct = 60 + mergedParams.octaveShift * 12;
    safeTelemetry.activeNotes.forEach((n) => {
      const pc = ((n % 12) + 12) % 12;
      set.add(pc);
      if (n === baseOct + 12) set.add(12);
    });
    return set;
  }, [localPressed, safeTelemetry.activeNotes, mergedParams.octaveShift]);

  const isPulsing =
    Date.now() - safeTelemetry.lastPulseAtMs < 360 ||
    (status.isPlaying && isClockLeader && status.totalTicks % 6 < 2);

  // Determine whether this device routes to a specific output
  const isOutputConnected = (outputId: string): boolean => {
    if (!mergedParams.enabled || isSoloDimmed) return false;
    if (mergedParams.soundMode === 'nativeInternal') return false;
    if (mergedParams.soundMode === 'plugin' && mergedParams.pluginTargetOutputId) {
      return mergedParams.pluginTargetOutputId === outputId;
    }
    if (routingMode === 'merged') return true;
    if (routingMode === 'solo') {
      return soloOutputId ? soloOutputId === outputId : outputs[0]?.id === outputId;
    }
    if (activeGroup && activeGroup.mode !== 'separate' && activeGroup.mode !== 'clockFollow') {
      if (activeGroup.sharedOutputIds.includes(outputId)) return true;
    }
    return routes.some((r) => r.enabled && r.inputId === device.id && r.outputId === outputId);
  };

  // Compute satellite nodes radially around center keybed
  const satellites = useMemo(() => {
    const rx = isFocused ? 390 : 370;
    const ry = isFocused ? 185 : 185;
    const list: {
      id: string;
      label: string;
      sublabel: string;
      x: number;
      y: number;
      active: boolean;
      color: string;
      kind: 'output' | 'clock' | 'usb' | 'trigger';
      outputId?: string;
      lane?: TriggerLane;
    }[] = [];

    // Top: Clock Sync anchor
    const clkPt = polarPoint(0, rx * 0.72, ry * 0.96);
    list.push({
      id: 'clock',
      label: isClockLeader ? `${status.effectiveBpm.toFixed(0)} BPM Master` : `${status.effectiveBpm.toFixed(0)} BPM`,
      sublabel: mergedParams.clockIsolate
        ? 'Clock isolated'
        : isClockLeader
          ? 'Sync source'
          : 'Follows hub',
      x: clkPt.x,
      y: clkPt.y,
      active: !mergedParams.clockIsolate && (status.isPlaying || isClockLeader),
      color: isClockLeader ? '#22C55E' : accentHex,
      kind: 'clock',
    });

    // Right arc: Output targets (up to 4)
    const shownOuts = outputs.slice(0, 4);
    const outAngles =
      shownOuts.length === 1
        ? [90]
        : shownOuts.length === 2
          ? [66, 114]
          : shownOuts.length === 3
            ? [52, 90, 128]
            : [44, 76, 108, 138];
    shownOuts.forEach((out, idx) => {
      const pt = polarPoint(outAngles[idx] ?? 90, rx, ry);
      const patched = isOutputConnected(out.id);
      const isLoopRisk =
        out.name.toLowerCase() === device.name.toLowerCase() && mergedParams.loopbackGuard;
      list.push({
        id: `out-${out.id}`,
        label: out.name,
        sublabel: isLoopRisk
          ? 'Loop guard'
          : patched
            ? `OUT · ${activeGroup && activeGroup.mode !== 'separate' ? LINK_MODE_OPTIONS.find((m) => m.id === activeGroup.mode)?.shortLabel : 'Patched'}`
            : 'Click to patch',
        x: pt.x,
        y: pt.y,
        active: patched && !isLoopRisk,
        color: isLoopRisk ? '#EF4444' : patched ? accentHex : '#353C4D',
        kind: 'output',
        outputId: out.id,
      });
    });

    // Bottom: First active trigger divider
    const activeLane = triggerLanes.find((l) => l.enabled && !l.muted) ?? triggerLanes[0];
    if (activeLane) {
      const trigPt = polarPoint(180, rx * 0.72, ry * 0.96);
      list.push({
        id: `trig-${activeLane.id}`,
        label: activeLane.name,
        sublabel: `${getDivisionShortLabel(activeLane)} · Ch ${activeLane.channel}`,
        x: trigPt.x,
        y: trigPt.y,
        active: activeLane.enabled && !activeLane.muted && status.isPlaying,
        color: accentHex,
        kind: 'trigger',
        lane: activeLane,
      });
    }

    // Left: USB Bridge node & Separation / Zone status
    const usbPt = polarPoint(248, rx * 0.98, ry * 0.92);
    list.push({
      id: 'usb',
      label: matchedUsb ? matchedUsb.appBridgeLabel || matchedUsb.productName : 'USB Port',
      sublabel: matchedUsb ? `${matchedUsb.vendorHex}:${matchedUsb.productHex}` : device.kind === 'hardware' ? 'Hardware MIDI' : 'Virtual MIDI',
      x: usbPt.x,
      y: usbPt.y,
      active: Boolean(matchedUsb),
      color: matchedUsb ? '#22C55E' : '#353C4D',
      kind: 'usb',
    });

    // Upper-left: Separation / Channel / Zone summary node
    const zonePt = polarPoint(296, rx * 0.96, ry * 0.92);
    const fullRange = mergedParams.zoneLowNote === 0 && mergedParams.zoneHighNote === 127;
    list.push({
      id: 'zone',
      label: fullRange
        ? mergedParams.channelIn === 0
          ? 'All Channels'
          : `Input Ch ${mergedParams.channelIn}`
        : `${midiNoteToName(mergedParams.zoneLowNote)}–${midiNoteToName(mergedParams.zoneHighNote)}`,
      sublabel: mergedParams.loopbackGuard ? 'Loop guard on' : 'Direct thru',
      x: zonePt.x,
      y: zonePt.y,
      active: mergedParams.enabled,
      color: mergedParams.enabled ? '#22C55E' : '#353C4D',
      kind: 'usb',
    });

    return list;
  }, [
    outputs,
    isFocused,
    isClockLeader,
    status,
    mergedParams,
    accentHex,
    triggerLanes,
    matchedUsb,
    device.name,
    device.kind,
    activeGroup,
    routingMode,
    soloInputId,
    soloOutputId,
    routes,
  ]);

  const innerPoly = useMemo(() => buildRingPolygon(210, 120, 10), []);
  const outerPoly = useMemo(() => buildRingPolygon(365, 195, 10), []);
  const spokes = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => polarPoint((i * 360) / 10, 395, 210)),
    []
  );

  // Local keybed press handler (routes through real device MIDI IN pipeline)
  const handleKeyDown = (offset: number) => {
    const baseNote = 60 + mergedParams.octaveShift * 12 + offset;
    const chord =
      mergedParams.playMode === 'chordMaj'
        ? [0, 4, 7]
        : mergedParams.playMode === 'chordMin'
          ? [0, 3, 7]
          : [0];
    const notes = chord.map((c) => baseNote + c).filter((n) => n >= 0 && n <= 127);
    const vel = 104;

    if (mergedParams.playMode === 'latch') {
      const held = localPressed.has(offset);
      setLocalPressed((prev) => {
        const next = new Set(prev);
        if (held) next.delete(offset);
        else next.add(offset);
        return next;
      });
      notes.forEach((n) => onPlayKeybedNote(device, n, !held, vel));
    } else {
      setLocalPressed((prev) => {
        const next = new Set(prev);
        next.add(offset);
        return next;
      });
      notes.forEach((n) => onPlayKeybedNote(device, n, true, vel));
    }
  };

  const handleKeyUp = (offset: number) => {
    if (mergedParams.playMode === 'latch') return;
    const baseNote = 60 + mergedParams.octaveShift * 12 + offset;
    const chord =
      mergedParams.playMode === 'chordMaj'
        ? [0, 4, 7]
        : mergedParams.playMode === 'chordMin'
          ? [0, 3, 7]
          : [0];
    setLocalPressed((prev) => {
      if (!prev.has(offset)) return prev;
      const next = new Set(prev);
      next.delete(offset);
      return next;
    });
    chord
      .map((c) => baseNote + c)
      .filter((n) => n >= 0 && n <= 127)
      .forEach((n) => onPlayKeybedNote(device, n, false, 0));
  };

  const partnerInputs = allInputs.filter((i) => i.id !== device.id);
  const velPct = Math.round((safeTelemetry.lastVelocity / 127) * 100);
  const modPct = Math.round((safeTelemetry.modWheel / 127) * 100);
  const bendPct = Math.round(((safeTelemetry.pitchBend + 1) / 2) * 100);

  return (
    <article
      aria-label={`${device.name} MIDI IN spiderweb`}
      className={`relative bg-[#151820] border rounded-lg transition-colors ${
        menuOpen ? 'z-40' : 'z-10'
      } ${
        groupMeta
          ? groupMeta.borderClass
          : isSoloDimmed
            ? 'border-[#272C38]/60 opacity-65'
            : 'border-[#272C38]'
      }`}
    >
      {/* Card Header: Device identity, Separation/Link status, Solo & Focus */}
      <div className="px-4 py-2.5 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: !mergedParams.enabled
                ? '#6C7587'
                : groupMeta
                  ? groupMeta.hex
                  : '#22C55E',
            }}
          />
          <h3 className="text-sm font-semibold text-[#E8ECF2] truncate">{device.name}</h3>
          <span aria-hidden="true" className="text-[#353C4D]">·</span>
          <span className={`text-[11px] font-medium whitespace-nowrap ${groupMeta ? groupMeta.textClass : 'text-[#8C96A8]'}`}>
            {groupMeta && activeGroup
              ? `${groupMeta.label} · ${LINK_MODE_OPTIONS.find((m) => m.id === activeGroup.mode)?.shortLabel ?? 'Linked'}`
              : 'Independent'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onSetSoloDevice('input', soloInputId === device.id ? null : device.id)
            }
            className={`h-7 px-2 text-[11px] font-medium rounded border cursor-pointer ${
              soloInputId === device.id
                ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#F59E0B]'
                : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2]'
            }`}
          >
            {soloInputId === device.id ? 'Soloed' : 'Solo'}
          </button>
          <button
            type="button"
            onClick={() => onConfigureDevice(device.id)}
            aria-label={`Open full routing settings for ${device.name}`}
            title="Full parameters"
            className="h-7 w-7 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          {onToggleFocus && (
            <button
              type="button"
              onClick={onToggleFocus}
              title={isFocused ? 'Return to all webs' : 'Focus this web'}
              aria-label={isFocused ? 'Exit focus view' : `Focus ${device.name} web`}
              className="h-7 w-7 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
            >
              {isFocused ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 3-Way Sound / Control Mode Strip: MIDI Control | Plugin / VST | Native FM */}
      <div className="px-4 py-2 border-b border-[#272C38] bg-[#12151C] flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label={`${device.name} sound mode`}
          className="p-0.5 inline-flex items-center rounded bg-[#0F1115] border border-[#272C38]"
        >
          {SOUND_MODE_OPTIONS.map((opt) => {
            const active = mergedParams.soundMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSwitchSoundMode(opt.id)}
                title={opt.desc}
                className={`h-7 px-2.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? opt.id === 'nativeInternal'
                      ? 'bg-[#22C55E] text-[#0F1115] font-semibold'
                      : opt.id === 'plugin'
                        ? 'bg-[#38BDF8] text-[#0F1115] font-semibold'
                        : 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                    : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {mergedParams.soundMode === 'nativeInternal' && (
            <label className="inline-flex items-center gap-1.5 text-[#22C55E] font-mono">
              <span>FM Patch</span>
              <input
                type="number"
                min={0}
                max={127}
                value={mergedParams.nativeProgramNumber}
                onChange={(e) =>
                  onUpdateParams({
                    nativeProgramNumber: Math.max(
                      0,
                      Math.min(127, Number(e.target.value) || 0)
                    ),
                  })
                }
                className="w-12 h-6 px-1 text-center bg-[#0F1115] border border-[#22C55E]/40 rounded text-[#E8ECF2] tabular-nums"
              />
            </label>
          )}

          {mergedParams.soundMode === 'plugin' && (
            <>
              {plugins.length > 0 && onLoadPlugin && (
                <select
                  aria-label={`Load plugin onto ${device.name}`}
                  value={mergedParams.activePluginId ?? ''}
                  onChange={(e) => {
                    const found = plugins.find((p) => p.id === e.target.value);
                    if (found) onLoadPlugin(found);
                    else onUpdateParams({ activePluginId: null });
                  }}
                  className="h-6 px-2 text-[11px] bg-[#0F1115] border border-[#38BDF8]/50 rounded text-[#38BDF8] cursor-pointer max-w-[140px]"
                >
                  <option value="">Select Plugin…</option>
                  {plugins.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label={`Plugin target for ${device.name}`}
                value={mergedParams.pluginTargetOutputId ?? ''}
                onChange={(e) =>
                  onUpdateParams({ pluginTargetOutputId: e.target.value || null })
                }
                className="h-6 px-2 text-[11px] bg-[#0F1115] border border-[#38BDF8]/40 rounded text-[#E8ECF2] cursor-pointer max-w-[140px]"
              >
                <option value="">Default Bus</option>
                {outputs.map((out) => (
                  <option key={out.id} value={out.id}>
                    {out.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <label
            className="inline-flex items-center gap-1 text-[#8C96A8] cursor-pointer"
            title="Transmit MIDI Local Control CC #122 = 0 (OFF) or 127 (ON) when switching modes"
          >
            <input
              type="checkbox"
              checked={mergedParams.sendLocalControlCc}
              onChange={(e) => onUpdateParams({ sendLocalControlCc: e.target.checked })}
              className="accent-[#F59E0B] cursor-pointer"
            />
            <span className="font-mono text-[10px]">
              CC122 {mergedParams.soundMode === 'nativeInternal' ? 'ON' : 'OFF'}
            </span>
          </label>
        </div>
      </div>

      {/* Radial Spiderweb Stage */}
      <div
        className={`relative w-full select-none bg-[#10131A] rounded-b-lg ${
          isFocused ? 'h-[500px]' : 'h-[430px]'
        }`}
      >
        <svg
          viewBox="0 0 1000 520"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {spokes.map((s, i) => (
            <line
              key={`sp-${i}`}
              x1={CX}
              y1={CY}
              x2={s.x}
              y2={s.y}
              stroke="#1C212E"
              strokeWidth="1"
            />
          ))}
          <polygon points={outerPoly} fill="none" stroke="#1E2433" strokeWidth="1" />
          <polygon points={innerPoly} fill="none" stroke="#262C3D" strokeWidth="1" strokeDasharray="4 4" />

          {/* Secondary web cross-strands */}
          {satellites.map((node, i) => {
            const next = satellites[(i + 1) % satellites.length];
            if (!next) return null;
            return (
              <line
                key={`cx-${node.id}`}
                x1={node.x}
                y1={node.y}
                x2={next.x}
                y2={next.y}
                stroke="#1F2533"
                strokeWidth="1"
                strokeOpacity="0.6"
              />
            );
          })}

          {/* Primary signal threads from center MIDI IN keybed to satellite nodes */}
          {satellites.map((node) => {
            const midX = (CX + node.x) / 2;
            const midY = (CY + node.y) / 2;
            const ctrlX = midX + ((node.y - CY) / 260) * 10;
            const ctrlY = midY - ((node.x - CX) / 500) * 10;
            return (
              <path
                key={`th-${node.id}`}
                d={`M ${CX} ${CY} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${node.x} ${node.y}`}
                fill="none"
                stroke={node.active ? node.color : '#272C38'}
                strokeOpacity={node.active ? (isPulsing ? 0.95 : 0.62) : 0.55}
                strokeWidth={node.active ? (isPulsing ? 2.4 : 1.5) : 1}
                strokeDasharray={node.active ? undefined : '4 5'}
                className="transition-all duration-150"
              />
            );
          })}
        </svg>

        {/* Satellite Nodes */}
        {satellites.map((node) => (
          <button
            key={node.id}
            type="button"
            style={{
              left: `${(node.x / 1000) * 100}%`,
              top: `${(node.y / 520) * 100}%`,
            }}
            onClick={() => {
              if (node.kind === 'output' && node.outputId) {
                if (routingMode === 'solo') {
                  onSetSoloDevice('input', device.id);
                  onSetSoloDevice('output', node.outputId);
                } else {
                  onToggleRoute(node.outputId);
                }
              } else if (node.kind === 'clock') {
                onUpdateClock({
                  externalInputId: clock.externalInputId === device.id ? null : device.id,
                  source: clock.externalInputId === device.id ? 'auto' : 'external',
                });
              } else if (node.kind === 'usb' && node.id === 'usb') {
                onNavigate('usb');
              } else if (node.kind === 'usb' && node.id === 'zone') {
                setMenuOpen(true);
              } else if (node.kind === 'trigger' && node.lane) {
                onFireLane(node.lane);
              }
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 min-w-[110px] max-w-[148px] px-2.5 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
              node.active
                ? 'bg-[#171B24] border-[#3B4357] hover:border-[#F59E0B] text-[#E8ECF2]'
                : 'bg-[#11141C]/95 border-[#272C38] hover:border-[#3B4357] text-[#8C96A8]'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold truncate">{node.label}</span>
              {node.kind === 'clock' && <Clock3 className="w-3 h-3 shrink-0" style={{ color: node.color }} />}
              {node.kind === 'usb' && node.id === 'usb' && <Usb className="w-3 h-3 shrink-0 text-[#22C55E]" />}
              {node.kind === 'usb' && node.id === 'zone' && <ShieldCheck className="w-3 h-3 shrink-0 text-[#22C55E]" />}
              {node.kind === 'trigger' && <Zap className="w-3 h-3 shrink-0 text-[#F59E0B]" />}
            </div>
            <div className="text-[10px] font-mono text-[#8C96A8] truncate tabular-nums">
              {node.sublabel}
            </div>
          </button>
        ))}

        {/* CENTER CORE: Actual MIDI IN Keyboard + Live Telemetry + Adaptability Dropdown */}
        <div
          ref={dropdownRef}
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
            menuOpen ? 'z-50' : 'z-20'
          } ${isFocused ? 'w-[330px]' : 'w-[270px] sm:w-[295px]'}`}
        >
          <div
            className="rounded-lg bg-[#161A23] border shadow-2xl transition-colors"
            style={{
              borderColor: menuOpen || isPulsing ? accentHex : '#3B4357',
            }}
          >
            {/* Header shows synth name, quick MIDI channel selector, and opens adaptability menu */}
            <div className="w-full px-3 py-2 flex items-center justify-between gap-2 border-b border-[#272C38] rounded-t-lg">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className="flex-1 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-[#E8ECF2] truncate">
                    MIDI IN · {device.name}
                  </span>
                </div>
                <div
                  className="text-[10px] font-mono tabular-nums truncate mt-0.5"
                  style={{ color: accentHex }}
                >
                  {safeTelemetry.lastCommand}
                </div>
              </button>
              <select
                aria-label={`${device.name} MIDI channel`}
                value={mergedParams.channelIn}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const ch = Number(e.target.value);
                  onUpdateParams({ channelIn: ch, channelOut: ch });
                }}
                title="MIDI channel for this synth (Omni = all channels)"
                className={`h-6 px-1.5 rounded border font-mono text-[10px] font-semibold tabular-nums shrink-0 cursor-pointer focus:outline-none ${
                  mergedParams.channelIn === 0
                    ? 'bg-[#0F1115] border-[#272C38] text-[#9AA3B2] hover:border-[#3B4357]'
                    : 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B] hover:border-[#F59E0B]'
                }`}
              >
                <option value={0}>Omni</option>
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    Ch {i + 1}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={menuOpen ? 'Close adaptability menu' : 'Open adaptability menu'}
                className="p-0.5 rounded hover:bg-[#1C212E] cursor-pointer shrink-0"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                  style={{ color: accentHex }}
                />
              </button>
            </div>

            {/* Live Keybed Mirror + Audition Press */}
            <div className="p-2.5 bg-[#0F1115] rounded-b-lg">
              <div className={`relative w-full flex rounded-[3px] overflow-hidden border border-[#272C38] ${isFocused ? 'h-[82px]' : 'h-[66px]'}`}>
                {WHITE_KEYS.map((wk) => {
                  const isDown = highlightedOffsets.has(wk.offset);
                  const noteName = midiNoteToName(60 + mergedParams.octaveShift * 12 + wk.offset);
                  return (
                    <button
                      key={`w-${wk.offset}`}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        handleKeyDown(wk.offset);
                      }}
                      onPointerUp={() => handleKeyUp(wk.offset)}
                      onPointerLeave={() => handleKeyUp(wk.offset)}
                      aria-label={`${device.name} key ${noteName}`}
                      className={`relative flex-1 h-full border-r last:border-r-0 border-[#272C38] flex flex-col justify-end items-center pb-1 text-[8px] font-mono transition-colors cursor-pointer ${
                        isDown
                          ? 'text-[#0F1115] font-semibold'
                          : 'bg-[#DCE1EC] hover:bg-white text-[#454D5E]'
                      }`}
                      style={isDown ? { backgroundColor: accentHex } : undefined}
                    >
                      {wk.offset === 0 || wk.offset === 12 ? noteName : wk.label}
                    </button>
                  );
                })}
                {BLACK_KEYS.map((bk) => {
                  const isDown = highlightedOffsets.has(bk.offset);
                  const noteName = midiNoteToName(60 + mergedParams.octaveShift * 12 + bk.offset);
                  return (
                    <button
                      key={`b-${bk.offset}`}
                      type="button"
                      style={{
                        left: `${bk.leftPct}%`,
                        width: '7.4%',
                        backgroundColor: isDown ? accentHex : undefined,
                      }}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleKeyDown(bk.offset);
                      }}
                      onPointerUp={() => handleKeyUp(bk.offset)}
                      onPointerLeave={() => handleKeyUp(bk.offset)}
                      aria-label={`${device.name} key ${noteName}`}
                      className={`absolute top-0 h-[56%] z-10 rounded-b-[2px] border border-[#0A0C10] transition-colors cursor-pointer ${
                        isDown ? '' : 'bg-[#171B24] hover:bg-[#252B3A]'
                      }`}
                    />
                  );
                })}
              </div>

              {/* Compact Velocity / Pitch Bend / Mod Wheel bars */}
              <div className="mt-2 grid grid-cols-3 gap-2 text-[9px] font-mono text-[#8C96A8] tabular-nums">
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>VEL</span>
                    <span>{safeTelemetry.lastVelocity}</span>
                  </div>
                  <div className="h-1 rounded-full bg-[#1E2330] overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{ width: `${velPct}%`, backgroundColor: accentHex }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>BEND</span>
                    <span>{safeTelemetry.pitchBend === 0 ? '0' : safeTelemetry.pitchBend.toFixed(1)}</span>
                  </div>
                  <div className="relative h-1 rounded-full bg-[#1E2330] overflow-hidden">
                    <div
                      className="absolute top-0 h-full w-1.5 -translate-x-1/2 rounded-full bg-[#22C55E]"
                      style={{ left: `${bendPct}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-0.5">
                    <span>MOD</span>
                    <span>{safeTelemetry.modWheel}</span>
                  </div>
                  <div className="h-1 rounded-full bg-[#1E2330] overflow-hidden">
                    <div
                      className="h-full bg-[#38BDF8] transition-all duration-75"
                      style={{ width: `${modPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Per-controller Output Volume (internal synth gain + MIDI CC #7) */}
              <div
                className="mt-2 pt-1.5 border-t border-[#1E2330] flex items-center gap-2"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateParams({ outputMuted: !(mergedParams.outputMuted ?? false) })
                  }
                  title={
                    mergedParams.outputMuted
                      ? 'Unmute controller output (restores synth gain & MIDI CC #7)'
                      : 'Mute controller output (silences synth & sends MIDI CC #7 = 0)'
                  }
                  aria-label={
                    mergedParams.outputMuted
                      ? `Unmute ${device.name} output`
                      : `Mute ${device.name} output`
                  }
                  className={`h-5 w-5 inline-flex items-center justify-center rounded transition-colors shrink-0 cursor-pointer ${
                    mergedParams.outputMuted
                      ? 'bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444]/25'
                      : 'text-[#8C96A8] hover:text-[#E8ECF2] hover:bg-[#1E2330]'
                  }`}
                >
                  {mergedParams.outputMuted ? (
                    <VolumeX className="w-3 h-3" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                </button>
                <span className="font-mono text-[9px] text-[#8C96A8] uppercase tracking-wider shrink-0">
                  VOL
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round((mergedParams.outputVolume ?? 1) * 100)}
                  onChange={(e) =>
                    onUpdateParams({
                      outputVolume: Number(e.target.value) / 100,
                      outputMuted: false,
                    })
                  }
                  aria-label={`${device.name} output volume`}
                  className="flex-1 min-w-0 hw-slider"
                />
                <span
                  className={`font-mono text-[9px] tabular-nums w-8 text-right shrink-0 ${
                    mergedParams.outputMuted ? 'text-[#EF4444]' : 'text-[#E8ECF2]'
                  }`}
                >
                  {mergedParams.outputMuted
                    ? 'MUTE'
                    : `${Math.round((mergedParams.outputVolume ?? 1) * 100)}%`}
                </span>
              </div>

              {/* Quick adapt footer */}
              <div className="mt-2 flex items-center justify-between text-[10px]">
                <span className="font-mono text-[#8C96A8] tabular-nums">
                  {mergedParams.channelIn === 0 ? 'Omni' : `In ${mergedParams.channelIn}`} →{' '}
                  {mergedParams.channelOut === 0 ? 'Keep' : `Ch ${mergedParams.channelOut}`}
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  className="font-medium cursor-pointer"
                  style={{ color: accentHex }}
                >
                  {menuOpen ? 'Close' : 'Adapt keybed'}
                </button>
              </div>
            </div>
          </div>

          {/* Per-Device Adaptability Dropdown Menu */}
          {menuOpen && (
            <div
              role="menu"
              aria-label={`${device.name} adaptability menu`}
              className="mt-2 w-[310px] sm:w-[340px] max-h-[380px] overflow-y-auto bg-[#161A23] border border-[#3B4357] rounded-lg shadow-2xl p-3.5 space-y-3 text-xs relative left-1/2 -translate-x-1/2"
              style={{ borderColor: accentHex }}
            >
              {/* Link Group / Separation Assignment */}
              <div>
                <div className="text-[11px] font-medium text-[#8C96A8] mb-1.5">
                  Separation & Link Group
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['none', 'link-a', 'link-b', 'link-c'] as LinkGroupId[]).map((gid) => {
                    const active = mergedParams.linkGroupId === gid;
                    const label = gid === 'none' ? 'Solo/Indep' : LINK_GROUP_COLORS[gid].label;
                    return (
                      <button
                        key={gid}
                        type="button"
                        onClick={() => onAssignLinkGroup(gid)}
                        className={`h-7 px-1 text-[10px] font-medium rounded border cursor-pointer truncate ${
                          active
                            ? 'bg-[#222734] text-[#E8ECF2] font-semibold'
                            : 'bg-[#0F1115] border-[#272C38] text-[#8C96A8] hover:text-[#E8ECF2]'
                        }`}
                        style={
                          active
                            ? {
                                borderColor:
                                  gid === 'none' ? '#E8ECF2' : LINK_GROUP_COLORS[gid].hex,
                                color:
                                  gid === 'none' ? '#E8ECF2' : LINK_GROUP_COLORS[gid].hex,
                              }
                            : undefined
                        }
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {partnerInputs.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {partnerInputs.slice(0, 2).map((partner) => (
                      <button
                        key={partner.id}
                        type="button"
                        onClick={() => onQuickLinkWithPartner(partner.id)}
                        className="h-6 px-2 inline-flex items-center gap-1 text-[10px] rounded bg-[#1B1F29] border border-[#272C38] hover:border-[#F59E0B] text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        <Link2 className="w-2.5 h-2.5" />
                        Link w/ {partner.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Output Destinations */}
              {outputs.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-[#8C96A8] mb-1.5">
                    Output Destinations
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {outputs.map((out) => {
                      const patched = isOutputConnected(out.id);
                      return (
                        <button
                          key={out.id}
                          type="button"
                          onClick={() => onToggleRoute(out.id)}
                          className={`h-7 px-2 flex items-center justify-between text-[11px] rounded border cursor-pointer truncate ${
                            patched
                              ? 'bg-[#1B1F29] border-[#F59E0B]/60 text-[#E8ECF2]'
                              : 'bg-[#0F1115] border-[#272C38] text-[#8C96A8]'
                          }`}
                        >
                          <span className="truncate">{out.name}</span>
                          {patched && <Check className="w-3 h-3 text-[#F59E0B] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Channels */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">Channel In</label>
                  <select
                    value={mergedParams.channelIn}
                    onChange={(e) => onUpdateParams({ channelIn: Number(e.target.value) })}
                    className="w-full h-8 px-2 text-[11px] font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value={0}>Omni (All)</option>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Ch {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">Channel Out</label>
                  <select
                    value={mergedParams.channelOut}
                    onChange={(e) => onUpdateParams({ channelOut: Number(e.target.value) })}
                    className="w-full h-8 px-2 text-[11px] font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value={0}>Keep Source</option>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Force Ch {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Octave / Velocity Curve / Preview Mode */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">Octave</label>
                  <select
                    value={mergedParams.octaveShift}
                    onChange={(e) => onUpdateParams({ octaveShift: Number(e.target.value) })}
                    className="w-full h-8 px-1.5 text-[11px] font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    {[-2, -1, 0, 1, 2].map((v) => (
                      <option key={v} value={v}>
                        {v > 0 ? `+${v}` : v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">Velocity</label>
                  <select
                    value={mergedParams.velocityCurve}
                    onChange={(e) =>
                      onUpdateParams({ velocityCurve: e.target.value as KeybedVelocityCurve })
                    }
                    className="w-full h-8 px-1.5 text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="linear">Linear</option>
                    <option value="soft">Soft</option>
                    <option value="hard">Hard</option>
                    <option value="fixed100">Fix 100</option>
                    <option value="fixed127">Fix 127</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">Keys</label>
                  <select
                    value={mergedParams.playMode}
                    onChange={(e) =>
                      onUpdateParams({ playMode: e.target.value as KeybedPlayMode })
                    }
                    className="w-full h-8 px-1.5 text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="momentary">Hold</option>
                    <option value="latch">Latch</option>
                    <option value="chordMaj">Maj</option>
                    <option value="chordMin">Min</option>
                  </select>
                </div>
              </div>

              {/* Key Zone Boundaries */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">
                    Zone Low ({midiNoteToName(mergedParams.zoneLowNote)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    value={mergedParams.zoneLowNote}
                    onChange={(e) =>
                      onUpdateParams({
                        zoneLowNote: Math.max(0, Math.min(mergedParams.zoneHighNote, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full h-8 px-2 font-mono text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">
                    Zone High ({midiNoteToName(mergedParams.zoneHighNote)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={127}
                    value={mergedParams.zoneHighNote}
                    onChange={(e) =>
                      onUpdateParams({
                        zoneHighNote: Math.min(127, Math.max(mergedParams.zoneLowNote, Number(e.target.value) || 127)),
                      })
                    }
                    className="w-full h-8 px-2 font-mono text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] tabular-nums"
                  />
                </div>
              </div>

              {/* Cross-Mod Target */}
              {outputs.length > 0 && (
                <div>
                  <label className="block text-[10px] text-[#8C96A8] mb-1">
                    Cross-Mod Target (CC / Bend / Mod only)
                  </label>
                  <select
                    value={mergedParams.crossModTargetOutputId ?? ''}
                    onChange={(e) =>
                      onUpdateParams({
                        crossModTargetOutputId: e.target.value || null,
                      })
                    }
                    className="w-full h-8 px-2 text-[11px] bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="">None (isolated)</option>
                    {outputs.map((out) => (
                      <option key={out.id} value={out.id}>
                        {out.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Separation Safety Guards */}
              <div className="pt-2 border-t border-[#272C38] flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-[#9AA3B2]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergedParams.loopbackGuard}
                    onChange={(e) => onUpdateParams({ loopbackGuard: e.target.checked })}
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Loopback Guard
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mergedParams.clockIsolate}
                    onChange={(e) => onUpdateParams({ clockIsolate: e.target.checked })}
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Isolate Clock
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
