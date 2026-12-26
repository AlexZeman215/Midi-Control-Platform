import React, { useState } from 'react';
import { RefreshCw, X, AlertTriangle, Radio, ShieldAlert } from 'lucide-react';
import { ALL_MIDI_INPUTS_ID, MidiLogEntry, MidiPortInfo } from '../lib/midi';
import { MidiSettings } from '../types/sequencer';

interface MidiConnectionDrawerProps {
  open: boolean;
  onClose: () => void;
  midiSupported: boolean;
  midiEnabled: boolean;
  midiError: string | null;
  outputs: MidiPortInfo[];
  inputs: MidiPortInfo[];
  midiLog: MidiLogEntry[];
  settings: MidiSettings;
  activityIn: boolean;
  activityOut: boolean;
  onRequestAccess: () => void;
  onRefresh: () => void;
  onClearLog: () => void;
  onUpdateSettings: (patch: Partial<MidiSettings>) => void;
  onSendTestNote: () => void;
  onSendCC: (cc: number, value: number) => void;
  onPanic: () => void;
}

export const MidiConnectionDrawer: React.FC<MidiConnectionDrawerProps> = ({
  open,
  onClose,
  midiSupported,
  midiEnabled,
  midiError,
  outputs,
  inputs,
  midiLog,
  settings,
  activityIn,
  activityOut,
  onRequestAccess,
  onRefresh,
  onClearLog,
  onUpdateSettings,
  onSendTestNote,
  onSendCC,
  onPanic,
}) => {
  const [cc74, setCc74] = useState(82);
  const [cc71, setCc71] = useState(40);
  const [cc1, setCc1] = useState(0);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#282e39] bg-[#13161b] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#232832] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#eceef2]">
              MIDI Connection
            </h2>
            <p className="mt-0.5 text-xs text-[#8b93a1]">
              Arturia MiniBrute 2 via iMIDI Connect / USB-MIDI
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MIDI panel"
            className="rounded-md p-1.5 text-[#8b93a1] transition-colors hover:bg-[#1e232c] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="studio-scroll flex-1 space-y-6 overflow-y-auto p-5">
          {/* Enable / Status */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-[#c7cdd8]">
                <Radio className="h-3.5 w-3.5 text-[#f07623]" />
                <span>
                  {midiEnabled
                    ? `Web MIDI Ready · ${outputs.length} out / ${inputs.length} in`
                    : 'Web MIDI Not Enabled'}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[10px] text-[#7c8494]">
                <span className={activityIn ? 'text-[#73aa5f]' : ''}>IN</span>
                <span className={activityOut ? 'text-[#ff9852]' : ''}>OUT</span>
              </div>
            </div>

            {!midiEnabled && (
              <button
                type="button"
                onClick={onRequestAccess}
                className="w-full rounded-md bg-[#f07623] px-4 py-2.5 text-sm font-semibold text-[#0e1013] transition-colors hover:bg-[#ff8c3a]"
              >
                {midiSupported ? 'Connect Web MIDI Devices' : 'Retry MIDI Detection'}
              </button>
            )}

            {midiEnabled && (
              <button
                type="button"
                onClick={onRefresh}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#2c3340] bg-[#1a1e26] px-3 py-2 text-xs font-medium text-[#d2d6de] transition-colors hover:bg-[#232833]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rescan MIDI Ports
              </button>
            )}

            {midiError && (
              <div className="flex gap-2.5 rounded-md border border-[#6e3f24] bg-[#211712] p-3 text-xs leading-relaxed text-[#f2b890]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#f07623]" />
                <div>
                  <p className="font-medium text-[#ffd0ad]">{midiError}</p>
                  <p className="mt-1 text-[#d4a585]">
                    Make sure you are using Chrome or Edge over HTTPS (or open this app in its own
                    tab if preview frame permissions block hardware MIDI).
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Output & Input Port Selectors */}
          <div className="space-y-4 border-t border-[#20252e] pt-5">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#c5cbd6]">
                MIDI Output (To MiniBrute 2 / iMIDI Connect)
              </label>
              <select
                value={settings.outputId}
                onChange={(e) => onUpdateSettings({ outputId: e.target.value })}
                className="w-full rounded-md border border-[#2d333f] bg-[#1a1e26] px-3 py-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
              >
                <option value="">None (Internal Synth Preview Only)</option>
                {outputs.map((port) => (
                  <option key={port.id} value={port.id}>
                    {port.name}
                    {port.manufacturer ? ` — ${port.manufacturer}` : ''}
                    {port.isLikelyInterface ? ' (Hardware)' : ''}
                  </option>
                ))}
              </select>
              {midiEnabled && outputs.length === 0 && (
                <p className="mt-1.5 text-[11px] text-[#8b93a1]">
                  No MIDI outputs detected yet. Connect your iMIDI Connect interface and MiniBrute 2
                  via USB or 5-pin DIN MIDI In, then click Rescan.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#c5cbd6]">
                MIDI Input (From MiniBrute 2 Keyboard)
              </label>
              <select
                value={settings.inputId}
                onChange={(e) => onUpdateSettings({ inputId: e.target.value })}
                className="w-full rounded-md border border-[#2d333f] bg-[#1a1e26] px-3 py-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
              >
                <option value={ALL_MIDI_INPUTS_ID}>
                  All Connected MIDI Inputs ({inputs.length} port{inputs.length === 1 ? '' : 's'} — Recommended)
                </option>
                <option value="">None (Ignore Incoming MIDI)</option>
                {inputs.map((port) => (
                  <option key={port.id} value={port.id}>
                    {port.name}
                    {port.manufacturer ? ` — ${port.manufacturer}` : ''}
                    {port.connection === 'open' ? ' (Open)' : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-[#8b93a1]">
                Listening across all inputs catches multi-port iMIDI Connect interfaces regardless of which port carries the MiniBrute 2 keyboard.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cbd6]">
                  MIDI Channel
                </label>
                <select
                  value={settings.channel}
                  onChange={(e) => onUpdateSettings({ channel: Number(e.target.value) })}
                  className="w-full rounded-md border border-[#2d333f] bg-[#1a1e26] px-3 py-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  {Array.from({ length: 16 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      Channel {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#c5cbd6]">
                  Slide CC Number
                </label>
                <select
                  value={settings.slideCcNumber}
                  onChange={(e) => onUpdateSettings({ slideCcNumber: Number(e.target.value) })}
                  className="w-full rounded-md border border-[#2d333f] bg-[#1a1e26] px-3 py-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                >
                  <option value={65}>CC 65 (Portamento)</option>
                  <option value={5}>CC 5 (Glide Time)</option>
                  <option value={64}>CC 64 (Sustain)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Sync & Routing Options */}
          <div className="space-y-2.5 border-t border-[#20252e] pt-5">
            <h3 className="text-xs font-semibold text-[#d2d6de]">Clock & Routing</h3>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-[#222731] bg-[#171a21] p-3 transition-colors hover:border-[#303745]">
              <div>
                <span className="block text-xs font-medium text-[#e4e7ed]">
                  Sync to External MIDI Clock (MiniBrute 2 Master)
                </span>
                <span className="mt-0.5 block text-[11px] text-[#838b9a]">
                  Lock Start, Stop, and tempo to incoming 24 PPQN ticks. Disables outbound clock to avoid loops.
                </span>
              </div>
              <input
                type="checkbox"
                checked={settings.clockSource === 'external'}
                onChange={(e) =>
                  onUpdateSettings({ clockSource: e.target.checked ? 'external' : 'internal' })
                }
                className="mt-0.5 h-4 w-4 accent-[#f07623]"
              />
            </label>

            {[
              {
                key: 'sendClock' as const,
                label: 'Send MIDI Clock (24 PPQN)',
                desc: 'Sync MiniBrute 2 LFO, arp, and internal clock (Internal mode only).',
              },
              {
                key: 'sendTransport' as const,
                label: 'Send Start / Stop Messages',
                desc: 'Triggers hardware transport on play and stop (Internal mode only).',
              },
              {
                key: 'recordFromInput' as const,
                label: 'Record from MIDI In (Step & Live)',
                desc: 'Play keys on MiniBrute 2 to enter notes while stopped or live-overdub while playing.',
              },
              {
                key: 'metronomeEnabled' as const,
                label: 'Metronome Click',
                desc: 'Plays an independent beat click even if the preview synth is muted.',
              },
              {
                key: 'thruEnabled' as const,
                label: 'Soft MIDI Thru',
                desc: 'Echo incoming MIDI notes to output. Turn OFF if MiniBrute 2 Local Control is On.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-start justify-between gap-3 rounded-md border border-[#222731] bg-[#171a21] p-3 transition-colors hover:border-[#303745]"
              >
                <div>
                  <span className="block text-xs font-medium text-[#e4e7ed]">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-[#838b9a]">{item.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings[item.key]}
                  onChange={(e) => onUpdateSettings({ [item.key]: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-[#f07623]"
                />
              </label>
            ))}
          </div>

          {/* Live CC Control Macro Send */}
          <div className="space-y-3 border-t border-[#20252e] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#d2d6de]">Live MIDI CC Send</h3>
              <span className="text-[11px] text-[#7c8494]">Ch {settings.channel}</span>
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-[#9aa2b1]">Mod Wheel (CC 1)</span>
                  <span className="font-mono tabular-nums text-[#d2d6de]">{cc1}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={127}
                  value={cc1}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCc1(v);
                    onSendCC(1, v);
                  }}
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-[#9aa2b1]">Filter Cutoff (CC 74)</span>
                  <span className="font-mono tabular-nums text-[#d2d6de]">{cc74}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={127}
                  value={cc74}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCc74(v);
                    onSendCC(74, v);
                  }}
                  className="studio-slider w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-[#9aa2b1]">Resonance (CC 71)</span>
                  <span className="font-mono tabular-nums text-[#d2d6de]">{cc71}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={127}
                  value={cc71}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCc71(v);
                    onSendCC(71, v);
                  }}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>

          {/* Live Raw MIDI Monitor */}
          <div className="space-y-2 border-t border-[#20252e] pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#d2d6de]">Live MIDI Signal Monitor</h3>
              {midiLog.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLog}
                  className="text-[11px] text-[#8b93a1] hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="studio-scroll max-h-36 space-y-1 overflow-y-auto rounded-md border border-[#222731] bg-[#0e1014] p-2.5 font-mono text-[11px] tabular-nums">
              {midiLog.length === 0 ? (
                <p className="text-[#6d7686]">
                  No MIDI messages detected yet. Play a key on your MiniBrute 2 or press Send Test Note below to verify signal flow.
                </p>
              ) : (
                midiLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 border-b border-[#191d25] pb-1 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0 truncate">
                      <span
                        className={`mr-1.5 font-semibold ${
                          entry.direction === 'in' ? 'text-[#7ee081]' : 'text-[#ff9852]'
                        }`}
                      >
                        {entry.direction === 'in' ? 'IN' : 'OUT'}
                      </span>
                      <span className="text-[#d2d6de]">{entry.summary}</span>
                      <span className="ml-1.5 text-[10px] text-[#6d7686]">({entry.portName})</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#6d7686]">{entry.hex}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Setup Guide for MiniBrute 2 + iMIDI Connect */}
          <div className="space-y-2 border-t border-[#20252e] pt-5 text-xs text-[#9aa2b1]">
            <h3 className="font-semibold text-[#d2d6de]">MiniBrute 2 Cabling Checklist</h3>
            <p className="leading-relaxed text-[#b2bac9]">
              Although the MiniBrute 2 sound engine is analog, its keyboard does send and receive standard MIDI notes over both 5-pin DIN and USB.
            </p>
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
              <li>
                <span className="font-medium text-[#e4e7ed]">Two DIN cables are required with iMIDI Connect:</span>{' '}
                iMIDI <span className="font-mono text-[#ff9852]">OUT →</span> MiniBrute <span className="font-mono text-[#ff9852]">IN</span> (to play the synth), and MiniBrute <span className="font-mono text-[#7ee081]">OUT →</span> iMIDI <span className="font-mono text-[#7ee081]">IN</span> (to receive keyboard notes into this app).
              </li>
              <li>
                <span className="font-medium text-[#e4e7ed]">Simpler option:</span> plug a USB-B cable straight from the back of the MiniBrute 2 to your computer—it carries MIDI both ways at once and shows up directly as &ldquo;Arturia MiniBrute 2&rdquo;.
              </li>
              <li>
                In Arturia MIDI Control Center, verify the MiniBrute 2 <span className="font-medium text-[#e4e7ed]">Input/Output MIDI Channel</span> matches above (default Ch 1), and test with <span className="font-medium text-[#e4e7ed]">Send Test Note (C2)</span> below.
              </li>
              <li>
                On an analog MiniBrute 2, pitch bends/filter knobs use analog signal paths (except Mod Wheel CC1 and Velocity/Aftertouch). Set <span className="font-medium text-[#e4e7ed]">Thru Off (Local On)</span> so playing keys triggers the analog voice normally without double notes.
              </li>
            </ol>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center gap-2 border-t border-[#232832] p-4">
          <button
            type="button"
            onClick={onSendTestNote}
            className="flex-1 rounded-md bg-[#232833] px-3 py-2 text-xs font-medium text-[#eceef2] transition-colors hover:bg-[#2f3644]"
          >
            Send Test Note (C2)
          </button>
          <button
            type="button"
            onClick={onPanic}
            className="flex items-center justify-center gap-1.5 rounded-md bg-[#3c201f] px-3.5 py-2 text-xs font-medium text-[#f79e9b] transition-colors hover:bg-[#4e2826]"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Panic
          </button>
        </div>
      </div>
    </div>
  );
};
