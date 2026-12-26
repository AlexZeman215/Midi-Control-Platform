import React, { useEffect, useState } from 'react';
import { Plus, Play, Trash2, RotateCcw, Volume2, VolumeX, Cpu } from 'lucide-react';
import {
  ClockConfig,
  HubStatusSnapshot,
  MidiPluginEntry,
  MidiPortDevice,
  TriggerActionType,
  TriggerLane,
} from '../types/midi';
import { DIVISION_OPTIONS, midiNoteToName } from '../data/presets';
import { internalMidiBus } from '../audio/internalMidiBus';

interface TriggersPanelProps {
  lanes: TriggerLane[];
  outputs: MidiPortDevice[];
  plugins?: MidiPluginEntry[];
  clock: ClockConfig;
  status: HubStatusSnapshot;
  onUpdateLane: (laneId: string, patch: Partial<TriggerLane>) => void;
  onToggleStep: (laneId: string, stepIndex: number) => void;
  onFillPattern: (laneId: string, mode: 'every' | 'alternate' | 'clear') => void;
  onAddLane: () => void;
  onRemoveLane: (laneId: string) => void;
  onFireLane: (lane: TriggerLane) => void;
  onUpdateClock: (patch: Partial<ClockConfig>) => void;
  onResetPhase: () => void;
  onPanic: () => void;
  onSendGlobalChord: () => void;
  onRouteAllToInternal?: () => void;
}

