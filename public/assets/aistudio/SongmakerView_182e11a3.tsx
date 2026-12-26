import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  GripVertical,
  Layers,
  Play,
  Plus,
  Repeat,
  Save,
  Search,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DIVISION_MULTIPLIERS,
  STEPS_PER_BANK,
  SequencePreset,
  SongArrangement,
  SongClip,
  TOTAL_BANKS,
  normalizeBankOctaves,
} from '../types/sequencer';
import { midiNoteToName } from '../lib/music';
import { SongPlayhead } from '../lib/songEngine';

const CLIP_COLORS = [
  {
    border: 'border-[#f07623]/65',
    bar: 'bg-[#f07623]',
    text: 'text-[#ff9e5a]',
    bg: 'bg-[#261a12]',
    noteFill: 'bg-[#f07623]/70',
    glow: 'ring-[#f07623]',
  },
  {
    border: 'border-[#5a9bd4]/60',
    bar: 'bg-[#5a9bd4]',
    text: 'text-[#8ec4f0]',
    bg: 'bg-[#15202b]',
    noteFill: 'bg-[#5a9bd4]/75',
    glow: 'ring-[#5a9bd4]',
  },
  {
    border: 'border-[#6db878]/60',
    bar: 'bg-[#6db878]',
    text: 'text-[#9de0a7]',
    bg: 'bg-[#162418]',
    noteFill: 'bg-[#6db878]/75',
    glow: 'ring-[#6db878]',
  },
  {
    border: 'border-[#c48ce0]/60',
    bar: 'bg-[#c48ce0]',
    text: 'text-[#dfb5f5]',
    bg: 'bg-[#211828]',
    noteFill: 'bg-[#c48ce0]/75',
    glow: 'ring-[#c48ce0]',
  },
  {
    border: 'border-[#e0b85a]/60',
    bar: 'bg-[#e0b85a]',
    text: 'text-[#f3d485]',
    bg: 'bg-[#262012]',
    noteFill: 'bg-[#e0b85a]/75',
    glow: 'ring-[#e0b85a]',
  },
  {
    border: 'border-[#6ec2b8]/60',
    bar: 'bg-[#6ec2b8]',
    text: 'text-[#98ded5]',
    bg: 'bg-[#142322]',
    noteFill: 'bg-[#6ec2b8]/75',
    glow: 'ring-[#6ec2b8]',
  },
];

