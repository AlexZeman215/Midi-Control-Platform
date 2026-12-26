import React from 'react';
import {
  Play,
  Square,
  RotateCcw,
  Volume2,
  VolumeX,
  Save,
  FolderOpen,
  ShieldAlert,
  Headphones,
} from 'lucide-react';
import {
  ClockConfig,
  ClockSource,
  HubPreset,
  HubStatusSnapshot,
  RoutingMode,
} from '../types/midi';

interface TransportBarProps {
  clock: ClockConfig;
  status: HubStatusSnapshot;
  routingMode: RoutingMode;
  presets: HubPreset[];
  activePresetId: string;
  isDirty: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onResetPhase: () => void;
  onPanic: () => void;
  onTapTempo: () => void;
  onUpdateClock: (patch: Partial<ClockConfig>) => void;
  onChangeRoutingMode: (mode: RoutingMode) => void;
  onSelectPreset: (id: string) => void;
  onSavePreset: () => void;
  onOpenPresetModal: () => void;
  synthAudioEnabled?: boolean;
  onToggleSynthAudio?: () => void;
  synthVolume?: number;
  onChangeSynthVolume?: (vol: number) => void;
}

const CLOCK_SOURCES: { id: ClockSource; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'internal', label: 'Int' },
  { id: 'external', label: 'Ext' },
];

const ROUTING_MODES: { id: RoutingMode; label: string }[] = [
  { id: 'solo', label: 'Solo' },
  { id: 'merged', label: 'Merged' },
  { id: 'individual', label: 'Individual' },
];

