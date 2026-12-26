export type HumSourceMode = 'idle' | 'live' | 'test';
export type MainsFrequencySetting = 'auto' | 50 | 60;
export type NoiseSeverity = 'clean' | 'low' | 'moderate' | 'high';

export interface HumEliminatorSettings {
  bypass: boolean;
  mainsHz: MainsFrequencySetting;
  harmonics: number; // 0..4 (0 = off, 1 = f0, 4 = f0..4*f0)
  notchQ: number; // 6..45
  highPassEnabled: boolean;
  highPassHz: number; // 20..120
  hissReductionDb: number; // 0..24 (applied as negative high-shelf gain)
  hissCutoffHz: number; // 2500..10000
  gateEnabled: boolean;
  gateThresholdDb: number; // -75..-15
  gateReductionDb: number; // 0..36
  inputGainDb: number; // -12..+18
  outputGainDb: number; // -12..+12
  monitorEnabled: boolean; // default false to prevent mic/speaker feedback
  testHumEnabled: boolean;
  testHumHz: 50 | 60;
  testHumLevel: number; // 0..0.35
  testStaticLevel: number; // 0..0.25
  testToneEnabled: boolean;
}

export const DEFAULT_HUM_SETTINGS: HumEliminatorSettings = {
  bypass: false,
  mainsHz: 'auto',
  harmonics: 4,
  notchQ: 22,
  highPassEnabled: true,
  highPassHz: 35,
  hissReductionDb: 8,
  hissCutoffHz: 4200,
  gateEnabled: true,
  gateThresholdDb: -48,
  gateReductionDb: 18,
  inputGainDb: 0,
  outputGainDb: 0,
  monitorEnabled: false,
  testHumEnabled: true,
  testHumHz: 60,
  testHumLevel: 0.14,
  testStaticLevel: 0.08,
  testToneEnabled: true,
};

export interface HumAnalysisSnapshot {
  source: HumSourceMode;
  sampleRate: number;
  rmsDb: number;
  peakDb: number;
  postRmsDb: number;
  dcOffset: number;
  clipping: boolean;
  hum50ProminenceDb: number;
  hum60ProminenceDb: number;
  detectedHumHz: 50 | 60 | null;
  activeNotchHz: 50 | 60;
  staticFloorDb: number;
  postStaticFloorDb: number;
  gateReductionDb: number;
  severity: NoiseSeverity;
  diagnosis: string;
  preSpectrum: Float32Array;
  postSpectrum: Float32Array;
}

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

function gainToDb(val: number): number {
  if (val <= 1e-6) return -100;
  return Math.max(-100, 20 * Math.log10(val));
}

export class HumEliminatorEngine {
  private ctx: AudioContext | null = null;
  private sourceMode: HumSourceMode = 'idle';
  private mediaStream: MediaStream | null = null;
  private sourceNode: AudioNode | null = null;

  // Synthetic test signal nodes
  private testHumOsc1: OscillatorNode | null = null;
  private testHumOsc2: OscillatorNode | null = null;
  private testHumOsc3: OscillatorNode | null = null;
  private testHumGain: GainNode | null = null;
  private testNoiseSrc: AudioBufferSourceNode | null = null;
  private testNoiseGain: GainNode | null = null;
  private testToneOsc: OscillatorNode | null = null;
  private testToneOsc2: OscillatorNode | null = null;
  private testToneGain: GainNode | null = null;
  private testSumGain: GainNode | null = null;

  // DSP processing nodes
  private inputGain: GainNode | null = null;
  private preAnalyser: AnalyserNode | null = null;
  private highPass: BiquadFilterNode | null = null;
  private notches: BiquadFilterNode[] = [];
  private hissShelf: BiquadFilterNode | null = null;
  private gateGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private postAnalyser: AnalyserNode | null = null;
  private monitorGain: GainNode | null = null;

  // Analysis buffers & smoothing state
  private preFreqBuf = new Float32Array(4096);
  private postFreqBuf = new Float32Array(4096);
  private preTimeBuf = new Float32Array(2048);
  private postTimeBuf = new Float32Array(2048);
  private gateEnvelopeDb = 0;
  private activeNotchHz: 50 | 60 = 60;
  private settings: HumEliminatorSettings = { ...DEFAULT_HUM_SETTINGS };

