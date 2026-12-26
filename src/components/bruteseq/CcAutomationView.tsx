import React, { useCallback, useRef, useState } from 'react';
import {
  Activity,
  Plus,
  Shuffle,
  Trash2,
  TrendingDown,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BRUTE_CC_PRESETS,
  BruteCcLane,
  MAX_BRUTE_CC_LANES,
  STEPS_PER_BRUTE_BANK,
  getCcPresetLabel,
} from '../../types/bruteSeq';

interface CcAutomationViewProps {
  lanes: BruteCcLane[];
  activeBank: number;
  bankStart: number;
  sequenceLength: number;
  playheadStep: number;
  defaultChannel: number;
  lastCcValues: Record<string, number>;
  onAddLane: (cc: number, label?: string) => void;
  onRemoveLane: (laneId: string) => void;
  onUpdateLaneMeta: (
    laneId: string,
    patch: Partial<Pick<BruteCcLane, 'cc' | 'label' | 'muted' | 'smooth' | 'channelOverride'>>
  ) => void;
  onBeginLaneDrag: () => void;
  onPaintLaneStep: (laneId: string, absIdx: number, value: number) => void;
  onToggleLaneStep: (laneId: string, absIdx: number) => void;
  onApplyLaneShape: (
    laneId: string,
    shape: 'rampUp' | 'rampDown' | 'triangle' | 'random' | 'clear'
  ) => void;
}

