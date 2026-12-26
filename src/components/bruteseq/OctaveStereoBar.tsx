import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  AdvanceSettings,
  OctaveAdvanceEvery,
  OctaveAdvanceMode,
  StereoAdvanceMode,
} from '../../types/bruteSeq';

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
    <section className="rounded-lg border border-[#272C38] bg-[#151820] px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Octave Advance */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[#E8ECF2] whitespace-nowrap">
              Octave Advance
            </h3>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                liveAutoOctave !== 0 ? 'text-[#F59E0B]' : 'text-[#8C96A8]'
              }`}
            >
              {liveAutoOctave > 0 ? `+${liveAutoOctave}` : liveAutoOctave} Oct
            </span>
          </div>

          <select
            value={settings.octaveMode}
            onChange={(e) => onChange({ octaveMode: e.target.value as OctaveAdvanceMode })}
            aria-label="Octave Advance Mode"
            className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2 text-xs text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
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
            className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2 text-xs text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none disabled:opacity-45"
          >
            <option value="loop">Per Loop</option>
            <option value="bar">Per Bar (16 steps)</option>
            <option value="step">Per Step</option>
          </select>

          <button
            type="button"
            onClick={onResetCycle}
            title="Reset octave advance back to 0"
            className="flex h-7 items-center gap-1 rounded border border-[#2F3646] bg-[#1B1F29] px-2 text-[11px] text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <div className="hidden h-5 w-px bg-[#272C38] xl:block" />

        {/* Stereo Advance */}
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-semibold text-[#E8ECF2] whitespace-nowrap">
            Stereo Advance
          </h3>

          <select
            value={settings.stereoMode}
            onChange={(e) => onChange({ stereoMode: e.target.value as StereoAdvanceMode })}
            aria-label="Stereo Advance Mode"
            className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2 text-xs text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
          >
            {(Object.keys(STEREO_LABELS) as StereoAdvanceMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {STEREO_LABELS[mode]}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[#8C96A8]">Width</span>
            <input
              type="range"
              min={0}
              max={100}
              disabled={settings.stereoMode === 'off'}
              value={settings.stereoWidth}
              onChange={(e) => onChange({ stereoWidth: Number(e.target.value) })}
              className="w-20 accent-[#38BDF8] disabled:opacity-40"
            />
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[#E8ECF2]">
              {settings.stereoWidth}%
            </span>
          </div>

          <div className="flex items-center gap-1.5" title={`Live pan position: ${panLabel}`}>
            <span className="font-mono text-[10px] text-[#8C96A8]">L</span>
            <div className="relative h-2 w-20 overflow-hidden rounded-full bg-[#0F1115] border border-[#272C38]">
              <div className="absolute top-0 left-1/2 h-full w-px bg-[#353C4D]" />
              <div
                className="absolute top-0 h-full w-2.5 -translate-x-1/2 rounded-full bg-[#F59E0B] transition-all duration-75"
                style={{ left: `${panPercent}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-[#8C96A8]">R</span>
            <span className="w-8 font-mono text-[10px] tabular-nums text-[#E8ECF2]">{panLabel}</span>
          </div>

          <label
            className="flex cursor-pointer items-center gap-1.5 rounded border border-[#272C38] bg-[#1B1F29] px-2 py-1 text-[11px] text-[#E8ECF2]"
            title="Send MIDI CC 10 (Pan) on active target"
          >
            <input
              type="checkbox"
              checked={settings.sendMidiPanCC}
              onChange={(e) => onChange({ sendMidiPanCC: e.target.checked })}
              className="h-3 w-3 accent-[#F59E0B]"
            />
            CC10
          </label>
        </div>
      </div>
    </section>
  );
};
