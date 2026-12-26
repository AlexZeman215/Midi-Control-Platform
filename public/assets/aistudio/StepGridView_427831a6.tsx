import React from 'react';
import { STEPS_PER_BANK, ScaleId, StepData } from '../types/sequencer';
import { isNoteInScale, midiNoteToName } from '../lib/music';

interface StepGridViewProps {
  steps: StepData[];
  length: number;
  activeBank: number;
  selectedStep: number;
  playheadStep: number;
  rootNote: number;
  scale: ScaleId;
  octaveOffset: number;
  recordMode: boolean;
  onToggleStepActive: (stepIndex: number) => void;
  onSelectStep: (stepIndex: number) => void;
  onUpdateStep: (stepIndex: number, patch: Partial<StepData>) => void;
  onAuditionNote: (note: number, velocity: number, accent?: boolean) => void;
}

export const StepGridView: React.FC<StepGridViewProps> = ({
  steps,
  length,
  activeBank,
  selectedStep,
  playheadStep,
  rootNote,
  scale,
  octaveOffset,
  recordMode,
  onToggleStepActive,
  onSelectStep,
  onUpdateStep,
  onAuditionNote,
}) => {
  const startIdx = activeBank * STEPS_PER_BANK;

  const nudgePitch = (stepIdx: number, delta: number) => {
    const step = steps[stepIdx];
    let nextNote = Math.max(12, Math.min(108, step.note + delta));
    if (scale !== 'chromatic' && Math.abs(delta) === 1) {
      const dir = delta > 0 ? 1 : -1;
      while (nextNote >= 12 && nextNote <= 108 && !isNoteInScale(nextNote, rootNote, scale)) {
        nextNote += dir;
      }
      nextNote = Math.max(12, Math.min(108, nextNote));
    }
    onUpdateStep(stepIdx, { note: nextNote, active: true });
    onAuditionNote(nextNote + octaveOffset * 12, step.velocity, step.accent);
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8 xl:grid-cols-16">
      {Array.from({ length: STEPS_PER_BANK }, (_, offset) => {
        const stepIdx = startIdx + offset;
        const step = steps[stepIdx];
        const isOutOfBounds = stepIdx >= length;
        const isPlayhead = stepIdx === playheadStep;
        const isSelected = stepIdx === selectedStep;
        const isQuarterBeat = offset % 4 === 0;
        const displayNote = midiNoteToName(step.note + octaveOffset * 12);
        const velocityPct = Math.round((step.velocity / 127) * 100);
        const pitchPct = Math.max(6, Math.min(100, Math.round(((step.note - 24) / 60) * 100)));

        return (
          <div
            key={stepIdx}
            onClick={() => onSelectStep(stepIdx)}
            className={`flex flex-col rounded-md border p-2 transition-colors select-none ${
              isPlayhead
                ? 'border-[#ff9852] bg-[#241c17]'
                : isSelected
                  ? recordMode
                    ? 'border-[#e05252] bg-[#22191a]'
                    : 'border-[#f07623]/70 bg-[#1d2129]'
                  : isOutOfBounds
                    ? 'border-[#1d2128] bg-[#101216] opacity-45'
                    : isQuarterBeat
                      ? 'border-[#2d333f] bg-[#181c22]'
                      : 'border-[#232832] bg-[#15181e]'
            }`}
          >
            {/* Step Number */}
            <div className="mb-1.5 flex items-center justify-between">
              <span
                className={`font-mono text-[11px] font-medium tabular-nums ${
                  isPlayhead
                    ? 'text-[#ff9852]'
                    : isQuarterBeat
                      ? 'text-[#c9cfd9]'
                      : 'text-[#777f8e]'
                }`}
              >
                {String(stepIdx + 1).padStart(2, '0')}
              </span>
              {step.ratchet > 1 && step.active && (
                <span className="font-mono text-[10px] font-semibold text-[#ff9852]">
                  {step.ratchet}x
                </span>
              )}
            </div>

            {/* Primary Pad Toggle */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectStep(stepIdx);
                onToggleStepActive(stepIdx);
              }}
              aria-label={`Step ${stepIdx + 1} ${step.active ? 'active' : 'inactive'}`}
              className={`relative mb-2 flex h-12 w-full flex-col items-center justify-center rounded transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f07623] ${
                step.active
                  ? isPlayhead
                    ? 'bg-[#ff9142] text-[#0e1013] shadow-[0_0_14px_rgba(240,118,35,0.45)]'
                    : step.accent
                      ? 'bg-[#f07623] text-[#0e1013]'
                      : 'bg-[#d9691e]/85 text-[#0e1013] hover:bg-[#f07623]'
                  : isPlayhead
                    ? 'bg-[#363d4a] text-[#eceef2]'
                    : 'bg-[#212630] text-[#7c8494] hover:bg-[#2a303c]'
              }`}
            >
              <span className="font-mono text-xs font-semibold tabular-nums">
                {step.active ? displayNote : '—'}
              </span>
              {step.active && step.probability < 100 && (
                <span className="font-mono text-[10px] leading-none opacity-80">
                  {step.probability}%
                </span>
              )}
            </button>

            {/* Direct Note Selector + Step Nudge */}
            <div className="mb-2 flex flex-col gap-1">
              <select
                value={step.note}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const nextNote = Number(e.target.value);
                  onSelectStep(stepIdx);
                  onUpdateStep(stepIdx, { note: nextNote, active: true });
                  onAuditionNote(nextNote + octaveOffset * 12, step.velocity, step.accent);
                }}
                aria-label={`Step ${stepIdx + 1} note`}
                className="h-6 w-full rounded border border-[#2a303c] bg-[#11141a] px-0.5 text-center font-mono text-[10px] font-medium text-[#d8dce4] focus:border-[#f07623] focus:outline-none"
              >
                {Array.from({ length: 73 }, (_, i) => 12 + i).map((n) => (
                  <option key={n} value={n}>
                    {midiNoteToName(n + octaveOffset * 12)}
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    nudgePitch(stepIdx, -1);
                  }}
                  className="flex h-6 flex-1 items-center justify-center rounded bg-[#20252e] font-mono text-xs text-[#c5cbd6] transition-colors hover:bg-[#2d3442] hover:text-white"
                  title="Note down"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    nudgePitch(stepIdx, 1);
                  }}
                  className="flex h-6 flex-1 items-center justify-center rounded bg-[#20252e] font-mono text-xs text-[#c5cbd6] transition-colors hover:bg-[#2d3442] hover:text-white"
                  title="Note up"
                >
                  +
                </button>
              </div>
            </div>

            {/* Pitch & Velocity visual meter */}
            <div className="mb-2 flex h-12 gap-1.5 rounded bg-[#101216] p-1">
              <div
                className="relative flex flex-1 items-end overflow-hidden rounded-[2px] bg-[#1a1e26]"
                title={`Pitch: ${displayNote}`}
              >
                <div
                  className={`w-full rounded-[2px] transition-all ${
                    step.active ? 'bg-[#7d98c4]' : 'bg-[#2a303d]'
                  }`}
                  style={{ height: `${step.active ? pitchPct : 12}%` }}
                />
              </div>
              <div
                className="relative flex flex-1 items-end overflow-hidden rounded-[2px] bg-[#1a1e26]"
                title={`Velocity: ${step.velocity}`}
              >
                <div
                  className={`w-full rounded-[2px] transition-all ${
                    step.active
                      ? step.accent
                        ? 'bg-[#ff9852]'
                        : 'bg-[#f07623]/80'
                      : 'bg-[#2a303d]'
                  }`}
                  style={{ height: `${step.active ? velocityPct : 12}%` }}
                />
              </div>
            </div>

            {/* Step articulation toggles: Tie / Accent / Slide */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateStep(stepIdx, { tie: !step.tie, active: step.active || !step.tie });
                }}
                title="Tie (legato hold into next step)"
                className={`rounded py-1 font-mono text-[10px] font-semibold transition-colors ${
                  step.tie && step.active
                    ? 'bg-[#3b82a6] text-white'
                    : 'bg-[#1f242d] text-[#7c8494] hover:text-[#d2d6de]'
                }`}
              >
                T
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateStep(stepIdx, { accent: !step.accent, active: step.active || !step.accent });
                }}
                title="Accent (velocity and filter punch)"
                className={`rounded py-1 font-mono text-[10px] font-semibold transition-colors ${
                  step.accent && step.active
                    ? 'bg-[#f07623] text-[#0e1013]'
                    : 'bg-[#1f242d] text-[#7c8494] hover:text-[#d2d6de]'
                }`}
              >
                A
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateStep(stepIdx, { slide: !step.slide, active: step.active || !step.slide });
                }}
                title="Slide (portamento glide)"
                className={`rounded py-1 font-mono text-[10px] font-semibold transition-colors ${
                  step.slide && step.active
                    ? 'bg-[#6f9c5d] text-[#0e1013]'
                    : 'bg-[#1f242d] text-[#7c8494] hover:text-[#d2d6de]'
                }`}
              >
                S
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