export const TransportBar: React.FC<TransportBarProps> = ({
  clock,
  status,
  routingMode,
  presets,
  activePresetId,
  isDirty,
  onTogglePlay,
  onStop,
  onResetPhase,
  onPanic,
  onTapTempo,
  onUpdateClock,
  onChangeRoutingMode,
  onSelectPreset,
  onSavePreset,
  onOpenPresetModal,
  synthAudioEnabled = true,
  onToggleSynthAudio,
  synthVolume = 0.85,
  onChangeSynthVolume,
}) => {
  const lockLabel =
    status.clockLockState === 'locked'
      ? `Synced · ${status.detectedClockPortName ?? 'Ext'}`
      : status.clockLockState === 'searching'
        ? 'Waiting for clock'
        : status.clockLockState === 'internal'
          ? 'Internal clock'
          : 'Stopped';

  const lockColor =
    status.clockLockState === 'locked'
      ? 'text-[#22C55E]'
      : status.clockLockState === 'searching'
        ? 'text-[#F59E0B]'
        : 'text-[#8C96A8]';

  return (
    <section
      aria-label="Master transport, clock, routing mode, and presets"
      className="w-full px-5 lg:px-8 py-3 bg-[#151820] border-b border-[#272C38]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {/* Left group: Transport + Position + BPM */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={status.isPlaying ? 'Pause transport' : 'Play transport'}
              className={`h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                status.isPlaying
                  ? 'bg-[#F59E0B] text-[#0F1115] hover:bg-[#FBBF24]'
                  : 'bg-[#1B1F29] text-[#E8ECF2] border border-[#353C4D] hover:bg-[#222734]'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {status.isPlaying ? 'Playing' : 'Play'}
            </button>
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop and reset to bar 1"
              title="Stop (Reset)"
              className="h-9 w-9 inline-flex items-center justify-center rounded-md bg-[#1B1F29] border border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#222734] transition-colors shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
            <button
              type="button"
              onClick={onResetPhase}
              aria-label="Re-sync clock phase"
              title="Re-Sync Phase"
              className="h-9 w-9 inline-flex items-center justify-center rounded-md bg-[#1B1F29] border border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#222734] transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Bar.Beat.Step readout */}
          <div className="h-9 px-3 flex items-center gap-3 rounded-md bg-[#0F1115] border border-[#272C38]">
            <span className="font-mono text-sm font-semibold text-[#E8ECF2] tabular-nums tracking-tight whitespace-nowrap">
              {String(status.bar).padStart(2, '0')}.{status.beat}.{status.step16}
            </span>
            <span aria-hidden="true" className="text-[#272C38]">|</span>
            <span className={`text-[11px] font-medium whitespace-nowrap truncate max-w-[140px] ${lockColor}`}>
              {lockLabel}
            </span>
          </div>

          {/* BPM control */}
          <div className="h-9 flex items-center rounded-md bg-[#0F1115] border border-[#272C38] overflow-hidden">
            <button
              type="button"
              onClick={() => onUpdateClock({ bpm: Math.max(40, Math.round((clock.bpm - 1) * 10) / 10) })}
              className="h-full px-2.5 text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#1B1F29] transition-colors cursor-pointer"
              aria-label="Decrease BPM"
            >
              -
            </button>
            <label className="flex items-center gap-1 px-1">
              <input
                type="number"
                min={40}
                max={240}
                step={0.5}
                value={status.clockLockState === 'locked' ? status.effectiveBpm : clock.bpm}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) {
                    onUpdateClock({ bpm: Math.max(40, Math.min(240, val)) });
                  }
                }}
                aria-label="Tempo BPM"
                className="w-14 bg-transparent text-center font-mono text-sm font-semibold text-[#E8ECF2] tabular-nums focus:outline-none"
              />
              <span className="text-[11px] text-[#6C7587] font-mono pr-1">BPM</span>
            </label>
            <button
              type="button"
              onClick={() => onUpdateClock({ bpm: Math.min(240, Math.round((clock.bpm + 1) * 10) / 10) })}
              className="h-full px-2.5 text-[#9AA3B2] hover:text-[#E8ECF2] hover:bg-[#1B1F29] transition-colors cursor-pointer"
              aria-label="Increase BPM"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={onTapTempo}
            className="h-9 px-3 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] border border-[#272C38] hover:bg-[#222734] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tap
          </button>

          {/* Clock source segmented control */}
          <div
            role="group"
            aria-label="Clock source"
            className="h-9 p-0.5 inline-flex items-center rounded-md bg-[#0F1115] border border-[#272C38]"
          >
            {CLOCK_SOURCES.map((src) => {
              const active = clock.source === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onUpdateClock({ source: src.id })}
                  className={`h-full px-2.5 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#222734] text-[#F59E0B]'
                      : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  {src.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onUpdateClock({ metronomeEnabled: !clock.metronomeEnabled })}
            title="Toggle audible metronome click"
            aria-label="Toggle audible metronome click"
            className={`h-9 w-9 inline-flex items-center justify-center rounded-md border transition-colors shrink-0 cursor-pointer ${
              clock.metronomeEnabled
                ? 'bg-[#222734] border-[#F59E0B]/60 text-[#F59E0B]'
                : 'bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#E8ECF2]'
            }`}
          >
            {clock.metronomeEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Right group: Operating mode + Presets + Panic */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="MIDI routing mode"
            className="h-9 p-0.5 inline-flex items-center rounded-md bg-[#0F1115] border border-[#272C38]"
          >
            {ROUTING_MODES.map((m) => {
              const active = routingMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeRoutingMode(m.id)}
                  className={`h-full px-3 text-xs font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] text-[#0F1115] font-semibold'
                      : 'text-[#8C96A8] hover:text-[#E8ECF2]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Active preset"
              value={activePresetId}
              onChange={(e) => onSelectPreset(e.target.value)}
              className="h-9 px-3 text-xs font-medium text-[#E8ECF2] bg-[#0F1115] border border-[#272C38] rounded-md hover:border-[#353C4D] cursor-pointer max-w-[175px]"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onSavePreset}
              title={isDirty ? 'Save changes to current preset' : 'Preset saved'}
              className={`h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isDirty
                  ? 'bg-[#222734] border-[#F59E0B] text-[#F59E0B] hover:bg-[#2A303E]'
                  : 'bg-[#1B1F29] border-[#272C38] text-[#9AA3B2] hover:text-[#E8ECF2]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              {isDirty ? 'Save*' : 'Saved'}
            </button>
            <button
              type="button"
              onClick={onOpenPresetModal}
              aria-label="Open presets and KICK guide"
              title="Open presets, rig backups, and Behringer KICK guide"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-md bg-[#1B1F29] border border-[#272C38] text-[#CBD5E1] hover:text-[#E8ECF2] hover:bg-[#222734] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Presets</span>
            </button>
          </div>

          {onToggleSynthAudio && (
            <div className="h-9 inline-flex items-center gap-2 rounded-md bg-[#0F1115] border border-[#272C38] pl-1 pr-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleSynthAudio}
                title="Toggle built-in Web Audio synth so you hear physical MIDI keyboard presses inside SignalHub (mute when routing to an external DAW/VST)"
                className={`h-7 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-[4px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  synthAudioEnabled
                    ? 'bg-[#22C55E]/15 border-[#22C55E]/50 text-[#22C55E]'
                    : 'bg-[#1B1F29] border-[#272C38] text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>{synthAudioEnabled ? 'Audio ON' : 'Muted'}</span>
              </button>
              {onChangeSynthVolume && (
                <div className="flex items-center gap-1.5" title="Master output volume for SignalHub internal synth">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(synthVolume * 100)}
                    onChange={(e) => onChangeSynthVolume(Number(e.target.value) / 100)}
                    disabled={!synthAudioEnabled}
                    aria-label="Master output volume"
                    className="w-16 sm:w-20 accent-[#22C55E] cursor-pointer disabled:opacity-40"
                  />
                  <span className="font-mono text-[10px] text-[#9AA3B2] tabular-nums w-8 text-right">
                    {synthAudioEnabled ? `${Math.round(synthVolume * 100)}%` : 'OFF'}
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onPanic}
            title="Send All Notes Off on every output and channel"
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 hover:bg-[#EF4444]/20 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Panic
          </button>
        </div>
      </div>
    </section>
  );
};
