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
  MidiOutputTarget,
  MultiOutSettings,
  PlaybackDirection,
  RouterMode,
  StreamDirection,
  TOTAL_BANKS,
} from '../types/sequencer';
import { MidiPortInfo } from '../lib/midi';
import { createTarget, StreamTargetStatus } from '../lib/multiOut';
import { midiNoteToName } from '../lib/music';

const STREAM_DIRECTION_OPTIONS: Array<{ id: StreamDirection; label: string; short: string }> = [
  { id: 'follow', label: 'Follow Main', short: 'Follow' },
  { id: 'forward', label: 'Forward', short: 'Fwd' },
  { id: 'reverse', label: 'Reverse', short: 'Rev' },
  { id: 'pendulum', label: 'Pendulum', short: 'Pend' },
  { id: 'random', label: 'Random', short: 'Rnd' },
];

const ROUTER_MODES: Array<{ id: RouterMode; label: string; hint: string }> = [
  { id: 'layer', label: 'Duplicate / Layer', hint: 'Fire every note to all active synths' },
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

const NOTE_CHOICES = Array.from({ length: 85 }, (_, i) => i + 24); // C1 (24) to C8 (108)

interface MultiOutRouterBarProps {
  multiOut: MultiOutSettings;
  mainDirection: PlaybackDirection;
  midiOutputs: MidiPortInfo[];
  primaryOutputId: string;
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
  primaryOutputId,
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

  const addTarget = () => {
    const nextIdx = multiOut.targets.length + 1;
    const usedChannels = new Set(multiOut.targets.map((t) => t.channel));
    let suggestedCh = primaryChannel;
    for (let ch = 1; ch <= 16; ch++) {
      if (!usedChannels.has(ch)) {
        suggestedCh = ch;
        break;
      }
    }
    const letter = String.fromCharCode(64 + ((nextIdx - 1) % 26) + 1);
    onChange({
      ...multiOut,
      enabled: true,
      targets: [
        ...multiOut.targets,
        createTarget({
          name: `Synth ${letter}`,
          channel: suggestedCh,
          outputId: '',
        }),
      ],
    });
    setExpanded(true);
  };

  const duplicateTarget = (src: MidiOutputTarget) => {
    const nextCh = src.channel < 16 ? src.channel + 1 : 1;
    onChange({
      ...multiOut,
      targets: [
        ...multiOut.targets,
        createTarget({
          ...src,
          id: `tgt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `${src.name} Copy`,
          channel: nextCh,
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
    const ch2 = primaryChannel < 16 ? primaryChannel + 1 : 1;
    if (kind === 'counter2') {
      onChange({
        enabled: true,
        mode: 'layer',
        targets: [
          createTarget({
            name: 'Synth A (Fwd)',
            channel: primaryChannel,
            direction: 'forward',
            transpose: 0,
            ccOverrideEnabled: false,
          }),
          createTarget({
            name: 'Synth B (Rev)',
            channel: ch2,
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
          createTarget({
            name: 'Bass (< C3)',
            channel: primaryChannel,
            direction: 'follow',
            noteMin: 24,
            noteMax: 47,
            transpose: 0,
            ccOverrideEnabled: false,
          }),
          createTarget({
            name: 'Lead (C3+)',
            channel: ch2,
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
      const ch3 = ch2 < 16 ? ch2 + 1 : 1;
      onChange({
        enabled: true,
        mode: 'alternate',
        targets: [
          createTarget({ name: 'Voice A', channel: primaryChannel, direction: 'follow', transpose: 0 }),
          createTarget({
            name: 'Voice B',
            channel: ch2,
            direction: 'follow',
            transpose: 0,
            ccOverrideEnabled: true,
            ccNumber: 10,
            ccValue: 28,
            ccAccentBump: 0,
          }),
          createTarget({
            name: 'Voice C',
            channel: ch3,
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

  const primaryPortName = midiOutputs.find((o) => o.id === primaryOutputId)?.name;

  return (
    <section className="rounded-lg border border-[#232832] bg-[#13161c]">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#eceef2] hover:text-white"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#8b93a1]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[#8b93a1]" />
            )}
            <GitBranch className={`h-3.5 w-3.5 ${multiOut.enabled ? 'text-[#f07623]' : 'text-[#7d8696]'}`} />
            <span>Multi-Out Router</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextEnabled = !multiOut.enabled;
              onChange({ ...multiOut, enabled: nextEnabled });
              if (nextEnabled) setExpanded(true);
            }}
            className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              multiOut.enabled
                ? 'bg-[#f07623] text-[#0e1013] hover:bg-[#ff8c3a]'
                : 'border border-[#2e3543] bg-[#1a1f28] text-[#9aa2b1] hover:text-white'
            }`}
          >
            {multiOut.enabled ? 'ON' : 'OFF'}
          </button>

          {multiOut.enabled && (
            <span className="font-mono text-[11px] text-[#9aa2b1]">
              {activeModeMeta.label} · {activeCount} active
            </span>
          )}
        </div>

        {/* Live Trigger LEDs in Collapsed & Expanded View */}
        <div className="flex flex-wrap items-center gap-1.5">
          {multiOut.enabled &&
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
                  title={`${t.name} · Ch ${t.channel}${dirShort ? ` · ${dirShort}` : ''}`}
                  className={`flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                    t.muted || !t.enabled
                      ? 'border-[#222730] bg-[#0f1216] text-[#555e6d]'
                      : firing
                        ? 'border-[#f07623] bg-[#2f1e12] text-[#ffb074]'
                        : 'border-[#29303c] bg-[#171b22] text-[#a5adb9]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors ${
                      firing ? 'bg-[#ff9e5a]' : t.muted || !t.enabled ? 'bg-[#3b424f]' : 'bg-[#667080]'
                    }`}
                  />
                  <span className="max-w-[74px] truncate">{t.name}</span>
                  {dirShort && <span className="text-[#ff9e5a]">{dirShort}</span>}
                  {status && (
                    <span className="text-[#cfd4de]">
                      S{String(status.step + 1).padStart(2, '0')}
                    </span>
                  )}
                  <span className="text-[#7d8696]">C{t.channel}</span>
                </button>
              );
            })}

          {!multiOut.enabled && (
            <span className="text-[11px] text-[#7d8696]">
              Single output (Ch {primaryChannel})
            </span>
          )}
        </div>
      </div>

      {/* Expanded Router Matrix */}
      {expanded && (
        <div className="space-y-3 border-t border-[#20252e] p-3">
          {/* Mode Switcher & Quick Templates */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#252b36] bg-[#0f1216] p-0.5">
              {ROUTER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.hint}
                  onClick={() => onChange({ ...multiOut, enabled: true, mode: m.id })}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    multiOut.mode === m.id
                      ? 'bg-[#2a313e] text-[#ff9e5a]'
                      : 'text-[#8b93a1] hover:text-[#eceef2]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickTemplate('counter2')}
                title="Synth A plays Forward while Synth B plays the same sequence in Reverse (+1 oct)"
                className="h-7 whitespace-nowrap rounded border border-[#f07623]/45 bg-[#241a13] px-2.5 text-[11px] font-medium text-[#ffb074] hover:border-[#f07623] hover:text-white"
              >
                2-Synth Counter
              </button>
              <button
                type="button"
                onClick={() => applyQuickTemplate('split2')}
                className="h-7 whitespace-nowrap rounded border border-[#2a303c] bg-[#181c23] px-2.5 text-[11px] text-[#c5cbd6] hover:border-[#3d4758] hover:text-white"
              >
                2-Synth Split
              </button>
              <button
                type="button"
                onClick={() => applyQuickTemplate('yield3')}
                className="h-7 whitespace-nowrap rounded border border-[#2a303c] bg-[#181c23] px-2.5 text-[11px] text-[#c5cbd6] hover:border-[#3d4758] hover:text-white"
              >
                3-Way Yield
              </button>
              <button
                type="button"
                onClick={addTarget}
                className="flex h-7 items-center gap-1 whitespace-nowrap rounded bg-[#f07623] px-2.5 text-[11px] font-semibold text-[#0e1013] hover:bg-[#ff8c3a]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Instrument
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[#7d8696]">
            {activeModeMeta.hint}. Each stream can run its own playback direction (Follow, Forward, Reverse, Pendulum, Random), transpose, velocity scale, and CC effect override — saved with this sequence and carried into Songmaker.
          </p>

          {/* Target Rows */}
          <div className="space-y-2">
            {multiOut.targets.map((target) => {
              const status = streamStatuses[target.id];
              const firing = status ? status.active : activeTargetIds.includes(target.id);
              const isSecondaryPort = Boolean(target.outputId && target.outputId !== primaryOutputId);
              const streamDir: StreamDirection = target.direction ?? 'follow';
              const isCustomDir = streamDir !== 'follow';

              return (
                <div
                  key={target.id}
                  className={`rounded-md border p-2.5 transition-colors ${
                    !target.enabled || target.muted
                      ? 'border-[#20242d] bg-[#0f1115] opacity-60'
                      : firing
                        ? 'border-[#f07623]/75 bg-[#201812]'
                        : 'border-[#252b36] bg-[#101318]'
                  }`}
                >
                  {/* Row 1: LED, Name, Port, Channel, Transpose, Vel, Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        firing
                          ? 'bg-[#ff9e5a] shadow-[0_0_8px_#f07623]'
                          : target.enabled && !target.muted
                            ? 'bg-[#465061]'
                            : 'bg-[#2a2f3a]'
                      }`}
                    />

                    <input
                      type="text"
                      value={target.name}
                      maxLength={28}
                      onChange={(e) => updateTarget(target.id, { name: e.target.value })}
                      className="h-7 w-32 rounded border border-[#2a303c] bg-[#0d1014] px-2 text-xs font-semibold text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                      aria-label="Instrument target name"
                    />

                    <select
                      aria-label="MIDI Output Port"
                      value={target.outputId}
                      onChange={(e) => updateTarget(target.id, { outputId: e.target.value })}
                      className="h-7 max-w-[180px] rounded border border-[#2a303c] bg-[#0d1014] px-2 text-xs text-[#c5cbd6] focus:border-[#f07623] focus:outline-none"
                    >
                      <option value="">
                        Primary{primaryPortName ? ` (${primaryPortName})` : ''}
                      </option>
                      {midiOutputs.map((port) => (
                        <option key={port.id} value={port.id}>
                          {port.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="MIDI Channel"
                      value={target.channel}
                      onChange={(e) => updateTarget(target.id, { channel: Number(e.target.value) })}
                      className="h-7 rounded border border-[#2a303c] bg-[#0d1014] px-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
                    >
                      {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                        <option key={ch} value={ch}>
                          Ch {ch}
                        </option>
                      ))}
                    </select>

                    {/* Per-Stream Direction */}
                    <select
                      aria-label="Stream playback direction"
                      value={streamDir}
                      onChange={(e) =>
                        updateTarget(target.id, { direction: e.target.value as StreamDirection })
                      }
                      title={
                        streamDir === 'follow'
                          ? `Following main sequence direction (${mainDirection})`
                          : `Independent stream direction: ${streamDir}`
                      }
                      className={`h-7 rounded border px-2 text-[11px] font-medium focus:border-[#f07623] focus:outline-none ${
                        isCustomDir
                          ? 'border-[#f07623]/65 bg-[#261a12] text-[#ff9e5a]'
                          : 'border-[#2a303c] bg-[#0d1014] text-[#c5cbd6]'
                      }`}
                    >
                      {STREAM_DIRECTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.id === 'follow'
                            ? `Follow (${mainDirection})`
                            : opt.label}
                        </option>
                      ))}
                    </select>

                    {status && (
                      <span
                        className={`min-w-[34px] rounded bg-black/30 px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums ${
                          firing ? 'text-[#ff9e5a]' : 'text-[#8b93a1]'
                        }`}
                        title={`Current stream step: ${status.step + 1}`}
                      >
                        S{String(status.step + 1).padStart(2, '0')}
                      </span>
                    )}

                    {/* Transpose */}
                    <div className="flex h-7 items-center rounded border border-[#2a303c] bg-[#0d1014] px-1">
                      <span className="px-1 text-[10px] text-[#7d8696]">Tr</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateTarget(target.id, { transpose: Math.max(-24, target.transpose - 1) })
                        }
                        className="h-5 w-4 font-mono text-xs text-[#b5bcc8] hover:text-white"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTarget(target.id, { transpose: 0 })}
                        title="Click to reset transpose to 0"
                        className={`min-w-[30px] text-center font-mono text-[11px] font-semibold tabular-nums ${
                          target.transpose !== 0 ? 'text-[#ff9e5a]' : 'text-[#c5cbd6]'
                        }`}
                      >
                        {target.transpose > 0 ? `+${target.transpose}` : target.transpose}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateTarget(target.id, { transpose: Math.min(24, target.transpose + 1) })
                        }
                        className="h-5 w-4 font-mono text-xs text-[#b5bcc8] hover:text-white"
                      >
                        +
                      </button>
                    </div>

                    {/* Velocity Scale */}
                    <label className="flex h-7 items-center gap-1 rounded border border-[#2a303c] bg-[#0d1014] px-2 text-[10px] text-[#7d8696]">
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
                        className="w-10 bg-transparent text-right font-mono text-[11px] font-semibold tabular-nums text-[#eceef2] focus:outline-none"
                      />
                      %
                    </label>

                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTestTarget(target)}
                        title="Send test note to this instrument"
                        className="flex h-7 items-center gap-1 rounded border border-[#2a303c] bg-[#181c23] px-2 text-[11px] text-[#c5cbd6] hover:border-[#f07623]/60 hover:text-[#ff9e5a]"
                      >
                        <Zap className="h-3 w-3" />
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTarget(target.id, { muted: !target.muted })}
                        title={target.muted ? 'Unmute instrument' : 'Mute instrument'}
                        className={`flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] ${
                          target.muted
                            ? 'bg-[#2a1f1b] text-[#f09d82]'
                            : 'bg-[#181c23] text-[#8b93a1] hover:text-white'
                        }`}
                      >
                        {target.muted ? (
                          <VolumeX className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateTarget(target)}
                        title="Duplicate target"
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#181c23] text-[#8b93a1] hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={multiOut.targets.length <= 1}
                        onClick={() => removeTarget(target.id)}
                        title="Remove target"
                        className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#181c23] text-[#7d8696] hover:border-[#6e3a3a] hover:bg-[#2a1a1a] hover:text-[#f7a8a5] disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Routing Zone (when Split/Box Split) + Per-Target CC Effect Override */}
                  <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-[#1b2029] pt-2 text-[11px]">
                    {multiOut.mode === 'split' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[#8b93a1]">Key Zone:</span>
                        <select
                          value={target.noteMin}
                          onChange={(e) =>
                            updateTarget(target.id, {
                              noteMin: Math.min(target.noteMax, Number(e.target.value)),
                            })
                          }
                          className="h-6 rounded border border-[#2a303c] bg-[#0d1014] px-1.5 font-mono text-[11px] text-[#eceef2]"
                        >
                          {NOTE_CHOICES.map((n) => (
                            <option key={n} value={n}>
                              {midiNoteToName(n)} ({n})
                            </option>
                          ))}
                        </select>
                        <span className="text-[#7d8696]">to</span>
                        <select
                          value={target.noteMax}
                          onChange={(e) =>
                            updateTarget(target.id, {
                              noteMax: Math.max(target.noteMin, Number(e.target.value)),
                            })
                          }
                          className="h-6 rounded border border-[#2a303c] bg-[#0d1014] px-1.5 font-mono text-[11px] text-[#eceef2]"
                        >
                          {NOTE_CHOICES.map((n) => (
                            <option key={n} value={n}>
                              {midiNoteToName(n)} ({n})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {multiOut.mode === 'bankSplit' && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-1 text-[#8b93a1]">Boxes:</span>
                        {Array.from({ length: TOTAL_BANKS }, (_, bIdx) => {
                          const on = target.banks.includes(bIdx);
                          return (
                            <button
                              key={bIdx}
                              type="button"
                              onClick={() => toggleBankForTarget(target, bIdx)}
                              className={`h-6 rounded border px-1.5 font-mono text-[10px] font-semibold transition-colors ${
                                on
                                  ? 'border-[#f07623]/70 bg-[#2a1d14] text-[#ffb074]'
                                  : 'border-[#252b36] bg-[#0d1014] text-[#667080] hover:text-[#c5cbd6]'
                              }`}
                            >
                              B{bIdx + 1}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Per-Target CC / Effect Override */}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[#b5bcc8]">
                        <input
                          type="checkbox"
                          checked={target.ccOverrideEnabled}
                          onChange={(e) =>
                            updateTarget(target.id, { ccOverrideEnabled: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-[#f07623]"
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
                            className="h-6 rounded border border-[#2a303c] bg-[#0d1014] px-1.5 text-[11px] text-[#eceef2]"
                          >
                            {COMMON_CC_PRESETS.map((p) => (
                              <option key={p.cc} value={p.cc}>
                                {p.label}
                              </option>
                            ))}
                            <option value="custom">Custom #{target.ccNumber}</option>
                          </select>

                          <label className="flex items-center gap-1 text-[#7d8696]">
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
                              className="h-6 w-11 rounded border border-[#2a303c] bg-[#0d1014] text-center font-mono text-[11px] text-[#eceef2]"
                            />
                          </label>

                          <label className="flex items-center gap-1 text-[#7d8696]">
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
                              className="h-6 w-11 rounded border border-[#2a303c] bg-[#0d1014] text-center font-mono text-[11px] text-[#eceef2]"
                            />
                          </label>

                          <label
                            className="flex items-center gap-1 text-[#7d8696]"
                            title="Added to CC value on accented steps"
                          >
                            Acc±
                            <input
                              type="number"
                              min={-64}
                              max={64}
                              value={target.ccAccentBump}
                              onChange={(e) =>
                                updateTarget(target.id, {
                                  ccAccentBump: Math.max(
                                    -64,
                                    Math.min(64, Number(e.target.value) || 0)
                                  ),
                                })
                              }
                              className="h-6 w-11 rounded border border-[#2a303c] bg-[#0d1014] text-center font-mono text-[11px] text-[#eceef2]"
                            />
                          </label>
                        </>
                      )}

                      {isSecondaryPort && (
                        <label className="flex cursor-pointer items-center gap-1.5 text-[#9aa2b1]">
                          <input
                            type="checkbox"
                            checked={target.sendClock}
                            onChange={(e) =>
                              updateTarget(target.id, { sendClock: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#f07623]"
                          />
                          Send Clock
                        </label>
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
