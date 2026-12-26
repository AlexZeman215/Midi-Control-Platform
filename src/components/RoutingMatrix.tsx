import React, { useState } from 'react';
import { ArrowRight, Check, Power, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  DeviceParameters,
  MidiFilterFlags,
  MidiPluginEntry,
  MidiPortDevice,
  RoutePatch,
  RoutingMode,
  SoundEngineMode,
} from '../types/midi';
import { DEFAULT_DEVICE_PARAMS, SOUND_MODE_OPTIONS, midiNoteToName } from '../data/presets';

interface RoutingMatrixProps {
  inputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  routingMode: RoutingMode;
  soloInputId: string | null;
  soloOutputId: string | null;
  deviceParams: Record<string, DeviceParameters>;
  routes: RoutePatch[];
  selectedDeviceId: string | null;
  onSelectDevice: (id: string) => void;
  onChangeRoutingMode: (mode: RoutingMode) => void;
  onSetSoloDevice: (direction: 'input' | 'output', id: string | null) => void;
  onToggleRoute: (inputId: string, outputId: string) => void;
  onUpdateRouteChannel: (inputId: string, outputId: string, channel: number | null) => void;
  onUpdateDeviceParams: (deviceId: string, patch: Partial<DeviceParameters>) => void;
  onResetDeviceParams: (deviceId: string) => void;
  onConnectAllRoutes: () => void;
  onClearAllRoutes: () => void;
  plugins?: MidiPluginEntry[];
  onLoadPluginToDevice?: (
    inputDevice: MidiPortDevice,
    plugin: MidiPluginEntry,
    targetOutputId: string | null
  ) => void;
  onSwitchSoundMode?: (inputDevice: MidiPortDevice, mode: SoundEngineMode) => void;
}

const FILTER_LABELS: { key: keyof MidiFilterFlags; label: string }[] = [
  { key: 'notes', label: 'Notes' },
  { key: 'cc', label: 'Control Change (CC)' },
  { key: 'programChange', label: 'Program Change' },
  { key: 'pitchBend', label: 'Pitch Bend' },
  { key: 'aftertouch', label: 'Aftertouch' },
  { key: 'clock', label: 'Clock / Transport' },
  { key: 'sysex', label: 'SysEx' },
];

