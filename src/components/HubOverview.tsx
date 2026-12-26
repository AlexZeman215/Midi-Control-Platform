import React from 'react';
import {
  Cable,
  SlidersHorizontal,
  Clock3,
  Plus,
  Trash2,
  Play,
  ArrowRight,
  Check,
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
  VIRTUAL_DEVICE_TEMPLATES,
  getDivisionShortLabel,
  midiNoteToName,
} from '../data/presets';
import { SpiderwebHub } from './SpiderwebHub';

interface HubOverviewProps {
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
  autoConnectSingular: boolean;
  clock: ClockConfig;
  status: HubStatusSnapshot;
  triggerLanes: TriggerLane[];
  midiError: string | null;
  midiSupported: boolean;
  onScanDevices: () => void;
  onToggleAutoConnect: () => void;
  onChangeRoutingMode: (mode: RoutingMode) => void;
  onAddVirtualDevice: (templateKey: string) => void;
  onRemoveVirtualDevice: (deviceId: string) => void;
  onUpdateDeviceParams: (deviceId: string, patch: Partial<DeviceParameters>) => void;
  onSwitchSoundMode: (inputDevice: MidiPortDevice, mode: SoundEngineMode) => void;
  onToggleRoute: (inputId: string, outputId: string) => void;
  onSetSoloDevice: (direction: 'input' | 'output', id: string | null) => void;
  onAssignLinkGroup: (inputId: string, groupId: LinkGroupId) => void;
  onLinkPair: (inputAId: string, inputBId: string, mode: LinkMode) => void;
  onUpdateLinkGroup: (groupId: LinkGroup['id'], patch: Partial<LinkGroup>) => void;
  onUnlinkGroup: (groupId: LinkGroup['id']) => void;
  onDismissSuggestion: (id: string) => void;
  onUpdateClock: (patch: Partial<ClockConfig>) => void;
  onPlayKeybedNote: (inputDevice: MidiPortDevice, note: number, isNoteOn: boolean, velocity: number) => void;
  onFireLane: (lane: TriggerLane) => void;
  onNavigate: (tab: NavTab) => void;
  onConfigureDevice: (deviceId: string) => void;
  plugins?: MidiPluginEntry[];
  seqPlaying?: boolean;
  onStopSeq?: () => void;
  onLoadPluginToDevice?: (
    inputDevice: MidiPortDevice,
    plugin: MidiPluginEntry,
    targetOutputId: string | null
  ) => void;
}

