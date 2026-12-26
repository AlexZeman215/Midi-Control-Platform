import React, { useMemo, useState } from 'react';
import {
  Cable,
  Link2,
  RefreshCw,
  X,
  Plus,
  LayoutGrid,
} from 'lucide-react';
import {
  ClockConfig,
  DeviceParameters,
  HubStatusSnapshot,
  InferenceSuggestion,
  InputTelemetry,
  LinkGroup,
  LinkGroupId,
  LinkMode,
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
  SOUND_MODE_OPTIONS,
  createEmptyTelemetry,
} from '../data/presets';
import { DeviceSpiderwebCard } from './DeviceSpiderwebCard';
import { BridgeBar } from './BridgeBar';
import { getHardwareDeviceFamily, isSecondaryMirrorPort } from '../audio/midiEngine';

interface SpiderwebHubProps {
  inputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  usbDevices: UsbDeviceRecord[];
  deviceParams: Record<string, DeviceParameters>;
  telemetryMap: Record<string, InputTelemetry>;
  routes: RoutePatch[];
  linkGroups: LinkGroup[];
  inferenceSuggestions: InferenceSuggestion[];
  routingMode: RoutingMode;
  soloInputId: string | null;
  soloOutputId: string | null;
  clock: ClockConfig;
  status: HubStatusSnapshot;
  triggerLanes: TriggerLane[];
  onChangeRoutingMode: (mode: RoutingMode) => void;
  onUpdateDeviceParams: (deviceId: string, patch: Partial<DeviceParameters>) => void;
  onSwitchSoundMode: (inputDevice: MidiPortDevice, mode: SoundEngineMode) => void;
  onToggleRoute: (inputId: string, outputId: string) => void;
  onSetSoloDevice: (direction: 'input' | 'output', id: string | null) => void;
  onAssignLinkGroup: (inputId: string, groupId: LinkGroupId) => void;
  onLinkPair: (inputAId: string, inputBId: string, mode: LinkMode) => void;
  onUpdateLinkGroup: (groupId: LinkGroup['id'], patch: Partial<LinkGroup>) => void;
  onUnlinkGroup: (groupId: LinkGroup['id']) => void;
  onDismissSuggestion: (id: string) => void;
  onPlayKeybedNote: (inputDevice: MidiPortDevice, note: number, isNoteOn: boolean, velocity: number) => void;
  onUpdateClock: (patch: Partial<ClockConfig>) => void;
  onAddVirtualDevice: (templateKey: string) => void;
  onScanDevices: () => void;
  onConfigureDevice: (deviceId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onFireLane: (lane: TriggerLane) => void;
  plugins?: MidiPluginEntry[];
  seqPlaying?: boolean;
  onStopSeq?: () => void;
  onLoadPluginToDevice?: (
    inputDevice: MidiPortDevice,
    plugin: MidiPluginEntry,
    targetOutputId: string | null
  ) => void;
}

export const SpiderwebHub: React.FC<SpiderwebHubProps> = ({
  inputs,
  outputs,
  usbDevices,
  deviceParams,
  telemetryMap,
  routes,
  linkGroups,
  inferenceSuggestions,
  routingMode,
  soloInputId,
  soloOutputId,
  clock,
  status,
  triggerLanes,
  onChangeRoutingMode,
  onUpdateDeviceParams,
  onSwitchSoundMode,
  onToggleRoute,
  onSetSoloDevice,
  onAssignLinkGroup,
  onLinkPair,
  onUpdateLinkGroup,
  onUnlinkGroup,
  onDismissSuggestion,
  onPlayKeybedNote,
  onUpdateClock,
  onAddVirtualDevice,
  onScanDevices,
  onConfigureDevice,
  onNavigate,
  onFireLane,
  plugins = [],
  seqPlaying = false,
  onStopSeq,
  onLoadPluginToDevice,
}) => {
  // 'all' shows side-by-side grid, otherwise stores the selected MIDI IN device ID
  const [selectedInputId, setSelectedInputId] = useState<string>('auto');

  const activeGroups = useMemo(
    () => linkGroups.filter((g) => g.memberInputIds.length >= 2),
    [linkGroups]
  );

  // Collapse Windows duplicate mirror ports (e.g. MIDIIN2 / MIDIIN3 of STARRYKEY-37 PLAY Midi)
  // behind their primary synth so the Hub stays clean and shows one entry per physical keyboard.
  const { primaryInputs, mirrorCountById } = useMemo(() => {
    const primaryFamilies = new Set(
      inputs
        .filter((d) => !isSecondaryMirrorPort(d.name))
        .map((d) => getHardwareDeviceFamily(d.name).slice(0, 14))
        .filter(Boolean)
    );
    const counts: Record<string, number> = {};
    const visible: MidiPortDevice[] = [];
    for (const inp of inputs) {
      const fam = getHardwareDeviceFamily(inp.name).slice(0, 14);
      if (isSecondaryMirrorPort(inp.name) && fam && primaryFamilies.has(fam)) {
        counts[fam] = (counts[fam] ?? 0) + 1;
        continue;
      }
      visible.push(inp);
    }
    const byId: Record<string, number> = {};
    for (const inp of visible) {
      const fam = getHardwareDeviceFamily(inp.name).slice(0, 14);
      if (fam && counts[fam]) {
        byId[inp.id] = counts[fam];
      }
    }
    return { primaryInputs: visible, mirrorCountById: byId };
  }, [inputs]);

  // Resolve what should be displayed on the stage
  const effectiveSelection = useMemo(() => {
    if (primaryInputs.length === 0) return null;
    if (selectedInputId === 'all' && primaryInputs.length >= 2) return 'all';
    if (selectedInputId !== 'auto' && primaryInputs.some((i) => i.id === selectedInputId)) {
      return selectedInputId;
    }
    return primaryInputs[0].id;
  }, [primaryInputs, selectedInputId]);

  const displayedInputs = useMemo(() => {
    if (primaryInputs.length === 0) return [];
    if (effectiveSelection === 'all') return primaryInputs;
    return primaryInputs.filter((i) => i.id === effectiveSelection);
  }, [primaryInputs, effectiveSelection]);

  const canQuickLinkFirstTwo =
    primaryInputs.length >= 2 &&
    !linkGroups.some(
      (g) =>
        g.memberInputIds.includes(primaryInputs[0].id) &&
        g.memberInputIds.includes(primaryInputs[1].id)
    );

  return (
    <section aria-label="MIDI IN selector and personal spiderwebs" className="space-y-4">
      {/* Dismissible Smart Togetherness Inference Strip */}
      {inferenceSuggestions.length > 0 && (
        <div className="space-y-2">
          {inferenceSuggestions.slice(0, 2).map((sug) => (
            <div
              key={sug.id}
              className="px-4 py-2.5 rounded-lg bg-[#191D26] border border-[#F59E0B]/40 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span className="text-[#E8ECF2]">{sug.message}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onLinkPair(sug.inputAId, sug.inputBId, 'layer')}
                  className="h-7 px-2.5 rounded bg-[#1B1F29] border border-[#353C4D] hover:border-[#F59E0B] text-[#E8ECF2] cursor-pointer"
                >
                  Layer
                </button>
                <button
                  type="button"
                  onClick={() => onLinkPair(sug.inputAId, sug.inputBId, 'split')}
                  className="h-7 px-2.5 rounded bg-[#F59E0B] text-[#0F1115] font-semibold hover:bg-[#FBBF24] cursor-pointer"
                >
                  Split @ C4
                </button>
                <button
                  type="button"
                  onClick={() => onLinkPair(sug.inputAId, sug.inputBId, 'clockFollow')}
                  className="h-7 px-2.5 rounded bg-[#1B1F29] border border-[#353C4D] hover:border-[#22C55E] text-[#E8ECF2] cursor-pointer"
                >
                  Clock Sync
                </button>
                <button
                  type="button"
                  onClick={() => onLinkPair(sug.inputAId, sug.inputBId, 'crossMod')}
                  className="h-7 px-2.5 rounded bg-[#1B1F29] border border-[#353C4D] hover:border-[#38BDF8] text-[#E8ECF2] cursor-pointer"
                >
                  Cross-Mod
                </button>
                <button
                  type="button"
                  onClick={() => onDismissSuggestion(sug.id)}
                  aria-label="Dismiss suggestion"
                  className="p-1 text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Split: Left MIDI Inputs Menu List + Right Selected Spiderweb Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar Menu: Select a keyboard / MIDI IN to view its personal spiderweb */}
        <aside
          aria-label="MIDI input devices list"
          className="lg:col-span-3 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[#272C38] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-[#E8ECF2] tracking-tight">
                  MIDI Inputs
                </h2>
                <p className="text-[11px] text-[#8C96A8]">
                  {primaryInputs.length} connected ·{' '}
                  {seqPlaying ? (
                    <span className="text-[#F59E0B] font-medium">BruteSeq pairing</span>
                  ) : routingMode === 'individual' ? (
                    <span className="text-[#22C55E] font-medium">Separate triggers</span>
                  ) : routingMode === 'solo' ? (
                    <span className="text-[#38BDF8] font-medium">Solo focus</span>
                  ) : (
                    <span className="text-[#F59E0B] font-medium">Merged</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onScanDevices}
                title="Scan hardware MIDI ports"
                className="h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#F59E0B] bg-[#0F1115] border border-[#272C38] hover:border-[#F59E0B]/60 rounded cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Scan
              </button>
            </div>
            {(seqPlaying || routingMode === 'merged') && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#0F1115] border border-[#272C38] text-[10px]">
                <span className="text-[#9AA3B2] truncate">
                  {seqPlaying
                    ? 'Sequencer is running & pairing targets'
                    : 'Inputs are mirrored across all ports'}
                </span>
                {seqPlaying && onStopSeq ? (
                  <button
                    type="button"
                    onClick={onStopSeq}
                    className="px-1.5 py-0.5 rounded bg-[#EF4444]/15 text-[#EF4444] font-semibold hover:bg-[#EF4444]/25 shrink-0 cursor-pointer"
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChangeRoutingMode('individual')}
                    className="px-1.5 py-0.5 rounded bg-[#22C55E]/15 text-[#22C55E] font-semibold hover:bg-[#22C55E]/25 shrink-0 cursor-pointer"
                  >
                    Separate
                  </button>
                )}
              </div>
            )}
          </div>

          {primaryInputs.length === 0 ? (
            <div className="px-4 py-6 text-xs text-[#8C96A8] leading-relaxed">
              No keyboards detected yet. Plug in a USB MIDI device or add one below.
            </div>
          ) : (
            <div className="divide-y divide-[#272C38]">
              {primaryInputs.map((inp) => {
                const mirrorCount = mirrorCountById[inp.id] ?? 0;
                const params = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[inp.id] ?? {}) };
                const telemetry = telemetryMap[inp.id] ?? createEmptyTelemetry();
                const isSelected = effectiveSelection === inp.id;
                const modeMeta =
                  SOUND_MODE_OPTIONS.find((m) => m.id === params.soundMode) ??
                  SOUND_MODE_OPTIONS[0];
                const groupMeta =
                  params.linkGroupId !== 'none'
                    ? LINK_GROUP_COLORS[params.linkGroupId]
                    : null;
                const isLive = Date.now() - telemetry.lastPulseAtMs < 600;

                return (
                  <div
                    key={inp.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedInputId(inp.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedInputId(inp.id);
                      }
                    }}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1C212E]'
                        : 'hover:bg-[#1B1F29]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0 transition-colors"
                          style={{
                            backgroundColor: !params.enabled
                              ? '#6C7587'
                              : isLive
                                ? '#F59E0B'
                                : groupMeta
                                  ? groupMeta.hex
                                  : '#22C55E',
                          }}
                        />
                        <span
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'
                          }`}
                        >
                          {inp.name}
                        </span>
                      </div>
                      <select
                        aria-label={`${inp.name} MIDI channel`}
                        value={params.channelIn}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          const ch = Number(e.target.value);
                          onUpdateDeviceParams(inp.id, { channelIn: ch, channelOut: ch });
                        }}
                        title="Selected MIDI channel for this synth (Omni = all channels)"
                        className={`h-6 px-1.5 rounded border font-mono text-[10px] font-semibold tabular-nums shrink-0 cursor-pointer focus:outline-none ${
                          params.channelIn === 0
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
                    </div>
                    <div className="mt-1 pl-4 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#8C96A8] font-mono tabular-nums">
                      <span
                        className={
                          params.soundMode === 'nativeInternal'
                            ? 'text-[#22C55E]'
                            : params.soundMode === 'plugin'
                              ? 'text-[#38BDF8]'
                              : 'text-[#F59E0B]'
                        }
                      >
                        {modeMeta.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          seqPlaying
                            ? 'text-[#F59E0B]'
                            : groupMeta
                              ? 'text-[#38BDF8]'
                              : routingMode === 'individual'
                                ? 'text-[#22C55E]'
                                : 'text-[#8C96A8]'
                        }
                      >
                        {seqPlaying
                          ? 'Seq Active'
                          : groupMeta
                            ? groupMeta.label
                            : routingMode === 'merged'
                              ? 'Merged'
                              : routingMode === 'solo'
                                ? soloInputId === inp.id
                                  ? 'Solo'
                                  : 'Standby'
                                : 'Separate'}
                      </span>
                      {params.activePluginId && (() => {
                        const plg = plugins.find((p) => p.id === params.activePluginId);
                        return plg ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#38BDF8] truncate max-w-[110px]">{plg.name}</span>
                          </>
                        ) : null;
                      })()}
                      {mirrorCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            title={`${mirrorCount} Windows mirror port${mirrorCount === 1 ? '' : 's'} synced to this synth`}
                            className="text-[#6C7587]"
                          >
                            +{mirrorCount} synced
                          </span>
                        </>
                      )}
                    </div>
                    {params.channelIn > 0 &&
                      telemetry.lastRawChannel != null &&
                      telemetry.lastRawChannel !== params.channelIn && (
                        <div className="mt-1.5 pl-4 flex items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="text-[#F59E0B] truncate">
                            Receiving Ch {telemetry.lastRawChannel} · Filtered to Ch {params.channelIn}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rawCh = telemetry.lastRawChannel as number;
                              onUpdateDeviceParams(inp.id, {
                                channelIn: rawCh,
                                channelOut: rawCh,
                              });
                            }}
                            className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#F59E0B] hover:bg-[#F59E0B]/25 shrink-0 cursor-pointer"
                          >
                            Match Ch {telemetry.lastRawChannel}
                          </button>
                        </div>
                      )}
                  </div>
                );
              })}

              {primaryInputs.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setSelectedInputId('all')}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium cursor-pointer transition-colors ${
                    effectiveSelection === 'all'
                      ? 'bg-[#1C212E] text-[#F59E0B]'
                      : 'text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#1B1F29]/60'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Show All Webs
                  </span>
                  <span className="font-mono tabular-nums">{primaryInputs.length}</span>
                </button>
              )}
            </div>
          )}

          {/* Quick Link + Quick Add Virtual Devices */}
          <div className="p-3 border-t border-[#272C38] bg-[#12151C] space-y-2">
            {canQuickLinkFirstTwo && (
              <button
                type="button"
                onClick={() => onLinkPair(primaryInputs[0].id, primaryInputs[1].id, 'split')}
                className="w-full h-8 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#353C4D] hover:border-[#F59E0B] rounded cursor-pointer"
              >
                <Link2 className="w-3 h-3 text-[#F59E0B]" />
                Link {primaryInputs[0].name} + {primaryInputs[1].name}
              </button>
            )}
            <div className="text-[10px] font-medium text-[#6C7587] px-0.5">
              Quick Add Virtual Keyboard
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onAddVirtualDevice('donner-starkey')}
                className="h-7 px-2 inline-flex items-center justify-center gap-1 text-[11px] text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] rounded cursor-pointer truncate"
              >
                <Plus className="w-3 h-3 shrink-0" />
                Starkey
              </button>
              <button
                type="button"
                onClick={() => onAddVirtualDevice('minibrute')}
                className="h-7 px-2 inline-flex items-center justify-center gap-1 text-[11px] text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] rounded cursor-pointer truncate"
              >
                <Plus className="w-3 h-3 shrink-0" />
                MiniBrute
              </button>
            </div>
          </div>
        </aside>

        {/* Right Stage: Selected Personal Spiderweb (or All Webs) + Active Bridges */}
        <div className="lg:col-span-9 space-y-4">
          {activeGroups.length > 0 && (
            <div className="space-y-2.5">
              {activeGroups.map((group) => (
                <BridgeBar
                  key={group.id}
                  group={group}
                  inputs={inputs}
                  outputs={outputs}
                  onUpdateGroup={onUpdateLinkGroup}
                  onUnlinkGroup={onUnlinkGroup}
                />
              ))}
            </div>
          )}

          {primaryInputs.length === 0 ? (
            <div className="px-6 py-16 bg-[#11141B] border border-[#272C38] rounded-lg text-center">
              <div className="w-12 h-12 mx-auto rounded-lg bg-[#161922] border border-[#272C38] flex items-center justify-center text-[#F59E0B]">
                <Cable className="w-6 h-6" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#E8ECF2]">
                Select a MIDI IN keyboard to open its spiderweb
              </h3>
              <p className="mt-1.5 text-xs text-[#8C96A8] max-w-lg mx-auto leading-relaxed">
                Plug in your USB MIDI keyboards (like a Donner Starkey or MiniBrute) and click Scan, or mount a pair below to switch between MIDI Control, Plugin/VST, and Native FM sound modes.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onScanDevices}
                  className="h-9 px-4 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer"
                >
                  Scan Hardware Ports
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddVirtualDevice('donner-starkey');
                    onAddVirtualDevice('minibrute');
                  }}
                  className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/40 hover:bg-[#F59E0B]/20 rounded-md cursor-pointer"
                >
                  Mount Starkey + MiniBrute Pair
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`grid gap-5 ${
                displayedInputs.length === 1 ? 'grid-cols-1' : 'grid-cols-1 2xl:grid-cols-2'
              }`}
            >
              {displayedInputs.map((inp) => (
                <DeviceSpiderwebCard
                  key={inp.id}
                  device={inp}
                  allInputs={primaryInputs}
                  outputs={outputs}
                  usbDevices={usbDevices}
                  params={deviceParams[inp.id] ?? DEFAULT_DEVICE_PARAMS}
                  telemetry={telemetryMap[inp.id] ?? createEmptyTelemetry()}
                  routes={routes}
                  linkGroups={linkGroups}
                  routingMode={routingMode}
                  soloInputId={soloInputId}
                  soloOutputId={soloOutputId}
                  clock={clock}
                  status={status}
                  triggerLanes={triggerLanes}
                  isFocused={displayedInputs.length === 1}
                  onToggleFocus={
                    primaryInputs.length >= 2
                      ? () =>
                          setSelectedInputId(
                            effectiveSelection === 'all' ? inp.id : 'all'
                          )
                      : undefined
                  }
                  onUpdateParams={(patch) => onUpdateDeviceParams(inp.id, patch)}
                  onSwitchSoundMode={(mode) => onSwitchSoundMode(inp, mode)}
                  onToggleRoute={(outputId) => onToggleRoute(inp.id, outputId)}
                  onSetSoloDevice={onSetSoloDevice}
                  onAssignLinkGroup={(gid) => onAssignLinkGroup(inp.id, gid)}
                  onQuickLinkWithPartner={(partnerId) =>
                    onLinkPair(inp.id, partnerId, 'split')
                  }
                  onPlayKeybedNote={onPlayKeybedNote}
                  onUpdateClock={onUpdateClock}
                  onConfigureDevice={onConfigureDevice}
                  onNavigate={onNavigate}
                  onFireLane={onFireLane}
                  plugins={plugins}
                  onLoadPlugin={
                    onLoadPluginToDevice
                      ? (plugin) => onLoadPluginToDevice(inp, plugin, null)
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
