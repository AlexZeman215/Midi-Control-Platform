import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, Trash2, Send, Volume2, ShieldCheck } from 'lucide-react';
import { MidiLogEvent, MidiPortDevice } from '../types/midi';
import { midiNoteToName } from '../data/presets';
import { liveSynth, SynthDiagnostics } from '../audio/liveSynth';
import { midiEngine, MidiDiagnosticSnapshot } from '../audio/midiEngine';

interface MonitorPanelProps {
  logs: MidiLogEvent[];
  outputs: MidiPortDevice[];
  paused: boolean;
  synthAudioEnabled?: boolean;
  onEnableSynthAudio?: () => void;
  onTogglePause: () => void;
  onClearLogs: () => void;
  onManualSend: (payload: {
    targetOutputId: string;
    type: 'note' | 'cc' | 'program';
    channel: number;
    data1: number;
    data2: number;
  }) => void;
}

export const MonitorPanel: React.FC<MonitorPanelProps> = ({
  logs,
  outputs,
  paused,
  synthAudioEnabled = true,
  onEnableSynthAudio,
  onTogglePause,
  onClearLogs,
  onManualSend,
}) => {
  const [directionFilter, setDirectionFilter] = useState<'all' | 'in' | 'out'>('all');
  const [hideClockTicks, setHideClockTicks] = useState(true);
  const [search, setSearch] = useState('');
  const [synthDiag, setSynthDiag] = useState<SynthDiagnostics>(() => liveSynth.getDiagnostics());
  const [midiDiag, setMidiDiag] = useState<MidiDiagnosticSnapshot>(() => midiEngine.getDiagnostics());

  useEffect(() => {
    const id = window.setInterval(() => {
      setSynthDiag(liveSynth.getDiagnostics());
      setMidiDiag(midiEngine.getDiagnostics());
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  // Quick manual sender state
  const [sendTarget, setSendTarget] = useState('all');
  const [sendType, setSendType] = useState<'note' | 'cc' | 'program'>('note');
  const [sendChannel, setSendChannel] = useState(1);
  const [data1, setData1] = useState(60);
  const [data2, setData2] = useState(100);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((ev) => {
      if (directionFilter !== 'all' && ev.direction !== directionFilter) return false;
      if (hideClockTicks && ev.category === 'clock') return false;
      if (q && !ev.portName.toLowerCase().includes(q) && !ev.summary.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, directionFilter, hideClockTicks, search]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    onManualSend({
      targetOutputId: sendTarget,
      type: sendType,
      channel: sendChannel,
      data1,
      data2,
    });
  };

  return (
    <div className="space-y-6">
      {/* Live Audio & Loopback Diagnostics */}
      <section className="px-5 py-3.5 bg-[#151820] border border-[#272C38] rounded-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                !synthAudioEnabled
                  ? 'bg-[#6C7587]'
                  : synthDiag.state === 'running'
                    ? 'bg-[#22C55E]'
                    : 'bg-[#F59E0B]'
              }`}
            />
            <div className="text-xs">
              <span className="text-[#8C96A8]">In-App Audio: </span>
              <span className="font-semibold text-[#E8ECF2]">
                {!synthAudioEnabled
                  ? 'Muted'
                  : synthDiag.state === 'running'
                    ? `Running${synthDiag.activeVoices > 0 ? ` · ${synthDiag.activeVoices} voice${synthDiag.activeVoices === 1 ? '' : 's'}` : synthDiag.lastVoiceLabel ? ` · ${synthDiag.lastVoiceLabel}` : ''}`
                    : 'Click Test Sound to wake'}
              </span>
              {synthDiag.lastBlockReason && (
                <span className="ml-2 font-mono text-[11px] text-[#F59E0B]">
                  ({synthDiag.lastBlockReason})
                </span>
              )}
            </div>
            <div
              className="w-20 h-2 rounded bg-[#0F1115] border border-[#272C38] overflow-hidden"
              title="Live synth output level"
            >
              <div
                className="h-full bg-[#22C55E] transition-[width] duration-75"
                style={{ width: `${Math.round(synthDiag.level * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="text-[#8C96A8]">Duplicate Mirrors Blocked: </span>
            <span className="font-mono font-semibold text-[#E8ECF2] tabular-nums">
              {midiDiag.dedupedMirrorCount}
            </span>
            {midiDiag.lastMirrorPort && (
              <span className="text-[#6C7587] truncate max-w-[200px]">
                ({midiDiag.lastMirrorPort})
              </span>
            )}
          </div>

          <div className="text-xs">
            <span className="text-[#8C96A8]">Loopbacks Blocked: </span>
            <span className="font-mono font-semibold text-[#E8ECF2] tabular-nums">
              {midiDiag.blockedLoopbackCount}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onEnableSynthAudio?.();
            liveSynth.playTestChord();
          }}
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#22C55E] hover:bg-[#4ADE80] rounded-md transition-colors cursor-pointer shrink-0"
        >
          <Volume2 className="w-3.5 h-3.5" />
          Test Sound
        </button>
      </section>

      {/* Manual MIDI Sender */}
      <form
        onSubmit={handleSend}
        className="px-5 py-4 bg-[#151820] border border-[#272C38] rounded-lg flex flex-wrap items-end gap-3"
      >
        <div>
          <label className="block text-[11px] text-[#8C96A8] mb-1">Output Port</label>
          <select
            value={sendTarget}
            onChange={(e) => setSendTarget(e.target.value)}
            className="h-9 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] min-w-[155px] cursor-pointer"
          >
            <option value="all">All Outputs</option>
            <option value="solo">Solo Target</option>
            {outputs.map((out) => (
              <option key={out.id} value={out.id}>
                {out.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#8C96A8] mb-1">Message</label>
          <select
            value={sendType}
            onChange={(e) => setSendType(e.target.value as 'note' | 'cc' | 'program')}
            className="h-9 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
          >
            <option value="note">Note On/Off</option>
            <option value="cc">CC Value</option>
            <option value="program">Program Change</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#8C96A8] mb-1">Channel</label>
          <select
            value={sendChannel}
            onChange={(e) => setSendChannel(Number(e.target.value))}
            className="h-9 px-2.5 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] cursor-pointer"
          >
            {Array.from({ length: 16 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                Ch {i + 1}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-[#8C96A8] mb-1">
            {sendType === 'note'
              ? `Note (${midiNoteToName(data1)})`
              : sendType === 'cc'
                ? 'CC #'
                : 'Program #'}
          </label>
          <input
            type="number"
            min={0}
            max={127}
            value={data1}
            onChange={(e) => setData1(Math.max(0, Math.min(127, Number(e.target.value) || 0)))}
            className="w-20 h-9 px-2.5 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] tabular-nums"
          />
        </div>

        {sendType !== 'program' && (
          <div>
            <label className="block text-[11px] text-[#8C96A8] mb-1">
              {sendType === 'note' ? 'Velocity' : 'Value'}
            </label>
            <input
              type="number"
              min={0}
              max={127}
              value={data2}
              onChange={(e) => setData2(Math.max(0, Math.min(127, Number(e.target.value) || 0)))}
              className="w-20 h-9 px-2.5 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded-md text-[#E8ECF2] tabular-nums"
            />
          </div>
        )}

        <button
          type="submit"
          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Send MIDI
        </button>
      </form>

      {/* Monitor table */}
      <section className="bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-[#E8ECF2]">MIDI Activity Log</h2>
            <div className="p-0.5 inline-flex items-center rounded bg-[#0F1115] border border-[#272C38]">
              {(['all', 'in', 'out'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirectionFilter(dir)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-[3px] cursor-pointer ${
                    directionFilter === dir
                      ? 'bg-[#222734] text-[#F59E0B]'
                      : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  {dir === 'all' ? 'All' : dir === 'in' ? 'In' : 'Out'}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#9AA3B2] cursor-pointer">
              <input
                type="checkbox"
                checked={hideClockTicks}
                onChange={(e) => setHideClockTicks(e.target.checked)}
                className="accent-[#F59E0B] cursor-pointer"
              />
              Hide 0xF8 ticks
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter port or event"
              className="h-8 w-44 px-2.5 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] placeholder:text-[#6C7587]"
            />
            <button
              type="button"
              onClick={onTogglePause}
              className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded border cursor-pointer ${
                paused
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B]'
                  : 'bg-[#1B1F29] border-[#272C38] text-[#E8ECF2]'
              }`}
            >
              {paused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              aria-label="Clear MIDI log"
              className="h-8 px-2.5 inline-flex items-center gap-1 text-xs text-[#9AA3B2] bg-[#1B1F29] border border-[#272C38] hover:text-[#E8ECF2] rounded cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="max-h-[460px] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-6 py-14 text-center text-sm text-[#8C96A8]">
              No MIDI events captured yet. Press Play on the transport, fire a trigger lane, or send a manual message above.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#12151C] border-b border-[#272C38] text-[#8C96A8]">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Time</th>
                  <th className="px-3 py-2.5 font-medium">Dir</th>
                  <th className="px-3 py-2.5 font-medium">Port</th>
                  <th className="px-3 py-2.5 font-medium">Ch</th>
                  <th className="px-3 py-2.5 font-medium">Event</th>
                  <th className="px-5 py-2.5 font-medium text-right">Hex</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#272C38]/70 font-mono">
                {filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#1B1F29]/40">
                    <td className="px-5 py-2 text-[#8C96A8] tabular-nums whitespace-nowrap">
                      {ev.timestamp}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={
                          ev.direction === 'in' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                        }
                      >
                        {ev.direction.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-sans text-[#E8ECF2] truncate max-w-[180px]">
                      {ev.portName}
                    </td>
                    <td className="px-3 py-2 text-[#9AA3B2] tabular-nums">
                      {ev.channel ?? '—'}
                    </td>
                    <td className="px-3 py-2 font-sans text-[#E8ECF2]">{ev.summary}</td>
                    <td className="px-5 py-2 text-right text-[#8C96A8] tabular-nums whitespace-nowrap">
                      {ev.hex}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
