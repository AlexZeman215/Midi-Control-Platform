import React from 'react';
import { RotateCcw } from 'lucide-react';
import { AdvanceSettings, OctaveAdvanceEvery, OctaveAdvanceMode, StereoAdvanceMode } from '../types/sequencer';

interface OctaveStereoBarProps {
  settings: AdvanceSettings;
  liveAutoOctave: number;
  livePan: number; // -1 (L) to +1 (R)
  onChange: (patch: Partial<AdvanceSettings>) => void;
  onResetCycle: () => void;
}

const OCTAVE_LABELS: Record<OctaveAdvanceMode, string> = {
  off: 'Off',
  up1: 'Up +1 (0, +1)',
  up2: 'Up +2 (0, +1, +2)',
  upDown1: 'Bounce ±1',
  upDown2: 'Bounce ±2',
  down1: 'Down −1 (0, −1)',
};

const STEREO_LABELS: Record<StereoAdvanceMode, string> = {
  off: 'Off (Center)',
  alternate: 'Alt L / R',
  sweep: 'Ping-Pong Sweep',
  byOctave: 'By Octave (Low L / High R)',
  random: 'Random Spread',
};

export const OctaveStereoBar: React.FC<OctaveStereoBarProps> = ({
  settings,
  liveAutoOctave,
  livePan,
  onChange,
  onResetCycle,
}) => {
  const panPercent = Math.round(((livePan + 1) / 2) * 100);
  const panLabel =
    Math.abs(livePan) < 0.05
      ? 'C'
      : livePan < 0
        ? `L${Math.round(Math.abs(livePan) * 100)}`
        : `R${Math.round(livePan * 100)}`;

  return (
    <section className="rounded-lg border border-[#252a33] bg-[#14171c] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Octave Advance */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[#d2d6de] whitespace-nowrap">
              Octave Advance
            </h3>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                liveAutoOctave !== 0 ? 'text-[#ff9852]' : 'text-[#7c8494]'
              }`}
            >
              {liveAutoOctave > 0 ? `+${liveAutoOctave}` : liveAutoOctave} Oct
            </span>
          </div>

          <select
            value={settings.octaveMode}
            onChange={(e) => onChange({ octaveMode: e.target.value as OctaveAdvanceMode })}
            aria-label="Octave Advance Mode"
            className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
          >
            {(Object.keys(OCTAVE_LABELS) as OctaveAdvanceMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {OCTAVE_LABELS[mode]}
              </option>
            ))}
          </select>

          <select
            value={settings.octaveEvery}
            onChange={(e) => onChange({ octaveEvery: e.target.value as OctaveAdvanceEvery })}
            disabled={settings.octaveMode === 'off'}
            aria-label="Octave Advance Interval"
            className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none disabled:opacity-45"
          >
            <option value="loop">Per Loop</option>
            <option value="bar">Per Bar (16 steps)</option>
            <option value="step">Per Step</option>
          </select>

          <button
            type="button"
            onClick={onResetCycle}
            title="Reset octave advance back to 0"
            className="flex h-8 items-center gap-1 rounded bg-[#1d222b] px-2.5 text-xs text-[#b5bcc8] transition-colors hover:bg-[#2a313e] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <div className="hidden h-6 w-px bg-[#262c37] xl:block" />

        {/* Stereo Advance */}
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-xs font-semibold text-[#d2d6de] whitespace-nowrap">
            Stereo Advance
          </h3>

          <select
            value={settings.stereoMode}
            onChange={(e) => onChange({ stereoMode: e.target.value as StereoAdvanceMode })}
            aria-label="Stereo Advance Mode"
            className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none"
          >
            {(Object.keys(STEREO_LABELS) as StereoAdvanceMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {STEREO_LABELS[mode]}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8b93a1]">Width</span>
            <input
              type="range"
              min={0}
              max={100}
              disabled={settings.stereoMode === 'off'}
              value={settings.stereoWidth}
              onChange={(e) => onChange({ stereoWidth: Number(e.target.value) })}
              className="studio-slider w-20 disabled:opacity-40"
            />
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[#d2d6de]">
              {settings.stereoWidth}%
            </span>
          </div>

          {/* Live L / R Pan Position Meter */}
          <div className="flex items-center gap-1.5" title={`Live pan position: ${panLabel}`}>
            <span className="font-mono text-[10px] text-[#7c8494]">L</span>
            <div className="relative h-2 w-20 overflow-hidden rounded-full bg-[#101318] ring-1 ring-inset ring-[#262c37]">
              <div className="absolute top-0 left-1/2 h-full w-px bg-[#343c4a]" />
              <div
                className="absolute top-0 h-full w-2.5 -translate-x-1/2 rounded-full bg-[#f07623] transition-transform duration-75"
                style={{ left: `${panPercent}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-[#7c8494]">R</span>
            <span className="w-8 font-mono text-[10px] tabular-nums text-[#c5cbd6]">{panLabel}</span>
          </div>

          <label
            className="flex cursor-pointer items-center gap-1.5 rounded bg-[#1b1f27] px-2 py-1 text-[11px] text-[#b5bcc8] hover:text-white"
            title="Send MIDI CC 10 (Pan) on MIDI Out for stereo synths/DAWs"
          >
            <input
              type="checkbox"
              checked={settings.sendMidiPanCC}
              onChange={(e) => onChange({ sendMidiPanCC: e.target.checked })}
              className="h-3 w-3 accent-[#f07623]"
            />
            CC10
          </label>
        </div>
      </div>
    </section>
  );
};
