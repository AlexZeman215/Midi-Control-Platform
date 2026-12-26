import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Headphones,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Square,
  Trash2,
  VolumeX,
} from 'lucide-react';
import {
  AudioInputDevice,
  MeterLevels,
  RecordedTake,
  loopAudioRecorder,
} from '../lib/audioRecorder';

export type RecorderPhase = 'idle' | 'armed' | 'recording' | 'tail';
export type RecorderLoopSetting = number | 'auto' | 'free';

interface AudioRecorderPanelProps {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  devices: AudioInputDevice[];
  selectedDeviceId: string;
  channels: 1 | 2;
  sampleRate: number;
  monitorEnabled: boolean;
  synthEnabled: boolean;
  phase: RecorderPhase;
  loopSetting: RecorderLoopSetting;
  autoLoopCount: number;
  tailMs: number;
  autoStopTransport: boolean;
  progressPct: number;
  currentLoop: number;
  targetLoopTotal: number | null;
  stepInLoop: number;
  sequenceLength: number;
  elapsedSec: number;
  takes: RecordedTake[];
  onConnect: (deviceId?: string) => void;
  onDisconnect: () => void;
  onRefreshDevices: () => void;
  onChangeDevice: (deviceId: string) => void;
  onChangeChannels: (channels: 1 | 2) => void;
  onToggleMonitor: () => void;
  onMutePreviewSynth: () => void;
  onChangeLoopSetting: (value: RecorderLoopSetting) => void;
  onChangeTailMs: (ms: number) => void;
  onToggleAutoStop: () => void;
  onRecordOrStop: () => void;
  onCancelArmed: () => void;
  onRenameTake: (id: string, name: string) => void;
  onDownloadTake: (take: RecordedTake) => void;
  onDeleteTake: (id: string) => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function linearToDbLabel(peak: number): string {
  if (peak < 0.001) return '−∞ dB';
  const db = 20 * Math.log10(peak);
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export const AudioRecorderPanel: React.FC<AudioRecorderPanelProps> = ({
  connected,
  connecting,
  error,
  devices,
  selectedDeviceId,
  channels,
  sampleRate,
  monitorEnabled,
  synthEnabled,
  phase,
  loopSetting,
  autoLoopCount,
  tailMs,
  autoStopTransport,
  progressPct,
  currentLoop,
  targetLoopTotal,
  stepInLoop,
  sequenceLength,
  elapsedSec,
  takes,
  onConnect,
  onDisconnect,
  onRefreshDevices,
  onChangeDevice,
  onChangeChannels,
  onToggleMonitor,
  onMutePreviewSynth,
  onChangeLoopSetting,
  onChangeTailMs,
  onToggleAutoStop,
  onRecordOrStop,
  onCancelArmed,
  onRenameTake,
  onDownloadTake,
  onDeleteTake,
}) => {
  const [meter, setMeter] = useState<MeterLevels>({ rms: 0, peak: 0, clipping: false });
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!connected) {
      setMeter({ rms: 0, peak: 0, clipping: false });
      return;
    }
    let rafId = 0;
    const tick = () => {
      setMeter(loopAudioRecorder.getMeterLevels());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [connected]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const togglePlayTake = (take: RecordedTake) => {
    if (playingTakeId === take.id) {
      audioRef.current?.pause();
      setPlayingTakeId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(take.url);
    audio.onended = () => setPlayingTakeId(null);
    audio.onerror = () => setPlayingTakeId(null);
    audioRef.current = audio;
    setPlayingTakeId(take.id);
    void audio.play();
  };

  const handleDeleteTake = (id: string) => {
    if (playingTakeId === id) {
      audioRef.current?.pause();
      setPlayingTakeId(null);
    }
    onDeleteTake(id);
  };

  const isBusy = phase === 'armed' || phase === 'recording' || phase === 'tail';
  const peakPct = Math.min(100, Math.round(meter.peak * 100));
  const rmsPct = Math.min(100, Math.round(meter.rms * 100));

  return (
    <section
      aria-label="Loop-synced analog audio recorder"
      className="rounded-lg border border-[#252a33] bg-[#14171c] p-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#eceef2]">
            Loop-Synced Audio Recorder
          </h2>
          <span className="text-xs text-[#7d8696]">
            Capture MiniBrute 2 analog line-in directly to 16-bit WAV
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {synthEnabled && (
            <button
              type="button"
              onClick={onMutePreviewSynth}
              title="Mute the built-in preview synth so you only hear your real MiniBrute 2 while recording"
              className="flex h-7 items-center gap-1.5 whitespace-nowrap rounded border border-[#5b3d24] bg-[#261a11] px-2.5 text-[11px] font-medium text-[#f5b473] transition-colors hover:bg-[#332215]"
            >
              <VolumeX className="h-3.5 w-3.5" />
              Mute Preview Synth
            </button>
          )}
          {connected && (
            <span className="font-mono text-[11px] tabular-nums text-[#8ec793]">
              {(sampleRate / 1000).toFixed(1)} kHz · {channels === 2 ? 'Stereo' : 'Mono'}
            </span>
          )}
        </div>
      </div>

      {/* Input Routing & Live Meter Strip */}
      <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#20252e] pt-3 lg:grid-cols-12">
        {/* Audio Interface Device Selector */}
        <div className="flex flex-wrap items-center gap-2 lg:col-span-6">
          {!connected ? (
            <button
              type="button"
              disabled={connecting}
              onClick={() => onConnect(selectedDeviceId || undefined)}
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#eceef2] px-3.5 text-xs font-semibold text-[#0e1013] transition-colors hover:bg-white disabled:opacity-60"
            >
              <Mic className="h-3.5 w-3.5" />
              {connecting ? 'Connecting...' : 'Enable Audio Input'}
            </button>
          ) : (
            <>
              <select
                aria-label="Audio input device"
                value={selectedDeviceId}
                disabled={isBusy}
                onChange={(e) => onChangeDevice(e.target.value)}
                className="h-9 min-w-[180px] flex-1 rounded-md border border-[#2a303c] bg-[#101318] px-2.5 text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none disabled:opacity-60"
              >
                {devices.length === 0 && <option value="">Default Audio Input</option>}
                {devices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={isBusy}
                onClick={onRefreshDevices}
                title="Rescan audio interfaces"
                className="flex h-9 w-9 items-center justify-center rounded-md border border-[#2a303c] bg-[#1a1f28] text-[#b5bcc8] hover:bg-[#242b37] hover:text-white disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <div className="flex h-9 items-center rounded-md border border-[#2a303c] bg-[#101318] p-0.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onChangeChannels(1)}
                  className={`h-full rounded px-2 text-[11px] font-medium transition-colors ${
                    channels === 1 ? 'bg-[#2a313e] text-white' : 'text-[#7d8696] hover:text-[#c5cbd6]'
                  }`}
                >
                  Mono
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onChangeChannels(2)}
                  className={`h-full rounded px-2 text-[11px] font-medium transition-colors ${
                    channels === 2 ? 'bg-[#2a313e] text-white' : 'text-[#7d8696] hover:text-[#c5cbd6]'
                  }`}
                >
                  Stereo
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleMonitor}
                title="Pass incoming audio to your speakers/headphones (turn off if using interface direct monitoring to avoid feedback)"
                className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  monitorEnabled
                    ? 'border-[#3c6e42] bg-[#1b2b1d] text-[#9de09d]'
                    : 'border-[#2a303c] bg-[#1a1f28] text-[#9aa2b1] hover:text-white'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                {monitorEnabled ? 'Mon On' : 'Mon Off'}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onDisconnect}
                className="h-9 whitespace-nowrap rounded-md px-2 text-xs text-[#8b93a1] hover:text-[#eceef2] disabled:opacity-40"
              >
                Disconnect
              </button>
            </>
          )}
        </div>

        {/* Live Input Meter */}
        <div className="flex items-center gap-3 lg:col-span-6">
          <span className="shrink-0 text-[11px] uppercase tracking-wider text-[#7d8696]">
            In Level
          </span>
          <div className="relative h-4 flex-1 overflow-hidden rounded border border-[#252b36] bg-[#0e1013]">
            {/* RMS body */}
            <div
              className="absolute inset-y-0 left-0 bg-[#f07623]/75 transition-[width] duration-75"
              style={{ width: `${rmsPct}%` }}
            />
            {/* Peak bar */}
            <div
              className={`absolute inset-y-0 w-1 transition-[left] duration-75 ${
                meter.clipping ? 'bg-[#ff4d4d]' : 'bg-[#ffb074]'
              }`}
              style={{ left: `calc(${Math.max(0, peakPct - 1)}%)` }}
            />
          </div>
          <span
            className={`w-16 shrink-0 text-right font-mono text-[11px] tabular-nums ${
              meter.clipping ? 'font-semibold text-[#ff6b6b]' : 'text-[#b5bcc8]'
            }`}
          >
            {meter.clipping ? 'CLIP' : linearToDbLabel(meter.peak)}
          </span>
        </div>
      </div>

      {error && (
        <div className="mt-2.5 rounded-md border border-[#693a38] bg-[#2a1616] px-3 py-2 text-xs text-[#f7a8a5]">
          {error}
        </div>
      )}

      {/* Loop Sync & Transport Record Row */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#20252e] pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="rec-loops" className="text-xs text-[#9aa2b1]">
              Capture
            </label>
            <select
              id="rec-loops"
              value={String(loopSetting)}
              disabled={isBusy}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'auto' || v === 'free') onChangeLoopSetting(v);
                else onChangeLoopSetting(Number(v));
              }}
              className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none disabled:opacity-60"
            >
              <option value="auto">Auto Cycle ({autoLoopCount}x)</option>
              <option value="1">1 Loop</option>
              <option value="2">2 Loops</option>
              <option value="4">4 Loops</option>
              <option value="8">8 Loops</option>
              <option value="free">Free Run</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="rec-tail" className="text-xs text-[#9aa2b1]">
              Tail
            </label>
            <select
              id="rec-tail"
              value={String(tailMs)}
              disabled={isBusy || loopSetting === 'free'}
              onChange={(e) => onChangeTailMs(Number(e.target.value))}
              className="h-8 rounded border border-[#2a303c] bg-[#101318] px-2 font-mono text-xs text-[#eceef2] focus:border-[#f07623] focus:outline-none disabled:opacity-50"
            >
              <option value="0">0s</option>
              <option value="250">0.25s</option>
              <option value="500">0.5s</option>
              <option value="1000">1.0s</option>
              <option value="2000">2.0s</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#b5bcc8]">
            <input
              type="checkbox"
              checked={autoStopTransport}
              disabled={isBusy || loopSetting === 'free'}
              onChange={onToggleAutoStop}
              className="h-3.5 w-3.5 accent-[#f07623]"
            />
            Auto-stop play
          </label>
        </div>

        {/* Record / Stop / Status Button */}
        <div className="flex items-center gap-2">
          {phase === 'armed' && (
            <button
              type="button"
              onClick={onCancelArmed}
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#f07623]/70 bg-[#2a1d14] px-3.5 text-xs font-semibold text-[#ffb074] hover:bg-[#3a2618]"
            >
              <Circle className="h-3 w-3 animate-pulse fill-[#f07623] text-[#f07623]" />
              Armed · Waiting Step 1 (Cancel)
            </button>
          )}

          {phase === 'recording' && (
            <button
              type="button"
              onClick={onRecordOrStop}
              className="flex h-9 items-center gap-2 whitespace-nowrap rounded-md border border-[#e65353] bg-[#3a1a1a] px-4 text-xs font-semibold text-[#ffc0c0] transition-colors hover:bg-[#4b2121]"
            >
              <Square className="h-3.5 w-3.5 fill-[#ff5e5e] text-[#ff5e5e]" />
              <span className="font-mono tabular-nums">
                Stop & Save ·{' '}
                {targetLoopTotal
                  ? `L${currentLoop}/${targetLoopTotal}`
                  : `L${currentLoop}`}{' '}
                · S{String(stepInLoop).padStart(3, '0')}/{String(sequenceLength).padStart(3, '0')} ·{' '}
                {formatDuration(elapsedSec)}
              </span>
            </button>
          )}

          {phase === 'tail' && (
            <div className="flex h-9 items-center gap-2 whitespace-nowrap rounded-md border border-[#6e4a22] bg-[#241a10] px-4 font-mono text-xs font-medium text-[#f5b473]">
              <Circle className="h-3 w-3 animate-pulse fill-[#f07623] text-[#f07623]" />
              Capturing Release Tail...
            </div>
          )}

          {phase === 'idle' && (
            <button
              type="button"
              onClick={onRecordOrStop}
              className="flex h-9 items-center gap-2 whitespace-nowrap rounded-md bg-[#f07623] px-4 text-xs font-semibold text-[#0e1013] transition-colors hover:bg-[#ff8c3a]"
            >
              <Circle className="h-3.5 w-3.5 fill-[#0e1013]" />
              {connected ? 'Record Loop (Sync S01)' : 'Connect & Record Loop'}
            </button>
          )}
        </div>
      </div>

      {/* Active Capture Progress Bar */}
      {(phase === 'recording' || phase === 'tail') && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded bg-[#1d222c]">
          <div
            className={`h-full transition-[width] duration-100 ${
              phase === 'tail' ? 'bg-[#ff9852]' : 'bg-[#e65353]'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, phase === 'tail' ? 100 : progressPct))}%` }}
          />
        </div>
      )}

