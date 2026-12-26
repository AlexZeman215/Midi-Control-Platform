import React from 'react';
import { ChevronLeft, ChevronRight, PenLine } from 'lucide-react';
import { BruteScaleId, bruteNoteToName, isNoteInScale } from '../../types/bruteSeq';

interface LiveKeyboardBarProps {
  selectedStep: number;
  selectedStepNote: number;
  selectedStepActive: boolean;
  triggeredNote: number | null; // Currently playing sequence note (transposed)
  liveMidiNote: number | null; // Currently pressed note from physical MIDI In
  liveMidiDevice?: string | null;
  octaveOffset: number;
  rootNote: number;
  scale: BruteScaleId;
  baseOctave: number; // Lowest displayed octave (e.g. 2 => C2..E4)
  autoAdvance: boolean;
  midiRecordEnabled: boolean;
  onShiftOctave: (delta: -1 | 1) => void;
  onToggleAutoAdvance: () => void;
  onToggleMidiRecord: () => void;
  onPickNote: (midiNote: number) => void;
}

const BLACK_KEY_PCS = new Set([1, 3, 6, 8, 10]);

export const LiveKeyboardBar: React.FC<LiveKeyboardBarProps> = ({
  selectedStep,
  selectedStepNote,
  selectedStepActive,
  triggeredNote,
  liveMidiNote,
  liveMidiDevice,
  octaveOffset,
  rootNote,
  scale,
  baseOctave,
  autoAdvance,
  midiRecordEnabled,
  onShiftOctave,
  onToggleAutoAdvance,
  onToggleMidiRecord,
  onPickNote,
}) => {
  // Display 2.5 octaves so bass/lead notes fit comfortably without scrolling
  const startMidi = Math.max(12, (baseOctave + 1) * 12);
  const endMidi = Math.min(96, startMidi + 28); // e.g., C2 to E4

  const whiteKeys: number[] = [];
  const blackKeys: Array<{ note: number; whiteIndexBefore: number }> = [];

  for (let n = startMidi; n <= endMidi; n++) {
    const pc = n % 12;
    if (!BLACK_KEY_PCS.has(pc)) {
      whiteKeys.push(n);
    } else {
      blackKeys.push({ note: n, whiteIndexBefore: whiteKeys.length - 1 });
    }
  }

  const effectiveSelectedNote = selectedStepNote + octaveOffset * 12;
  const activeDisplayNote = liveMidiNote ?? triggeredNote;

  return (
    <section
      aria-label="Live note encoding keyboard"
      className="rounded-lg border border-[#272C38] bg-[#151820] p-3.5"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-semibold text-[#E8ECF2]">Live Note Keyboard</h3>
          <span className="text-xs text-[#4A5366]">·</span>
          <span className="text-xs text-[#8C96A8]">
            {midiRecordEnabled ? 'Write armed for' : 'Play freely · Click keys to encode'}{' '}
            <span className="font-mono font-semibold text-[#F59E0B]">
              Step {String(selectedStep + 1).padStart(3, '0')}
            </span>
          </span>
          <span className="text-xs text-[#4A5366]">·</span>
          <span className="font-mono text-xs tabular-nums text-[#D2D6DE]">
            {activeDisplayNote !== null
              ? `${liveMidiNote !== null ? 'MIDI In' : 'Triggered'}: ${bruteNoteToName(activeDisplayNote)}`
              : selectedStepActive
                ? `Selected: ${bruteNoteToName(effectiveSelectedNote)}`
                : 'Selected: Rest'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleMidiRecord}
            aria-pressed={midiRecordEnabled}
            title="When Write is ON, notes played on any connected physical MIDI keyboard record directly into the selected step. Turn OFF to play in tandem without overwriting."
            className={`inline-flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
              midiRecordEnabled
                ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                : 'border-[#272C38] bg-[#0F1115] text-[#8C96A8] hover:text-[#E8ECF2]'
            }`}
          >
            <PenLine className="h-3 w-3" />
            <span>{midiRecordEnabled ? 'Write ON' : 'Write OFF'}</span>
          </button>

          <label className="flex h-7 cursor-pointer items-center gap-1.5 rounded border border-[#272C38] bg-[#0F1115] px-2.5 text-[11px] text-[#C5CBD6] hover:text-white">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={onToggleAutoAdvance}
              className="h-3 w-3 accent-[#F59E0B] cursor-pointer"
            />
            Auto-next step
          </label>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onShiftOctave(-1)}
              className="flex h-7 w-7 items-center justify-center rounded border border-[#272C38] bg-[#0F1115] text-[#9AA3B2] hover:bg-[#1B1F29] hover:text-white cursor-pointer"
              aria-label="Lower keyboard octave"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[66px] text-center font-mono text-[11px] tabular-nums text-[#C5CBD6]">
              {bruteNoteToName(startMidi)}–{bruteNoteToName(endMidi)}
            </span>
            <button
              type="button"
              onClick={() => onShiftOctave(1)}
              className="flex h-7 w-7 items-center justify-center rounded border border-[#272C38] bg-[#0F1115] text-[#9AA3B2] hover:bg-[#1B1F29] hover:text-white cursor-pointer"
              aria-label="Raise keyboard octave"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Interactive Keyboard */}
      <div className="relative h-24 w-full select-none overflow-hidden rounded-md border border-[#272C38] bg-[#0C0E12]">
        {/* White Keys */}
        <div className="flex h-full w-full">
          {whiteKeys.map((midi) => {
            const isTriggered = triggeredNote === midi;
            const isLiveMidi = liveMidiNote === midi;
            const isSelected = selectedStepActive && effectiveSelectedNote === midi;
            const inScale = isNoteInScale(midi - octaveOffset * 12, rootNote, scale);
            const isC = midi % 12 === 0;

            return (
              <button
                key={midi}
                type="button"
                onClick={() => onPickNote(midi - octaveOffset * 12)}
                className={`relative flex h-full flex-1 flex-col items-center justify-end border-r border-[#232833] pb-1.5 transition-colors last:border-r-0 cursor-pointer ${
                  isLiveMidi
                    ? 'bg-[#22C55E] text-[#0F1115]'
                    : isTriggered
                      ? 'bg-[#FF9142] text-[#0F1115]'
                      : isSelected
                        ? 'bg-[#F59E0B]/30 text-[#FDE68A] ring-2 ring-inset ring-[#F59E0B]'
                        : inScale
                          ? 'bg-[#E6E9EF] text-[#2C3340] hover:bg-white'
                          : 'bg-[#BFC5D1] text-[#4C5566] hover:bg-[#D5DAE3]'
                }`}
                title={`Set Step ${selectedStep + 1} to ${bruteNoteToName(midi)}`}
              >
                <span
                  className={`font-mono text-[10px] leading-none ${
                    isC || isSelected || isTriggered || isLiveMidi
                      ? 'font-semibold'
                      : 'opacity-55'
                  }`}
                >
                  {isC || isTriggered || isLiveMidi || isSelected
                    ? bruteNoteToName(midi)
                    : bruteNoteToName(midi).replace(/\d+$/, '')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Black Keys */}
        {blackKeys.map(({ note: midi, whiteIndexBefore }) => {
          const whitePct = 100 / whiteKeys.length;
          const leftPct = (whiteIndexBefore + 1) * whitePct;
          const widthPct = whitePct * 0.62;
          const isTriggered = triggeredNote === midi;
          const isLiveMidi = liveMidiNote === midi;
          const isSelected = selectedStepActive && effectiveSelectedNote === midi;

          return (
            <button
              key={midi}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPickNote(midi - octaveOffset * 12);
              }}
              style={{
                left: `${leftPct - widthPct / 2}%`,
                width: `${widthPct}%`,
              }}
              title={`Set Step ${selectedStep + 1} to ${bruteNoteToName(midi)}`}
              className={`absolute top-0 z-10 flex h-[58%] flex-col items-center justify-end rounded-b-[4px] border border-[#0C0E12] pb-1 transition-colors cursor-pointer ${
                isLiveMidi
                  ? 'bg-[#22C55E] text-[#0F1115]'
                  : isTriggered
                    ? 'bg-[#FF9142] text-[#0F1115]'
                    : isSelected
                      ? 'bg-[#F59E0B] text-[#0F1115]'
                      : 'bg-[#1B1F29] text-[#9AA3B2] hover:bg-[#2A303E]'
              }`}
            >
              {(isTriggered || isLiveMidi || isSelected) && (
                <span className="font-mono text-[9px] font-semibold leading-none">
                  {bruteNoteToName(midi)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Compact color legend */}
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-[#8C96A8]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#FF9142]" />
          Sequence triggered note
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#F59E0B]/40 ring-1 ring-[#F59E0B]" />
          Selected step note (Step {selectedStep + 1})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#22C55E]" />
          {liveMidiDevice ? `MIDI In: ${liveMidiDevice}` : 'Hardware MIDI input key'}
        </span>
      </div>
    </section>
  );
};
