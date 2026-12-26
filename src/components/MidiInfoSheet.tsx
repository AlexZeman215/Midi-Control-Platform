import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  X,
} from 'lucide-react';
import {
  ClockConfig,
  DeviceParameters,
  HubStatusSnapshot,
  LinkGroup,
  MidiLogEvent,
  MidiPluginEntry,
  MidiPortDevice,
  RoutePatch,
  RoutingMode,
  TriggerLane,
  UsbDeviceRecord,
} from '../types/midi';
import { DEFAULT_DEVICE_PARAMS, SOUND_MODE_OPTIONS, midiNoteToName } from '../data/presets';

interface MidiInfoSheetProps {
  isOpen: boolean;
  onClose: () => void;
  inputs: MidiPortDevice[];
  outputs: MidiPortDevice[];
  usbDevices: UsbDeviceRecord[];
  deviceParams: Record<string, DeviceParameters>;
  routes: RoutePatch[];
  linkGroups: LinkGroup[];
  routingMode: RoutingMode;
  clock: ClockConfig;
  status: HubStatusSnapshot;
  triggerLanes: TriggerLane[];
  logs: MidiLogEvent[];
  plugins?: MidiPluginEntry[];
  onPanic: () => void;
}

export const MidiInfoSheet: React.FC<MidiInfoSheetProps> = ({
  isOpen,
  onClose,
  inputs,
  outputs,
  usbDevices,
  deviceParams,
  routes,
  linkGroups,
  routingMode,
  clock,
  status,
  triggerLanes,
  logs,
  plugins = [],
  onPanic,
}) => {
  const [copied, setCopied] = useState(false);

  const sheetPayload = useMemo(() => {
    const portRows = inputs.map((inp) => {
      const p = { ...DEFAULT_DEVICE_PARAMS, ...(deviceParams[inp.id] ?? {}) };
      const modeLabel = SOUND_MODE_OPTIONS.find((m) => m.id === p.soundMode)?.label ?? p.soundMode;
      const linked = linkGroups.find((g) => g.memberInputIds.includes(inp.id));
      const activePlugin = p.activePluginId
        ? plugins.find((plg) => plg.id === p.activePluginId)?.name ?? null
        : null;
      return {
        id: inp.id,
        name: inp.name,
        kind: inp.kind,
        channelIn: p.channelIn === 0 ? 'Omni' : `Ch ${p.channelIn}`,
        channelOut: p.channelOut === 0 ? 'Keep' : `Ch ${p.channelOut}`,
        soundMode: modeLabel,
        activePlugin,
        localControlCc122: p.soundMode === 'nativeInternal' ? 'ON (127)' : 'OFF (0)',
        fmProgram: p.nativeProgramNumber,
        zone: `${midiNoteToName(p.zoneLowNote)}–${midiNoteToName(p.zoneHighNote)}`,
        loopbackGuard: p.loopbackGuard,
        clockIsolate: p.clockIsolate,
        linkGroup: linked ? `${linked.name} (${linked.mode})` : 'Separate',
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      routingMode,
      clock: {
        bpm: status.effectiveBpm,
        source: clock.source,
        lockState: status.clockLockState,
        swingPercent: clock.swingPercent,
        timeSignature: `${clock.timeSignatureNum}/${clock.timeSignatureDen}`,
        ppqn: clock.ppqn,
      },
      inputs: portRows,
      outputs: outputs.map((o) => ({ id: o.id, name: o.name, kind: o.kind, state: o.state })),
      usbDevices: usbDevices.map((u) => ({
        productName: u.productName,
        vendorHex: u.vendorHex,
        productHex: u.productHex,
        serialNumber: u.serialNumber,
        bridge: u.appBridgeLabel,
      })),
      activeRoutes: routes.filter((r) => r.enabled).length,
      linkGroups: linkGroups.map((g) => ({
        name: g.name,
        mode: g.mode,
        splitNote: midiNoteToName(g.splitNote),
        members: g.memberInputIds.length,
        sharedOutputs: g.sharedOutputIds.length,
      })),
      triggerLanes: triggerLanes.map((l) => ({
        name: l.name,
        division: l.divisionKey,
        channel: l.channel,
        enabled: l.enabled && !l.muted,
        action: l.actionType,
      })),
      recentEvents: logs.slice(0, 30),
    };
  }, [inputs, outputs, usbDevices, deviceParams, routes, linkGroups, routingMode, clock, status, triggerLanes, logs, plugins]);

  const plainTextSheet = useMemo(() => {
    const lines: string[] = [
      'SIGNALHUB MIDI INFO SHEET',
      `Generated: ${new Date().toLocaleString()}`,
      `Routing Mode: ${routingMode.toUpperCase()}`,
      `Clock: ${status.effectiveBpm.toFixed(1)} BPM | ${clock.source.toUpperCase()} | ${clock.timeSignatureNum}/${clock.timeSignatureDen} | Swing ${clock.swingPercent}% | 24 PPQN`,
      '',
      `MIDI INPUTS (${inputs.length})`,
    ];
    if (sheetPayload.inputs.length === 0) {
      lines.push('  (No MIDI input ports connected)');
    } else {
      for (const row of sheetPayload.inputs) {
        lines.push(
          `  - ${row.name} [${row.kind}] | In: ${row.channelIn} → Out: ${row.channelOut} | Mode: ${row.soundMode}${row.activePlugin ? ` | Plugin: ${row.activePlugin}` : ''} | CC122: ${row.localControlCc122} | Zone: ${row.zone} | Link: ${row.linkGroup} | LoopGuard: ${row.loopbackGuard ? 'ON' : 'OFF'} | ClkIso: ${row.clockIsolate ? 'ON' : 'OFF'}`
        );
      }
    }
    lines.push('', `MIDI OUTPUTS (${outputs.length})`);
    outputs.forEach((o) => lines.push(`  - ${o.name} [${o.kind}] (${o.state})`));
    lines.push('', `USB DEVICES (${usbDevices.length})`);
    usbDevices.forEach((u) =>
      lines.push(`  - ${u.productName} | VID:${u.vendorHex} PID:${u.productHex} | SN:${u.serialNumber}`)
    );
    lines.push('', `TRIGGER DIVIDERS (${triggerLanes.length})`);
    triggerLanes.forEach((l) =>
      lines.push(`  - ${l.name} | ${l.divisionKey} | Ch ${l.channel} | ${l.actionType} | ${l.enabled && !l.muted ? 'ACTIVE' : 'MUTED'}`)
    );
    lines.push('', 'RECENT TRANSCRIBED EVENTS');
    logs.slice(0, 20).forEach((ev) =>
      lines.push(`  [${ev.timestamp}] ${ev.direction.toUpperCase()} ${ev.portName} | ${ev.summary} | ${ev.hex}`)
    );
    return lines.join('\n');
  }, [sheetPayload, routingMode, status, clock, inputs.length, outputs, usbDevices, triggerLanes, logs]);

  if (!isOpen) return null;

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainTextSheet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MIDI Info Sheet"
        className="w-full max-w-xl h-full bg-[#12151C] border-l border-[#2F3646] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#272C38] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E8ECF2]">MIDI Info Sheet</h2>
            <p className="text-[11px] text-[#8C96A8]">
              Live transcribed ports, modes, channels, guards &amp; event hex log
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPanic}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/20 border border-[#EF4444]/40 rounded transition-colors cursor-pointer"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              Panic
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MIDI Info Sheet"
              className="p-1.5 text-[#8C96A8] hover:text-[#E8ECF2] rounded transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Strip */}
        <div className="px-5 py-2.5 border-b border-[#272C38] bg-[#151820] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5 text-[#8C96A8]" />}
            {copied ? 'Copied' : 'Copy Text'}
          </button>
          <button
            type="button"
            onClick={() => triggerDownload('signalhub-midi-sheet.txt', plainTextSheet, 'text/plain;charset=utf-8')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#F59E0B]" />
            Export .txt
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                'signalhub-midi-sheet.json',
                JSON.stringify(sheetPayload, null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded transition-colors cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#38BDF8]" />
            Export .json
          </button>
          <span className="ml-auto text-[11px] font-mono tabular-nums text-[#8C96A8]">
            <Download className="w-3 h-3 inline mr-1 opacity-70" />
            {inputs.length} IN · {outputs.length} OUT
          </span>
        </div>

        {/* Scrollable Sheet Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Clock Summary */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8C96A8]">
              Clock &amp; Transport
            </h3>
            <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
              <div className="bg-[#151820] border border-[#272C38] rounded p-2.5">
                <div className="text-[10px] text-[#6B7487]">TEMPO</div>
                <div className="text-[#E8ECF2] mt-0.5">{status.effectiveBpm.toFixed(1)} BPM</div>
              </div>
              <div className="bg-[#151820] border border-[#272C38] rounded p-2.5">
                <div className="text-[10px] text-[#6B7487]">SOURCE / SIG</div>
                <div className="text-[#E8ECF2] mt-0.5 uppercase">
                  {clock.source} · {clock.timeSignatureNum}/{clock.timeSignatureDen}
                </div>
              </div>
              <div className="bg-[#151820] border border-[#272C38] rounded p-2.5">
                <div className="text-[10px] text-[#6B7487]">SWING / MODE</div>
                <div className="text-[#E8ECF2] mt-0.5 capitalize">
                  {clock.swingPercent}% · {routingMode}
                </div>
              </div>
            </div>
          </section>

          {/* MIDI Inputs Transcribed Table */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8C96A8]">
              MIDI Inputs, Sound Modes &amp; Guards ({inputs.length})
            </h3>
            {sheetPayload.inputs.length === 0 ? (
              <p className="text-[#6B7487] bg-[#151820] border border-[#272C38] rounded p-3">
                No MIDI inputs connected yet. Plug in a USB/MIDI controller or add one in Hub.
              </p>
            ) : (
              <div className="space-y-2">
                {sheetPayload.inputs.map((row) => (
                  <div
                    key={row.id}
                    className="bg-[#151820] border border-[#272C38] rounded p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#E8ECF2]">{row.name}</span>
                      <div className="flex items-center gap-2">
                        {row.activePlugin && (
                          <span className="text-[10px] font-mono text-[#38BDF8]">{row.activePlugin}</span>
                        )}
                        <span className="text-[10px] font-mono text-[#F59E0B]">{row.soundMode}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-[#9AA5B8]">
                      <span>Ch: {row.channelIn} → {row.channelOut}</span>
                      <span>CC#122: {row.localControlCc122}</span>
                      <span>Zone: {row.zone}</span>
                      <span>Link: {row.linkGroup}</span>
                      <span>Guard: {row.loopbackGuard ? 'ON' : 'OFF'}</span>
                      <span>ClkIso: {row.clockIsolate ? 'ON' : 'OFF'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* USB Devices */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8C96A8]">
              USB Descriptors ({usbDevices.length})
            </h3>
            {usbDevices.length === 0 ? (
              <p className="text-[#6B7487] bg-[#151820] border border-[#272C38] rounded p-3">
                No authorized USB devices.
              </p>
            ) : (
              <div className="bg-[#151820] border border-[#272C38] rounded divide-y divide-[#232836]">
                {usbDevices.map((u) => (
                  <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="text-[#E8ECF2] font-sans truncate">{u.productName}</span>
                    <span className="text-[#8C96A8] shrink-0">
                      {u.vendorHex}:{u.productHex}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Live Transcribed Log */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8C96A8]">
              Recent Transcribed MIDI Events ({Math.min(logs.length, 25)})
            </h3>
            {logs.length === 0 ? (
              <p className="text-[#6B7487] bg-[#151820] border border-[#272C38] rounded p-3">
                No MIDI traffic captured yet.
              </p>
            ) : (
              <div className="bg-[#0B0D11] border border-[#272C38] rounded divide-y divide-[#1A1F29] max-h-64 overflow-y-auto font-mono text-[11px]">
                {logs.slice(0, 25).map((ev) => (
                  <div key={ev.id} className="px-3 py-1.5 flex items-center gap-2">
                    <span className={ev.direction === 'in' ? 'text-[#22C55E]' : 'text-[#38BDF8]'}>
                      {ev.direction === 'in' ? 'IN ' : 'OUT'}
                    </span>
                    <span className="text-[#6B7487] shrink-0">{ev.timestamp}</span>
                    <span className="text-[#E8ECF2] truncate flex-1">{ev.summary}</span>
                    <span className="text-[#F59E0B] shrink-0">{ev.hex}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