      {/* Recorded Takes List */}
      {takes.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-[#20252e] pt-3">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#7d8696]">
            <span>Recorded Takes ({takes.length})</span>
            <span>Uncompressed 16-bit PCM .WAV</span>
          </div>

          <div className="space-y-1.5">
            {takes.map((take) => {
              const isPlayingThis = playingTakeId === take.id;
              return (
                <div
                  key={take.id}
                  className="flex flex-wrap items-center gap-3 rounded-md border border-[#242a34] bg-[#101318] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => togglePlayTake(take)}
                    aria-label={isPlayingThis ? 'Pause take' : 'Play take'}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
                      isPlayingThis
                        ? 'bg-[#f07623] text-[#0e1013]'
                        : 'bg-[#1d222c] text-[#eceef2] hover:bg-[#29303e]'
                    }`}
                  >
                    {isPlayingThis ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                  </button>

                  <div className="min-w-[140px] flex-1">
                    <input
                      type="text"
                      value={take.name}
                      onChange={(e) => onRenameTake(take.id, e.target.value)}
                      className="w-full bg-transparent text-xs font-semibold text-[#eceef2] focus:border-b focus:border-[#f07623] focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#7d8696]">
                      {formatDuration(take.durationSec)} · {(take.sampleRate / 1000).toFixed(1)}kHz ·{' '}
                      {take.channels === 2 ? 'Stereo' : 'Mono'} ·{' '}
                      {take.loops === null ? 'Free' : `${take.loops}x`} · {take.lengthSteps}st ·{' '}
                      {take.bpm} BPM
                    </div>
                  </div>

                  {/* Mini Waveform Preview */}
                  <div className="hidden h-7 w-44 shrink-0 items-center gap-[1px] sm:flex">
                    {take.peaks.map((pk, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-[1px] bg-[#f07623]/75"
                        style={{ height: `${Math.max(10, Math.round(pk * 100))}%` }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDownloadTake(take)}
                      className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#323a48] bg-[#1a1f28] px-2.5 text-xs font-medium text-[#eceef2] transition-colors hover:border-[#f07623]/70 hover:text-[#ff9852]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      WAV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTake(take.id)}
                      aria-label="Delete take"
                      className="flex h-8 w-8 items-center justify-center rounded-md text-[#7d8696] transition-colors hover:bg-[#2a1a1a] hover:text-[#f7a8a5]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
