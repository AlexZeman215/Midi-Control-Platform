import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Mic,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  Wand2,
  Waves,
} from 'lucide-react';
import {
  DEFAULT_HUM_SETTINGS,
  HumAnalysisSnapshot,
  HumEliminatorSettings,
  HumSourceMode,
  MainsFrequencySetting,
  humEliminator,
} from '../audio/humEliminator';

function formatDb(val: number): string {
  if (val <= -95) return '-∞ dB';
  return `${val > 0 ? '+' : ''}${val.toFixed(1)} dB`;
}

const SEVERITY_META = {
  clean: { label: 'Clean', textClass: 'text-[#22C55E]', dotClass: 'bg-[#22C55E]' },
  low: { label: 'Low Noise', textClass: 'text-[#38BDF8]', dotClass: 'bg-[#38BDF8]' },
  moderate: { label: 'Moderate', textClass: 'text-[#F59E0B]', dotClass: 'bg-[#F59E0B]' },
  high: { label: 'High Interference', textClass: 'text-[#EF4444]', dotClass: 'bg-[#EF4444]' },
} as const;

export const HumEliminatorPanel: React.FC = () => {
  const [settings, setSettings] = useState<HumEliminatorSettings>(DEFAULT_HUM_SETTINGS);
  const [source, setSource] = useState<HumSourceMode>('idle');
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Omit<HumAnalysisSnapshot, 'preSpectrum' | 'postSpectrum'>>({
    source: 'idle',
    sampleRate: 48000,
    rmsDb: -100,
    peakDb: -100,
    postRmsDb: -100,
    dcOffset: 0,
    clipping: false,
    hum50ProminenceDb: 0,
    hum60ProminenceDb: 0,
    detectedHumHz: null,
    activeNotchHz: 60,
    staticFloorDb: -100,
    postStaticFloorDb: -100,
    gateReductionDb: 0,
    severity: 'clean',
    diagnosis: 'Idle — choose Live Audio Input or Test Signal to analyze.',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback((patch: Partial<HumEliminatorSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      humEliminator.applySettings(next);
      return next;
    });
  }, []);

  const handleStartLive = useCallback(async () => {
    setError(null);
    const res = await humEliminator.startLiveInput();
    if (!res.ok) {
      setError(res.error ?? 'Could not open audio input device.');
      setSource('idle');
      return;
    }
    setSource('live');
  }, []);

  const handleStartTest = useCallback(() => {
    setError(null);
    humEliminator.startTestSignal();
    setSource('test');
  }, []);

  const handleStop = useCallback(() => {
    humEliminator.stop();
    setSource('idle');
  }, []);

  const handleAutoTune = useCallback(() => {
    const snap = humEliminator.sample();
    if (snap.source === 'idle') return;
    const nextMains: MainsFrequencySetting = snap.detectedHumHz ?? settingsRef.current.mainsHz;
    const targetHarmonics = snap.detectedHumHz ? 4 : 2;
    const targetQ = snap.detectedHumHz ? 24 : 18;
    const targetHiss =
      snap.staticFloorDb >= -58 ? 16 : snap.staticFloorDb >= -70 ? 11 : snap.staticFloorDb >= -80 ? 6 : 3;
    const targetGate = Math.max(-72, Math.min(-24, Math.round(snap.staticFloorDb + 10)));

    updateSettings({
      bypass: false,
      mainsHz: nextMains,
      harmonics: targetHarmonics,
      notchQ: targetQ,
      highPassEnabled: true,
      highPassHz: Math.abs(snap.dcOffset) > 0.02 ? 45 : 32,
      hissReductionDb: targetHiss,
      gateEnabled: true,
      gateThresholdDb: targetGate,
      gateReductionDb: 18,
    });
  }, [updateSettings]);

  const handleReset = useCallback(() => {
    setSettings({
      ...DEFAULT_HUM_SETTINGS,
      monitorEnabled: settingsRef.current.monitorEnabled,
    });
    humEliminator.applySettings({
      ...DEFAULT_HUM_SETTINGS,
      monitorEnabled: settingsRef.current.monitorEnabled,
    });
  }, []);

  // Release mic/audio on unmount
  useEffect(() => {
    return () => {
      humEliminator.stop();
    };
  }, []);

  // Spectrum & telemetry animation loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;

    const draw = () => {
      const snap = humEliminator.sample();
      const canvas = canvasRef.current;

      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(160, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#0B0D11';
          ctx.fillRect(0, 0, w, h);

          const minFreq = 25;
          const maxFreq = 14000;
          const minDb = -100;
          const maxDb = -10;
          const padLeft = 38;
          const padRight = 12;
          const padTop = 14;
          const padBottom = 22;
          const plotW = w - padLeft - padRight;
          const plotH = h - padTop - padBottom;

          const freqToX = (f: number) =>
            padLeft + (Math.log10(f / minFreq) / Math.log10(maxFreq / minFreq)) * plotW;
          const dbToY = (db: number) => {
            const clamped = Math.max(minDb, Math.min(maxDb, db));
            return padTop + ((maxDb - clamped) / (maxDb - minDb)) * plotH;
          };

          // Grid lines (dB)
          ctx.strokeStyle = '#1E232E';
          ctx.lineWidth = 1;
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#6B7487';
          ctx.textAlign = 'right';
          for (const db of [-20, -40, -60, -80]) {
            const y = dbToY(db);
            ctx.beginPath();
            ctx.moveTo(padLeft, y);
            ctx.lineTo(w - padRight, y);
            ctx.stroke();
            ctx.fillText(`${db}`, padLeft - 6, y + 3);
          }

          // Grid lines (frequency)
          ctx.textAlign = 'center';
          for (const f of [30, 50, 60, 100, 120, 240, 500, 1000, 2500, 5000, 10000]) {
            const x = freqToX(f);
            ctx.strokeStyle = f === 50 || f === 60 ? '#2A2F3B' : '#1A1F29';
            ctx.beginPath();
            ctx.moveTo(x, padTop);
            ctx.lineTo(x, padTop + plotH);
            ctx.stroke();
            if ([30, 60, 120, 240, 500, 1000, 2500, 5000, 10000].includes(f)) {
              const label = f >= 1000 ? `${f / 1000}k` : `${f}`;
              ctx.fillText(label, x, h - 6);
            }
          }

          // Highlight active hum notch bands
          const cur = settingsRef.current;
          if (!cur.bypass && cur.harmonics > 0) {
            const baseHz = cur.mainsHz === 'auto' ? snap.activeNotchHz : cur.mainsHz;
            for (let k = 1; k <= cur.harmonics; k++) {
              const f = baseHz * k;
              const x = freqToX(f);
              ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
              ctx.fillRect(x - 4, padTop, 8, plotH);
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
              ctx.beginPath();
              ctx.setLineDash([3, 3]);
              ctx.moveTo(x, padTop);
              ctx.lineTo(x, padTop + plotH);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }

          // Draw spectrum helper
          const plotSpectrum = (spec: Float32Array, stroke: string, fill: string | null) => {
            const binHz = snap.sampleRate / (spec.length * 2);
            ctx.beginPath();
            let started = false;
            const steps = Math.min(plotW, 320);
            for (let s = 0; s <= steps; s++) {
              const ratio = s / steps;
              const f = minFreq * Math.pow(maxFreq / minFreq, ratio);
              const binStart = Math.max(1, Math.floor(f / binHz));
              const nextF = minFreq * Math.pow(maxFreq / minFreq, (s + 1) / steps);
              const binEnd = Math.min(spec.length - 1, Math.max(binStart, Math.floor(nextF / binHz)));
              let peak = -100;
              for (let b = binStart; b <= binEnd; b++) {
                if (spec[b] > peak) peak = spec[b];
              }
              const x = padLeft + ratio * plotW;
              const y = dbToY(peak);
              if (!started) {
                ctx.moveTo(x, y);
                started = true;
              } else {
                ctx.lineTo(x, y);
              }
            }
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            if (fill) {
              ctx.lineTo(padLeft + plotW, padTop + plotH);
              ctx.lineTo(padLeft, padTop + plotH);
              ctx.closePath();
              ctx.fillStyle = fill;
              ctx.fill();
            }
          };

          if (snap.source !== 'idle') {
            // Raw input trace (amber)
            plotSpectrum(
              snap.preSpectrum,
              'rgba(245, 158, 11, 0.72)',
              'rgba(245, 158, 11, 0.08)'
            );
            // Cleaned output trace (emerald)
            plotSpectrum(
              snap.postSpectrum,
              cur.bypass ? 'rgba(148, 163, 184, 0.65)' : '#22C55E',
              cur.bypass ? null : 'rgba(34, 197, 94, 0.12)'
            );
          } else {
            ctx.fillStyle = '#6B7487';
            ctx.font = '12px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              'Click "Live Audio Input" or "Test Signal" to inspect hum & static',
              padLeft + plotW / 2,
              padTop + plotH / 2
            );
          }
        }
      }

      // Update React telemetry readouts at ~10 Hz to stay ultra light
      frameCount += 1;
      if (frameCount % 6 === 0) {
        const { preSpectrum: _pre, postSpectrum: _post, ...rest } = snap;
        setSnapshot(rest);
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const sev = SEVERITY_META[snapshot.severity];
  const activeHz = settings.mainsHz === 'auto' ? snapshot.activeNotchHz : settings.mainsHz;
  const hissSavedDb = Math.max(0, snapshot.staticFloorDb - snapshot.postStaticFloorDb);

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#151820] border border-[#272C38] rounded-lg px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-[#1B1F29] border border-[#272C38] flex items-center justify-center text-[#F59E0B] shrink-0">
            <Waves className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[#E8ECF2] tracking-tight">
              Static &amp; Hum Eliminator
            </h1>
            <p className="text-xs text-[#8C96A8] flex items-center gap-2 truncate">
              <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${source === 'idle' ? 'bg-[#5A6478]' : sev.dotClass}`} />
              <span className={source === 'idle' ? 'text-[#8C96A8]' : sev.textClass}>
                {source === 'idle' ? 'Standby' : sev.label}
              </span>
              <span className="text-[#5A6478]">·</span>
              <span className="truncate">{snapshot.diagnosis}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleStartLive}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              source === 'live'
                ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/50'
                : 'bg-[#1B1F29] text-[#E8ECF2] border-[#2F3646] hover:bg-[#252B39]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            Live Audio Input
          </button>

          <button
            type="button"
            onClick={handleStartTest}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              source === 'test'
                ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                : 'bg-[#1B1F29] text-[#E8ECF2] border-[#2F3646] hover:bg-[#252B39]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Test Signal
          </button>

          {source !== 'idle' && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-[#1B1F29] text-[#E8ECF2] border border-[#2F3646] hover:border-[#EF4444]/60 hover:text-[#EF4444] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}

          <button
            type="button"
            onClick={handleAutoTune}
            disabled={source === 'idle'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 text-[#0F1115] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Auto-Detect &amp; Clean
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ bypass: !settings.bypass })}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              settings.bypass
                ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/50'
                : 'bg-[#1B1F29] text-[#22C55E] border-[#22C55E]/40 hover:bg-[#222938]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {settings.bypass ? 'Bypassed (Raw)' : 'Filter Active'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-[#EF4444]/10 border border-[#EF4444]/40 px-4 py-2.5 text-xs text-[#FCA5A5]">
          Audio input error: {error}
        </div>
      )}

      {/* Test Signal Generator Strip (explicitly labeled synthetic test signal) */}
      {source === 'test' && (
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#151820] border border-[#F59E0B]/30 rounded-lg px-5 py-3 text-xs">
          <div className="flex items-center gap-2 text-[#F59E0B] font-medium">
            <span>Test Signal Generator</span>
            <span className="text-[#8C96A8] font-normal">
              (Synthetic tone + hum + static to preview A/B elimination)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.testToneEnabled}
                onChange={(e) => updateSettings({ testToneEnabled: e.target.checked })}
                className="accent-[#F59E0B]"
              />
              Synth Tone
            </label>
            <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.testHumEnabled}
                onChange={(e) => updateSettings({ testHumEnabled: e.target.checked })}
                className="accent-[#F59E0B]"
              />
              Hum
            </label>
            <select
              value={settings.testHumHz}
              onChange={(e) => updateSettings({ testHumHz: Number(e.target.value) as 50 | 60 })}
              className="bg-[#0F1115] border border-[#2F3646] rounded px-2 py-1 text-xs text-[#E8ECF2] font-mono"
            >
              <option value={60}>60 Hz (US)</option>
              <option value={50}>50 Hz (EU)</option>
            </select>
            <label className="inline-flex items-center gap-2 text-[#9AA5B8]">
              Hum
              <input
                type="range"
                min={0}
                max={0.35}
                step={0.01}
                value={settings.testHumLevel}
                onChange={(e) => updateSettings({ testHumLevel: Number(e.target.value) })}
                className="hw-slider w-20"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-[#9AA5B8]">
              Static
              <input
                type="range"
                min={0}
                max={0.25}
                step={0.01}
                value={settings.testStaticLevel}
                onChange={(e) => updateSettings({ testStaticLevel: Number(e.target.value) })}
                className="hw-slider w-20"
              />
            </label>
          </div>
        </div>
      )}

      {/* Dual-Trace Spectrum Analyzer */}
      <div className="bg-[#151820] border border-[#272C38] rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[#272C38]">
          <div className="text-xs font-medium text-[#E8ECF2]">
            Live Frequency Spectrum (25 Hz – 14 kHz)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#8C96A8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] bg-[#F59E0B] inline-block" />
              Raw Input
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-[2px] bg-[#22C55E] inline-block" />
              {settings.bypass ? 'Output (Bypassed)' : 'Cleaned Output'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#F59E0B]/20 border border-[#F59E0B]/60 inline-block" />
              Notches ({activeHz} Hz × {settings.harmonics})
            </span>
          </div>
        </div>
        <div className="p-3">
          <canvas
            ref={canvasRef}
            className="w-full h-[230px] block rounded border border-[#1E232E]"
          />
        </div>
      </div>

      {/* Live Detector Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#151820] border border-[#272C38] rounded-lg px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8C96A8]">Mains Hum Detection</div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#E8ECF2]">
            {source === 'idle'
              ? '—'
              : snapshot.detectedHumHz
                ? `${snapshot.detectedHumHz} Hz`
                : 'None'}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#8C96A8]">
            50Hz: +{snapshot.hum50ProminenceDb.toFixed(1)} · 60Hz: +{snapshot.hum60ProminenceDb.toFixed(1)} dB
          </div>
        </div>

        <div className="bg-[#151820] border border-[#272C38] rounded-lg px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8C96A8]">Static / Hiss Floor</div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#E8ECF2]">
            {source === 'idle' ? '—' : formatDb(snapshot.staticFloorDb)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#22C55E]">
            {source === 'idle' || settings.bypass
              ? '2.5–12 kHz band'
              : `Reduced by ${hissSavedDb.toFixed(1)} dB`}
          </div>
        </div>

        <div className="bg-[#151820] border border-[#272C38] rounded-lg px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8C96A8]">Input / Cleaned RMS</div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-[#E8ECF2]">
            {source === 'idle' ? '—' : formatDb(snapshot.postRmsDb)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#8C96A8]">
            In: {formatDb(snapshot.rmsDb)} · Peak: {formatDb(snapshot.peakDb)}
          </div>
        </div>

        <div className="bg-[#151820] border border-[#272C38] rounded-lg px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-[#8C96A8]">DC Offset &amp; Gate</div>
          <div className={`mt-1.5 text-lg font-semibold font-mono tabular-nums ${snapshot.clipping ? 'text-[#EF4444]' : 'text-[#E8ECF2]'}`}>
            {source === 'idle'
              ? '—'
              : snapshot.clipping
                ? 'CLIP'
                : `${(snapshot.dcOffset * 100).toFixed(2)}%`}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-[#8C96A8]">
            Gate attenuation: -{snapshot.gateReductionDb.toFixed(1)} dB
          </div>
        </div>
      </div>

      {/* DSP Filter Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Column 1: Hum & Sub-Rumble Notch Cascade */}
        <section className="bg-[#151820] border border-[#272C38] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#E8ECF2]">
              <SlidersHorizontal className="w-4 h-4 text-[#F59E0B]" />
              Hum &amp; Rumble Notch Filters
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[11px] text-[#8C96A8] hover:text-[#E8ECF2] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#9AA5B8]">Mains Frequency</span>
            <div className="inline-flex rounded-md border border-[#2F3646] overflow-hidden">
              {(['auto', 50, 60] as MainsFrequencySetting[]).map((opt) => (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => updateSettings({ mainsHz: opt })}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    settings.mainsHz === opt
                      ? 'bg-[#F59E0B] text-[#0F1115]'
                      : 'bg-[#0F1115] text-[#9AA5B8] hover:text-[#E8ECF2]'
                  }`}
                >
                  {opt === 'auto' ? 'Auto' : `${opt} Hz`}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#9AA5B8]">Harmonic Notches</span>
              <span className="font-mono tabular-nums text-[#E8ECF2]">
                {settings.harmonics === 0
                  ? 'Off'
                  : Array.from({ length: settings.harmonics }, (_, i) => `${activeHz * (i + 1)}`).join(', ') + ' Hz'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={1}
              value={settings.harmonics}
              onChange={(e) => updateSettings({ harmonics: Number(e.target.value) })}
              className="hw-slider w-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-[#9AA5B8]">Notch Sharpness (Q)</span>
              <span className="font-mono tabular-nums text-[#E8ECF2]">{settings.notchQ}</span>
            </div>
            <input
              type="range"
              min={6}
              max={45}
              step={1}
              value={settings.notchQ}
              onChange={(e) => updateSettings({ notchQ: Number(e.target.value) })}
              className="hw-slider w-full"
            />
            <p className="text-[11px] text-[#6B7487]">
              Higher Q removes narrow hum cleanly while leaving bass notes untouched.
            </p>
          </div>

          <div className="pt-3 border-t border-[#272C38] space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.highPassEnabled}
                  onChange={(e) => updateSettings({ highPassEnabled: e.target.checked })}
                  className="accent-[#F59E0B]"
                />
                DC-Block / Sub-Rumble High-Pass
              </label>
              <span className="text-xs font-mono tabular-nums text-[#E8ECF2]">
                {settings.highPassEnabled ? `${settings.highPassHz} Hz` : 'Off'}
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={120}
              step={1}
              disabled={!settings.highPassEnabled}
              value={settings.highPassHz}
              onChange={(e) => updateSettings({ highPassHz: Number(e.target.value) })}
              className="hw-slider w-full disabled:opacity-40"
            />
          </div>
        </section>

        {/* Column 2: Static/Hiss Suppression, Gate & Monitor */}
        <section className="bg-[#151820] border border-[#272C38] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#E8ECF2]">
              <Waves className="w-4 h-4 text-[#22C55E]" />
              Static / Hiss &amp; Noise Gate
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ monitorEnabled: !settings.monitorEnabled })}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                settings.monitorEnabled
                  ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/50'
                  : 'bg-[#0F1115] text-[#8C96A8] border-[#2F3646] hover:text-[#E8ECF2]'
              }`}
            >
              {settings.monitorEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              Monitor {settings.monitorEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA5B8]">Hiss Reduction</span>
                <span className="font-mono tabular-nums text-[#E8ECF2]">-{settings.hissReductionDb} dB</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={settings.hissReductionDb}
                onChange={(e) => updateSettings({ hissReductionDb: Number(e.target.value) })}
                className="hw-slider w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA5B8]">Hiss Cutoff</span>
                <span className="font-mono tabular-nums text-[#E8ECF2]">
                  {(settings.hissCutoffHz / 1000).toFixed(1)} kHz
                </span>
              </div>
              <input
                type="range"
                min={2500}
                max={10000}
                step={100}
                value={settings.hissCutoffHz}
                onChange={(e) => updateSettings({ hissCutoffHz: Number(e.target.value) })}
                className="hw-slider w-full"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#272C38] space-y-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#E8ECF2] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.gateEnabled}
                onChange={(e) => updateSettings({ gateEnabled: e.target.checked })}
                className="accent-[#22C55E]"
              />
              Dynamic Noise Gate
            </label>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA5B8]">Threshold</span>
                  <span className="font-mono tabular-nums text-[#E8ECF2]">{settings.gateThresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-75}
                  max={-15}
                  step={1}
                  disabled={!settings.gateEnabled}
                  value={settings.gateThresholdDb}
                  onChange={(e) => updateSettings({ gateThresholdDb: Number(e.target.value) })}
                  className="hw-slider w-full disabled:opacity-40"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9AA5B8]">Depth</span>
                  <span className="font-mono tabular-nums text-[#E8ECF2]">-{settings.gateReductionDb} dB</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={36}
                  step={1}
                  disabled={!settings.gateEnabled}
                  value={settings.gateReductionDb}
                  onChange={(e) => updateSettings({ gateReductionDb: Number(e.target.value) })}
                  className="hw-slider w-full disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#272C38] grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA5B8]">Input Trim</span>
                <span className="font-mono tabular-nums text-[#E8ECF2]">
                  {settings.inputGainDb > 0 ? `+${settings.inputGainDb}` : settings.inputGainDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={18}
                step={1}
                value={settings.inputGainDb}
                onChange={(e) => updateSettings({ inputGainDb: Number(e.target.value) })}
                className="hw-slider w-full"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#9AA5B8]">Output Trim</span>
                <span className="font-mono tabular-nums text-[#E8ECF2]">
                  {settings.outputGainDb > 0 ? `+${settings.outputGainDb}` : settings.outputGainDb} dB
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={settings.outputGainDb}
                onChange={(e) => updateSettings({ outputGainDb: Number(e.target.value) })}
                className="hw-slider w-full"
              />
            </div>
          </div>

          {source === 'live' && settings.monitorEnabled && (
            <p className="text-[11px] text-[#F59E0B]">
              Speaker monitor is ON — use headphones when monitoring a live microphone to avoid feedback.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
