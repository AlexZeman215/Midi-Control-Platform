import React, { useMemo } from 'react';
import { RotateCw, X } from 'lucide-react';
import {
  STEPS_PER_BRUTE_BANK,
  generateEuclideanPattern,
} from '../../types/bruteSeq';

export interface EuclideanSettings {
  scope: 'bank' | 'full';
  hits: number;
  steps: number;
  rotate: number;
}

interface EuclideanBarProps {
  settings: EuclideanSettings;
  activeBank: number;
  sequenceLength: number;
  onChange: (next: EuclideanSettings) => void;
  onApplyMask: (pattern: boolean[], scope: 'bank' | 'full') => void;
  onApplyNotes: (pattern: boolean[], scope: 'bank' | 'full') => void;
  onClose: () => void;
}

export const EuclideanBar: React.FC<EuclideanBarProps> = ({
  settings,
  activeBank,
  sequenceLength,
  onChange,
  onApplyMask,
  onApplyNotes,
  onClose,
}) => {
  const effectiveSteps =
    settings.scope === 'bank'
      ? Math.max(1, Math.min(STEPS_PER_BRUTE_BANK, settings.steps))
      : Math.max(1, Math.min(Math.max(1, sequenceLength), settings.steps));

  const effectiveHits = Math.max(0, Math.min(effectiveSteps, settings.hits));
  const effectiveRotate =
    effectiveSteps > 0 ? ((settings.rotate % effectiveSteps) + effectiveSteps) % effectiveSteps : 0;

  const pattern = useMemo(
    () => generateEuclideanPattern(effectiveSteps, effectiveHits, effectiveRotate),
    [effectiveSteps, effectiveHits, effectiveRotate]
  );

  // Build circular ring coordinates for SVG preview
  const ringPoints = useMemo(() => {
    const cx = 36;
    const cy = 36;
    const r = 26;
    const count = Math.min(pattern.length, 32);
    const displayHits =
      pattern.length <= 32
        ? pattern
        : Array.from({ length: count }, (_, i) =>
            pattern[Math.floor((i * pattern.length) / count)]
          );
    return displayHits.map((active, i) => {
      const angle = (i / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      return {
        x: cx + Math.cos(angle) * r,
        y: cy + Math.sin(angle) * r,
        active,
        isDownbeat: i === 0,
      };
    });
  }, [pattern]);

  const activePolygonPoints = useMemo(() => {
    const active = ringPoints.filter((p) => p.active);
    if (active.length < 2) return '';
    return active.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }, [ringPoints]);

  const maxSteps = settings.scope === 'bank' ? STEPS_PER_BRUTE_BANK : Math.max(1, sequenceLength);

  return (
    <section
      aria-label="Euclidean pattern generator"
      className="rounded-lg border border-[#272C38] bg-[#151820] px-4 py-3 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex flex-wrap items-center gap-4">
        {/* Compact Circular Rhythm Preview */}
        <svg
          width="72"
          height="72"
          viewBox="0 0 72 72"
          className="shrink-0"
          aria-hidden="true"
        >
          <circle cx="36" cy="36" r="26" fill="#0F1115" stroke="#272C38" strokeWidth="1" />
          {activePolygonPoints && (
            <polygon
              points={activePolygonPoints}
              fill="rgba(245, 158, 11, 0.12)"
              stroke="rgba(245, 158, 11, 0.55)"
              strokeWidth="1.2"
            />
          )}
          {ringPoints.map((pt, i) => (
            <circle
              key={i}
              cx={pt.x}
              cy={pt.y}
              r={pt.active ? (pt.isDownbeat ? 3.5 : 2.8) : 1.6}
              fill={pt.active ? (pt.isDownbeat ? '#FBBF24' : '#F59E0B') : '#384152'}
            />
          ))}
        </svg>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold text-[#E8ECF2]">Euclidean Generator</h3>
            <span className="text-xs text-[#4A5366]">·</span>
            <span className="font-mono text-xs tabular-nums text-[#F59E0B]">
              {effectiveHits} / {effectiveSteps}
            </span>
            <span className="text-xs text-[#4A5366]">·</span>
            <span className="font-mono text-xs tabular-nums text-[#8C96A8]">
              Rotate {effectiveRotate}
            </span>
            <span className="text-xs text-[#4A5366]">·</span>
            <span className="text-xs text-[#8C96A8]">
              {settings.scope === 'bank' ? `Bank B${activeBank + 1}` : `Full ${sequenceLength} steps`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Scope */}
            <div className="flex items-center rounded border border-[#272C38] overflow-hidden">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...settings,
                    scope: 'bank',
                    steps: Math.min(STEPS_PER_BRUTE_BANK, settings.steps),
                    hits: Math.min(Math.min(STEPS_PER_BRUTE_BANK, settings.steps), settings.hits),
                  })
                }
                className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  settings.scope === 'bank'
                    ? 'bg-[#F59E0B] text-[#0F1115]'
                    : 'bg-[#0F1115] text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                Bank B{activeBank + 1}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...settings,
                    scope: 'full',
                    steps: Math.max(1, sequenceLength),
                    hits: Math.min(Math.max(1, sequenceLength), settings.hits),
                  })
                }
                className={`px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  settings.scope === 'full'
                    ? 'bg-[#F59E0B] text-[#0F1115]'
                    : 'bg-[#0F1115] text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                Full Length
              </button>
            </div>

            {/* Hits */}
            <label className="flex items-center gap-2 text-[11px] text-[#9AA3B2]">
              Hits
              <input
                type="range"
                min={0}
                max={effectiveSteps}
                value={effectiveHits}
                onChange={(e) => onChange({ ...settings, hits: Number(e.target.value) })}
                className="w-20 accent-[#F59E0B] cursor-pointer"
              />
              <span className="w-6 text-right font-mono tabular-nums text-[#E8ECF2]">
                {effectiveHits}
              </span>
            </label>

            {/* Steps */}
            <label className="flex items-center gap-2 text-[11px] text-[#9AA3B2]">
              Steps
              <input
                type="range"
                min={1}
                max={maxSteps}
                value={effectiveSteps}
                onChange={(e) => {
                  const nextSteps = Number(e.target.value);
                  onChange({
                    ...settings,
                    steps: nextSteps,
                    hits: Math.min(nextSteps, settings.hits),
                  });
                }}
                className="w-20 accent-[#38BDF8] cursor-pointer"
              />
              <span className="w-6 text-right font-mono tabular-nums text-[#E8ECF2]">
                {effectiveSteps}
              </span>
            </label>

            {/* Rotate */}
            <label className="flex items-center gap-2 text-[11px] text-[#9AA3B2]">
              <RotateCw className="h-3 w-3 text-[#8C96A8]" />
              <input
                type="range"
                min={0}
                max={Math.max(0, effectiveSteps - 1)}
                value={effectiveRotate}
                onChange={(e) => onChange({ ...settings, rotate: Number(e.target.value) })}
                className="w-16 accent-[#22C55E] cursor-pointer"
              />
              <span className="w-6 text-right font-mono tabular-nums text-[#E8ECF2]">
                {effectiveRotate}
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onApplyMask(pattern, settings.scope)}
          title="Keep your existing melody notes and toggle which steps fire using this Euclidean rhythm"
          className="rounded-md border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-3 py-1.5 text-xs font-semibold text-[#FBBF24] hover:bg-[#F59E0B]/25 cursor-pointer whitespace-nowrap"
        >
          Apply Rhythm
        </button>
        <button
          type="button"
          onClick={() => onApplyNotes(pattern, settings.scope)}
          title="Generate fresh scale-locked notes positioned on this Euclidean rhythm"
          className="rounded-md border border-[#2F3646] bg-[#1B1F29] px-3 py-1.5 text-xs font-medium text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer whitespace-nowrap"
        >
          Apply New Notes
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Euclidean generator"
          className="rounded-md border border-[#272C38] bg-[#0F1115] p-1.5 text-[#8C96A8] hover:text-[#E8ECF2] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
};