function getPresetColorIndex(presetId: string): number {
  let hash = 0;
  for (let i = 0; i < presetId.length; i++) {
    hash = (hash * 31 + presetId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % CLIP_COLORS.length;
}

interface SongmakerViewProps {
  song: SongArrangement;
  savedSongs: SongArrangement[];
  currentSessionPreset: SequencePreset;
  userPresets: SequencePreset[];
  factoryPresets: SequencePreset[];
  isPlaying: boolean;
  playhead: SongPlayhead | null;
  onUpdateSong: (patch: Partial<SongArrangement>) => void;
  onSaveSong: () => void;
  onNewSong: () => void;
  onLoadSong: (song: SongArrangement) => void;
  onDeleteSong: (id: string) => void;
  onAddClip: (preset: SequencePreset, startBank?: number) => void;
  onInsertClipAt: (preset: SequencePreset, atIndex: number, startBank?: number) => void;
  onReorderClip: (fromIndex: number, toIndex: number) => void;
  onUpdateClip: (clipId: string, patch: Partial<SongClip>) => void;
  onMoveClip: (index: number, delta: -1 | 1) => void;
  onDuplicateClip: (index: number) => void;
  onRemoveClip: (clipId: string) => void;
  onClearSongClips: () => void;
  onPlayFrom: (clipIndex: number) => void;
  onStop: () => void;
  onLoadClipToEditor: (clip: SongClip) => void;
  onMergeIntoEditor: () => void;
  onExportSongMidi: () => void;
}

type ArmedItem = {
  preset: SequencePreset;
  startBank?: number;
  label: string;
};

type DragPayload =
  | { kind: 'library'; presetId: string; source: 'current' | 'user' | 'factory'; startBank?: number }
  | { kind: 'clip'; fromIndex: number };

const DRAG_MIME = 'application/x-bruteseq-song-item';

function getClipStepLength(clip: SongClip): number {
  if (clip.startBank !== undefined) {
    const end = clip.endBank ?? clip.startBank;
    return (Math.max(clip.startBank, end) - clip.startBank + 1) * STEPS_PER_BANK;
  }
  return Math.max(1, Math.min(128, clip.snapshot.length));
}

function formatTotalDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Compact step pitch contour preview inside menu items and grid blocks. */
const MiniContour: React.FC<{
  preset: SequencePreset;
  startBank?: number;
  fillClass: string;
  bars?: number;
  heightClass?: string;
}> = ({ preset, startBank, fillClass, bars = 16, heightClass = 'h-5' }) => {
  const start = startBank !== undefined ? startBank * STEPS_PER_BANK : 0;
  const len =
    startBank !== undefined
      ? STEPS_PER_BANK
      : Math.max(1, Math.min(128, preset.length));
  const slice = preset.steps.slice(start, start + len);
  const activeNotes = slice.filter((s) => s.active).map((s) => s.note);
  const minNote = activeNotes.length > 0 ? Math.min(...activeNotes) : 36;
  const maxNote = activeNotes.length > 0 ? Math.max(...activeNotes) : 60;
  const span = Math.max(12, maxNote - minNote);

  const buckets = Array.from({ length: bars }, (_, b) => {
    const sIdx = Math.floor((b / bars) * len);
    const eIdx = Math.max(sIdx + 1, Math.floor(((b + 1) / bars) * len));
    let best: number | null = null;
    for (let i = sIdx; i < eIdx && i < slice.length; i++) {
      if (slice[i]?.active) {
        best = slice[i].note;
        break;
      }
    }
    return best;
  });

  return (
    <div className={`flex w-full items-end gap-[2px] ${heightClass}`} aria-hidden="true">
      {buckets.map((note, i) => {
        if (note === null) {
          return <span key={i} className="h-[2px] flex-1 rounded-sm bg-white/10" />;
        }
        const pct = Math.max(22, Math.min(100, Math.round(((note - minNote) / span) * 78) + 22));
        return (
          <span
            key={i}
            style={{ height: `${pct}%` }}
            className={`flex-1 rounded-[1px] ${fillClass}`}
          />
        );
      })}
    </div>
  );
};

export const SongmakerView: React.FC<SongmakerViewProps> = ({
  song,
  savedSongs,
  currentSessionPreset,
  userPresets,
  factoryPresets,
  isPlaying,
  playhead,
  onUpdateSong,
  onSaveSong,
  onNewSong,
  onLoadSong,
  onDeleteSong,
  onAddClip,
  onInsertClipAt,
  onReorderClip,
  onUpdateClip,
  onMoveClip,
  onDuplicateClip,
  onRemoveClip,
  onClearSongClips,
  onPlayFrom,
  onStop,
  onLoadClipToEditor,
  onMergeIntoEditor,
  onExportSongMidi,
}) => {
  const [libraryFilter, setLibraryFilter] = useState<'saved' | 'factory' | 'all'>('saved');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPresetId, setExpandedPresetId] = useState<string | null>(null);
  const [armedItem, setArmedItem] = useState<ArmedItem | null>(null);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [extraRows, setExtraRows] = useState(0);
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);
  const [draggingClipIdx, setDraggingClipIdx] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const stats = useMemo(() => {
    let totalSteps = 0;
    let totalSec = 0;
    let activeClips = 0;
    for (const clip of song.clips) {
      if (clip.muted) continue;
      activeClips++;
      const clipSteps = getClipStepLength(clip) * Math.max(1, clip.repeats);
      totalSteps += clipSteps;
      const bpm = Math.max(30, Math.min(300, song.useClipBpm ? clip.snapshot.bpm : song.bpm));
      const beatSec = 60 / bpm;
      totalSec += clipSteps * beatSec * DIVISION_MULTIPLIERS[clip.snapshot.division];
    }
    return {
      activeClips,
      totalSteps,
      totalBars: totalSteps / 16,
      totalSec,
    };
  }, [song]);

  // All entries shown in the left menu toolbar
  const libraryEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{ preset: SequencePreset; source: 'current' | 'user' | 'factory'; displayKey: string }> = [];

    if (libraryFilter === 'saved' || libraryFilter === 'all') {
      list.push({
        preset: currentSessionPreset,
        source: 'current',
        displayKey: '__current__',
      });
      for (const p of userPresets) {
        list.push({ preset: p, source: 'user', displayKey: `user:${p.id}` });
      }
    }
    if (libraryFilter === 'factory' || libraryFilter === 'all') {
      for (const p of factoryPresets) {
        list.push({ preset: p, source: 'factory', displayKey: `factory:${p.id}` });
      }
    }

    if (!q) return list;
    return list.filter((e) => e.preset.name.toLowerCase().includes(q));
  }, [libraryFilter, searchQuery, currentSessionPreset, userPresets, factoryPresets]);

  // Calculate total grid slots (always multiples of 4, at least 16, always room for 4 empty drop slots)
  const totalSlots = useMemo(() => {
    const baseMin = 16;
    const needed = Math.ceil((song.clips.length + 1) / 4) * 4;
    return Math.max(baseMin, needed) + extraRows * 4;
  }, [song.clips.length, extraRows]);

  const selectedClipIndex = useMemo(
    () => (selectedClipId ? song.clips.findIndex((c) => c.id === selectedClipId) : -1),
    [selectedClipId, song.clips]
  );
  const selectedClip = selectedClipIndex >= 0 ? song.clips[selectedClipIndex] : null;
  const hasActiveClips = stats.activeClips > 0;

  const resolvePresetFromPayload = (payload: DragPayload): SequencePreset | null => {
    if (payload.kind !== 'library') return null;
    if (payload.source === 'current') return currentSessionPreset;
    if (payload.source === 'user') {
      return userPresets.find((p) => p.id === payload.presetId) ?? null;
    }
    return factoryPresets.find((p) => p.id === payload.presetId) ?? null;
  };

  const handleDragStartLibrary = (
    e: React.DragEvent,
    source: 'current' | 'user' | 'factory',
    preset: SequencePreset,
    startBank?: number
  ) => {
    const payload: DragPayload = {
      kind: 'library',
      presetId: preset.id,
      source,
      startBank,
    };
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', preset.name);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragStartClip = (e: React.DragEvent, fromIndex: number) => {
    const payload: DragPayload = { kind: 'clip', fromIndex };
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', song.clips[fromIndex]?.label ?? 'Clip');
    e.dataTransfer.effectAllowed = 'move';
    setDraggingClipIdx(fromIndex);
  };

  const handleDropOnSlot = (e: React.DragEvent, slotIdx: number) => {
    e.preventDefault();
    setDragOverSlot(null);
    setDraggingClipIdx(null);

    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    let payload: DragPayload;
    try {
      payload = JSON.parse(raw) as DragPayload;
    } catch {
      return;
    }

    if (payload.kind === 'library') {
      const preset = resolvePresetFromPayload(payload);
      if (!preset) return;
      if (slotIdx < song.clips.length) {
        onInsertClipAt(preset, slotIdx, payload.startBank);
      } else {
        onAddClip(preset, payload.startBank);
      }
    } else if (payload.kind === 'clip') {
      const targetIdx = Math.min(slotIdx, song.clips.length - 1);
      if (targetIdx >= 0 && payload.fromIndex !== targetIdx) {
        onReorderClip(payload.fromIndex, targetIdx);
      }
    }
  };

  const handleEmptySlotClick = () => {
    if (!armedItem) return;
    onAddClip(armedItem.preset, armedItem.startBank);
  };

  const toggleArm = (preset: SequencePreset, label: string, startBank?: number) => {
    setArmedItem((prev) =>
      prev && prev.preset.id === preset.id && prev.startBank === startBank && prev.label === label
        ? null
        : { preset, startBank, label }
    );
  };

  return (
    <section className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
      {/* LEFT MENU TOOLBAR: Saved Sequences & 16-Step Boxes */}
      <aside className="flex w-full shrink-0 flex-col rounded-lg border border-[#252a33] bg-[#14171c] lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-92px)] lg:w-[276px] xl:w-[296px]">
        <div className="border-b border-[#20252e] p-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#eceef2]">
              Sequences
            </h2>
            <span className="font-mono text-[10px] tabular-nums text-[#7d8696]">
              {userPresets.length} saved
            </span>
          </div>

          {/* Filter tabs */}
          <div className="mt-2.5 grid grid-cols-3 rounded-md border border-[#252b36] bg-[#0f1216] p-0.5 text-[11px]">
            {(
              [
                ['saved', `Saved (${userPresets.length + 1})`],
                ['factory', `Factory (${factoryPresets.length})`],
                ['all', 'All'],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLibraryFilter(key)}
                className={`rounded px-1.5 py-1 font-medium transition-colors ${
                  libraryFilter === key
                    ? 'bg-[#262c38] text-[#eceef2]'
                    : 'text-[#848d9c] hover:text-[#cfd4de]'
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7382]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter sequences..."
              className="h-8 w-full rounded-md border border-[#252b36] bg-[#0f1216] pl-8 pr-7 text-xs text-[#eceef2] placeholder:text-[#666e7d] focus:border-[#f07623] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7d8696] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {armedItem ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[#f07623]/55 bg-[#2a1d14] px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wide text-[#ff9e5a]">
                  Click a grid slot to place
                </div>
                <div className="truncate text-xs font-semibold text-[#eceef2]">
                  {armedItem.label}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArmedItem(null)}
                className="shrink-0 rounded p-0.5 text-[#ffb074] hover:bg-[#3d2819] hover:text-white"
                title="Cancel click-to-place"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-[#7d8696]">
              Drag onto the grid, or click to select & place.
            </p>
          )}
        </div>

        {/* Scrollable Sequence Menu List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {libraryEntries.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#272e3a] bg-[#0f1216] px-3 py-6 text-center text-xs text-[#7d8696]">
              No matching sequences.
            </div>
          ) : (
            libraryEntries.map(({ preset, source, displayKey }) => {
              const isExpanded = expandedPresetId === displayKey;
              const colorIdx = getPresetColorIndex(preset.id);
              const palette = CLIP_COLORS[colorIdx];
              const isArmedFull =
                armedItem !== null &&
                armedItem.preset.id === preset.id &&
                armedItem.startBank === undefined &&
                armedItem.label === (source === 'current' ? `${preset.name} (Live)` : preset.name);
              const bankOcts = normalizeBankOctaves(preset.bankOctaves);
              const totalBoxCount = Math.ceil(preset.length / STEPS_PER_BANK);
              const label = source === 'current' ? `${preset.name} (Live)` : preset.name;

              return (
                <div
                  key={displayKey}
                  className={`rounded-md border transition-colors ${
                    isArmedFull
                      ? 'border-[#f07623] bg-[#241a13]'
                      : 'border-[#232934] bg-[#101318] hover:border-[#343d4d]'
                  }`}
                >
                  <div
                    draggable
                    onDragStart={(e) => handleDragStartLibrary(e, source, preset)}
                    className="flex cursor-grab items-center gap-1.5 p-2 active:cursor-grabbing"
                  >
                    <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#525a68]" />

                    <button
                      type="button"
                      onClick={() => toggleArm(preset, label)}
                      className="min-w-0 flex-1 text-left"
                      title="Click to arm for click-and-place, or drag directly onto the song grid"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${palette.bar}`} />
                        <span className="truncate text-xs font-semibold text-[#eceef2]">
                          {preset.name}
                        </span>
                        {source === 'current' && (
                          <span className="shrink-0 rounded bg-[#2a1d14] px-1 py-0.2 font-mono text-[9px] font-medium text-[#ff9e5a]">
                            LIVE
                          </span>
                        )}
                        {source === 'factory' && (
                          <span className="shrink-0 rounded bg-[#1b2029] px-1 py-0.2 font-mono text-[9px] text-[#7d8696]">
                            FCT
                          </span>
                        )}
                      </div>

                      <div className="mt-1">
                        <MiniContour
                          preset={preset}
                          fillClass={palette.noteFill}
                          bars={16}
                          heightClass="h-3.5"
                        />
                      </div>

                      <div className="mt-1 font-mono text-[10px] tabular-nums text-[#7d8696]">
                        {preset.length}st · {preset.bpm} BPM · {preset.division}
                      </div>
                    </button>

                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddClip(preset);
                        }}
                        title="Append to end of song grid"
                        className="flex h-6 w-6 items-center justify-center rounded border border-[#2f3644] bg-[#1a1f28] text-[#dce1ea] hover:border-[#f07623] hover:text-[#ff9e5a]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedPresetId(isExpanded ? null : displayKey);
                        }}
                        title="Expand individual 16-step boxes (B1–B8)"
                        className="flex h-5 w-6 items-center justify-center rounded text-[#7d8696] hover:bg-[#1f2530] hover:text-[#eceef2]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable 16-Step Box Chips */}
                  {isExpanded && (
                    <div className="grid grid-cols-4 gap-1 border-t border-[#1e232c] p-2">
                      {Array.from({ length: TOTAL_BANKS }, (_, bIdx) => {
                        const start = bIdx * STEPS_PER_BANK;
                        const activeCount = preset.steps
                          .slice(start, start + STEPS_PER_BANK)
                          .filter((s) => s.active).length;
                        const beyondLen = bIdx >= totalBoxCount;
                        const bOct = bankOcts[bIdx];
                        const boxLabel = `${preset.name} · B${bIdx + 1}`;
                        const isArmedBox =
                          armedItem !== null &&
                          armedItem.preset.id === preset.id &&
                          armedItem.startBank === bIdx;

                        return (
                          <button
                            key={bIdx}
                            type="button"
                            draggable
                            onDragStart={(e) => handleDragStartLibrary(e, source, preset, bIdx)}
                            onClick={() => toggleArm(preset, boxLabel, bIdx)}
                            onDoubleClick={() => onAddClip(preset, bIdx)}
                            title={`Drag or click to place Box ${bIdx + 1} (${start + 1}–${start + 16}) · ${activeCount} notes · Oct ${bOct > 0 ? `+${bOct}` : bOct} (double-click to append)`}
                            className={`flex cursor-grab flex-col items-center rounded border px-1 py-1 font-mono text-[10px] transition-colors active:cursor-grabbing ${
                              isArmedBox
                                ? 'border-[#f07623] bg-[#2a1d14] text-[#ffb074]'
                                : beyondLen && activeCount === 0
                                  ? 'border-[#1f242c] bg-[#0e1014] text-[#555e6d] hover:border-[#353c49] hover:text-[#b5bcc8]'
                                  : 'border-[#2b323f] bg-[#171b22] text-[#c5cbd6] hover:border-[#f07623]/70 hover:text-[#ff9e5a]'
                            }`}
                          >
                            <span className="font-semibold">B{bIdx + 1}</span>
                            <span className="text-[9px] text-[#7d8696]">
                              {activeCount}n{bOct !== 0 ? ` ${bOct > 0 ? `+${bOct}` : bOct}o` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT WORKSPACE: Song Controls + Drag & Drop Grid + Selected Clip Inspector */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* Compact Song Header & Transport */}
        <div className="rounded-lg border border-[#252a33] bg-[#14171c] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <label
                htmlFor="song-title-input"
                className="text-[11px] font-medium uppercase tracking-wider text-[#7d8696]"
              >
                Song
              </label>
              <input
                id="song-title-input"
                type="text"
                value={song.name}
                maxLength={48}
                onChange={(e) => onUpdateSong({ name: e.target.value })}
                className="h-9 min-w-[160px] flex-1 rounded-md border border-[#2a303c] bg-[#0f1216] px-3 text-sm font-semibold text-[#eceef2] focus:border-[#f07623] focus:outline-none sm:max-w-[260px]"
              />

              {savedSongs.length > 0 && (
                <select
                  aria-label="Load saved song"
                  value=""
                  onChange={(e) => {
                    const found = savedSongs.find((s) => s.id === e.target.value);
                    if (found) onLoadSong(found);
                  }}
                  className="h-9 rounded-md border border-[#2a303c] bg-[#0f1216] px-2.5 text-xs text-[#c5cbd6] focus:border-[#f07623] focus:outline-none"
                >
                  <option value="">Load ({savedSongs.length})...</option>
                  {savedSongs.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.clips.length})
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={onSaveSong}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2f3644] bg-[#1b2029] px-3 text-xs font-semibold text-[#dce1ea] hover:bg-[#252b37] hover:text-white"
              >
                <Save className="h-3.5 w-3.5" />
                Save
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewSong();
                  setSelectedClipId(null);
                  setExtraRows(0);
                }}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2f3644] bg-[#1b2029] px-2.5 text-xs font-medium text-[#b8c0cf] hover:bg-[#252b37] hover:text-white"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                New
              </button>

              {savedSongs.some((s) => s.id === song.id) && (
                <button
                  type="button"
                  onClick={() => onDeleteSong(song.id)}
                  title="Delete this saved song"
                  className="flex h-9 w-9 items-center justify-center rounded-md text-[#7d8696] hover:bg-[#2a1a1a] hover:text-[#f7a8a5]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!hasActiveClips && !isPlaying}
                onClick={() => (isPlaying ? onStop() : onPlayFrom(0))}
                className={`flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-4 text-xs font-semibold transition-colors disabled:opacity-40 ${
                  isPlaying
                    ? 'bg-[#f07623] text-[#0e1013] hover:bg-[#ff8c3a]'
                    : 'bg-[#eceef2] text-[#0e1013] hover:bg-white'
                }`}
              >
                {isPlaying ? (
                  <Square className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                {isPlaying ? 'Stop Song' : 'Play Song'}
              </button>

              <button
                type="button"
                disabled={!hasActiveClips}
                onClick={onMergeIntoEditor}
                title="Merge active clips (up to 128 steps / 8 boxes) into the Step Grid editor"
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2f3644] bg-[#1b2029] px-3 text-xs font-medium text-[#dce1ea] hover:border-[#f07623]/60 hover:text-[#ff9e5a] disabled:opacity-40"
              >
                <Layers className="h-3.5 w-3.5" />
                Merge → 128
              </button>

              <button
                type="button"
                disabled={!hasActiveClips}
                onClick={onExportSongMidi}
                className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#f07623]/60 bg-[#2a1d14] px-3 text-xs font-semibold text-[#ffb074] hover:border-[#f07623] hover:bg-[#382518] hover:text-white disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export .MID
              </button>
            </div>
          </div>

          {/* Timing & Stats Strip */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#20252e] pt-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#9aa2b1]">Song BPM</span>
                <input
                  type="number"
                  min={30}
                  max={300}
                  disabled={song.useClipBpm}
                  value={song.bpm}
                  onChange={(e) =>
                    onUpdateSong({
                      bpm: Math.max(30, Math.min(300, Number(e.target.value) || 120)),
                    })
                  }
                  className="h-7 w-16 rounded border border-[#2a303c] bg-[#0f1216] text-center font-mono text-xs font-semibold tabular-nums text-[#eceef2] focus:border-[#f07623] focus:outline-none disabled:opacity-40"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#b5bcc8]">
                <input
                  type="checkbox"
                  checked={song.useClipBpm}
                  onChange={(e) => onUpdateSong({ useClipBpm: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#f07623]"
                />
                Use clip BPM
              </label>

              <button
                type="button"
                onClick={() => onUpdateSong({ loopSong: !song.loopSong })}
                className={`flex h-7 items-center gap-1.5 rounded border px-2.5 text-xs font-medium transition-colors ${
                  song.loopSong
                    ? 'border-[#f07623]/60 bg-[#2a1d14] text-[#ffb074]'
                    : 'border-[#2a303c] bg-[#181c23] text-[#8b93a1] hover:text-white'
                }`}
              >
                <Repeat className="h-3 w-3" />
                Loop: {song.loopSong ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-[#9aa2b1]">
              <span>{stats.activeClips} clips</span>
              <span aria-hidden="true">·</span>
              <span>
                {stats.totalBars % 1 === 0 ? stats.totalBars : stats.totalBars.toFixed(1)} bars
              </span>
              <span aria-hidden="true">·</span>
              <span>{stats.totalSteps} st</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#eceef2]">~{formatTotalDuration(stats.totalSec)}</span>
              {playhead && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#ff9e5a]">
                    {playhead.note !== null ? midiNoteToName(playhead.note) : 'Rest'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* DRAG & DROP SONG ARRANGEMENT GRID */}
        <div className="rounded-lg border border-[#252a33] bg-[#14171c] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#eceef2]">
                Song Grid
              </h2>
              <p className="mt-0.5 text-[11px] text-[#7d8696]">
                Drag sequences from the left menu into any slot, or drag placed tiles to reorder.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExtraRows((r) => r + 1)}
                className="flex h-7 items-center gap-1 rounded border border-[#2a303c] bg-[#181c23] px-2.5 text-[11px] font-medium text-[#c5cbd6] hover:border-[#3c4556] hover:text-white"
              >
                <Plus className="h-3 w-3" />
                Add Row
              </button>

              {song.clips.length > 0 && !confirmClear && (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-7 rounded border border-[#2a303c] bg-[#181c23] px-2.5 text-[11px] font-medium text-[#9aa2b1] hover:border-[#6e3a3a] hover:text-[#f7a8a5]"
                >
                  Clear Grid
                </button>
              )}

              {confirmClear && (
                <div className="flex items-center gap-1.5 rounded border border-[#6e3a3a] bg-[#2a1a1a] px-2 py-0.5 text-[11px]">
                  <span className="text-[#f7a8a5]">Clear all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearSongClips();
                      setSelectedClipId(null);
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-white hover:underline"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-[#b5bcc8] hover:text-white"
                  >
                    No
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: totalSlots }, (_, slotIdx) => {
              const clip = song.clips[slotIdx];
              const isDropTarget = dragOverSlot === slotIdx;

              if (!clip) {
                const isNextEmpty = slotIdx === song.clips.length;
                return (
                  <button
                    key={`empty-${slotIdx}`}
                    type="button"
                    onClick={handleEmptySlotClick}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragOverSlot !== slotIdx) setDragOverSlot(slotIdx);
                    }}
                    onDragLeave={() => {
                      if (dragOverSlot === slotIdx) setDragOverSlot(null);
                    }}
                    onDrop={(e) => handleDropOnSlot(e, slotIdx)}
                    className={`group flex min-h-[104px] flex-col items-start justify-between rounded-lg border border-dashed p-2.5 text-left transition-colors ${
                      isDropTarget
                        ? 'border-[#f07623] bg-[#2a1d14]/70'
                        : armedItem
                          ? 'cursor-pointer border-[#f07623]/45 bg-[#171412] hover:border-[#f07623] hover:bg-[#241a13]'
                          : 'cursor-default border-[#262d39] bg-[#0f1216] hover:border-[#343d4d]'
                    }`}
                  >
                    <span className="font-mono text-[10px] tabular-nums text-[#525b6b]">
                      {String(slotIdx + 1).padStart(2, '0')}
                    </span>
                    <div className="w-full text-center">
                      {isDropTarget ? (
                        <span className="text-[11px] font-medium text-[#ff9e5a]">Drop here</span>
                      ) : armedItem ? (
                        <span className="text-[11px] font-medium text-[#ffb074]/90 group-hover:text-[#ff9e5a]">
                          + Place {armedItem.label.length > 14 ? 'clip' : armedItem.label}
                        </span>
                      ) : isNextEmpty ? (
                        <span className="text-[11px] text-[#667080]">Drop sequence</span>
                      ) : (
                        <span className="text-[11px] text-[#3a414e]">Empty</span>
                      )}
                    </div>
                    <span className="h-1" />
                  </button>
                );
              }

              const colorIdx = getPresetColorIndex(clip.presetId);
              const palette = CLIP_COLORS[colorIdx];
              const isPlayingHere = playhead?.clipId === clip.id;
              const isSelected = selectedClipId === clip.id;
              const clipSteps = getClipStepLength(clip) * Math.max(1, clip.repeats);
              const totalBarsText =
                clipSteps / 16 >= 1
                  ? `${(clipSteps / 16).toFixed(clipSteps % 16 === 0 ? 0 : 1)}b`
                  : `${clipSteps}st`;
              const stepProgressPct =
                isPlayingHere && playhead
                  ? ((playhead.repeatIndex * playhead.totalClipSteps + playhead.stepInClip + 1) /
                      Math.max(1, clipSteps)) *
                    100
                  : 0;

              return (
                <div
                  key={clip.id}
                  draggable
                  onDragStart={(e) => handleDragStartClip(e, slotIdx)}
                  onDragEnd={() => {
                    setDraggingClipIdx(null);
                    setDragOverSlot(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverSlot !== slotIdx) setDragOverSlot(slotIdx);
                  }}
                  onDragLeave={() => {
                    if (dragOverSlot === slotIdx) setDragOverSlot(null);
                  }}
                  onDrop={(e) => handleDropOnSlot(e, slotIdx)}
                  onClick={() => setSelectedClipId(clip.id)}
                  className={`group relative flex min-h-[104px] cursor-grab flex-col justify-between overflow-hidden rounded-lg border p-2.5 transition-all active:cursor-grabbing ${
                    clip.muted
                      ? 'border-[#252a33] bg-[#111419] opacity-50'
                      : `${palette.border} ${palette.bg}`
                  } ${
                    isDropTarget
                      ? 'ring-2 ring-[#f07623]'
                      : isPlayingHere
                        ? `ring-2 ${palette.glow}`
                        : isSelected
                          ? 'ring-1 ring-[#eceef2]/70'
                          : 'hover:brightness-110'
                  } ${draggingClipIdx === slotIdx ? 'opacity-40' : ''}`}
                >
                  {/* Color top bar */}
                  <div
                    className={`absolute inset-x-0 top-0 h-1 ${
                      clip.muted ? 'bg-[#363d4a]' : palette.bar
                    }`}
                  />

                  {/* Live playhead sweep */}
                  {isPlayingHere && (
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-white/10 transition-[width] duration-75"
                      style={{ width: `${stepProgressPct}%` }}
                    />
                  )}

                  {/* Top Row: Slot #, Box/Bar badges, Quick Delete */}
                  <div className="relative flex items-center justify-between gap-1 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold tabular-nums text-[#8d96a6]">
                        {String(slotIdx + 1).padStart(2, '0')}
                      </span>
                      {clip.startBank !== undefined && (
                        <span className="rounded bg-black/35 px-1 font-mono text-[9px] font-medium text-[#d8dce4]">
                          B{clip.startBank + 1}
                        </span>
                      )}
                      {clip.muted && (
                        <span className="rounded bg-black/40 px-1 font-mono text-[9px] text-[#f09d82]">
                          MUTE
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isPlayingHere && isPlaying) onStop();
                          else onPlayFrom(slotIdx);
                        }}
                        title={isPlayingHere && isPlaying ? 'Stop' : `Play from slot ${slotIdx + 1}`}
                        className={`flex h-5 w-5 items-center justify-center rounded transition-opacity ${
                          isPlayingHere && isPlaying
                            ? 'bg-[#f07623] text-[#0e1013] opacity-100'
                            : 'bg-black/30 text-[#d8dce4] opacity-0 hover:bg-black/55 hover:text-white group-hover:opacity-100'
                        }`}
                      >
                        {isPlayingHere && isPlaying ? (
                          <Square className="h-2.5 w-2.5 fill-current" />
                        ) : (
                          <Play className="h-2.5 w-2.5 fill-current" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveClip(clip.id);
                          if (selectedClipId === clip.id) setSelectedClipId(null);
                        }}
                        title="Remove from grid"
                        className="flex h-5 w-5 items-center justify-center rounded bg-black/30 text-[#9aa2b1] opacity-0 transition-opacity hover:bg-[#3b1c1c] hover:text-[#f7a8a5] group-hover:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Middle: Title + Contour Preview */}
                  <div className="relative my-1">
                    <div className={`truncate text-xs font-semibold ${palette.text}`}>
                      {clip.label}
                    </div>
                    <div className="mt-1">
                      <MiniContour
                        preset={clip.snapshot}
                        startBank={clip.startBank}
                        fillClass={clip.muted ? 'bg-[#4f5866]' : palette.noteFill}
                        bars={16}
                        heightClass="h-4"
                      />
                    </div>
                  </div>

                  {/* Bottom Row: Repeat / Bars / Octave controls */}
                  <div className="relative flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums text-[#a6aebd]">
                    <span>
                      {totalBarsText}
                      {clip.octaveShift !== 0 && (
                        <span className="ml-1 text-[#ff9e5a]">
                          {clip.octaveShift > 0 ? `+${clip.octaveShift}o` : `${clip.octaveShift}o`}
                        </span>
                      )}
                    </span>

                    <div
                      className="flex items-center rounded bg-black/30"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(clip.id, { repeats: Math.max(1, clip.repeats - 1) })
                        }
                        className="h-4 w-4 text-[11px] leading-none text-[#b5bcc8] hover:text-white"
                        title="Fewer repeats"
                      >
                        −
                      </button>
                      <span className="min-w-[20px] text-center font-semibold text-[#eceef2]">
                        {clip.repeats}x
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateClip(clip.id, { repeats: Math.min(16, clip.repeats + 1) })
                        }
                        className="h-4 w-4 text-[11px] leading-none text-[#b5bcc8] hover:text-white"
                        title="More repeats"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Tile Inspector Bar */}
        {selectedClip && selectedClipIndex >= 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2d3544] bg-[#14171c] px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <span className="font-mono text-[11px] font-semibold text-[#ff9e5a]">
                Slot {String(selectedClipIndex + 1).padStart(2, '0')}
              </span>
              <input
                type="text"
                value={selectedClip.label}
                onChange={(e) => onUpdateClip(selectedClip.id, { label: e.target.value })}
                className="h-7 min-w-[140px] rounded border border-[#2a303c] bg-[#0f1216] px-2 text-xs font-semibold text-[#eceef2] focus:border-[#f07623] focus:outline-none"
              />
              <span className="font-mono text-[10px] tabular-nums text-[#7d8696]">
                {selectedClip.startBank !== undefined
                  ? `Box ${selectedClip.startBank + 1}`
                  : `${getClipStepLength(selectedClip)}st`}{' '}
                · {selectedClip.snapshot.bpm} BPM · {selectedClip.snapshot.division}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Repeats */}
              <div className="flex items-center rounded border border-[#2a303c] bg-[#101318]">
                <span className="px-1.5 text-[10px] text-[#7d8696]">Rep</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, { repeats: Math.max(1, selectedClip.repeats - 1) })
                  }
                  className="h-7 w-6 font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white"
                >
                  −
                </button>
                <span className="min-w-[26px] text-center font-mono text-[11px] font-semibold tabular-nums text-[#eceef2]">
                  {selectedClip.repeats}x
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, { repeats: Math.min(16, selectedClip.repeats + 1) })
                  }
                  className="h-7 w-6 font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white"
                >
                  +
                </button>
              </div>

              {/* Clip Octave */}
              <div className="flex items-center rounded border border-[#2a303c] bg-[#101318]">
                <span className="px-1.5 text-[10px] text-[#7d8696]">Oct</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, {
                      octaveShift: Math.max(-3, selectedClip.octaveShift - 1),
                    })
                  }
                  className="h-7 w-6 font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { octaveShift: 0 })}
                  className={`min-w-[24px] text-center font-mono text-[11px] font-semibold tabular-nums ${
                    selectedClip.octaveShift !== 0 ? 'text-[#ff9e5a]' : 'text-[#b5bcc8]'
                  }`}
                  title="Reset clip octave"
                >
                  {selectedClip.octaveShift > 0
                    ? `+${selectedClip.octaveShift}`
                    : selectedClip.octaveShift}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, {
                      octaveShift: Math.min(3, selectedClip.octaveShift + 1),
                    })
                  }
                  className="h-7 w-6 font-mono text-xs text-[#b5bcc8] hover:bg-[#222833] hover:text-white"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                onClick={() => onUpdateClip(selectedClip.id, { muted: !selectedClip.muted })}
                title={selectedClip.muted ? 'Unmute slot' : 'Mute / skip slot'}
                className={`flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] ${
                  selectedClip.muted
                    ? 'bg-[#2a1f1b] text-[#f09d82]'
                    : 'bg-[#101318] text-[#8b93a1] hover:text-white'
                }`}
              >
                {selectedClip.muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                disabled={selectedClipIndex === 0}
                onClick={() => onMoveClip(selectedClipIndex, -1)}
                title="Move earlier"
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#101318] text-[#8b93a1] hover:text-white disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={selectedClipIndex === song.clips.length - 1}
                onClick={() => onMoveClip(selectedClipIndex, 1)}
                title="Move later"
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#101318] text-[#8b93a1] hover:text-white disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateClip(selectedClipIndex)}
                title="Duplicate tile"
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#101318] text-[#8b93a1] hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onLoadClipToEditor(selectedClip)}
                className="h-7 rounded border border-[#2a303c] bg-[#101318] px-2.5 text-[11px] font-medium text-[#c5cbd6] hover:border-[#f07623]/60 hover:text-[#ff9e5a]"
              >
                Edit Notes
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveClip(selectedClip.id);
                  setSelectedClipId(null);
                }}
                title="Remove tile"
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2a303c] bg-[#101318] text-[#7d8696] hover:border-[#6e3a3a] hover:bg-[#2a1a1a] hover:text-[#f7a8a5]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
