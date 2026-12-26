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
  BRUTE_BANK_COUNT,
  BruteSequencePreset,
  DIVISION_MULTIPLIERS,
  STEPS_PER_BRUTE_BANK,
  SongArrangement,
  SongClip,
  SongPlayhead,
  bruteNoteToName,
  normalizeBruteBankOctaves,
} from '../../types/bruteSeq';

const CLIP_COLORS = [
  {
    border: 'border-[#F59E0B]/65',
    bar: 'bg-[#F59E0B]',
    text: 'text-[#FBBF24]',
    bg: 'bg-[#261E12]',
    noteFill: 'bg-[#F59E0B]/70',
    glow: 'ring-[#F59E0B]',
  },
  {
    border: 'border-[#38BDF8]/60',
    bar: 'bg-[#38BDF8]',
    text: 'text-[#7DD3FC]',
    bg: 'bg-[#12202B]',
    noteFill: 'bg-[#38BDF8]/75',
    glow: 'ring-[#38BDF8]',
  },
  {
    border: 'border-[#22C55E]/60',
    bar: 'bg-[#22C55E]',
    text: 'text-[#86EFAC]',
    bg: 'bg-[#122619]',
    noteFill: 'bg-[#22C55E]/75',
    glow: 'ring-[#22C55E]',
  },
  {
    border: 'border-[#C084FC]/60',
    bar: 'bg-[#C084FC]',
    text: 'text-[#D8B4FE]',
    bg: 'bg-[#21152B]',
    noteFill: 'bg-[#C084FC]/75',
    glow: 'ring-[#C084FC]',
  },
  {
    border: 'border-[#FACC15]/60',
    bar: 'bg-[#FACC15]',
    text: 'text-[#FDE047]',
    bg: 'bg-[#262212]',
    noteFill: 'bg-[#FACC15]/75',
    glow: 'ring-[#FACC15]',
  },
  {
    border: 'border-[#2DD4BF]/60',
    bar: 'bg-[#2DD4BF]',
    text: 'text-[#5EEAD4]',
    bg: 'bg-[#122624]',
    noteFill: 'bg-[#2DD4BF]/75',
    glow: 'ring-[#2DD4BF]',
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
  currentSessionPreset: BruteSequencePreset;
  userPresets: BruteSequencePreset[];
  factoryPresets: BruteSequencePreset[];
  isPlaying: boolean;
  playhead: SongPlayhead | null;
  onUpdateSong: (patch: Partial<SongArrangement>) => void;
  onSaveSong: () => void;
  onNewSong: () => void;
  onLoadSong: (song: SongArrangement) => void;
  onDeleteSong: (id: string) => void;
  onAddClip: (preset: BruteSequencePreset, startBank?: number) => void;
  onInsertClipAt: (preset: BruteSequencePreset, atIndex: number, startBank?: number) => void;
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
  preset: BruteSequencePreset;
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
    return (Math.max(clip.startBank, end) - clip.startBank + 1) * STEPS_PER_BRUTE_BANK;
  }
  return Math.max(1, Math.min(128, clip.snapshot.length));
}

function formatTotalDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const MiniContour: React.FC<{
  preset: BruteSequencePreset;
  startBank?: number;
  fillClass: string;
  bars?: number;
  heightClass?: string;
}> = ({ preset, startBank, fillClass, bars = 16, heightClass = 'h-5' }) => {
  const start = startBank !== undefined ? startBank * STEPS_PER_BRUTE_BANK : 0;
  const len =
    startBank !== undefined ? STEPS_PER_BRUTE_BANK : Math.max(1, Math.min(128, preset.length));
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
        return <span key={i} style={{ height: `${pct}%` }} className={`flex-1 rounded-[1px] ${fillClass}`} />;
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
  const [libraryFilter, setLibraryFilter] = useState<'saved' | 'factory' | 'all'>('all');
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
      totalSec += clipSteps * (60 / bpm) * (DIVISION_MULTIPLIERS[clip.snapshot.division] ?? 0.25);
    }
    return { activeClips, totalSteps, totalBars: totalSteps / 16, totalSec };
  }, [song]);

  const libraryEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{ preset: BruteSequencePreset; source: 'current' | 'user' | 'factory'; displayKey: string }> = [];
    if (libraryFilter === 'saved' || libraryFilter === 'all') {
      list.push({ preset: currentSessionPreset, source: 'current', displayKey: '__current__' });
      for (const p of userPresets) list.push({ preset: p, source: 'user', displayKey: `user:${p.id}` });
    }
    if (libraryFilter === 'factory' || libraryFilter === 'all') {
      for (const p of factoryPresets) list.push({ preset: p, source: 'factory', displayKey: `factory:${p.id}` });
    }
    if (!q) return list;
    return list.filter((e) => e.preset.name.toLowerCase().includes(q));
  }, [libraryFilter, searchQuery, currentSessionPreset, userPresets, factoryPresets]);

  const totalSlots = useMemo(() => {
    const needed = Math.ceil((song.clips.length + 1) / 4) * 4;
    return Math.max(16, needed) + extraRows * 4;
  }, [song.clips.length, extraRows]);

  const selectedClipIndex = useMemo(
    () => (selectedClipId ? song.clips.findIndex((c) => c.id === selectedClipId) : -1),
    [selectedClipId, song.clips]
  );
  const selectedClip = selectedClipIndex >= 0 ? song.clips[selectedClipIndex] : null;
  const hasActiveClips = stats.activeClips > 0;

  const resolvePresetFromPayload = (payload: DragPayload): BruteSequencePreset | null => {
    if (payload.kind !== 'library') return null;
    if (payload.source === 'current') return currentSessionPreset;
    if (payload.source === 'user') return userPresets.find((p) => p.id === payload.presetId) ?? null;
    return factoryPresets.find((p) => p.id === payload.presetId) ?? null;
  };

  const handleDragStartLibrary = (
    e: React.DragEvent,
    source: 'current' | 'user' | 'factory',
    preset: BruteSequencePreset,
    startBank?: number
  ) => {
    const payload: DragPayload = { kind: 'library', presetId: preset.id, source, startBank };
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
      if (slotIdx < song.clips.length) onInsertClipAt(preset, slotIdx, payload.startBank);
      else onAddClip(preset, payload.startBank);
    } else if (payload.kind === 'clip') {
      const targetIdx = Math.min(slotIdx, song.clips.length - 1);
      if (targetIdx >= 0 && payload.fromIndex !== targetIdx) onReorderClip(payload.fromIndex, targetIdx);
    }
  };

  const toggleArm = (preset: BruteSequencePreset, label: string, startBank?: number) => {
    setArmedItem((prev) =>
      prev && prev.preset.id === preset.id && prev.startBank === startBank && prev.label === label
        ? null
        : { preset, startBank, label }
    );
  };

  return (
    <section className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
      {/* LEFT MENU */}
      <aside className="flex w-full shrink-0 flex-col rounded-lg border border-[#272C38] bg-[#151820] lg:max-h-[calc(100vh-220px)] lg:w-[276px]">
        <div className="border-b border-[#272C38] p-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E8ECF2]">
              Sequences
            </h2>
            <span className="font-mono text-[10px] text-[#8C96A8]">{userPresets.length} saved</span>
          </div>

          <div className="mt-2.5 grid grid-cols-3 rounded-md border border-[#272C38] bg-[#0F1115] p-0.5 text-[11px]">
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
                className={`rounded px-1.5 py-1 font-medium cursor-pointer ${
                  libraryFilter === key ? 'bg-[#252B38] text-[#E8ECF2]' : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#647084]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter sequences..."
              className="h-8 w-full rounded-md border border-[#272C38] bg-[#0F1115] pl-8 pr-7 text-xs text-[#E8ECF2] placeholder:text-[#647084] focus:border-[#F59E0B] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8C96A8] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {armedItem ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-[#F59E0B]/55 bg-[#261E12] px-2.5 py-1.5">
              <div className="min-w-0">
                <div className="text-[10px] font-medium uppercase tracking-wide text-[#FBBF24]">
                  Click a grid slot to place
                </div>
                <div className="truncate text-xs font-semibold text-[#E8ECF2]">{armedItem.label}</div>
              </div>
              <button
                type="button"
                onClick={() => setArmedItem(null)}
                className="shrink-0 rounded p-0.5 text-[#FBBF24] hover:bg-[#3A2B16] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-[#8C96A8]">
              Drag onto the grid, or click to select &amp; place.
            </p>
          )}
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {libraryEntries.map(({ preset, source, displayKey }) => {
            const isExpanded = expandedPresetId === displayKey;
            const palette = CLIP_COLORS[getPresetColorIndex(preset.id)];
            const label = source === 'current' ? `${preset.name} (Live)` : preset.name;
            const isArmedFull =
              armedItem !== null &&
              armedItem.preset.id === preset.id &&
              armedItem.startBank === undefined &&
              armedItem.label === label;
            const bankOcts = normalizeBruteBankOctaves(preset.bankOctaves);
            const totalBoxCount = Math.ceil(preset.length / STEPS_PER_BRUTE_BANK);

            return (
              <div
                key={displayKey}
                className={`rounded-md border transition-colors ${
                  isArmedFull ? 'border-[#F59E0B] bg-[#261E12]' : 'border-[#272C38] bg-[#0F1115] hover:border-[#3A4254]'
                }`}
              >
                <div
                  draggable
                  onDragStart={(e) => handleDragStartLibrary(e, source, preset)}
                  className="flex cursor-grab items-center gap-1.5 p-2 active:cursor-grabbing"
                >
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#525D70]" />
                  <button
                    type="button"
                    onClick={() => toggleArm(preset, label)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${palette.bar}`} />
                      <span className="truncate text-xs font-semibold text-[#E8ECF2]">{preset.name}</span>
                      {source === 'current' && (
                        <span className="shrink-0 rounded bg-[#261E12] px-1 font-mono text-[9px] text-[#FBBF24]">
                          LIVE
                        </span>
                      )}
                      {source === 'factory' && (
                        <span className="shrink-0 rounded bg-[#1B1F29] px-1 font-mono text-[9px] text-[#8C96A8]">
                          FCT
                        </span>
                      )}
                    </div>
                    <div className="mt-1">
                      <MiniContour preset={preset} fillClass={palette.noteFill} bars={16} heightClass="h-3.5" />
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-[#8C96A8]">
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
                      className="flex h-6 w-6 items-center justify-center rounded border border-[#2F3646] bg-[#1B1F29] text-[#E8ECF2] hover:border-[#F59E0B] hover:text-[#F59E0B] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedPresetId(isExpanded ? null : displayKey);
                      }}
                      className="flex h-5 w-6 items-center justify-center rounded text-[#8C96A8] hover:bg-[#1B1F29] hover:text-[#E8ECF2] cursor-pointer"
                    >
                      {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="grid grid-cols-4 gap-1 border-t border-[#202530] p-2">
                    {Array.from({ length: BRUTE_BANK_COUNT }, (_, bIdx) => {
                      const start = bIdx * STEPS_PER_BRUTE_BANK;
                      const activeCount = preset.steps
                        .slice(start, start + STEPS_PER_BRUTE_BANK)
                        .filter((s) => s.active).length;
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
                          className={`flex cursor-grab flex-col items-center rounded border px-1 py-1 font-mono text-[10px] ${
                            isArmedBox
                              ? 'border-[#F59E0B] bg-[#261E12] text-[#FBBF24]'
                              : bIdx >= totalBoxCount && activeCount === 0
                              ? 'border-[#1E222D] bg-[#0F1115] text-[#525D70]'
                              : 'border-[#2F3646] bg-[#151820] text-[#CBD5E1] hover:border-[#F59E0B]/70'
                          }`}
                        >
                          <span className="font-semibold">B{bIdx + 1}</span>
                          <span className="text-[9px] text-[#8C96A8]">
                            {activeCount}n{bOct !== 0 ? ` ${bOct > 0 ? `+${bOct}` : bOct}o` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* RIGHT WORKSPACE */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="rounded-lg border border-[#272C38] bg-[#151820] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8C96A8]">Song</span>
              <input
                type="text"
                value={song.name}
                maxLength={48}
                onChange={(e) => onUpdateSong({ name: e.target.value })}
                className="h-8 min-w-[150px] flex-1 rounded-md border border-[#2F3646] bg-[#0F1115] px-2.5 text-xs font-semibold text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none sm:max-w-[240px]"
              />

              {savedSongs.length > 0 && (
                <select
                  aria-label="Load saved song"
                  value=""
                  onChange={(e) => {
                    const found = savedSongs.find((s) => s.id === e.target.value);
                    if (found) onLoadSong(found);
                  }}
                  className="h-8 rounded-md border border-[#2F3646] bg-[#0F1115] px-2 text-xs text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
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
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-2.5 text-xs font-semibold text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5 text-[#F59E0B]" />
                Save
              </button>

              <button
                type="button"
                onClick={() => {
                  onNewSong();
                  setSelectedClipId(null);
                  setExtraRows(0);
                }}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-2.5 text-xs text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                New
              </button>

              {savedSongs.some((s) => s.id === song.id) && (
                <button
                  type="button"
                  onClick={() => onDeleteSong(song.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#8C96A8] hover:bg-[#3A1E1E] hover:text-[#FCA5A5] cursor-pointer"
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
                className={`flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                  isPlaying
                    ? 'bg-[#22C55E] text-[#0F1115] hover:bg-[#4ADE80]'
                    : 'bg-[#F59E0B] text-[#0F1115] hover:bg-[#FBBF24]'
                }`}
              >
                {isPlaying ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
                {isPlaying ? 'Stop Song' : 'Play Song'}
              </button>

              <button
                type="button"
                disabled={!hasActiveClips}
                onClick={onMergeIntoEditor}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#2F3646] bg-[#1B1F29] px-2.5 text-xs font-medium text-[#E8ECF2] hover:border-[#F59E0B]/60 hover:text-[#F59E0B] disabled:opacity-40 cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" />
                Merge → 128
              </button>

              <button
                type="button"
                disabled={!hasActiveClips}
                onClick={onExportSongMidi}
                className="flex h-8 items-center gap-1.5 rounded-md border border-[#38BDF8]/40 bg-[#12202B] px-2.5 text-xs font-semibold text-[#7DD3FC] hover:border-[#38BDF8] disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export .MID
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#272C38] pt-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#8C96A8]">Song BPM</span>
                <input
                  type="number"
                  min={30}
                  max={300}
                  disabled={song.useClipBpm}
                  value={song.bpm}
                  onChange={(e) =>
                    onUpdateSong({ bpm: Math.max(30, Math.min(300, Number(e.target.value) || 120)) })
                  }
                  className="h-7 w-14 rounded border border-[#2F3646] bg-[#0F1115] text-center font-mono text-xs font-semibold text-[#F59E0B] focus:outline-none disabled:opacity-40"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#E8ECF2]">
                <input
                  type="checkbox"
                  checked={song.useClipBpm}
                  onChange={(e) => onUpdateSong({ useClipBpm: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#F59E0B]"
                />
                Use clip BPM
              </label>

              <button
                type="button"
                onClick={() => onUpdateSong({ loopSong: !song.loopSong })}
                className={`flex h-7 items-center gap-1.5 rounded border px-2 text-xs font-medium cursor-pointer ${
                  song.loopSong
                    ? 'border-[#F59E0B]/60 bg-[#261E12] text-[#FBBF24]'
                    : 'border-[#272C38] bg-[#1B1F29] text-[#8C96A8]'
                }`}
              >
                <Repeat className="h-3 w-3" />
                Loop: {song.loopSong ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs text-[#8C96A8]">
              <span>{stats.activeClips} clips</span>
              <span>·</span>
              <span>{stats.totalBars % 1 === 0 ? stats.totalBars : stats.totalBars.toFixed(1)} bars</span>
              <span>·</span>
              <span>{stats.totalSteps} st</span>
              <span>·</span>
              <span className="text-[#E8ECF2]">~{formatTotalDuration(stats.totalSec)}</span>
              {playhead && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-[#F59E0B]">
                    {playhead.note !== null ? bruteNoteToName(playhead.note) : 'Rest'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#272C38] bg-[#151820] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E8ECF2]">
                Song Grid
              </h2>
              <p className="mt-0.5 text-[11px] text-[#8C96A8]">
                Drag sequences from the left menu into any slot, or drag placed tiles to reorder.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExtraRows((r) => r + 1)}
                className="flex h-7 items-center gap-1 rounded border border-[#2F3646] bg-[#1B1F29] px-2.5 text-[11px] text-[#E8ECF2] hover:bg-[#252B38] cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Add Row
              </button>

              {song.clips.length > 0 && !confirmClear && (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-7 rounded border border-[#2F3646] bg-[#1B1F29] px-2.5 text-[11px] text-[#8C96A8] hover:text-[#FCA5A5] cursor-pointer"
                >
                  Clear Grid
                </button>
              )}

              {confirmClear && (
                <div className="flex items-center gap-1.5 rounded border border-[#EF4444]/60 bg-[#2A1616] px-2 py-0.5 text-[11px]">
                  <span className="text-[#FCA5A5]">Clear all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearSongClips();
                      setSelectedClipId(null);
                      setConfirmClear(false);
                    }}
                    className="font-semibold text-white hover:underline cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-[#CBD5E1] cursor-pointer"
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
                return (
                  <button
                    key={`empty-${slotIdx}`}
                    type="button"
                    onClick={() => {
                      if (armedItem) onAddClip(armedItem.preset, armedItem.startBank);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragOverSlot !== slotIdx) setDragOverSlot(slotIdx);
                    }}
                    onDragLeave={() => {
                      if (dragOverSlot === slotIdx) setDragOverSlot(null);
                    }}
                    onDrop={(e) => handleDropOnSlot(e, slotIdx)}
                    className={`flex min-h-[100px] flex-col items-start justify-between rounded-lg border border-dashed p-2.5 text-left transition-colors ${
                      isDropTarget
                        ? 'border-[#F59E0B] bg-[#261E12]/70'
                        : armedItem
                        ? 'cursor-pointer border-[#F59E0B]/45 bg-[#1B1814] hover:border-[#F59E0B]'
                        : 'border-[#272C38] bg-[#0F1115]'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-[#525D70]">
                      {String(slotIdx + 1).padStart(2, '0')}
                    </span>
                    <div className="w-full text-center text-[11px] text-[#647084]">
                      {isDropTarget
                        ? 'Drop here'
                        : armedItem
                        ? `+ Place ${armedItem.label.length > 14 ? 'clip' : armedItem.label}`
                        : slotIdx === song.clips.length
                        ? 'Drop sequence'
                        : 'Empty'}
                    </div>
                    <span className="h-1" />
                  </button>
                );
              }

              const palette = CLIP_COLORS[getPresetColorIndex(clip.presetId)];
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
                  className={`group relative flex min-h-[100px] cursor-grab flex-col justify-between overflow-hidden rounded-lg border p-2.5 transition-all active:cursor-grabbing ${
                    clip.muted ? 'border-[#272C38] bg-[#12151C] opacity-50' : `${palette.border} ${palette.bg}`
                  } ${
                    isDropTarget
                      ? 'ring-2 ring-[#F59E0B]'
                      : isPlayingHere
                      ? `ring-2 ${palette.glow}`
                      : isSelected
                      ? 'ring-1 ring-[#E8ECF2]/70'
                      : ''
                  } ${draggingClipIdx === slotIdx ? 'opacity-40' : ''}`}
                >
                  <div className={`absolute inset-x-0 top-0 h-1 ${clip.muted ? 'bg-[#353C4D]' : palette.bar}`} />
                  {isPlayingHere && (
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-white/10 transition-[width] duration-75"
                      style={{ width: `${stepProgressPct}%` }}
                    />
                  )}

                  <div className="relative flex items-center justify-between gap-1 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold text-[#8C96A8]">
                        {String(slotIdx + 1).padStart(2, '0')}
                      </span>
                      {clip.startBank !== undefined && (
                        <span className="rounded bg-black/35 px-1 font-mono text-[9px] text-[#E8ECF2]">
                          B{clip.startBank + 1}
                        </span>
                      )}
                      {clip.muted && (
                        <span className="rounded bg-black/40 px-1 font-mono text-[9px] text-[#FCA5A5]">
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
                        className={`flex h-5 w-5 items-center justify-center rounded cursor-pointer ${
                          isPlayingHere && isPlaying
                            ? 'bg-[#F59E0B] text-[#0F1115]'
                            : 'bg-black/35 text-[#E8ECF2] opacity-0 group-hover:opacity-100'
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
                        className="flex h-5 w-5 items-center justify-center rounded bg-black/35 text-[#8C96A8] opacity-0 hover:bg-[#3A1E1E] hover:text-[#FCA5A5] group-hover:opacity-100 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div className="relative my-1">
                    <div className={`truncate text-xs font-semibold ${palette.text}`}>{clip.label}</div>
                    <div className="mt-1">
                      <MiniContour
                        preset={clip.snapshot}
                        startBank={clip.startBank}
                        fillClass={clip.muted ? 'bg-[#465061]' : palette.noteFill}
                        bars={16}
                        heightClass="h-4"
                      />
                    </div>
                  </div>

                  <div className="relative flex items-center justify-between gap-1 font-mono text-[10px] text-[#CBD5E1]">
                    <span>
                      {totalBarsText}
                      {clip.octaveShift !== 0 && (
                        <span className="ml-1 text-[#F59E0B]">
                          {clip.octaveShift > 0 ? `+${clip.octaveShift}o` : `${clip.octaveShift}o`}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center rounded bg-black/35" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { repeats: Math.max(1, clip.repeats - 1) })}
                        className="h-4 w-4 text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
                      >
                        −
                      </button>
                      <span className="min-w-[20px] text-center font-semibold text-[#E8ECF2]">
                        {clip.repeats}x
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateClip(clip.id, { repeats: Math.min(16, clip.repeats + 1) })}
                        className="h-4 w-4 text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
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

        {selectedClip && selectedClipIndex >= 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2F3646] bg-[#151820] px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <span className="font-mono text-[11px] font-semibold text-[#F59E0B]">
                Slot {String(selectedClipIndex + 1).padStart(2, '0')}
              </span>
              <input
                type="text"
                value={selectedClip.label}
                onChange={(e) => onUpdateClip(selectedClip.id, { label: e.target.value })}
                className="h-7 min-w-[140px] rounded border border-[#2F3646] bg-[#0F1115] px-2 text-xs font-semibold text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none"
              />
              <span className="font-mono text-[10px] text-[#8C96A8]">
                {selectedClip.startBank !== undefined
                  ? `Box ${selectedClip.startBank + 1}`
                  : `${getClipStepLength(selectedClip)}st`}{' '}
                · {selectedClip.snapshot.bpm} BPM · {selectedClip.snapshot.division}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded border border-[#2F3646] bg-[#0F1115]">
                <span className="px-1.5 text-[10px] text-[#8C96A8]">Rep</span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { repeats: Math.max(1, selectedClip.repeats - 1) })}
                  className="h-7 w-6 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                >
                  −
                </button>
                <span className="min-w-[26px] text-center font-mono text-[11px] font-semibold text-[#E8ECF2]">
                  {selectedClip.repeats}x
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { repeats: Math.min(16, selectedClip.repeats + 1) })}
                  className="h-7 w-6 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                >
                  +
                </button>
              </div>

              <div className="flex items-center rounded border border-[#2F3646] bg-[#0F1115]">
                <span className="px-1.5 text-[10px] text-[#8C96A8]">Oct</span>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { octaveShift: Math.max(-3, selectedClip.octaveShift - 1) })}
                  className="h-7 w-6 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { octaveShift: 0 })}
                  className={`min-w-[24px] text-center font-mono text-[11px] font-semibold cursor-pointer ${
                    selectedClip.octaveShift !== 0 ? 'text-[#F59E0B]' : 'text-[#E8ECF2]'
                  }`}
                >
                  {selectedClip.octaveShift > 0 ? `+${selectedClip.octaveShift}` : selectedClip.octaveShift}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { octaveShift: Math.min(3, selectedClip.octaveShift + 1) })}
                  className="h-7 w-6 font-mono text-xs text-[#E8ECF2] cursor-pointer"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                onClick={() => onUpdateClip(selectedClip.id, { muted: !selectedClip.muted })}
                className={`flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] cursor-pointer ${
                  selectedClip.muted ? 'bg-[#3A1E1E] text-[#FCA5A5]' : 'bg-[#0F1115] text-[#8C96A8] hover:text-white'
                }`}
              >
                {selectedClip.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                disabled={selectedClipIndex === 0}
                onClick={() => onMoveClip(selectedClipIndex, -1)}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#0F1115] text-[#8C96A8] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={selectedClipIndex === song.clips.length - 1}
                onClick={() => onMoveClip(selectedClipIndex, 1)}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#0F1115] text-[#8C96A8] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateClip(selectedClipIndex)}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#0F1115] text-[#8C96A8] hover:text-white cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onLoadClipToEditor(selectedClip)}
                className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2.5 text-[11px] font-medium text-[#E8ECF2] hover:border-[#F59E0B]/60 hover:text-[#F59E0B] cursor-pointer"
              >
                Edit Notes
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveClip(selectedClip.id);
                  setSelectedClipId(null);
                }}
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2F3646] bg-[#0F1115] text-[#8C96A8] hover:text-[#FCA5A5] cursor-pointer"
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