export const CcAutomationView: React.FC<CcAutomationViewProps> = ({
  lanes,
  activeBank,
  bankStart,
  sequenceLength,
  playheadStep,
  defaultChannel,
  lastCcValues,
  onAddLane,
  onRemoveLane,
  onUpdateLaneMeta,
  onBeginLaneDrag,
  onPaintLaneStep,
  onToggleLaneStep,
  onApplyLaneShape,
}) => {
  const [customCc, setCustomCc] = useState(74);
  const draggingRef = useRef<{ laneId: string; pointerId: number } | null>(null);
  const trackRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const computeValueFromPointer = useCallback((el: HTMLDivElement, clientY: number) => {
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return Math.max(0, Math.min(127, Math.round(ratio * 127)));
  }, []);

  const computeStepFromPointer = useCallback(
    (el: HTMLDivElement, clientX: number) => {
      const rect = el.getBoundingClientRect();
      const frac = Math.max(0, Math.min(0.9999, (clientX - rect.left) / Math.max(1, rect.width)));
      return bankStart + Math.floor(frac * STEPS_PER_BRUTE_BANK);
    },
    [bankStart]
  );

  const handleTrackPointerDown = useCallback(
    (laneId: string, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const el = trackRefs.current[laneId];
      if (!el) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      draggingRef.current = { laneId, pointerId: e.pointerId };
      onBeginLaneDrag();
      const absIdx = computeStepFromPointer(el, e.clientX);
      const val = computeValueFromPointer(el, e.clientY);
      onPaintLaneStep(laneId, absIdx, val);
    },
    [computeStepFromPointer, computeValueFromPointer, onBeginLaneDrag, onPaintLaneStep]
  );

  const handleTrackPointerMove = useCallback(
    (laneId: string, e: React.PointerEvent<HTMLDivElement>) => {
      const active = draggingRef.current;
      if (!active || active.laneId !== laneId || active.pointerId !== e.pointerId) return;
      const el = trackRefs.current[laneId];
      if (!el) return;
      const absIdx = computeStepFromPointer(el, e.clientX);
      const val = computeValueFromPointer(el, e.clientY);
      onPaintLaneStep(laneId, absIdx, val);
    },
    [computeStepFromPointer, computeValueFromPointer, onPaintLaneStep]
  );

  const handleTrackPointerEnd = useCallback(
    (laneId: string, e: React.PointerEvent<HTMLDivElement>) => {
      const active = draggingRef.current;
      if (!active || active.laneId !== laneId) return;
      const el = trackRefs.current[laneId];
      if (el && el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
      draggingRef.current = null;
    },
    []
  );

  const canAddMore = lanes.length < MAX_BRUTE_CC_LANES;

  if (lanes.length === 0) {
    return (
      <section className="rounded-lg border border-[#272C38] bg-[#151820] px-6 py-8">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#272C38] bg-[#0F1115] text-[#38BDF8]">
            <Activity className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#E8ECF2]">CC Automation Lanes</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#8C96A8]">
            Automate hardware synth knobs and DAW MIDI controllers in lockstep with BruteSeq. Add up
            to {MAX_BRUTE_CC_LANES} lanes to draw filter sweeps, resonance spikes, mod wheel curves,
            or expression moves per step.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onAddLane(74, 'Filter Cutoff')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-medium text-[#7DD3FC] hover:bg-[#38BDF8]/25 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Filter Cutoff (CC 74)
            </button>
            <button
              type="button"
              onClick={() => onAddLane(71, 'Resonance')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-3 py-1.5 text-xs font-medium text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#38BDF8]" />
              Resonance (CC 71)
            </button>
            <button
              type="button"
              onClick={() => onAddLane(1, 'Mod Wheel')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-3 py-1.5 text-xs font-medium text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#38BDF8]" />
              Mod Wheel (CC 1)
            </button>
            <button
              type="button"
              onClick={() => onAddLane(11, 'Expression')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-3 py-1.5 text-xs font-medium text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#38BDF8]" />
              Expression (CC 11)
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-[#272C38] bg-[#151820] p-3.5 space-y-3">
      {/* Top Lane Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#272C38]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#E8ECF2]">CC Automation Lanes</span>
          <span className="text-[#4A5366]">·</span>
          <span className="font-mono tabular-nums text-[#8C96A8]">
            {lanes.length}/{MAX_BRUTE_CC_LANES} lanes
          </span>
          <span className="text-[#4A5366]">·</span>
          <span className="text-[#8C96A8]">
            Bank B{activeBank + 1} · Drag across bars to draw · Click bar base to toggle lock
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="bruteseq-new-cc" className="text-[11px] text-[#8C96A8]">
              CC #
            </label>
            <input
              id="bruteseq-new-cc"
              type="number"
              min={0}
              max={127}
              value={customCc}
              onChange={(e) =>
                setCustomCc(Math.max(0, Math.min(127, Number(e.target.value) || 0)))
              }
              className="w-14 rounded border border-[#272C38] bg-[#0F1115] px-2 py-1 font-mono text-[11px] tabular-nums text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
            />
          </div>
          <button
            type="button"
            disabled={!canAddMore}
            onClick={() => onAddLane(customCc, getCcPresetLabel(customCc))}
            className="inline-flex items-center gap-1 rounded border border-[#38BDF8]/50 bg-[#38BDF8]/15 px-2.5 py-1 text-[11px] font-medium text-[#7DD3FC] hover:bg-[#38BDF8]/25 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3 w-3" />
            Add Lane
          </button>
        </div>
      </div>

      {/* Lanes */}
      <div className="divide-y divide-[#272C38]">
        {lanes.map((lane) => {
          const liveVal = lastCcValues[lane.id];
          const activeCount = Array.from({ length: STEPS_PER_BRUTE_BANK }, (_, i) => {
            return lane.steps[bankStart + i]?.active ? 1 : 0;
          }).reduce((a: number, b: number) => a + b, 0);

          return (
            <div key={lane.id} className={`py-3 first:pt-1 last:pb-1 ${lane.muted ? 'opacity-65' : ''}`}>
              {/* Lane Header */}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={BRUTE_CC_PRESETS.some((p) => p.cc === lane.cc) ? lane.cc : 'custom'}
                    onChange={(e) => {
                      if (e.target.value === 'custom') return;
                      const nextCc = Number(e.target.value);
                      onUpdateLaneMeta(lane.id, { cc: nextCc, label: getCcPresetLabel(nextCc) });
                    }}
                    aria-label="Select CC parameter"
                    className="rounded border border-[#2F3646] bg-[#0F1115] px-2 py-1 text-[11px] font-medium text-[#E8ECF2] outline-none focus:border-[#38BDF8]"
                  >
                    {BRUTE_CC_PRESETS.map((p) => (
                      <option key={p.cc} value={p.cc}>
                        CC {p.cc} · {p.label}
                      </option>
                    ))}
                    {!BRUTE_CC_PRESETS.some((p) => p.cc === lane.cc) && (
                      <option value="custom">CC {lane.cc} · Custom</option>
                    )}
                  </select>

                  <input
                    type="number"
                    min={0}
                    max={127}
                    value={lane.cc}
                    onChange={(e) => {
                      const nextCc = Math.max(0, Math.min(127, Number(e.target.value) || 0));
                      onUpdateLaneMeta(lane.id, { cc: nextCc, label: getCcPresetLabel(nextCc) });
                    }}
                    aria-label="Custom CC number"
                    className="w-14 rounded border border-[#272C38] bg-[#0F1115] px-1.5 py-1 font-mono text-[11px] tabular-nums text-[#38BDF8] outline-none focus:border-[#38BDF8]"
                  />

                  <select
                    value={lane.channelOverride ?? ''}
                    onChange={(e) =>
                      onUpdateLaneMeta(lane.id, {
                        channelOverride: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    aria-label="CC lane MIDI channel"
                    className="rounded border border-[#272C38] bg-[#0F1115] px-1.5 py-1 font-mono text-[11px] text-[#C5CBD6] outline-none focus:border-[#F59E0B]"
                  >
                    <option value="">Ch {defaultChannel} (Follow)</option>
                    {Array.from({ length: 16 }, (_, i) => i + 1).map((ch) => (
                      <option key={ch} value={ch}>
                        Ch {ch}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => onUpdateLaneMeta(lane.id, { smooth: !lane.smooth })}
                    title="Stepped sends exact step values. Smooth ramps up to 4 intermediate CC updates between locked points."
                    className={`rounded border px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      lane.smooth
                        ? 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#7DD3FC]'
                        : 'border-[#272C38] bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                    }`}
                  >
                    {lane.smooth ? 'Smooth' : 'Stepped'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateLaneMeta(lane.id, { muted: !lane.muted })}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      lane.muted
                        ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FBBF24]'
                        : 'border-[#272C38] bg-[#1B1F29] text-[#22C55E] hover:bg-[#252B38]'
                    }`}
                  >
                    {lane.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                    {lane.muted ? 'Muted' : 'Active'}
                  </button>

                  <span className="font-mono text-[11px] tabular-nums text-[#8C96A8]">
                    {activeCount}/16 locked
                    {liveVal !== undefined && !lane.muted && (
                      <>
                        {' · '}
                        <span className="text-[#38BDF8]">→ {liveVal}</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Quick Shape Tools */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onApplyLaneShape(lane.id, 'rampUp')}
                    title="Ramp up across active bank (0 to 127)"
                    className="inline-flex items-center gap-1 rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#C5CBD6] hover:bg-[#252B38] hover:text-white cursor-pointer"
                  >
                    <TrendingUp className="h-3 w-3" />
                    Up
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyLaneShape(lane.id, 'rampDown')}
                    title="Ramp down across active bank (127 to 0)"
                    className="inline-flex items-center gap-1 rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#C5CBD6] hover:bg-[#252B38] hover:text-white cursor-pointer"
                  >
                    <TrendingDown className="h-3 w-3" />
                    Down
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyLaneShape(lane.id, 'triangle')}
                    title="Triangle sweep across active bank"
                    className="rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#C5CBD6] hover:bg-[#252B38] hover:text-white cursor-pointer"
                  >
                    Tri
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyLaneShape(lane.id, 'random')}
                    title="Randomize values across active bank"
                    className="inline-flex items-center gap-1 rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#C5CBD6] hover:bg-[#252B38] hover:text-white cursor-pointer"
                  >
                    <Shuffle className="h-3 w-3" />
                    Rand
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyLaneShape(lane.id, 'clear')}
                    title="Clear lock points in active bank"
                    className="inline-flex items-center gap-1 rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#FCA5A5] hover:bg-[#EF4444]/15 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveLane(lane.id)}
                    title={`Remove CC ${lane.cc} lane`}
                    aria-label={`Remove CC ${lane.cc} lane`}
                    className="ml-1 rounded border border-[#272C38] bg-[#1B1F29] p-1 text-[#8C96A8] hover:border-[#EF4444]/50 hover:text-[#FCA5A5] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 16-Step Drag-Paint Bar Area */}
              <div
                ref={(el) => {
                  trackRefs.current[lane.id] = el;
                }}
                onPointerDown={(e) => handleTrackPointerDown(lane.id, e)}
                onPointerMove={(e) => handleTrackPointerMove(lane.id, e)}
                onPointerUp={(e) => handleTrackPointerEnd(lane.id, e)}
                onPointerCancel={(e) => handleTrackPointerEnd(lane.id, e)}
                className="relative grid h-24 grid-cols-16 gap-1 rounded-md border border-[#272C38] bg-[#0C0E12] p-1 select-none touch-none cursor-crosshair"
              >
                {Array.from({ length: STEPS_PER_BRUTE_BANK }, (_, localIdx) => {
                  const absIdx = bankStart + localIdx;
                  const pt = lane.steps[absIdx] ?? { active: false, value: 64 };
                  const pct = Math.max(0, Math.min(100, Math.round((pt.value / 127) * 100)));
                  const isPlayhead = playheadStep === absIdx;
                  const isOutOfBounds = absIdx >= sequenceLength;
                  const isBeat = localIdx % 4 === 0;

                  return (
                    <div
                      key={absIdx}
                      className={`relative flex h-full flex-col justify-end overflow-hidden rounded-sm border transition-colors ${
                        isPlayhead
                          ? 'border-[#F59E0B] bg-[#F59E0B]/10'
                          : isBeat
                            ? 'border-[#2A3140] bg-[#121620]'
                            : 'border-[#1E2330] bg-[#0F1219]'
                      } ${isOutOfBounds ? 'opacity-30' : ''}`}
                    >
                      <div
                        className={`w-full transition-opacity ${
                          pt.active
                            ? lane.muted
                              ? 'bg-[#64748B]/60'
                              : isPlayhead
                                ? 'bg-[#F59E0B]'
                                : 'bg-[#38BDF8]'
                            : 'bg-[#334155]/35'
                        }`}
                        style={{ height: `${Math.max(pt.active ? 4 : 2, pct)}%` }}
                      />
                      <span className="pointer-events-none absolute top-0.5 inset-x-0 text-center font-mono text-[9px] tabular-nums leading-none text-[#9AA3B2]">
                        {pt.active ? pt.value : '·'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Per-Step Lock Toggles */}
              <div className="mt-1 grid grid-cols-16 gap-1 px-1">
                {Array.from({ length: STEPS_PER_BRUTE_BANK }, (_, localIdx) => {
                  const absIdx = bankStart + localIdx;
                  const pt = lane.steps[absIdx] ?? { active: false, value: 64 };
                  const isPlayhead = playheadStep === absIdx;
                  const isOutOfBounds = absIdx >= sequenceLength;
                  return (
                    <button
                      key={absIdx}
                      type="button"
                      onClick={() => onToggleLaneStep(lane.id, absIdx)}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          onBeginLaneDrag();
                          onPaintLaneStep(lane.id, absIdx, Math.min(127, pt.value + 4));
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          onBeginLaneDrag();
                          onPaintLaneStep(lane.id, absIdx, Math.max(0, pt.value - 4));
                        }
                      }}
                      title={`Step ${absIdx + 1}: ${pt.active ? `Locked at ${pt.value}` : 'Off'} (click to toggle, arrow keys to nudge)`}
                      className={`h-5 rounded-sm border font-mono text-[9px] tabular-nums cursor-pointer transition-colors ${
                        isPlayhead
                          ? 'border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/10'
                          : pt.active
                            ? 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#7DD3FC]'
                            : 'border-[#222734] bg-[#0F1115] text-[#64748B] hover:text-[#CBD5E1]'
                      } ${isOutOfBounds ? 'opacity-30' : ''}`}
                    >
                      {absIdx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