  public getSourceMode(): HumSourceMode {
    return this.sourceMode;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext): void {
    this.inputGain = ctx.createGain();
    this.preAnalyser = ctx.createAnalyser();
    this.preAnalyser.fftSize = 8192;
    this.preAnalyser.smoothingTimeConstant = 0.72;
    this.preFreqBuf = new Float32Array(this.preAnalyser.frequencyBinCount);
    this.preTimeBuf = new Float32Array(2048);

    this.highPass = ctx.createBiquadFilter();
    this.highPass.type = 'highpass';
    this.highPass.Q.value = 0.707;

    this.notches = Array.from({ length: 4 }, () => {
      const f = ctx.createBiquadFilter();
      f.type = 'notch';
      return f;
    });

    this.hissShelf = ctx.createBiquadFilter();
    this.hissShelf.type = 'highshelf';

    this.gateGain = ctx.createGain();
    this.gateGain.gain.value = 1;

    this.wetGain = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.outputGain = ctx.createGain();

    this.postAnalyser = ctx.createAnalyser();
    this.postAnalyser.fftSize = 8192;
    this.postAnalyser.smoothingTimeConstant = 0.72;
    this.postFreqBuf = new Float32Array(this.postAnalyser.frequencyBinCount);
    this.postTimeBuf = new Float32Array(2048);

    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = 0;

    // Connect wet path: input -> preAnalyser -> HPF -> 4 notches -> hissShelf -> gate -> wetGain -> output
    this.inputGain.connect(this.preAnalyser);

    let chain: AudioNode = this.preAnalyser;
    chain.connect(this.highPass);
    chain = this.highPass;
    for (const notch of this.notches) {
      chain.connect(notch);
      chain = notch;
    }
    chain.connect(this.hissShelf);
    this.hissShelf.connect(this.gateGain);
    this.gateGain.connect(this.wetGain);
    this.wetGain.connect(this.outputGain);

    // Dry bypass path
    this.preAnalyser.connect(this.dryGain);
    this.dryGain.connect(this.outputGain);

    // Output -> postAnalyser -> monitorGain -> speakers
    this.outputGain.connect(this.postAnalyser);
    this.postAnalyser.connect(this.monitorGain);
    this.monitorGain.connect(ctx.destination);

    this.applySettings(this.settings);
  }

  public applySettings(next: HumEliminatorSettings): void {
    this.settings = { ...next };
    if (!this.ctx || !this.inputGain || !this.outputGain || !this.highPass || !this.hissShelf || !this.wetGain || !this.dryGain || !this.monitorGain) {
      return;
    }
    const now = this.ctx.currentTime;

    this.inputGain.gain.setTargetAtTime(dbToGain(next.inputGainDb), now, 0.02);
    this.outputGain.gain.setTargetAtTime(dbToGain(next.outputGainDb), now, 0.02);

    // Dry/wet crossfade for click-free A/B bypass
    this.wetGain.gain.setTargetAtTime(next.bypass ? 0 : 1, now, 0.015);
    this.dryGain.gain.setTargetAtTime(next.bypass ? 1 : 0, now, 0.015);

    // High-pass DC / rumble filter
    const hpFreq = next.highPassEnabled ? Math.max(20, Math.min(120, next.highPassHz)) : 5;
    this.highPass.frequency.setTargetAtTime(hpFreq, now, 0.02);

    // Determine active notch fundamental
    const baseHz: 50 | 60 = next.mainsHz === 'auto' ? this.activeNotchHz : next.mainsHz;
    this.activeNotchHz = baseHz;
    const nyquist = this.ctx.sampleRate / 2;
    this.notches.forEach((notch, idx) => {
      const harmonic = idx + 1;
      const targetFreq = baseHz * harmonic;
      if (harmonic <= next.harmonics && targetFreq < nyquist * 0.9) {
        notch.type = 'notch';
        notch.frequency.setTargetAtTime(targetFreq, now, 0.02);
        notch.Q.setTargetAtTime(Math.max(4, Math.min(50, next.notchQ)), now, 0.02);
      } else {
        // Effectively transparent high-Q bypass outside active harmonics
        notch.type = 'allpass';
        notch.frequency.setTargetAtTime(targetFreq, now, 0.02);
        notch.Q.setTargetAtTime(0.7, now, 0.02);
      }
    });

    // Broadband hiss shelf
    this.hissShelf.frequency.setTargetAtTime(next.hissCutoffHz, now, 0.02);
    this.hissShelf.gain.setTargetAtTime(-Math.max(0, Math.min(24, next.hissReductionDb)), now, 0.02);

    // Monitor safety gain
    this.monitorGain.gain.setTargetAtTime(next.monitorEnabled ? 0.65 : 0, now, 0.03);

    // Live-update test generator if running
    if (this.sourceMode === 'test') {
      this.updateTestSignalNodes();
    }
  }

