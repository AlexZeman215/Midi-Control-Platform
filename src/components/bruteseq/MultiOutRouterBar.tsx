import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  GitBranch,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  BRUTE_BANK_COUNT,
  BruteDirection,
  MidiOutputTarget,
  MultiOutSettings,
  RouterMode,
  StreamDirection,
  bruteNoteToName,
  createMultiOutTarget,
} from '../../types/bruteSeq';
import { MidiPluginEntry, MidiPortDevice } from '../../types/midi';
import { StreamTargetStatus } from '../../audio/bruteSeqEngine';

const STREAM_DIRECTION_OPTIONS: Array<{ id: StreamDirection; label: string; short: string }> = [
  { id: 'follow', label: 'Follow Main', short: 'Follow' },
  { id: 'forward', label: 'Forward', short: 'Fwd' },
  { id: 'reverse', label: 'Reverse', short: 'Rev' },
  { id: 'pendulum', label: 'Pendulum', short: 'Pend' },
  { id: 'random', label: 'Random', short: 'Rnd' },
];

const ROUTER_MODES: Array<{ id: RouterMode; label: string; hint: string }> = [
  { id: 'layer', label: 'Duplicate / Layer', hint: 'Fire every note to all active targets' },
  { id: 'split', label: 'Key Split', hint: 'Route by pitch zone (low/high note)' },
  { id: 'alternate', label: 'Yield / Alternate', hint: 'Cycle each hit A → B → C in turn' },
  { id: 'bankSplit', label: 'Box Split', hint: 'Assign targets to 16-step boxes B1–B8' },
];

const COMMON_CC_PRESETS = [
  { cc: 74, label: 'Cutoff (74)' },
  { cc: 1, label: 'Mod Wheel (1)' },
  { cc: 10, label: 'Pan (10)' },
  { cc: 71, label: 'Resonance (71)' },
  { cc: 91, label: 'Reverb (91)' },
  { cc: 94, label: 'Delay/Chorus (94)' },
  { cc: 7, label: 'Volume (7)' },
];

const NOTE_CHOICES = Array.from({ length: 85 }, (_, i) => i + 24);

interface MultiOutRouterBarProps {
  multiOut: MultiOutSettings;
  mainDirection: BruteDirection;
  midiOutputs: MidiPortDevice[];
  plugins: MidiPluginEntry[];
  primaryChannel: number;
  activeTargetIds: string[];
  streamStatuses: Record<string, StreamTargetStatus>;
  onChange: (next: MultiOutSettings) => void;
  onTestTarget: (target: MidiOutputTarget) => void;
}

