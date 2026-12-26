import { MidiPluginEntry, SoundEngineMode } from '../types/midi';

interface ActiveVoice {
  inputId: string;
  note: number;
  baseFreq: number;
  oscs: OscillatorNode[];
  oscRatios: number[];
  filter?: BiquadFilterNode;
  gain: GainNode;
  sustained: boolean;
  startedAt: number;
  releaseSec?: number;
}

export interface SynthDiagnostics {
  state: AudioContextState | 'uninitialized';
  enabled: boolean;
  activeVoices: number;
  level: number; // 0..1 peak RMS
  sampleRate: number;
  lastVoiceLabel: string | null;
  lastBlockReason: string | null;
}

class LiveMidiSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private chorusWet: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Uint8Array<ArrayBuffer> | null = null;
  private voices: Map<string, ActiveVoice> = new Map();
  private sourceVolumes: Map<string, number> = new Map();
  private sourceBuses: Map<string, { dry: GainNode; wet: GainNode }> = new Map();
  private enabled = true;
  private pitchBend = 0; // -1..+1
  private cutoffNorm = 0.68; // 0..1 (CC #74)
  private resoNorm = 0.28; // 0..1 (CC #71)
  private volumeNorm = 0.85; // 0..1 (CC #7)
  private sustainDown = false;
  private lastVoiceLabel: string | null = null;
  private lastBlockReason: string | null = null;

  public setLastBlockReason(reason: string | null): void {
    this.lastBlockReason = reason;
  }

  public setMasterVolume(norm: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 0.85));
    this.volumeNorm = clamped;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.62 * clamped, this.ctx.currentTime, 0.008);
    }
  }

  public getMasterVolume(): number {
    return this.volumeNorm;
  }

  public setSourceVolume(inputId: string, norm: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 1));
    this.sourceVolumes.set(inputId, clamped);
    const bus = this.sourceBuses.get(inputId);
    if (bus && this.ctx) {
      const now = this.ctx.currentTime;
      bus.dry.gain.setTargetAtTime(clamped, now, 0.008);
      bus.wet.gain.setTargetAtTime(clamped, now, 0.008);
    }
  }

  public getSourceVolume(inputId: string): number {
    return this.sourceVolumes.get(inputId) ?? 1;
  }

  private getOrCreateSourceBus(inputId: string): { dry: GainNode; wet: GainNode } | null {
    if (!this.ctx || !this.masterGain) return null;
    const existing = this.sourceBuses.get(inputId);
    if (existing) return existing;
    const dry = this.ctx.createGain();
    const wet = this.ctx.createGain();
    const vol = this.sourceVolumes.get(inputId) ?? 1;
    dry.gain.value = vol;
    wet.gain.value = vol;
    dry.connect(this.masterGain);
    if (this.chorusWet) {
      wet.connect(this.chorusWet);
    }
    const created = { dry, wet };
    this.sourceBuses.set(inputId, created);
    return created;
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.allNotesOff();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  public getDiagnostics(): SynthDiagnostics {
    let level = 0;
    if (this.analyser && this.analyserBuf && this.ctx?.state === 'running') {
      this.analyser.getByteTimeDomainData(this.analyserBuf);
      let sum = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        const s = (this.analyserBuf[i] - 128) / 128;
        sum += s * s;
      }
      level = Math.min(1, Math.sqrt(sum / this.analyserBuf.length) * 3.8);
    }
    return {
      state: this.ctx ? this.ctx.state : 'uninitialized',
      enabled: this.enabled,
      activeVoices: this.voices.size,
      level,
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      lastVoiceLabel: this.lastVoiceLabel,
      lastBlockReason: this.lastBlockReason,
    };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.62 * this.volumeNorm;

      // Subtle Juno-style dual-tap chorus bus for analog plugin patches (e.g. TAL-U-No-62)
      this.chorusWet = this.ctx.createGain();
      this.chorusWet.gain.value = 0.28;
      const delayL = this.ctx.createDelay(0.05);
      const delayR = this.ctx.createDelay(0.05);
      delayL.delayTime.value = 0.011;
      delayR.delayTime.value = 0.016;
      const lfo = this.ctx.createOscillator();
      const lfoDepthL = this.ctx.createGain();
      const lfoDepthR = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.58;
      lfoDepthL.gain.value = 0.0028;
      lfoDepthR.gain.value = -0.0031;
      lfo.connect(lfoDepthL);
      lfo.connect(lfoDepthR);
      lfoDepthL.connect(delayL.delayTime);
      lfoDepthR.connect(delayR.delayTime);
      lfo.start();

      this.chorusWet.connect(delayL);
      this.chorusWet.connect(delayR);

      // Zero-latency analog-style soft clipper (replaces DynamicsCompressorNode's ~6ms lookahead delay)
      const limiter = this.ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        const ax = Math.abs(x);
        curve[i] =
          ax < 0.72 ? x : Math.sign(x) * (0.72 + Math.tanh((ax - 0.72) * 1.25) * 0.28);
      }
      limiter.curve = curve;
      limiter.oversample = 'none';

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyserBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      this.masterGain.connect(limiter);
      delayL.connect(limiter);
      delayR.connect(limiter);
      limiter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public noteOn(
    inputId: string,
    note: number,
    velocity: number,
    soundMode: SoundEngineMode,
    plugin?: MidiPluginEntry | null,
    programNumber = 0
  ): void {
    if (!this.enabled) {
      this.lastBlockReason = 'In-app audio is muted';
      return;
    }
    this.lastBlockReason = null;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const key = `${inputId}:${note}`;
    if (this.voices.has(key)) {
      this.killVoice(key);
    }

    // Hard polyphony cap (24 voices) so runaway triggers can never pile up indefinitely
    if (this.voices.size >= 24) {
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      this.voices.forEach((v, k) => {
        if (v.startedAt < oldestTime) {
          oldestTime = v.startedAt;
          oldestKey = k;
        }
      });
      if (oldestKey) this.killVoice(oldestKey);
    }

    const baseFreq = 440 * Math.pow(2, (note - 69) / 12);
    const freq = baseFreq * Math.pow(2, (this.pitchBend * 2) / 12);
    const velGain = Math.max(0.22, Math.min(1, velocity / 127));
    const now = ctx.currentTime;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);

    const oscs: OscillatorNode[] = [];
    let oscRatios: number[] = [];
    let filter: BiquadFilterNode | undefined;

    const sourceBus = this.getOrCreateSourceBus(inputId);
    const dryTarget: AudioNode = sourceBus ? sourceBus.dry : this.masterGain;
    const wetTarget: AudioNode | null = sourceBus ? sourceBus.wet : this.chorusWet;

    const getPluginCc = (cc: number, fallback: number): number => {
      const hit = plugin?.ccParams?.find((p) => p.cc === cc);
      if (hit && Number.isFinite(hit.value)) {
        return Math.max(0, Math.min(1, hit.value / 127));
      }
      return fallback;
    };

    const cutoff = getPluginCc(74, this.cutoffNorm);
    const reso = getPluginCc(71, this.resoNorm);
    const attackCc = plugin?.ccParams?.find((p) => p.cc === 73);
    const releaseCc = plugin?.ccParams?.find((p) => p.cc === 72);
    const attackOverride = attackCc ? 0.002 + (attackCc.value / 127) * 0.32 : null;
    const releaseOverride = releaseCc ? 0.015 + (releaseCc.value / 127) * 0.55 : null;

    const category = plugin?.category;
    const nameLower = (plugin?.name ?? '').toLowerCase();
    const pc = plugin?.programNumber ?? programNumber ?? 0;

    const isDrums = category === 'drums' || /\b(drum|kit|kick|snare|perc|808|909)\b/.test(nameLower);
    const isAcid = /\b(acid|303|squelch|tb-?303|resonant)\b/.test(nameLower);
    const isBass = !isDrums && !isAcid && /\b(bass|sub|reese|moog|low)\b/.test(nameLower);
    const isStrings =
      !isDrums &&
      /\b(string|strings|pad|choir|ensemble|viol|cello|ambient|atmos|warm\s*pad|sweep)\b/.test(
        nameLower
      );
    const isBrass = !isDrums && /\b(brass|horn|trump|saw\s*brass|poly\s*brass)\b/.test(nameLower);
    const isOrgan = !isDrums && /\b(organ|b3|hammond|drawbar|vox|farfisa)\b/.test(nameLower);
    const isPianoEp =
      !isDrums &&
      /\b(piano|rhodes|wurli|ep|electric\s*piano|tine|keys|key|cp-?70|dx\s*ep)\b/.test(nameLower);
    const isPluck =
      !isDrums && /\b(pluck|arp|harp|guitar|clav|pizz|kalimba|marimba|stacc)\b/.test(nameLower);
    const isJuno =
      !isDrums && (nameLower.includes('u-no') || nameLower.includes('uno') || nameLower.includes('juno') || nameLower.includes('tal-'));
    const isLead = !isDrums && !isAcid && /\b(lead|solo|sync|mono|scream|supersaw)\b/.test(nameLower);
    const isFm =
      soundMode === 'nativeInternal' ||
      category === 'fmPatch' ||
      /\b(fm|dx|bell|chime|mallet|vibe|metal|glass)\b/.test(nameLower);

    let releaseSec = releaseOverride ?? 0.03;

    if (isDrums) {
      this.lastVoiceLabel = plugin?.name || 'Drum Voice';
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const startFreq = 115 + (note % 16) * 28;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, startFreq * 0.28), now + 0.14);
      gain.gain.linearRampToValueAtTime(0.75 * velGain, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(dryTarget);
      osc.onended = () => {
        try {
          gain.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
      osc.start(now);
      osc.stop(now + 0.24);
      return;
    }

    if (isAcid) {
      this.lastVoiceLabel = plugin?.name || 'Acid Lead';
      // Classic TB-303 style squelchy resonant saw/square mono character
      const osc = ctx.createOscillator();
      osc.type = Math.abs(pc) % 2 === 1 ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const baseHz = 180 + Math.pow(cutoff, 2) * 2400;
      const peakHz = Math.min(12000, baseHz * (3.2 + velGain * 2.4));
      filter.frequency.setValueAtTime(peakHz, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(140, baseHz), now + 0.18);
      filter.Q.setValueAtTime(7.5 + reso * 9.5, now);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      gain.gain.linearRampToValueAtTime(0.5 * velGain, now + (attackOverride ?? 0.002));
      gain.gain.setTargetAtTime(0.28 * velGain, now + 0.04, 0.12);
      osc.start(now);
      oscs.push(osc);
      oscRatios = [1];
      releaseSec = releaseOverride ?? 0.025;
    } else if (isStrings) {
      this.lastVoiceLabel = plugin?.name || 'Ensemble Strings';
      const detunes = [0.993, 1.0, 1.007];
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const cutoffHz = 850 + Math.pow(cutoff, 1.5) * 4400;
      filter.frequency.setValueAtTime(cutoffHz * 0.65, now);
      filter.frequency.linearRampToValueAtTime(cutoffHz, now + 0.2);
      filter.Q.setValueAtTime(0.8 + reso * 2.2, now);
      filter.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);

      detunes.forEach((ratio) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * ratio, now);
        osc.connect(filter!);
        osc.start(now);
        oscs.push(osc);
        oscRatios.push(ratio);
      });
      gain.gain.linearRampToValueAtTime(0.2 * velGain, now + (attackOverride ?? 0.1));
      gain.gain.setTargetAtTime(0.18 * velGain, now + 0.14, 0.26);
      releaseSec = releaseOverride ?? 0.16;
    } else if (isBrass) {
      this.lastVoiceLabel = plugin?.name || 'Synth Brass';
      const detunes = [0.996, 1.004];
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const peakHz = 1200 + Math.pow(cutoff, 1.6) * 6500;
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.linearRampToValueAtTime(peakHz, now + 0.11);
      filter.frequency.exponentialRampToValueAtTime(Math.max(480, peakHz * 0.58), now + 0.45);
      filter.Q.setValueAtTime(1.8 + reso * 4, now);
      filter.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);

      detunes.forEach((ratio) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * ratio, now);
        osc.connect(filter!);
        osc.start(now);
        oscs.push(osc);
        oscRatios.push(ratio);
      });
      gain.gain.linearRampToValueAtTime(0.3 * velGain, now + (attackOverride ?? 0.045));
      gain.gain.setTargetAtTime(0.22 * velGain, now + 0.12, 0.22);
      releaseSec = releaseOverride ?? 0.06;
    } else if (isOrgan) {
      this.lastVoiceLabel = plugin?.name || 'Drawbar Organ';
      const drawbars: { ratio: number; level: number }[] = [
        { ratio: 0.5, level: 0.32 },
        { ratio: 1, level: 0.42 },
        { ratio: 2, level: 0.28 },
        { ratio: 3, level: 0.18 },
      ];
      drawbars.forEach((bar) => {
        const osc = ctx.createOscillator();
        const barGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * bar.ratio, now);
        barGain.gain.value = bar.level;
        osc.connect(barGain);
        barGain.connect(gain);
        osc.start(now);
        oscs.push(osc);
        oscRatios.push(bar.ratio);
      });
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);
      gain.gain.linearRampToValueAtTime(0.32 * velGain, now + (attackOverride ?? 0.004));
      releaseSec = releaseOverride ?? 0.015;
    } else if (isPianoEp) {
      this.lastVoiceLabel = plugin?.name || 'Electric Piano';
      const carrier = ctx.createOscillator();
      const tine = ctx.createOscillator();
      const tineGain = ctx.createGain();
      carrier.type = 'triangle';
      carrier.frequency.setValueAtTime(freq, now);
      tine.type = 'sine';
      tine.frequency.setValueAtTime(freq * 4, now);
      tineGain.gain.setValueAtTime(0.24 * velGain, now);
      tineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      carrier.connect(gain);
      tine.connect(tineGain);
      tineGain.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);
      gain.gain.linearRampToValueAtTime(0.42 * velGain, now + (attackOverride ?? 0.003));
      gain.gain.exponentialRampToValueAtTime(Math.max(0.02, 0.1 * velGain), now + 0.85);
      carrier.start(now);
      tine.start(now);
      oscs.push(carrier, tine);
      oscRatios = [1, 4];
      releaseSec = releaseOverride ?? 0.075;
    } else if (isPluck) {
      this.lastVoiceLabel = plugin?.name || 'Pluck Synth';
      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, now);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const peakHz = 1600 + cutoff * 7200;
      filter.frequency.setValueAtTime(peakHz, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.16);
      filter.Q.setValueAtTime(2.2 + reso * 4, now);
      osc1.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);
      gain.gain.linearRampToValueAtTime(0.44 * velGain, now + (attackOverride ?? 0.002));
      gain.gain.exponentialRampToValueAtTime(0.015, now + 0.34);
      osc1.start(now);
      oscs.push(osc1);
      oscRatios = [1];
      releaseSec = releaseOverride ?? 0.04;
    } else if (isBass) {
      this.lastVoiceLabel = plugin?.name || 'Synth Bass';
      const sub = ctx.createOscillator();
      const saw = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'square';
      saw.type = 'sawtooth';
      sub.frequency.setValueAtTime(freq * 0.5, now);
      saw.frequency.setValueAtTime(freq, now);
      subGain.gain.value = 0.55;
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const baseHz = 150 + Math.pow(cutoff, 2) * 1800;
      filter.frequency.setValueAtTime(Math.min(6000, baseHz * 3.1), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(110, baseHz), now + 0.16);
      filter.Q.setValueAtTime(2.6 + reso * 6.5, now);
      sub.connect(subGain);
      subGain.connect(filter);
      saw.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      gain.gain.linearRampToValueAtTime(0.48 * velGain, now + (attackOverride ?? 0.002));
      gain.gain.setTargetAtTime(0.32 * velGain, now + 0.05, 0.16);
      sub.start(now);
      saw.start(now);
      oscs.push(sub, saw);
      oscRatios = [0.5, 1];
      releaseSec = releaseOverride ?? 0.025;
    } else if (isLead) {
      this.lastVoiceLabel = plugin?.name || 'Lead Synth';
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 1.005, now);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const leadHz = 1800 + cutoff * 7200;
      filter.frequency.setValueAtTime(Math.min(14000, leadHz * 1.25), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(600, leadHz * 0.7), now + 0.22);
      filter.Q.setValueAtTime(3.0 + reso * 6, now);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);
      gain.gain.linearRampToValueAtTime(0.32 * velGain, now + (attackOverride ?? 0.003));
      gain.gain.setTargetAtTime(0.24 * velGain, now + 0.06, 0.18);
      osc1.start(now);
      osc2.start(now);
      oscs.push(osc1, osc2);
      oscRatios = [1, 1.005];
      releaseSec = releaseOverride ?? 0.04;
    } else if (isFm && !isJuno) {
      this.lastVoiceLabel = plugin?.name ? `${plugin.name} (FM)` : 'Native FM';
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, now);
      const ratio = 2 + (Math.abs(pc) % 4);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * ratio, now);
      modGain.gain.setValueAtTime(freq * (1.2 + cutoff * 1.8), now);
      modGain.gain.exponentialRampToValueAtTime(Math.max(8, freq * 0.08), now + 0.45);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      gain.connect(dryTarget);
      gain.gain.linearRampToValueAtTime(0.45 * velGain, now + (attackOverride ?? 0.0025));
      gain.gain.setTargetAtTime(0.22 * velGain, now + 0.06, 0.24);
      carrier.start(now);
      mod.start(now);
      oscs.push(carrier, mod);
      oscRatios = [1, ratio];
      releaseSec = releaseOverride ?? 0.05;
    } else if (soundMode === 'plugin' || category === 'instrument' || isJuno) {
      this.lastVoiceLabel = plugin?.name || 'Analog Synth';
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const subGain = ctx.createGain();
      const osc2Ratio = isJuno ? 0.5 : 1.004;
      osc1.type = 'sawtooth';
      osc2.type = isJuno ? 'square' : 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * osc2Ratio, now);
      subGain.gain.value = isJuno ? 0.38 : 0.72;

      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const cutoffHz = 360 + Math.pow(cutoff, 2) * 8400;
      const peakHz = Math.min(14000, cutoffHz * (0.75 + velGain * 0.9));
      filter.frequency.setValueAtTime(peakHz, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(240, cutoffHz * 0.72), now + 0.26);
      filter.Q.setValueAtTime(0.9 + reso * 9, now);

      osc1.connect(filter);
      osc2.connect(subGain);
      subGain.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      if (wetTarget) gain.connect(wetTarget);
      gain.gain.linearRampToValueAtTime(0.36 * velGain, now + (attackOverride ?? 0.003));
      gain.gain.setTargetAtTime(0.24 * velGain, now + 0.05, 0.2);
      osc1.start(now);
      osc2.start(now);
      oscs.push(osc1, osc2);
      oscRatios = [1, osc2Ratio];
      releaseSec = releaseOverride ?? 0.04;
    } else {
      this.lastVoiceLabel = 'Monitor Synth';
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400 + cutoff * 5000, now);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dryTarget);
      gain.gain.linearRampToValueAtTime(0.4 * velGain, now + (attackOverride ?? 0.0025));
      osc.start(now);
      oscs.push(osc);
      oscRatios = [1];
      releaseSec = releaseOverride ?? 0.03;
    }

    this.voices.set(key, {
      inputId,
      note,
      baseFreq,
      oscs,
      oscRatios,
      filter,
      gain,
      sustained: false,
      startedAt: Date.now(),
      releaseSec,
    });
  }

  public noteOff(inputId: string, note: number): void {
    const key = `${inputId}:${note}`;
    const voice = this.voices.get(key);
    if (!voice) return;
    if (this.sustainDown) {
      voice.sustained = true;
      return;
    }
    this.killVoice(key);
  }

  public handlePitchBend(normalized: number): void {
    this.pitchBend = Math.max(-1, Math.min(1, normalized));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const bendRatio = Math.pow(2, (this.pitchBend * 2) / 12);
    this.voices.forEach((v) => {
      v.oscs.forEach((o, i) => {
        const mult = v.oscRatios[i] ?? 1;
        o.frequency.setTargetAtTime(v.baseFreq * bendRatio * mult, now, 0.012);
      });
    });
  }

  public handleCC(cc: number, value: number): void {
    const norm = Math.max(0, Math.min(1, value / 127));
    if (cc === 74) {
      this.cutoffNorm = norm;
      if (this.ctx) {
        const hz = 320 + Math.pow(norm, 2) * 8400;
        this.voices.forEach((v) => v.filter?.frequency.setTargetAtTime(hz, this.ctx!.currentTime, 0.02));
      }
    } else if (cc === 71) {
      this.resoNorm = norm;
      if (this.ctx) {
        this.voices.forEach((v) => v.filter?.Q.setTargetAtTime(0.9 + norm * 9, this.ctx!.currentTime, 0.02));
      }
    } else if (cc === 7) {
      this.volumeNorm = norm;
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.62 * norm, this.ctx.currentTime, 0.02);
      }
    } else if (cc === 64) {
      this.sustainDown = value >= 64;
      if (!this.sustainDown) {
        Array.from(this.voices.entries()).forEach(([key, v]) => {
          if (v.sustained) this.killVoice(key);
        });
      }
    } else if (cc === 123 || cc === 120) {
      this.allNotesOff();
    }
  }

  public playShortPreview(
    note: number,
    soundMode: SoundEngineMode,
    plugin?: MidiPluginEntry | null
  ): void {
    if (!this.enabled) return;
    const tempId = '__preview__';
    this.noteOn(tempId, note, 108, soundMode, plugin, plugin?.programNumber ?? 0);
    window.setTimeout(() => {
      this.noteOff(tempId, note);
    }, 240);
  }

  public playTestChord(plugin?: MidiPluginEntry | null, soundMode: SoundEngineMode = 'plugin'): void {
    this.enabled = true;
    this.unlock();
    const notes = [60, 64, 67];
    const tempId = '__diag__';
    notes.forEach((n, idx) => {
      window.setTimeout(() => {
        this.noteOn(tempId, n, 104, soundMode, plugin, plugin?.programNumber ?? 0);
      }, idx * 45);
      window.setTimeout(() => {
        this.noteOff(tempId, n);
      }, 650 + idx * 45);
    });
  }

  private killVoice(key: string): void {
    const voice = this.voices.get(key);
    if (!voice) return;
    this.voices.delete(key);
    const ctx = this.ctx;
    try {
      if (ctx) {
        const now = ctx.currentTime;
        const rel = voice.releaseSec ?? 0.03;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0.0001, now, rel);
        voice.oscs.forEach((o) => {
          try {
            o.stop(now + Math.max(0.11, rel * 5));
          } catch {
            // Oscillator may already be stopped
          }
        });
        window.setTimeout(() => {
          try {
            voice.gain.disconnect();
            voice.filter?.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        }, Math.max(140, Math.round(rel * 5500)));
      } else {
        voice.oscs.forEach((o) => o.stop());
        voice.gain.disconnect();
        voice.filter?.disconnect();
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  public releaseSource(inputId: string): void {
    Array.from(this.voices.entries()).forEach(([key, v]) => {
      if (v.inputId === inputId) this.killVoice(key);
    });
  }

  public allNotesOff(): void {
    this.sustainDown = false;
    Array.from(this.voices.keys()).forEach((k) => this.killVoice(k));
  }
}

export const liveSynth = new LiveMidiSynth();
