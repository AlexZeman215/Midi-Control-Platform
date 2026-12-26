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
} from 'lucide-react';
import {
  AudioInputDevice,
  MeterLevels,
  RecordedTake,
  loopAudioRecorder,
} from '../../audio/loopAudioRecorder';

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
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const togglePlayTake = (take: RecordedTake) => {
    if (playingTakeId === take.id) {
      audioRef.current?.pause();
      setPlayingTakeId(null);
      return;
    }
    audioRef.current?.pause();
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
      className="rounded-lg border border-[#272C38] bg-[#151820] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E8ECF2]">
            Loop-Synced Audio Recorder
          </h2>
          <span className="text-xs text-[#8C96A8]">
            Capture hardware analog line-in directly to 16-bit PCM .WAV
          </span>
        </div>

        {connected && (
          <span className="font-mono text-[11px] tabular-nums text-[#22C55E]">
            {(sampleRate / 1000).toFixed(1)} kHz · {channels === 2 ? 'Stereo' : 'Mono'}
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#272C38] pt-3 lg:grid-cols-12">
        <div className="flex flex-wrap items-center gap-2 lg:col-span-6">
          {!connected ? (
            <button
              type="button"
              disabled={connecting}
              onClick={() => onConnect(selectedDeviceId || undefined)}
              className="flex h-8 items-center gap-1.5 rounded-md bg-[#E8ECF2] px-3 text-xs font-semibold text-[#0F1115] hover:bg-white disabled:opacity-60 cursor-pointer"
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
                className="h-8 min-w-[160px] flex-1 rounded-md border border-[#2F3646] bg-[#0F1115] px-2 text-xs text-[#E8ECF2] focus:border-[#F59E0B] focus:outline-none disabled:opacity-60"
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
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#2F3646] bg-[#1B1F29] text-[#E8ECF2] hover:bg-[#252B38] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              <div className="flex h-8 items-center rounded-md border border-[#2F3646] bg-[#0F1115] p-0.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onChangeChannels(1)}
                  className={`h-full rounded px-2 text-[11px] font-medium cursor-pointer ${
                    channels === 1 ? 'bg-[#252B38] text-white' : 'text-[#8C96A8]'
                  }`}
                >
                  Mono
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onChangeChannels(2)}
                  className={`h-full rounded px-2 text-[11px] font-medium cursor-pointer ${
                    channels === 2 ? 'bg-[#252B38] text-white' : 'text-[#8C96A8]'
                  }`}
                >
                  Stereo
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleMonitor}
                className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer ${
                  monitorEnabled
                    ? 'border-[#22C55E]/50 bg-[#15261B] text-[#4ADE80]'
                    : 'border-[#2F3646] bg-[#1B1F29] text-[#8C96A8] hover:text-[#E8ECF2]'
                }`}
              >
                <Headphones className="h-3.5 w-3.5" />
                {monitorEnabled ? 'Mon On' : 'Mon Off'}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onDisconnect}
                className="h-8 px-2 text-xs text-[#8C96A8] hover:text-[#E8ECF2] disabled:opacity-40 cursor-pointer"
              >
                Disconnect
              </button>
            </>
          )}
        </div>

        {/* Live Input Meter */}
        <div className="flex items-center gap-3 lg:col-span-6">
          <span className="shrink-0 text-[11px] uppercase tracking-wider text-[#8C96A8]">
            In Level
          </span>
          <div className="relative h-3.5 flex-1 overflow-hidden rounded border border-[#272C38] bg-[#0F1115]">
            <div
              className="absolute inset-y-0 left-0 bg-[#F59E0B]/75 transition-[width] duration-75"
              style={{ width: `${rmsPct}%` }}
            />
            <div
              className={`absolute inset-y-0 w-1 transition-[left] duration-75 ${
                meter.clipping ? 'bg-[#EF4444]' : 'bg-[#FDE68A]'
              }`}
              style={{ left: `calc(${Math.max(0, peakPct - 1)}%)` }}
            />
          </div>
          <span
            className={`w-16 shrink-0 text-right font-mono text-[11px] tabular-nums ${
              meter.clipping ? 'font-semibold text-[#EF4444]' : 'text-[#E8ECF2]'
            }`}
          >
            {meter.clipping ? 'CLIP' : linearToDbLabel(meter.peak)}
          </span>
        </div>
      </div>

      {error && (
        <div className="mt-2.5 rounded-md border border-[#EF4444]/40 bg-[#2A1616] px-3 py-2 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#272C38] pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-[#8C96A8]">
            Capture
            <select
              value={String(loopSetting)}
              disabled={isBusy}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'auto' || v === 'free') onChangeLoopSetting(v);
                else onChangeLoopSetting(Number(v));
              }}
              className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2 font-mono text-xs text-[#E8ECF2] outline-none disabled:opacity-60"
            >
              <option value="auto">Auto Cycle ({autoLoopCount}x)</option>
              <option value="1">1 Loop</option>
              <option value="2">2 Loops</option>
              <option value="4">4 Loops</option>
              <option value="8">8 Loops</option>
              <option value="free">Free Run</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[#8C96A8]">
            Tail
            <select
              value={String(tailMs)}
              disabled={isBusy || loopSetting === 'free'}
              onChange={(e) => onChangeTailMs(Number(e.target.value))}
              className="h-7 rounded border border-[#2F3646] bg-[#0F1115] px-2 font-mono text-xs text-[#E8ECF2] outline-none disabled:opacity-50"
            >
              <option value="0">0s</option>
              <option value="250">0.25s</option>
              <option value="500">0.5s</option>
              <option value="1000">1.0s</option>
              <option value="2000">2.0s</option>
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#E8ECF2]">
            <input
              type="checkbox"
              checked={autoStopTransport}
              disabled={isBusy || loopSetting === 'free'}
              onChange={onToggleAutoStop}
              className="h-3.5 w-3.5 accent-[#F59E0B]"
            />
            Auto-stop play
          </label>
        </div>

        <div className="flex items-center gap-2">
          {phase === 'armed' && (
            <button
              type="button"
              onClick={onCancelArmed}
              className="flex h-8 items-center gap-1.5 rounded-md border border-[#F59E0B]/70 bg-[#261E12] px-3 text-xs font-semibold text-[#FBBF24] cursor-pointer"
            >
              <Circle className="h-3 w-3 animate-pulse fill-[#F59E0B] text-[#F59E0B]" />
              Armed · Waiting Step 1 (Cancel)
            </button>
          )}

          {phase === 'recording' && (
            <button
              type="button"
              onClick={onRecordOrStop}
              className="flex h-8 items-center gap-2 rounded-md border border-[#EF4444] bg-[#3A1A1A] px-3.5 text-xs font-semibold text-[#FCA5A5] cursor-pointer"
            >
              <Square className="h-3 w-3 fill-[#EF4444] text-[#EF4444]" />
              <span className="font-mono tabular-nums">
                Stop & Save · {targetLoopTotal ? `L${currentLoop}/${targetLoopTotal}` : `L${currentLoop}`} · S
                {String(stepInLoop).padStart(3, '0')}/{String(sequenceLength).padStart(3, '0')} ·{' '}
                {formatDuration(elapsedSec)}
              </span>
            </button>
          )}

          {phase === 'tail' && (
            <div className="flex h-8 items-center gap-2 rounded-md border border-[#F59E0B]/50 bg-[#261E12] px-3.5 font-mono text-xs text-[#FBBF24]">
              <Circle className="h-3 w-3 animate-pulse fill-[#F59E0B] text-[#F59E0B]" />
              Capturing Release Tail...
            </div>
          )}

          {phase === 'idle' && (
            <button
              type="button"
              onClick={onRecordOrStop}
              className="flex h-8 items-center gap-2 rounded-md bg-[#F59E0B] px-3.5 text-xs font-semibold text-[#0F1115] hover:bg-[#FBBF24] cursor-pointer"
            >
              <Circle className="h-3 w-3 fill-[#0F1115]" />
              {connected ? 'Record Loop (Sync S01)' : 'Connect & Record Loop'}
            </button>
          )}
        </div>
      </div>

      {(phase === 'recording' || phase === 'tail') && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded bg-[#1B1F29]">
          <div
            className={`h-full transition-[width] duration-100 ${
              phase === 'tail' ? 'bg-[#F59E0B]' : 'bg-[#EF4444]'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, phase === 'tail' ? 100 : progressPct))}%` }}
          />
        </div>
      )}

      {takes.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-[#272C38] pt-3">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[#8C96A8]">
            <span>Recorded Takes ({takes.length})</span>
            <span>Uncompressed 16-bit PCM .WAV</span>
          </div>

          <div className="space-y-1.5">
            {takes.map((take) => {
              const isPlayingThis = playingTakeId === take.id;
              return (
                <div
                  key={take.id}
                  className="flex flex-wrap items-center gap-3 rounded-md border border-[#272C38] bg-[#0F1115] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => togglePlayTake(take)}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md cursor-pointer ${
                      isPlayingThis ? 'bg-[#F59E0B] text-[#0F1115]' : 'bg-[#1B1F29] text-[#E8ECF2] hover:bg-[#252B38]'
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
                      className="w-full bg-transparent text-xs font-semibold text-[#E8ECF2] focus:border-b focus:border-[#F59E0B] focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#8C96A8]">
                      {formatDuration(take.durationSec)} · {(take.sampleRate / 1000).toFixed(1)}kHz ·{' '}
                      {take.channels === 2 ? 'Stereo' : 'Mono'} ·{' '}
                      {take.loops === null ? 'Free' : `${take.loops}x`} · {take.lengthSteps}st ·{' '}
                      {take.bpm} BPM
                    </div>
                  </div>

                  <div className="hidden h-7 w-40 shrink-0 items-center gap-[1px] sm:flex">
                    {take.peaks.map((pk, idx) => (
                      <span
                        key={idx}
                        className="flex-1 rounded-[1px] bg-[#F59E0B]/75"
                        style={{ height: `${Math.max(10, Math.round(pk * 100))}%` }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDownloadTake(take)}
                      className="flex h-7 items-center gap-1 rounded-md border border-[#2F3646] bg-[#1B1F29] px-2.5 text-xs text-[#E8ECF2] hover:border-[#F59E0B]/60 hover:text-[#F59E0B] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      WAV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTake(take.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#8C96A8] hover:bg-[#3A1E1E] hover:text-[#FCA5A5] cursor-pointer"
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