export const HubOverview: React.FC<HubOverviewProps> = ({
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
  autoConnectSingular,
  clock,
  status,
  triggerLanes,
  midiError,
  midiSupported,
  onScanDevices,
  onToggleAutoConnect,
  onChangeRoutingMode,
  onAddVirtualDevice,
  onRemoveVirtualDevice,
  onUpdateDeviceParams,
  onSwitchSoundMode,
  onToggleRoute,
  onSetSoloDevice,
  onAssignLinkGroup,
  onLinkPair,
  onUpdateLinkGroup,
  onUnlinkGroup,
  onDismissSuggestion,
  onUpdateClock,
  onPlayKeybedNote,
  onFireLane,
  onNavigate,
  onConfigureDevice,
  plugins = [],
  seqPlaying = false,
  onStopSeq,
  onLoadPluginToDevice,
}) => {
  const connectedInputs = inputs.filter((d) => d.state === 'connected');
  const connectedOutputs = outputs.filter((d) => d.state === 'connected');
  const totalUniqueCount = connectedInputs.length + connectedOutputs.length;
  const activeRouteCount =
    routingMode === 'solo'
      ? connectedInputs.length > 0 && connectedOutputs.length > 0
        ? 1
        : 0
      : routingMode === 'merged'
        ? connectedInputs.length * connectedOutputs.length
        : routes.filter((r) => r.enabled).length;

  const isSingularActive =
    autoConnectSingular &&
    (connectedInputs.length === 1 || connectedOutputs.length === 1);

  return (
    <div className="space-y-6">
      {/* Dominant centerpiece: One interactive spiderweb per MIDI IN device */}
      <SpiderwebHub
        inputs={connectedInputs}
        outputs={connectedOutputs}
        usbDevices={usbDevices}
        deviceParams={deviceParams}
        telemetryMap={telemetryMap}
        routes={routes}
        linkGroups={linkGroups}
        inferenceSuggestions={inferenceSuggestions}
        routingMode={routingMode}
        soloInputId={soloInputId}
        soloOutputId={soloOutputId}
        clock={clock}
        status={status}
        triggerLanes={triggerLanes}
        seqPlaying={seqPlaying}
        onStopSeq={onStopSeq}
        onChangeRoutingMode={onChangeRoutingMode}
        onUpdateDeviceParams={onUpdateDeviceParams}
        onSwitchSoundMode={onSwitchSoundMode}
        onToggleRoute={onToggleRoute}
        onSetSoloDevice={onSetSoloDevice}
        onAssignLinkGroup={onAssignLinkGroup}
        onLinkPair={onLinkPair}
        onUpdateLinkGroup={onUpdateLinkGroup}
        onUnlinkGroup={onUnlinkGroup}
        onDismissSuggestion={onDismissSuggestion}
        onPlayKeybedNote={onPlayKeybedNote}
        onUpdateClock={onUpdateClock}
        onAddVirtualDevice={onAddVirtualDevice}
        onScanDevices={onScanDevices}
        onConfigureDevice={onConfigureDevice}
        onNavigate={onNavigate}
        onFireLane={onFireLane}
        plugins={plugins}
        onLoadPluginToDevice={onLoadPluginToDevice}
      />

      {/* Flat 4-column studio readout strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#272C38] rounded-lg bg-[#151820] divide-y lg:divide-y-0 lg:divide-x divide-[#272C38] overflow-hidden">
        <div className="p-5">
          <div className="text-xs font-medium text-[#8C96A8]">Connected MIDI</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#E8ECF2] tabular-nums">
              {totalUniqueCount}
            </span>
            <span className="text-xs text-[#6C7587] font-mono tabular-nums">
              {connectedInputs.length} in · {connectedOutputs.length} out
            </span>
          </div>
          <div className="mt-1 text-xs text-[#8C96A8]">
            {isSingularActive
              ? 'Singular auto-connect active'
              : totalUniqueCount === 0
                ? 'Waiting for devices'
                : `${routingMode.charAt(0).toUpperCase() + routingMode.slice(1)} mode`}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8C96A8]">Active Routes</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#E8ECF2] tabular-nums">
              {activeRouteCount}
            </span>
            <span className="text-xs text-[#6C7587]">
              {routingMode === 'merged'
                ? 'all-to-all bus'
                : routingMode === 'solo'
                  ? 'direct 1-to-1'
                  : 'matrix patches'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('routing')}
            className="mt-1 inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24] cursor-pointer"
          >
            Edit routing
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8C96A8]">USB Hub Devices</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#E8ECF2] tabular-nums">
              {usbDevices.length}
            </span>
            <span className="text-xs text-[#6C7587]">
              {usbDevices.filter((u) => !u.isSimulated).length} hardware
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('usb')}
            className="mt-1 inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24] cursor-pointer"
          >
            Open USB hub
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-[#8C96A8]">Master Clock</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold text-[#E8ECF2] tabular-nums">
              {status.effectiveBpm.toFixed(1)}
            </span>
            <span className="text-xs text-[#6C7587] font-mono">
              BPM · {clock.timeSignatureNum}/{clock.timeSignatureDen}
            </span>
          </div>
          <div className="mt-1 text-xs text-[#8C96A8]">
            Swing {clock.swingPercent}% · {clock.source === 'auto' ? 'Auto-detect' : clock.source === 'internal' ? 'Internal' : 'External'}
          </div>
        </div>
      </section>

      {/* Main 2-column workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Connected MIDI ports & auto-detect */}
        <section className="xl:col-span-7 bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#E8ECF2]">Devices and App Bridges</h2>
              <p className="text-xs text-[#8C96A8] mt-0.5">
                Auto-detects hardware ports and connects single-device apps automatically.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#9AA3B2] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoConnectSingular}
                onChange={onToggleAutoConnect}
                className="accent-[#F59E0B] w-3.5 h-3.5 rounded cursor-pointer"
              />
              Auto-pair singular device
            </label>
          </div>

          {midiError && (
            <div className="px-5 py-3 border-b border-[#272C38] bg-[#EF4444]/10 text-xs text-[#FCA5A5]">
              {midiError}
            </div>
          )}

          {!midiSupported && !midiError && (
            <div className="px-5 py-3 border-b border-[#272C38] bg-[#F59E0B]/10 text-xs text-[#FCD34D]">
              Direct Web MIDI is unavailable in this browser. Add virtual studio devices below to test routing, clock division, and triggers.
            </div>
          )}

          {/* Device list */}
          {totalUniqueCount === 0 ? (
            <div className="px-6 py-10 text-center">
              <div className="w-10 h-10 mx-auto rounded-md bg-[#1B1F29] border border-[#272C38] flex items-center justify-center text-[#8C96A8]">
                <Cable className="w-5 h-5" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-[#E8ECF2]">
                No MIDI devices detected yet
              </h3>
              <p className="mt-1 text-xs text-[#8C96A8] max-w-md mx-auto">
                Plug in a USB MIDI controller, synth, or launch a virtual MIDI app and click Scan Devices. You can also add practice devices to configure routing and clock divisions right away.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onScanDevices}
                  className="px-4 py-2 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer"
                >
                  Scan Hardware Ports
                </button>
                <button
                  type="button"
                  onClick={() => onAddVirtualDevice('usb-keys')}
                  className="px-3.5 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
                >
                  Add KeyControl 49
                </button>
                <button
                  type="button"
                  onClick={() => onAddVirtualDevice('drum-machine')}
                  className="px-3.5 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
                >
                  Add BeatBox 8
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#272C38]">
              {[...connectedInputs, ...connectedOutputs].map((device) => {
                const params = deviceParams[device.id] ?? DEFAULT_DEVICE_PARAMS;
                const isSoloTarget =
                  device.direction === 'input'
                    ? soloInputId === device.id
                    : soloOutputId === device.id;
                return (
                  <div
                    key={device.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#1B1F29]/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            params.enabled ? 'bg-[#22C55E]' : 'bg-[#6C7587]'
                          }`}
                        />
                        <span className="text-sm font-semibold text-[#E8ECF2] truncate">
                          {device.name}
                        </span>
                      </div>
                      <div className="mt-1 pl-4.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8C96A8]">
                        <span className="font-mono text-[#E8ECF2]/80">
                          {device.direction === 'input' ? 'IN' : 'OUT'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{device.kind === 'hardware' ? 'Hardware' : 'Virtual'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{device.appBridge || device.manufacturer}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {device.direction === 'input'
                            ? params.channelIn === 0
                              ? 'Omni'
                              : `Ch ${params.channelIn}`
                            : params.channelOut === 0
                              ? 'Keep Ch'
                              : `Ch ${params.channelOut}`}
                        </span>
                        {device.direction === 'output' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={params.sendClock ? 'text-[#F59E0B]' : 'text-[#6C7587]'}>
                              {params.sendClock ? 'Clock On' : 'Clock Off'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSetSoloDevice(device.direction, isSoloTarget ? null : device.id)
                        }
                        className={`h-8 px-2.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                          isSoloTarget
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#F59E0B]'
                            : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2]'
                        }`}
                      >
                        {isSoloTarget ? 'Soloed' : 'Solo'}
                      </button>

                      {device.direction === 'output' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDeviceParams(device.id, { sendClock: !params.sendClock })
                          }
                          title="Toggle MIDI clock output"
                          className={`h-8 px-2.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                            params.sendClock
                              ? 'bg-[#1B1F29] border-[#353C4D] text-[#E8ECF2]'
                              : 'bg-[#0F1115] border-[#272C38] text-[#6C7587]'
                          }`}
                        >
                          <Clock3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDeviceParams(device.id, { enabled: !params.enabled })
                        }
                        title={params.enabled ? 'Disable device' : 'Enable device'}
                        className={`h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
                          params.enabled
                            ? 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#22C55E]'
                            : 'bg-[#1B1F29] border-[#272C38] text-[#6C7587]'
                        }`}
                      >
                        {params.enabled && <Check className="w-3 h-3" />}
                        {params.enabled ? 'On' : 'Off'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onConfigureDevice(device.id)}
                        title="Open device parameters"
                        aria-label={`Configure ${device.name}`}
                        className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>

                      {device.kind === 'virtual' && (
                        <button
                          type="button"
                          onClick={() => onRemoveVirtualDevice(device.id)}
                          title="Disconnect virtual device"
                          aria-label={`Remove ${device.name}`}
                          className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add virtual device footer */}
          <div className="px-5 py-3.5 border-t border-[#272C38] bg-[#12151C] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#8C96A8]">Add virtual device</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {VIRTUAL_DEVICE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => onAddVirtualDevice(tpl.key)}
                  className="h-7 px-2.5 inline-flex items-center gap-1 text-xs text-[#9AA3B2] hover:text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Clock settings, live division pulses & test pads */}
        <div className="xl:col-span-5 space-y-6">
          {/* Clock & Groove */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#272C38] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#E8ECF2]">Clock Management</h2>
              <span className="text-xs text-[#8C96A8] font-mono tabular-nums">24 PPQN</span>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#8C96A8] mb-1.5">Time Signature</label>
                  <select
                    value={`${clock.timeSignatureNum}/${clock.timeSignatureDen}`}
                    onChange={(e) => {
                      const [n, d] = e.target.value.split('/').map(Number);
                      onUpdateClock({
                        timeSignatureNum: n,
                        timeSignatureDen: d === 8 ? 8 : 4,
                      });
                    }}
                    className="w-full h-9 px-3 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="4/4">4/4 Common</option>
                    <option value="3/4">3/4 Waltz</option>
                    <option value="6/8">6/8 Compound</option>
                    <option value="5/4">5/4 Odd Meter</option>
                    <option value="7/8">7/8 Asymmetric</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#8C96A8] mb-1.5">External Clock Port</label>
                  <select
                    value={clock.externalInputId ?? ''}
                    onChange={(e) =>
                      onUpdateClock({ externalInputId: e.target.value || null })
                    }
                    className="w-full h-9 px-3 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="">Any input (Auto)</option>
                    {connectedInputs.map((inp) => (
                      <option key={inp.id} value={inp.id}>
                        {inp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#8C96A8]">Swing</span>
                  <span className="font-mono text-[#E8ECF2] tabular-nums">{clock.swingPercent}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={75}
                  step={1}
                  value={clock.swingPercent}
                  onChange={(e) => onUpdateClock({ swingPercent: Number(e.target.value) })}
                  className="w-full hw-slider"
                />
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#9AA3B2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clock.sendStartStop}
                    onChange={(e) => onUpdateClock({ sendStartStop: e.target.checked })}
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Send Start/Stop
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#9AA3B2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clock.autoResumeInternal}
                    onChange={(e) => onUpdateClock({ autoResumeInternal: e.target.checked })}
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Fallback to internal
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#9AA3B2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clock.triggerAudioPreview}
                    onChange={(e) => onUpdateClock({ triggerAudioPreview: e.target.checked })}
                    className="accent-[#F59E0B] cursor-pointer"
                  />
                  Trigger audio
                </label>
              </div>
            </div>
          </section>

          {/* Active Trigger Divisions Quick Strip */}
          <section className="bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#272C38] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#E8ECF2]">Trigger Dividers</h2>
              <button
                type="button"
                onClick={() => onNavigate('triggers')}
                className="inline-flex items-center gap-1 text-xs text-[#F59E0B] hover:text-[#FBBF24] cursor-pointer"
              >
                Open sequencer
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            <div className="divide-y divide-[#272C38]">
              {triggerLanes.slice(0, 4).map((lane) => {
                const lastPulse = status.lanePulseMs[lane.id] ?? 0;
                const isLit = status.isPlaying && performance.now() - lastPulse < 160;
                return (
                  <div
                    key={lane.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full transition-colors duration-75 ${
                            isLit
                              ? 'bg-[#F59E0B]'
                              : lane.enabled && !lane.muted
                                ? 'bg-[#353C4D]'
                                : 'bg-[#1F2430]'
                          }`}
                        />
                        <span className="text-sm font-medium text-[#E8ECF2] truncate">
                          {lane.name}
                        </span>
                      </div>
                      <div className="mt-0.5 pl-4 text-xs text-[#8C96A8] font-mono tabular-nums">
                        {getDivisionShortLabel(lane)} ·{' '}
                        {lane.actionType === 'note'
                          ? midiNoteToName(lane.noteNumber)
                          : lane.actionType === 'cc'
                            ? `CC ${lane.ccNumber}`
                            : lane.actionType === 'program'
                              ? `PC ${lane.programNumber}`
                              : 'Clock Reset'}{' '}
                        · Ch {lane.channel}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onFireLane(lane)}
                      className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:border-[#F59E0B] hover:text-[#F59E0B] rounded-md transition-colors cursor-pointer shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      Fire
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