export const RoutingMatrix: React.FC<RoutingMatrixProps> = ({
  inputs,
  outputs,
  routingMode,
  soloInputId,
  soloOutputId,
  deviceParams,
  routes,
  selectedDeviceId,
  onSelectDevice,
  onChangeRoutingMode,
  onSetSoloDevice,
  onToggleRoute,
  onUpdateRouteChannel,
  onUpdateDeviceParams,
  onResetDeviceParams,
  onConnectAllRoutes,
  onClearAllRoutes,
  plugins = [],
  onLoadPluginToDevice,
  onSwitchSoundMode,
}) => {
  const [portFilter, setPortFilter] = useState<'all' | 'input' | 'output'>('all');
  const allDevices = [...inputs, ...outputs];
  const filteredDevices =
    portFilter === 'all' ? allDevices : allDevices.filter((d) => d.direction === portFilter);
  const activeDevice =
    allDevices.find((d) => d.id === selectedDeviceId) ?? filteredDevices[0] ?? allDevices[0] ?? null;
  const activeParams = activeDevice
    ? { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[activeDevice.id] ?? {}) }
    : DEFAULT_DEVICE_PARAMS;

  const isPairActive = (inputId: string, outputId: string): boolean => {
    if (routingMode === 'merged') return true;
    if (routingMode === 'solo') {
      const targetIn = soloInputId ?? inputs[0]?.id;
      const targetOut = soloOutputId ?? outputs[0]?.id;
      return inputId === targetIn && outputId === targetOut;
    }
    return routes.some((r) => r.inputId === inputId && r.outputId === outputId && r.enabled);
  };

  const getRouteChannel = (inputId: string, outputId: string): number | null => {
    const found = routes.find((r) => r.inputId === inputId && r.outputId === outputId);
    return found?.channelOverride ?? null;
  };

  return (
    <div className="space-y-6">
      {/* Mode explanation & controls */}
      <section className="grid grid-cols-1 md:grid-cols-3 border border-[#272C38] rounded-lg bg-[#151820] divide-y md:divide-y-0 md:divide-x divide-[#272C38] overflow-hidden">
        {(
          [
            {
              id: 'solo' as RoutingMode,
              title: 'Solo Mode',
              desc: 'Direct 1-to-1 connection between one selected input and one output. Auto-engages for singular app setups.',
            },
            {
              id: 'merged' as RoutingMode,
              title: 'Merged Mode',
              desc: 'Combines all connected inputs together into a unified output bus so multiple devices function as one.',
            },
            {
              id: 'individual' as RoutingMode,
              title: 'Individual Matrix',
              desc: 'Selectively route each device independently with per-link MIDI channel overrides and custom filtering.',
            },
          ] as const
        ).map((m) => {
          const active = routingMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeRoutingMode(m.id)}
              className={`p-5 text-left transition-colors cursor-pointer ${
                active ? 'bg-[#1B1F29]' : 'hover:bg-[#1B1F29]/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm font-semibold ${active ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'}`}>
                  {m.title}
                </span>
                {active && <span className="text-[11px] font-medium text-[#F59E0B]">Active</span>}
              </div>
              <p className="mt-1.5 text-xs text-[#8C96A8] leading-relaxed">{m.desc}</p>
            </button>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Routing Patch Grid */}
        <section className="xl:col-span-7 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#E8ECF2]">Patch Matrix</h2>
              <p className="text-xs text-[#8C96A8] mt-0.5">
                {routingMode === 'individual'
                  ? 'Click any intersection to connect or disconnect an input-to-output path.'
                  : routingMode === 'merged'
                    ? 'Merged bus is routing all inputs to all outputs. Switch to Individual to edit paths.'
                    : 'Solo mode locks one direct path. Click a cell to make it the Solo pair.'}
              </p>
            </div>
            {routingMode === 'individual' && inputs.length > 0 && outputs.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onConnectAllRoutes}
                  className="h-8 px-3 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
                >
                  Patch All
                </button>
                <button
                  type="button"
                  onClick={onClearAllRoutes}
                  className="h-8 px-3 text-xs font-medium text-[#9AA3B2] bg-[#1B1F29] border border-[#272C38] hover:text-[#E8ECF2] rounded-md cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            )}
          </div>

          {inputs.length === 0 || outputs.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#8C96A8]">
              Connect at least one input and one output port (hardware or virtual from Hub) to build a patch matrix.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#272C38] bg-[#12151C]">
                    <th className="px-5 py-3 text-xs font-medium text-[#8C96A8] whitespace-nowrap">
                      Inputs <ArrowRight className="inline w-3 h-3 mx-1 text-[#6C7587]" /> Outputs
                    </th>
                    {outputs.map((out) => {
                      const outOn = (deviceParams[out.id] ?? DEFAULT_DEVICE_PARAMS).enabled;
                      return (
                        <th key={out.id} className="px-3 py-3 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSelectDevice(out.id)}
                              className={`text-xs font-semibold hover:text-[#F59E0B] cursor-pointer truncate max-w-[120px] block mx-auto ${
                                activeDevice?.id === out.id ? 'text-[#F59E0B]' : outOn ? 'text-[#E8ECF2]' : 'text-[#6C7587]'
                              }`}
                              title={out.name}
                            >
                              {out.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateDeviceParams(out.id, { enabled: !outOn })}
                              title={`Toggle MIDI OUT: ${out.name}`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                                outOn
                                  ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
                                  : 'bg-[#0F1115] border-[#272C38] text-[#6C7587]'
                              }`}
                            >
                              <Power className="w-2.5 h-2.5" />
                              OUT {outOn ? 'ON' : 'OFF'}
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#272C38]">
                  {inputs.map((inp) => {
                    const inOn = (deviceParams[inp.id] ?? DEFAULT_DEVICE_PARAMS).enabled;
                    return (
                    <tr key={inp.id} className={`hover:bg-[#1B1F29]/30 ${inOn ? '' : 'opacity-60'}`}>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onUpdateDeviceParams(inp.id, { enabled: !inOn })}
                            title={`Toggle MIDI IN: ${inp.name}`}
                            className={`p-1 rounded border cursor-pointer shrink-0 ${
                              inOn
                                ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
                                : 'bg-[#0F1115] border-[#272C38] text-[#6C7587]'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectDevice(inp.id)}
                              className={`text-sm font-medium hover:text-[#F59E0B] cursor-pointer block truncate max-w-[180px] ${
                                activeDevice?.id === inp.id ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'
                              }`}
                            >
                              {inp.name}
                            </button>
                            <div className="text-[11px] text-[#6C7587] font-mono">
                              IN · {inOn ? 'ON' : 'OFF'} · {inp.kind === 'hardware' ? 'HW' : 'Virtual'}
                            </div>
                          </div>
                        </div>
                      </td>
                      {outputs.map((out) => {
                        const active = isPairActive(inp.id, out.id);
                        const chOverride = getRouteChannel(inp.id, out.id);
                        return (
                          <td key={out.id} className="px-3 py-3 text-center">
                            <div className="inline-flex flex-col items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (routingMode === 'solo') {
                                    onSetSoloDevice('input', inp.id);
                                    onSetSoloDevice('output', out.id);
                                  } else if (routingMode === 'individual') {
                                    onToggleRoute(inp.id, out.id);
                                  }
                                }}
                                disabled={routingMode === 'merged'}
                                aria-label={`Route ${inp.name} to ${out.name}`}
                                className={`w-10 h-10 rounded-md border flex items-center justify-center transition-colors ${
                                  active
                                    ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F1115]'
                                    : 'bg-[#0F1115] border-[#272C38] text-[#6C7587] hover:border-[#353C4D]'
                                } ${routingMode === 'merged' ? 'cursor-default opacity-85' : 'cursor-pointer'}`}
                              >
                                {active && <Check className="w-4 h-4 stroke-[2.5]" />}
                              </button>
                              {routingMode === 'individual' && active && (
                                <select
                                  aria-label={`Channel override for ${inp.name} to ${out.name}`}
                                  value={chOverride ?? ''}
                                  onChange={(e) =>
                                    onUpdateRouteChannel(
                                      inp.id,
                                      out.id,
                                      e.target.value ? Number(e.target.value) : null
                                    )
                                  }
                                  className="h-6 px-1 text-[10px] font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#9AA3B2] cursor-pointer"
                                >
                                  <option value="">Keep</option>
                                  {Array.from({ length: 16 }, (_, i) => (
                                    <option key={i + 1} value={i + 1}>
                                      Ch {i + 1}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Device Parameter Inspector */}
        <section className="xl:col-span-5 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#272C38] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#E8ECF2]">Device Parameters</h2>
              <p className="text-xs text-[#8C96A8] mt-0.5 truncate">
                {activeDevice
                  ? `${activeDevice.name} · ${activeDevice.direction.toUpperCase()}`
                  : 'Select a device to adjust MIDI settings'}
              </p>
            </div>
            {activeDevice && (
              <button
                type="button"
                onClick={() => onResetDeviceParams(activeDevice.id)}
                className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] rounded-md cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          {!activeDevice ? (
            <div className="px-6 py-12 text-center text-sm text-[#8C96A8]">
              No devices available yet.
            </div>
          ) : (
            <div className="p-5 space-y-5">
              {/* Device picker with IN / OUT filter */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-[#8C96A8]">Inspecting Port</label>
                  <div className="inline-flex rounded border border-[#272C38] overflow-hidden text-[10px]">
                    {(['all', 'input', 'output'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => {
                          setPortFilter(dir);
                          const first = (dir === 'all' ? allDevices : allDevices.filter((d) => d.direction === dir))[0];
                          if (first) onSelectDevice(first.id);
                        }}
                        className={`px-2 py-0.5 font-mono uppercase cursor-pointer ${
                          portFilter === dir
                            ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                            : 'bg-[#0F1115] text-[#8C96A8] hover:text-[#E8ECF2]'
                        }`}
                      >
                        {dir === 'all' ? 'All' : dir === 'input' ? 'IN' : 'OUT'}
                      </button>
                    ))}
                  </div>
                </div>
                <select
                  value={activeDevice.id}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
                >
                  {filteredDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.direction.toUpperCase()} — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* MIDI IN Sound Mode & Plugin quick-load */}
              {activeDevice.direction === 'input' && (
                <div className="space-y-2.5 pb-3 border-b border-[#272C38]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#8C96A8]">Sound Mode</span>
                    <div className="inline-flex rounded border border-[#272C38] overflow-hidden">
                      {SOUND_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onSwitchSoundMode
                              ? onSwitchSoundMode(activeDevice, opt.id)
                              : onUpdateDeviceParams(activeDevice.id, { soundMode: opt.id })
                          }
                          className={`px-2 py-1 text-[10px] font-medium cursor-pointer ${
                            activeParams.soundMode === opt.id
                              ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                              : 'bg-[#0F1115] text-[#8C96A8] hover:text-[#E8ECF2]'
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  {plugins.length > 0 && onLoadPluginToDevice && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#8C96A8]">Loaded Plugin</span>
                      <select
                        value={activeParams.activePluginId ?? ''}
                        onChange={(e) => {
                          const found = plugins.find((p) => p.id === e.target.value);
                          if (found) {
                            onLoadPluginToDevice(activeDevice, found, null);
                          } else {
                            onUpdateDeviceParams(activeDevice.id, { activePluginId: null });
                          }
                        }}
                        className="h-8 px-2 text-xs bg-[#0F1115] border border-[#38BDF8]/40 rounded text-[#E8ECF2] cursor-pointer max-w-[200px]"
                      >
                        <option value="">None</option>
                        {plugins.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.format})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-[#8C96A8]">
                      Zone Low ({midiNoteToName(activeParams.zoneLowNote)})
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={activeParams.zoneLowNote}
                        onChange={(e) =>
                          onUpdateDeviceParams(activeDevice.id, {
                            zoneLowNote: Math.max(0, Math.min(activeParams.zoneHighNote, Number(e.target.value) || 0)),
                          })
                        }
                        className="mt-1 w-full h-8 px-2 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
                      />
                    </label>
                    <label className="text-[11px] text-[#8C96A8]">
                      Zone High ({midiNoteToName(activeParams.zoneHighNote)})
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={activeParams.zoneHighNote}
                        onChange={(e) =>
                          onUpdateDeviceParams(activeDevice.id, {
                            zoneHighNote: Math.min(127, Math.max(activeParams.zoneLowNote, Number(e.target.value) || 127)),
                          })
                        }
                        className="mt-1 w-full h-8 px-2 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Channel controls */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#8C96A8] mb-1.5">Channel In Filter</label>
                  <select
                    value={activeParams.channelIn}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { channelIn: Number(e.target.value) })
                    }
                    className="w-full h-9 px-3 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
                  >
                    <option value={0}>Omni (All 1–16)</option>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Channel {i + 1}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#8C96A8] mb-1.5">Channel Out Remap</label>
                  <select
                    value={activeParams.channelOut}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { channelOut: Number(e.target.value) })
                    }
                    className="w-full h-9 px-3 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
                  >
                    <option value={0}>Keep Original</option>
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Force Ch {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Output Volume, Transpose, velocity, latency */}
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[#8C96A8] inline-flex items-center gap-1.5">
                      Output Volume
                      <span className="text-[10px] font-mono text-[#6C7587]">CC #7</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono tabular-nums ${
                          activeParams.outputMuted ? 'text-[#EF4444]' : 'text-[#E8ECF2]'
                        }`}
                      >
                        {activeParams.outputMuted
                          ? 'MUTE'
                          : `${Math.round((activeParams.outputVolume ?? 1) * 100)}%`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDeviceParams(activeDevice.id, {
                            outputMuted: !(activeParams.outputMuted ?? false),
                          })
                        }
                        title={
                          activeParams.outputMuted
                            ? 'Unmute port output'
                            : 'Mute port output (CC #7 = 0)'
                        }
                        aria-label={
                          activeParams.outputMuted
                            ? `Unmute ${activeDevice.name} output`
                            : `Mute ${activeDevice.name} output`
                        }
                        className={`h-6 w-6 inline-flex items-center justify-center rounded border transition-colors cursor-pointer ${
                          activeParams.outputMuted
                            ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                            : 'bg-[#0F1115] border-[#272C38] text-[#8C96A8] hover:text-[#E8ECF2]'
                        }`}
                      >
                        {activeParams.outputMuted ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round((activeParams.outputVolume ?? 1) * 100)}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, {
                        outputVolume: Number(e.target.value) / 100,
                        outputMuted: false,
                      })
                    }
                    aria-label={`${activeDevice.name} output volume`}
                    className="w-full hw-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[#8C96A8]">Transpose</span>
                    <span className="font-mono text-[#E8ECF2] tabular-nums">
                      {activeParams.transpose > 0 ? `+${activeParams.transpose}` : activeParams.transpose} st
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-24}
                    max={24}
                    step={1}
                    value={activeParams.transpose}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { transpose: Number(e.target.value) })
                    }
                    className="w-full hw-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[#8C96A8]">Velocity Scale</span>
                    <span className="font-mono text-[#E8ECF2] tabular-nums">
                      {Math.round(activeParams.velocityScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={2}
                    step={0.05}
                    value={activeParams.velocityScale}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, {
                        velocityScale: Number(e.target.value),
                      })
                    }
                    className="w-full hw-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[#8C96A8]">Latency Offset</span>
                    <span className="font-mono text-[#E8ECF2] tabular-nums">
                      {activeParams.latencyOffsetMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={activeParams.latencyOffsetMs}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, {
                        latencyOffsetMs: Number(e.target.value),
                      })
                    }
                    className="w-full hw-slider"
                  />
                </div>
              </div>

              {/* Clock & Transport toggles */}
              <div className="pt-2 border-t border-[#272C38] flex flex-wrap gap-x-5 gap-y-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeParams.enabled}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { enabled: e.target.checked })
                    }
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Port Enabled
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeParams.loopbackGuard}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { loopbackGuard: e.target.checked })
                    }
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Loopback Guard
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeParams.clockIsolate}
                    onChange={(e) =>
                      onUpdateDeviceParams(activeDevice.id, { clockIsolate: e.target.checked })
                    }
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Isolate Clock
                </label>
                {activeDevice.direction === 'output' && (
                  <>
                    <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeParams.sendClock}
                        onChange={(e) =>
                          onUpdateDeviceParams(activeDevice.id, { sendClock: e.target.checked })
                        }
                        className="accent-[#F59E0B] cursor-pointer"
                      />
                      Send Clock
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeParams.sendTransport}
                        onChange={(e) =>
                          onUpdateDeviceParams(activeDevice.id, { sendTransport: e.target.checked })
                        }
                        className="accent-[#F59E0B] cursor-pointer"
                      />
                      Send Transport
                    </label>
                  </>
                )}
              </div>

              {/* Message Filters */}
              <div className="pt-2 border-t border-[#272C38]">
                <div className="text-xs font-medium text-[#8C96A8] mb-2.5">Message Pass Filters</div>
                <div className="grid grid-cols-2 gap-2">
                  {FILTER_LABELS.map((f) => {
                    const checked = activeParams.filters[f.key];
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() =>
                          onUpdateDeviceParams(activeDevice.id, {
                            filters: {
                              ...activeParams.filters,
                              [f.key]: !checked,
                            },
                          })
                        }
                        className={`h-8 px-3 flex items-center justify-between text-xs rounded border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#1B1F29] border-[#353C4D] text-[#E8ECF2]'
                            : 'bg-[#0F1115] border-[#272C38] text-[#6C7587]'
                        }`}
                      >
                        <span className="truncate">{f.label}</span>
                        <span className="font-mono text-[10px]">
                          {checked ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