export const MultiOutRouterBar: React.FC<MultiOutRouterBarProps> = ({
  multiOut,
  mainDirection,
  midiOutputs,
  plugins,
  primaryChannel,
  activeTargetIds,
  streamStatuses,
  onChange,
  onTestTarget,
}) => {
  const [expanded, setExpanded] = useState(false);

  const activeCount = multiOut.targets.filter((t) => t.enabled && !t.muted).length;
  const activeModeMeta = ROUTER_MODES.find((m) => m.id === multiOut.mode) ?? ROUTER_MODES[0];

  const updateTarget = (id: string, patch: Partial<MidiOutputTarget>) => {
    onChange({
      ...multiOut,
      targets: multiOut.targets.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const isHardwarePortId = (outputId: string) =>
    outputId !== '' &&
    outputId !== 'internal' &&
    outputId !== 'internal+all' &&
    outputId !== 'all' &&
    outputId !== 'solo' &&
    !outputId.startsWith('plugin:');

  const setAllTargetsCh1 = () => {
    onChange({
      ...multiOut,
      targets: multiOut.targets.map((t) => ({ ...t, channel: 1 })),
    });
  };

  const addTarget = () => {
    const nextIdx = multiOut.targets.length + 1;
    const letter = String.fromCharCode(64 + ((nextIdx - 1) % 26) + 1);
    onChange({
      ...multiOut,
      enabled: true,
      targets: [
        ...multiOut.targets,
        createMultiOutTarget({
          name: `Voice ${letter}`,
          outputId: 'internal',
          channel: primaryChannel,
        }),
      ],
    });
    setExpanded(true);
  };

  const duplicateTarget = (src: MidiOutputTarget) => {
    onChange({
      ...multiOut,
      targets: [
        ...multiOut.targets,
        createMultiOutTarget({
          ...src,
          id: `tgt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `${src.name} Copy`,
          channel: isHardwarePortId(src.outputId) ? src.channel : src.channel < 16 ? src.channel + 1 : 1,
        }),
      ],
    });
  };

  const removeTarget = (id: string) => {
    if (multiOut.targets.length <= 1) return;
    onChange({
      ...multiOut,
      targets: multiOut.targets.filter((t) => t.id !== id),
    });
  };

  const toggleBankForTarget = (target: MidiOutputTarget, bankIdx: number) => {
    const has = target.banks.includes(bankIdx);
    const nextBanks = has
      ? target.banks.filter((b) => b !== bankIdx)
      : [...target.banks, bankIdx].sort((a, b) => a - b);
    updateTarget(target.id, { banks: nextBanks });
  };

  const applyQuickTemplate = (kind: 'counter2' | 'split2' | 'yield3') => {
    const secondPlugin = plugins[1] ? `plugin:${plugins[1].id}` : 'internal';
    const firstPlugin = plugins[0] ? `plugin:${plugins[0].id}` : 'internal';

    if (kind === 'counter2') {
      onChange({
        enabled: true,
        mode: 'layer',
        targets: [
          createMultiOutTarget({
            name: 'Voice A (Fwd)',
            outputId: firstPlugin,
            channel: primaryChannel,
            direction: 'forward',
            transpose: 0,
            ccOverrideEnabled: false,
          }),
          createMultiOutTarget({
            name: 'Voice B (Rev)',
            outputId: secondPlugin,
            channel: primaryChannel,
            direction: 'reverse',
            transpose: 12,
            velocityScale: 88,
            ccOverrideEnabled: true,
            ccNumber: 74,
            ccValue: 96,
            ccAccentBump: 24,
          }),
        ],
      });
    } else if (kind === 'split2') {
      onChange({
        enabled: true,
        mode: 'split',
        targets: [
          createMultiOutTarget({
            name: 'Bass (< C3)',
            outputId: firstPlugin,
            channel: primaryChannel,
            direction: 'follow',
            noteMin: 24,
            noteMax: 47,
            transpose: 0,
            ccOverrideEnabled: false,
          }),
          createMultiOutTarget({
            name: 'Lead (C3+)',
            outputId: secondPlugin,
            channel: primaryChannel,
            direction: 'follow',
            noteMin: 48,
            noteMax: 108,
            transpose: 0,
            ccOverrideEnabled: true,
            ccNumber: 74,
            ccValue: 92,
            ccAccentBump: 28,
          }),
        ],
      });
    } else {
      onChange({
        enabled: true,
        mode: 'alternate',
        targets: [
          createMultiOutTarget({ name: 'Voice A', outputId: firstPlugin, channel: primaryChannel, direction: 'follow' }),
          createMultiOutTarget({
            name: 'Voice B',
            outputId: secondPlugin,
            channel: primaryChannel,
            direction: 'follow',
            ccOverrideEnabled: true,
            ccNumber: 10,
            ccValue: 28,
            ccAccentBump: 0,
          }),
          createMultiOutTarget({
            name: 'Voice C',
            outputId: 'internal',
            channel: primaryChannel,
            direction: 'follow',
            transpose: 12,
            ccOverrideEnabled: true,
            ccNumber: 10,
            ccValue: 100,
            ccAccentBump: 0,
          }),
        ],
      });
    }
    setExpanded(true);
  };

  return (
    <section className="rounded-lg border border-[#272C38] bg-[#151820]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#E8ECF2] hover:text-white cursor-pointer"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#8C96A8]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[#8C96A8]" />
            )}
            <GitBranch
              className={`h-3.5 w-3.5 ${multiOut.enabled ? 'text-[#F59E0B]' : 'text-[#8C96A8]'}`}
            />
            <span>Multi-Out Router</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextEnabled = !multiOut.enabled;
              onChange({ ...multiOut, enabled: nextEnabled });
              if (nextEnabled) setExpanded(true);
            }}
            className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              multiOut.enabled
                ? 'bg-[#F59E0B] text-[#0F1115] hover:bg-[#FBBF24]'
                : 'border border-[#2F3646] bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
            }`}
          >
            {multiOut.enabled ? 'ON' : 'OFF'}
          </button>

          {multiOut.enabled && (
            <span className="font-mono text-[11px] text-[#8C96A8]">
              {activeModeMeta.label} · {activeCount} active
            </span>
          )}
        </div>

        {/* Live Trigger LEDs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {multiOut.enabled ? (
            multiOut.targets.slice(0, 6).map((t) => {
              const status = streamStatuses[t.id];
              const firing = status ? status.active : activeTargetIds.includes(t.id);
              const dir = t.direction ?? 'follow';
              const dirShort =
                dir !== 'follow'
                  ? STREAM_DIRECTION_OPTIONS.find((o) => o.id === dir)?.short
                  : null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setExpanded(true)}
                  className={`flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] tabular-nums cursor-pointer ${
                    t.muted || !t.enabled
                      ? 'border-[#202530] bg-[#0F1115] text-[#5B6475]'
                      : firing
                      ? 'border-[#F59E0B] bg-[#2D2212] text-[#FBBF24]'
                      : 'border-[#2F3646] bg-[#1B1F29] text-[#CBD5E1]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      firing ? 'bg-[#F59E0B]' : t.muted || !t.enabled ? 'bg-[#353C4D]' : 'bg-[#647084]'
                    }`}
                  />
                  <span className="max-w-[78px] truncate">{t.name}</span>
                  {dirShort && <span className="text-[#F59E0B]">{dirShort}</span>}
                  {status && (
                    <span className="text-[#E8ECF2]">S{String(status.step + 1).padStart(2, '0')}</span>
                  )}
                  <span className="text-[#8C96A8]">C{t.channel}</span>
                </button>
              );
            })
          ) : (
            <span className="text-[11px] text-[#8C96A8]">
              Single output (Ch {primaryChannel})
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-[#272C38] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#272C38] bg-[#0F1115] p-0.5">
              {ROUTER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => onChange({ ...multiOut, enabled: true, mode: m.id })}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    multiOut.mode === m.id
                      ? 'bg-[#252B38] text-[#F59E0B]'
                      : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {multiOut.targets.some((t) => t.channel !== 1) && (
                <button
                  type="button"
                  onClick={setAllTargetsCh1}
                  title="Reset every target output to MIDI Channel 1 (recommended when each hardware keyboard uses its own USB/DIN port)"
                  className="h-7 rounded border border-[#22C55E]/50 bg-[#22C55E]/15 px-2.5 text-[11px] font-medium text-[#22C55E] hover:bg-[#22C55E]/25 cursor-pointer"
                >
                  All Ch 1
                </button>
              )}
              <button
                type="button"
                onClick={() => applyQuickTemplate('counter2')}
                className="h-7 rounded border border-[#F59E0B]/45 bg-[#261E12] px-2.5 text-[11px] font-medium text-[#FBBF24] hover:border-[#F59E0B] cursor-pointer"
              >
                2-Synth Counter
              </button>
              <button
                type="button"
                onClick={() => applyQuickTemplate('split2')}
                className="h-7 rounded border border-[#2F3646] bg-[#1B1F29] px-2.5 text-[11px] text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
              >
                2-Synth Split
              </button>
              <button
                type="button"
                onClick={() => applyQuickTemplate('yield3')}
                className="h-7 rounded border border-[#2F3646] bg-[#1B1F29] px-2.5 text-[11px] text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
              >
                3-Way Yield
              </button>
              <button
                type="button"
                onClick={addTarget}
                className="flex h-7 items-center gap-1 rounded bg-[#F59E0B] px-2.5 text-[11px] font-semibold text-[#0F1115] hover:bg-[#FBBF24] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Instrument
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[#8C96A8]">
            {activeModeMeta.hint}. Each stream can target SignalHub&apos;s internal plugin host directly (zero MIDI drivers) or any hardware MIDI port, with independent direction, transpose, velocity scale, and CC effect overrides.
          </p>

          <div className="space-y-2">
            {multiOut.targets.map((target) => {
              const status = streamStatuses[target.id];
              const firing = status ? status.active : activeTargetIds.includes(target.id);
              const streamDir: StreamDirection = target.direction ?? 'follow';
              const isCustomDir = streamDir !== 'follow';

              return (
                <div
                  key={target.id}
                  className={`rounded-md border p-2.5 transition-colors ${
                    !target.enabled || target.muted
                      ? 'border-[#202530] bg-[#0F1115] opacity-60'
                      : firing
                      ? 'border-[#F59E0B]/80 bg-[#241D14]'
                      : 'border-[#272C38] bg-[#0F1115]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        firing ? 'bg-[#F59E0B]' : target.enabled && !target.muted ? 'bg-[#465061]' : 'bg-[#272C38]'
                      }`}
                    />

                    <input
                      type="text"
                      value={target.name}
                      maxLength={28}
                      onChange={(e) => updateTarget(target.id, { name: e.target.value })}
                      className="h-7 w-28 rounded border border-[#2F3646] bg-[#151820] px-2 text-xs font-semibold text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
                    />

                    <select
                      aria-label="Target destination"
                      value={target.outputId}
                      onChange={(e) => {
                        const nextOutputId = e.target.value;
                        const otherUsesSamePort = multiOut.targets.some(
                          (o) => o.id !== target.id && o.outputId === nextOutputId
                        );
                        updateTarget(target.id, {
                          outputId: nextOutputId,
                          ...(isHardwarePortId(nextOutputId) && !otherUsesSamePort
                            ? { channel: 1 }
                            : {}),
                        });
                      }}
                      className="h-7 max-w-[190px] rounded border border-[#2F3646] bg-[#151820] px-2 text-xs text-[#E8ECF2] focus:border-[#22C55E] focus:outline-none"
                    >
                      <option value="internal">Internal Plugin Host</option>
                      <option value="internal+all">Internal + All MIDI Out</option>
                      {plugins.length > 0 && (
                        <optgroup label="Loaded Plugins (Direct)">
                          {plugins.map((pl) => (
                            <option key={pl.id} value={`plugin:${pl.id}`}>
                              Plugin: {pl.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Hardware MIDI Out">
                        <option value="all">All Hardware Outputs</option>
                        <option value="solo">Solo Target Output</option>
                        {midiOutputs.map((port) => (
                          <option key={port.id} value={port.id}>
                            {port.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    <select
                      aria-label="MIDI Channel"
                      value={target.channel}
                      title={
                        isHardwarePortId(target.outputId) && target.channel !== 1
                          ? 'Most hardware keyboards (including Arturia MiniBrute 2) listen on Ch 1 by default'
                          : 'Target MIDI channel'
                      }
                      onChange={(e) => updateTarget(target.id, { channel: Number(e.target.value) })}
                      className={`h-7 rounded border px-2 font-mono text-xs focus:outline-none ${
                        isHardwarePortId(target.outputId) && target.channel !== 1
                          ? 'border-[#F59E0B]/70 bg-[#261E12] text-[#FBBF24]'
                          : 'border-[#2F3646] bg-[#151820] text-[#E8ECF2] focus:border-[#F59E0B]'
                      }`}
                    >
                      {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                        <option key={ch} value={ch}>
                          Ch {ch}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Stream playback direction"
                      value={streamDir}
                      onChange={(e) =>
                        updateTarget(target.id, { direction: e.target.value as StreamDirection })
                      }
                      className={`h-7 rounded border px-2 text-[11px] font-medium focus:outline-none ${
                        isCustomDir
                          ? 'border-[#F59E0B]/65 bg-[#261E12] text-[#FBBF24]'
                          : 'border-[#2F3646] bg-[#151820] text-[#E8ECF2]'
                      }`}
                    >
                      {STREAM_DIRECTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.id === 'follow' ? `Follow (${mainDirection})` : opt.label}
                        </option>
                      ))}
                    </select>

                    {status && (
                      <span
                        className={`min-w-[34px] rounded bg-[#151820] px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold ${
                          firing ? 'text-[#F59E0B]' : 'text-[#8C96A8]'
                        }`}
                      >
                        S{String(status.step + 1).padStart(2, '0')}
                      </span>
                    )}

                    {/* Transpose */}
                    <div className="flex h-7 items-center rounded border border-[#2F3646] bg-[#151820] px-1">
                      <span className="px-1 text-[10px] text-[#8C96A8]">Tr</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTarget(target.id, { transpose: Math.max(-24, target.transpose - 1) })
                        }
                        className="h-5 w-4 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTarget(target.id, { transpose: 0 })}
                        className={`min-w-[28px] text-center font-mono text-[11px] font-semibold cursor-pointer ${
                          target.transpose !== 0 ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'
                        }`}
                      >
                        {target.transpose > 0 ? `+${target.transpose}` : target.transpose}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTarget(target.id, { transpose: Math.min(24, target.transpose + 1) })
                        }
                        className="h-5 w-4 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    {/* Velocity Scale */}
                    <label className="flex h-7 items-center gap-1 rounded border border-[#2F3646] bg-[#151820] px-2 text-[10px] text-[#8C96A8]">
                      Vel
                      <input
                        type="number"
                        min={25}
                        max={150}
                        step={5}
                        value={target.velocityScale}
                        onChange={(e) =>
                          updateTarget(target.id, {
                            velocityScale: Math.max(25, Math.min(150, Number(e.target.value) || 100)),
                          })
                        }
                        className="w-10 bg-transparent text-right font-mono text-[11px] font-semibold text-[#E8ECF2] focus:outline-none"
                      />
                      %
                    </label>

                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTestTarget(target)}
                        className="flex h-7 items-center gap-1 rounded border border-[#2F3646] bg-[#1B1F29] px-2 text-[11px] text-[#E8ECF2] hover:border-[#F59E0B]/60 hover:text-[#F59E0B] cursor-pointer"
                      >
                        <Zap className="h-3 w-3" />
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTarget(target.id, { muted: !target.muted })}
                        className={`flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] cursor-pointer ${
                          target.muted ? 'bg-[#3A1E1E] text-[#FCA5A5]' : 'bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                        }`}
                      >
                        {target.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateTarget(target)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={multiOut.targets.length <= 1}
                        onClick={() => removeTarget(target.id)}
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#1B1F29] text-[#8C96A8] hover:text-[#FCA5A5] disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Zones + CC Override */}
                  <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-[#1E222D] pt-2 text-[11px]">
                    {multiOut.mode === 'split' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#8C96A8]">Key Zone:</span>
                        <select
                          value={target.noteMin}
                          onChange={(e) =>
                            updateTarget(target.id, {
                              noteMin: Math.min(target.noteMax, Number(e.target.value)),
                            })
                          }
                          className="h-6 rounded border border-[#2F3646] bg-[#151820] px-1.5 font-mono text-[11px] text-[#E8ECF2]"
                        >
                          {NOTE_CHOICES.map((n) => (
                            <option key={n} value={n}>
                              {bruteNoteToName(n)} ({n})
                            </option>
                          ))}
                        </select>
                        <span className="text-[#8C96A8]">to</span>
                        <select
                          value={target.noteMax}
                          onChange={(e) =>
                            updateTarget(target.id, {
                              noteMax: Math.max(target.noteMin, Number(e.target.value)),
                            })
                          }
                          className="h-6 rounded border border-[#2F3646] bg-[#151820] px-1.5 font-mono text-[11px] text-[#E8ECF2]"
                        >
                          {NOTE_CHOICES.map((n) => (
                            <option key={n} value={n}>
                              {bruteNoteToName(n)} ({n})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {multiOut.mode === 'bankSplit' && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-1 text-[#8C96A8]">Boxes:</span>
                        {Array.from({ length: BRUTE_BANK_COUNT }, (_, bIdx) => {
                          const on = target.banks.includes(bIdx);
                          return (
                            <button
                              key={bIdx}
                              type="button"
                              onClick={() => toggleBankForTarget(target, bIdx)}
                              className={`h-6 rounded border px-1.5 font-mono text-[10px] font-semibold cursor-pointer ${
                                on
                                  ? 'border-[#F59E0B]/70 bg-[#261E12] text-[#FBBF24]'
                                  : 'border-[#272C38] bg-[#151820] text-[#647084] hover:text-[#E8ECF2]'
                              }`}
                            >
                              B{bIdx + 1}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[#E8ECF2]">
                        <input
                          type="checkbox"
                          checked={target.ccOverrideEnabled}
                          onChange={(e) =>
                            updateTarget(target.id, { ccOverrideEnabled: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-[#F59E0B]"
                        />
                        CC Effect
                      </label>

                      {target.ccOverrideEnabled && (
                        <>
                          <select
                            aria-label="Target CC number"
                            value={
                              COMMON_CC_PRESETS.some((p) => p.cc === target.ccNumber)
                                ? target.ccNumber
                                : 'custom'
                            }
                            onChange={(e) => {
                              if (e.target.value !== 'custom') {
                                updateTarget(target.id, { ccNumber: Number(e.target.value) });
                              }
                            }}
                            className="h-6 rounded border border-[#2F3646] bg-[#151820] px-1.5 text-[11px] text-[#E8ECF2]"
                          >
                            {COMMON_CC_PRESETS.map((p) => (
                              <option key={p.cc} value={p.cc}>
                                {p.label}
                              </option>
                            ))}
                            <option value="custom">Custom #{target.ccNumber}</option>
                          </select>

                          <label className="flex items-center gap-1 text-[#8C96A8]">
                            CC#
                            <input
                              type="number"
                              min={0}
                              max={127}
                              value={target.ccNumber}
                              onChange={(e) =>
                                updateTarget(target.id, {
                                  ccNumber: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                                })
                              }
                              className="h-6 w-11 rounded border border-[#2F3646] bg-[#151820] text-center font-mono text-[11px] text-[#E8ECF2]"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[#8C96A8]">
                            Val
                            <input
                              type="number"
                              min={0}
                              max={127}
                              value={target.ccValue}
                              onChange={(e) =>
                                updateTarget(target.id, {
                                  ccValue: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                                })
                              }
                              className="h-6 w-11 rounded border border-[#2F3646] bg-[#151820] text-center font-mono text-[11px] text-[#E8ECF2]"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[#8C96A8]">
                            Acc±
                            <input
                              type="number"
                              min={-64}
                              max={64}
                              value={target.ccAccentBump}
                              onChange={(e) =>
                                updateTarget(target.id, {
                                  ccAccentBump: Math.max(-64, Math.min(64, Number(e.target.value) || 0)),
                                })
                              }
                              className="h-6 w-11 rounded border border-[#2F3646] bg-[#151820] text-center font-mono text-[11px] text-[#E8ECF2]"
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