export const TriggersPanel: React.FC<TriggersPanelProps> = ({
  lanes,
  outputs,
  plugins = [],
  clock,
  status,
  onUpdateLane,
  onToggleStep,
  onFillPattern,
  onAddLane,
  onRemoveLane,
  onFireLane,
  onUpdateClock,
  onResetPhase,
  onPanic,
  onSendGlobalChord,
  onRouteAllToInternal,
}) => {
  const [busStats, setBusStats] = useState(() => internalMidiBus.getStats());

  useEffect(() => {
    const id = window.setInterval(() => {
      setBusStats(internalMidiBus.getStats());
    }, 200);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="space-y-6">
      {/* Global One-Shot Triggers & Controls */}
      <section className="px-5 py-4 bg-[#151820] border border-[#272C38] rounded-lg flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#E8ECF2]">Trigger Lanes and Clock Dividers</h2>
          <p className="text-xs text-[#8C96A8] mt-0.5">
            Run independent polyrhythmic divisions, triplets, and custom 24 PPQN tick dividers across any output port.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/30 rounded-md whitespace-nowrap"
            title="Notes routed directly from step sequencer to internal plugin host engine in code (zero external MIDI drivers)"
          >
            <Cpu className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">Bus: {busStats.totalEvents}</span>
          </div>
          {onRouteAllToInternal && (
            <button
              type="button"
              onClick={onRouteAllToInternal}
              title="Send every sequencer lane directly to the internal plugin host engine without external MIDI drivers"
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/40 hover:bg-[#22C55E]/20 rounded-md cursor-pointer"
            >
              Route All → Internal
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onUpdateClock({ triggerAudioPreview: !clock.triggerAudioPreview })
            }
            className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
              clock.triggerAudioPreview
                ? 'bg-[#222734] border-[#F59E0B]/60 text-[#F59E0B]'
                : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2]'
            }`}
          >
            {clock.triggerAudioPreview ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            Preview Sound
          </button>
          <button
            type="button"
            onClick={onSendGlobalChord}
            className="h-8 px-3 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:border-[#F59E0B] rounded-md cursor-pointer"
          >
            Trigger C Maj
          </button>
          <button
            type="button"
            onClick={onResetPhase}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Phase
          </button>
          <button
            type="button"
            onClick={onPanic}
            className="h-8 px-3 text-xs font-medium text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 hover:bg-[#EF4444]/20 rounded-md cursor-pointer"
          >
            All Off
          </button>
          <button
            type="button"
            onClick={onAddLane}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Lane
          </button>
        </div>
      </section>

      {/* Trigger Lanes */}
      <div className="space-y-3">
        {lanes.map((lane) => {
          const currentStep = status.laneSteps[lane.id] ?? -1;
          const lastPulse = status.lanePulseMs[lane.id] ?? 0;
          const isLit = performance.now() - lastPulse < 150;
          return (
            <section
              key={lane.id}
              className={`bg-[#151820] border rounded-lg overflow-hidden transition-colors ${
                lane.enabled ? 'border-[#272C38]' : 'border-[#272C38]/60 opacity-70'
              }`}
            >
              {/* Lane top control bar */}
              <div className="px-4 py-3 border-b border-[#272C38] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onFireLane(lane)}
                    title="Fire trigger immediately"
                    aria-label={`Fire ${lane.name}`}
                    className={`h-8 w-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                      isLit
                        ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F1115]'
                        : 'bg-[#1B1F29] border-[#353C4D] text-[#E8ECF2] hover:border-[#F59E0B] hover:text-[#F59E0B]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </button>

                  <input
                    type="text"
                    value={lane.name}
                    onChange={(e) => onUpdateLane(lane.id, { name: e.target.value })}
                    aria-label="Trigger lane name"
                    className="h-8 w-36 px-2 text-sm font-semibold bg-transparent border border-transparent hover:border-[#272C38] focus:bg-[#0F1115] focus:border-[#F59E0B] rounded text-[#E8ECF2]"
                  />

                  <select
                    aria-label={`Division for ${lane.name}`}
                    value={lane.divisionKey}
                    onChange={(e) => onUpdateLane(lane.id, { divisionKey: e.target.value })}
                    className="h-8 px-2.5 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#F59E0B] cursor-pointer"
                  >
                    {DIVISION_OPTIONS.map((div) => (
                      <option key={div.key} value={div.key}>
                        {div.label}
                      </option>
                    ))}
                  </select>

                  {lane.divisionKey === 'custom' && (
                    <label className="inline-flex items-center gap-1 text-xs text-[#8C96A8]">
                      <span>÷</span>
                      <input
                        type="number"
                        min={1}
                        max={384}
                        value={lane.customTickDivider}
                        onChange={(e) =>
                          onUpdateLane(lane.id, {
                            customTickDivider: Math.max(1, Math.min(384, Number(e.target.value) || 24)),
                          })
                        }
                        className="w-14 h-8 px-1.5 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                      />
                      <span>t</span>
                    </label>
                  )}

                  <select
                    aria-label={`Action type for ${lane.name}`}
                    value={lane.actionType}
                    onChange={(e) =>
                      onUpdateLane(lane.id, { actionType: e.target.value as TriggerActionType })
                    }
                    className="h-8 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                  >
                    <option value="note">Note</option>
                    <option value="cc">CC Pulse</option>
                    <option value="program">Program</option>
                    <option value="clockPulse">Clock Reset</option>
                  </select>

                  {lane.actionType === 'note' && (
                    <div className="inline-flex items-center gap-1.5">
                      <select
                        aria-label={`Note for ${lane.name}`}
                        value={lane.noteNumber}
                        onChange={(e) =>
                          onUpdateLane(lane.id, { noteNumber: Number(e.target.value) })
                        }
                        className="h-8 px-2 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] cursor-pointer"
                      >
                        {Array.from({ length: 84 }, (_, idx) => idx + 24).map((n) => (
                          <option key={n} value={n}>
                            {midiNoteToName(n)} ({n})
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1 text-[11px] text-[#8C96A8]">
                        Vel
                        <input
                          type="number"
                          min={1}
                          max={127}
                          value={lane.velocity}
                          onChange={(e) =>
                            onUpdateLane(lane.id, {
                              velocity: Math.max(1, Math.min(127, Number(e.target.value) || 100)),
                            })
                          }
                          className="w-12 h-8 px-1 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                        />
                      </label>
                    </div>
                  )}

                  {lane.actionType === 'cc' && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] text-[#8C96A8]">
                      <span>CC#</span>
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={lane.ccNumber}
                        onChange={(e) =>
                          onUpdateLane(lane.id, {
                            ccNumber: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-12 h-8 px-1 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                      />
                      <span>=</span>
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={lane.ccValue}
                        onChange={(e) =>
                          onUpdateLane(lane.id, {
                            ccValue: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-12 h-8 px-1 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                      />
                    </div>
                  )}

                  {lane.actionType === 'program' && (
                    <label className="inline-flex items-center gap-1 text-[11px] text-[#8C96A8]">
                      PC#
                      <input
                        type="number"
                        min={0}
                        max={127}
                        value={lane.programNumber}
                        onChange={(e) =>
                          onUpdateLane(lane.id, {
                            programNumber: Math.max(0, Math.min(127, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-12 h-8 px-1 font-mono text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                      />
                    </label>
                  )}

                  <select
                    aria-label={`Target output for ${lane.name}`}
                    value={lane.targetOutputId}
                    onChange={(e) => onUpdateLane(lane.id, { targetOutputId: e.target.value })}
                    className="h-8 px-2 text-xs bg-[#0F1115] border border-[#272C38] rounded text-[#9AA3B2] max-w-[175px] cursor-pointer"
                  >
                    <optgroup label="Internal Bus (No Driver)">
                      <option value="internal">Internal Plugin Host</option>
                      <option value="internal+all">Internal + All MIDI Out</option>
                      {plugins.map((plg) => (
                        <option key={plg.id} value={`plugin:${plg.id}`}>
                          Plugin: {plg.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="External MIDI Outputs">
                      <option value="all">All Outputs</option>
                      <option value="solo">Solo Target</option>
                      {outputs.map((out) => (
                        <option key={out.id} value={out.id}>
                          {out.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  <select
                    aria-label={`Channel for ${lane.name}`}
                    value={lane.channel}
                    onChange={(e) => onUpdateLane(lane.id, { channel: Number(e.target.value) })}
                    className="h-8 px-2 text-xs font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#9AA3B2] cursor-pointer"
                  >
                    {Array.from({ length: 16 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Ch {i + 1}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Mute / Solo / Enable / Remove */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateLane(lane.id, { muted: !lane.muted })}
                    className={`h-8 w-8 text-xs font-semibold rounded border cursor-pointer ${
                      lane.muted
                        ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                        : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2]'
                    }`}
                    title="Mute lane"
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateLane(lane.id, { solo: !lane.solo })}
                    className={`h-8 w-8 text-xs font-semibold rounded border cursor-pointer ${
                      lane.solo
                        ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0F1115]'
                        : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2]'
                    }`}
                    title="Solo lane"
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateLane(lane.id, { enabled: !lane.enabled })}
                    className={`h-8 px-2.5 text-xs font-medium rounded border cursor-pointer ${
                      lane.enabled
                        ? 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#22C55E]'
                        : 'bg-[#1B1F29] border-[#272C38] text-[#6C7587]'
                    }`}
                  >
                    {lane.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveLane(lane.id)}
                    aria-label={`Delete ${lane.name}`}
                    className="h-8 w-8 inline-flex items-center justify-center rounded border bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#EF4444] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Step grid + Probability / Length / Phase */}
              <div className="px-4 py-3 flex flex-wrap lg:flex-nowrap items-center gap-4">
                <div className="flex-1 grid grid-cols-8 sm:grid-cols-16 gap-1.5 min-w-[260px]">
                  {lane.steps.map((active, idx) => {
                    const outOfRange = idx >= lane.stepCount;
                    const isPlayhead = status.isPlaying && currentStep === idx;
                    const isBeatMarker = idx % 4 === 0;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={outOfRange}
                        onClick={() => onToggleStep(lane.id, idx)}
                        aria-label={`${lane.name} step ${idx + 1}`}
                        className={`h-9 rounded-[4px] border font-mono text-[10px] tabular-nums transition-colors ${
                          outOfRange
                            ? 'bg-[#0F1115]/40 border-[#1C2029] text-[#353C4D] cursor-not-allowed'
                            : active
                              ? isPlayhead
                                ? 'bg-[#FDE68A] border-[#F59E0B] text-[#0F1115] font-semibold cursor-pointer'
                                : 'bg-[#F59E0B] border-[#F59E0B] text-[#0F1115] font-semibold cursor-pointer hover:bg-[#FBBF24]'
                              : isPlayhead
                                ? 'bg-[#2A303E] border-[#F59E0B] text-[#E8ECF2] cursor-pointer'
                                : isBeatMarker
                                  ? 'bg-[#1B1F29] border-[#353C4D] text-[#8C96A8] hover:border-[#F59E0B]/60 cursor-pointer'
                                  : 'bg-[#0F1115] border-[#272C38] text-[#6C7587] hover:border-[#353C4D] cursor-pointer'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                {/* Compact secondary controls */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#8C96A8] shrink-0">
                  <label className="flex items-center gap-1.5">
                    Steps
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={lane.stepCount}
                      onChange={(e) =>
                        onUpdateLane(lane.id, {
                          stepCount: Math.max(1, Math.min(16, Number(e.target.value) || 8)),
                        })
                      }
                      className="w-11 h-7 px-1 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Phase
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={lane.phaseOffsetSteps}
                      onChange={(e) =>
                        onUpdateLane(lane.id, {
                          phaseOffsetSteps: Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-11 h-7 px-1 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Prob
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={lane.probability}
                      onChange={(e) =>
                        onUpdateLane(lane.id, {
                          probability: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-12 h-7 px-1 font-mono bg-[#0F1115] border border-[#272C38] rounded text-[#E8ECF2] text-center tabular-nums"
                    />
                    %
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onFillPattern(lane.id, 'every')}
                      className="h-7 px-2 bg-[#1B1F29] border border-[#272C38] hover:text-[#E8ECF2] rounded cursor-pointer"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => onFillPattern(lane.id, 'alternate')}
                      className="h-7 px-2 bg-[#1B1F29] border border-[#272C38] hover:text-[#E8ECF2] rounded cursor-pointer"
                    >
                      Alt
                    </button>
                    <button
                      type="button"
                      onClick={() => onFillPattern(lane.id, 'clear')}
                      className="h-7 px-2 bg-[#1B1F29] border border-[#272C38] hover:text-[#E8ECF2] rounded cursor-pointer"
                    >
                      Clr
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