  private disconnectSource(): void {
    try {
      this.sourceNode?.disconnect();
    } catch {
      // Ignore
    }
    this.sourceNode = null;

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }

    const stopNode = (node: OscillatorNode | AudioBufferSourceNode | null) => {
      if (!node) return;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore
      }
    };
    stopNode(this.testHumOsc1);
    stopNode(this.testHumOsc2);
    stopNode(this.testHumOsc3);
    stopNode(this.testNoiseSrc);
    stopNode(this.testToneOsc);
    stopNode(this.testToneOsc2);
    this.testHumOsc1 = null;
    this.testHumOsc2 = null;
    this.testHumOsc3 = null;
    this.testNoiseSrc = null;
    this.testToneOsc = null;
    this.testToneOsc2 = null;
    this.testHumGain = null;
    this.testNoiseGain = null;
    this.testToneGain = null;
    this.testSumGain = null;
  }

  public async startLiveInput(): Promise<{ ok: boolean; error?: string }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Audio input capture is not supported in this browser.' };
    }
    this.disconnectSource();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const ctx = this.ensureContext();
      this.mediaStream = stream;
      this.sourceNode = ctx.createMediaStreamSource(stream);
      this.sourceNode.connect(this.inputGain!);
      this.sourceMode = 'live';
      this.applySettings(this.settings);
      return { ok: true };
    } catch (err) {
      this.sourceMode = 'idle';
      const msg = err instanceof Error ? err.message : 'Microphone/line-in permission denied.';
      return { ok: false, error: msg };
    }
  }

  public startTestSignal(): void {
    this.disconnectSource();
    const ctx = this.ensureContext();

    this.testSumGain = ctx.createGain();
    this.testSumGain.gain.value = 0.85;

    // Mains hum fundamental + 2nd & 3rd harmonics
    this.testHumGain = ctx.createGain();
    this.testHumOsc1 = ctx.createOscillator();
    this.testHumOsc2 = ctx.createOscillator();
    this.testHumOsc3 = ctx.createOscillator();
    const h2 = ctx.createGain();
    const h3 = ctx.createGain();
    h2.gain.value = 0.45;
    h3.gain.value = 0.25;

    this.testHumOsc1.type = 'sine';
    this.testHumOsc2.type = 'sine';
    this.testHumOsc3.type = 'sine';
    this.testHumOsc1.connect(this.testHumGain);
    this.testHumOsc2.connect(h2);
    h2.connect(this.testHumGain);
    this.testHumOsc3.connect(h3);
    h3.connect(this.testHumGain);
    this.testHumGain.connect(this.testSumGain);

    // Broadband white-noise static floor
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.testNoiseSrc = ctx.createBufferSource();
    this.testNoiseSrc.buffer = noiseBuf;
    this.testNoiseSrc.loop = true;
    this.testNoiseGain = ctx.createGain();
    this.testNoiseSrc.connect(this.testNoiseGain);
    this.testNoiseGain.connect(this.testSumGain);

    // Warm musical synth interval (A3 + E4) so user hears tone clarity vs noise removal
    this.testToneGain = ctx.createGain();
    this.testToneOsc = ctx.createOscillator();
    this.testToneOsc2 = ctx.createOscillator();
    this.testToneOsc.type = 'triangle';
    this.testToneOsc2.type = 'sine';
    this.testToneOsc.frequency.value = 220;
    this.testToneOsc2.frequency.value = 329.63;
    const toneMix2 = ctx.createGain();
    toneMix2.gain.value = 0.55;
    this.testToneOsc.connect(this.testToneGain);
    this.testToneOsc2.connect(toneMix2);
    toneMix2.connect(this.testToneGain);
    this.testToneGain.connect(this.testSumGain);

    this.testSumGain.connect(this.inputGain!);
    this.sourceNode = this.testSumGain;

    this.testHumOsc1.start();
    this.testHumOsc2.start();
    this.testHumOsc3.start();
    this.testNoiseSrc.start();
    this.testToneOsc.start();
    this.testToneOsc2.start();

    this.sourceMode = 'test';
    this.updateTestSignalNodes();
    this.applySettings(this.settings);
  }

  private updateTestSignalNodes(): void {
    if (!this.ctx || !this.testHumGain || !this.testNoiseGain || !this.testToneGain || !this.testHumOsc1 || !this.testHumOsc2 || !this.testHumOsc3) {
      return;
    }
    const now = this.ctx.currentTime;
    const hz = this.settings.testHumHz;
    this.testHumOsc1.frequency.setTargetAtTime(hz, now, 0.02);
    this.testHumOsc2.frequency.setTargetAtTime(hz * 2, now, 0.02);
    this.testHumOsc3.frequency.setTargetAtTime(hz * 3, now, 0.02);
    this.testHumGain.gain.setTargetAtTime(
      this.settings.testHumEnabled ? this.settings.testHumLevel : 0,
      now,
      0.03
    );
    this.testNoiseGain.gain.setTargetAtTime(this.settings.testStaticLevel, now, 0.03);
    this.testToneGain.gain.setTargetAtTime(this.settings.testToneEnabled ? 0.14 : 0, now, 0.03);
  }

  public stop(): void {
    this.disconnectSource();
    this.sourceMode = 'idle';
    this.gateEnvelopeDb = 0;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private measureBinProminence(spec: Float32Array, sampleRate: number, freqHz: number): number {
    const binHz = sampleRate / (spec.length * 2);
    const center = Math.round(freqHz / binHz);
    if (center < 2 || center >= spec.length - 4) return 0;

    const peakDb = Math.max(
      spec[center - 1] ?? -100,
      spec[center] ?? -100,
      spec[center + 1] ?? -100
    );
    // Neighbor baseline ~12..25 Hz away on both sides
    const offsetLo = Math.max(2, Math.round(14 / binHz));
    const offsetHi = Math.max(3, Math.round(24 / binHz));
    const samples: number[] = [];
    for (let i = center - offsetHi; i <= center - offsetLo; i++) {
      if (i >= 1 && i < spec.length) samples.push(spec[i]);
    }
    for (let i = center + offsetLo; i <= center + offsetHi; i++) {
      if (i >= 1 && i < spec.length) samples.push(spec[i]);
    }
    if (samples.length === 0) return 0;
    samples.sort((a, b) => a - b);
    const medianNeighbor = samples[Math.floor(samples.length / 2)];
    return Math.max(0, peakDb - medianNeighbor);
  }

  private measureBandAvgDb(spec: Float32Array, sampleRate: number, lowHz: number, highHz: number): number {
    const binHz = sampleRate / (spec.length * 2);
    const start = Math.max(1, Math.floor(lowHz / binHz));
    const end = Math.min(spec.length - 1, Math.ceil(highHz / binHz));
    if (end <= start) return -100;
    let sum = 0;
    for (let i = start; i <= end; i++) {
      sum += spec[i];
    }
    return sum / (end - start + 1);
  }

  public sample(): HumAnalysisSnapshot {
    if (!this.ctx || !this.preAnalyser || !this.postAnalyser || this.sourceMode === 'idle') {
      return {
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
        activeNotchHz: this.activeNotchHz,
        staticFloorDb: -100,
        postStaticFloorDb: -100,
        gateReductionDb: 0,
        severity: 'clean',
        diagnosis: 'Idle — choose Live Audio Input or Test Signal to analyze.',
        preSpectrum: this.preFreqBuf,
        postSpectrum: this.postFreqBuf,
      };
    }

    const sampleRate = this.ctx.sampleRate;
    this.preAnalyser.getFloatFrequencyData(this.preFreqBuf);
    this.postAnalyser.getFloatFrequencyData(this.postFreqBuf);
    this.preAnalyser.getFloatTimeDomainData(this.preTimeBuf);
    this.postAnalyser.getFloatTimeDomainData(this.postTimeBuf);

    // Pre RMS, Peak, DC Offset
    let sumSq = 0;
    let sum = 0;
    let peak = 0;
    for (let i = 0; i < this.preTimeBuf.length; i++) {
      const s = this.preTimeBuf[i];
      sum += s;
      sumSq += s * s;
      const a = Math.abs(s);
      if (a > peak) peak = a;
    }
    const rmsDb = gainToDb(Math.sqrt(sumSq / this.preTimeBuf.length));
    const peakDb = gainToDb(peak);
    const dcOffset = sum / this.preTimeBuf.length;
    const clipping = peak >= 0.985;

    // Post RMS
    let postSumSq = 0;
    for (let i = 0; i < this.postTimeBuf.length; i++) {
      const s = this.postTimeBuf[i];
      postSumSq += s * s;
    }
    const postRmsDb = gainToDb(Math.sqrt(postSumSq / this.postTimeBuf.length));

    // Smooth dynamic noise gate envelope
    if (this.gateGain) {
      let targetReduction = 0;
      if (this.settings.gateEnabled && !this.settings.bypass && rmsDb < this.settings.gateThresholdDb) {
        targetReduction = -this.settings.gateReductionDb;
      }
      const coeff = targetReduction < this.gateEnvelopeDb ? 0.25 : 0.08;
      this.gateEnvelopeDb += (targetReduction - this.gateEnvelopeDb) * coeff;
      this.gateGain.gain.setTargetAtTime(dbToGain(this.gateEnvelopeDb), this.ctx.currentTime, 0.015);
    }

    // 50Hz vs 60Hz hum + harmonic prominence detection
    const p50 =
      this.measureBinProminence(this.preFreqBuf, sampleRate, 50) * 0.6 +
      this.measureBinProminence(this.preFreqBuf, sampleRate, 100) * 0.25 +
      this.measureBinProminence(this.preFreqBuf, sampleRate, 150) * 0.15;
    const p60 =
      this.measureBinProminence(this.preFreqBuf, sampleRate, 60) * 0.6 +
      this.measureBinProminence(this.preFreqBuf, sampleRate, 120) * 0.25 +
      this.measureBinProminence(this.preFreqBuf, sampleRate, 180) * 0.15;

    let detectedHumHz: 50 | 60 | null = null;
    if (p60 >= 7.5 && p60 >= p50 + 2.0) detectedHumHz = 60;
    else if (p50 >= 7.5 && p50 >= p60 + 2.0) detectedHumHz = 50;

    // Auto-follow notch frequency smoothly when mainsHz is set to 'auto'
    if (this.settings.mainsHz === 'auto' && detectedHumHz && detectedHumHz !== this.activeNotchHz) {
      this.activeNotchHz = detectedHumHz;
      this.applySettings(this.settings);
    }

    // Broadband static / hiss floor (2.5 kHz – 12 kHz)
    const staticFloorDb = this.measureBandAvgDb(this.preFreqBuf, sampleRate, 2500, 12000);
    const postStaticFloorDb = this.measureBandAvgDb(this.postFreqBuf, sampleRate, 2500, 12000);

    const maxHumProm = Math.max(p50, p60);
    let severity: NoiseSeverity = 'clean';
    if (clipping || maxHumProm >= 18 || staticFloorDb >= -52) severity = 'high';
    else if (maxHumProm >= 12 || staticFloorDb >= -64) severity = 'moderate';
    else if (maxHumProm >= 7.5 || staticFloorDb >= -76 || Math.abs(dcOffset) > 0.025) severity = 'low';

    const parts: string[] = [];
    if (clipping) parts.push('Input clipping detected');
    if (detectedHumHz) {
      const region = detectedHumHz === 60 ? 'US/60Hz' : 'EU/50Hz';
      parts.push(`${detectedHumHz} Hz mains hum (${region}, +${maxHumProm.toFixed(1)} dB)`);
    }
    if (staticFloorDb >= -74) {
      parts.push(`Broadband static/hiss (${staticFloorDb.toFixed(1)} dB)`);
    }
    if (Math.abs(dcOffset) > 0.025) {
      parts.push(`DC offset (${(dcOffset * 100).toFixed(1)}%)`);
    }
    const diagnosis =
      parts.length > 0
        ? parts.join(' · ')
        : 'Signal looks clean — low hum and minimal static floor.';

    return {
      source: this.sourceMode,
      sampleRate,
      rmsDb,
      peakDb,
      postRmsDb,
      dcOffset,
      clipping,
      hum50ProminenceDb: p50,
      hum60ProminenceDb: p60,
      detectedHumHz,
      activeNotchHz: this.activeNotchHz,
      staticFloorDb,
      postStaticFloorDb,
      gateReductionDb: Math.abs(this.gateEnvelopeDb),
      severity,
      diagnosis,
      preSpectrum: this.preFreqBuf,
      postSpectrum: this.postFreqBuf,
    };
  }
}

export const humEliminator = new HumEliminatorEngine();
