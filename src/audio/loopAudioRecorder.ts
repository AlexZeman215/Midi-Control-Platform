export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export interface MeterLevels {
  rms: number;
  peak: number;
  clipping: boolean;
}

export interface RecordedTake {
  id: string;
  name: string;
  url: string;
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  channels: 1 | 2;
  loops: number | null;
  lengthSteps: number;
  bpm: number;
  peaks: number[];
  createdAt: number;
}

function encodeWav16Bit(
  channelBuffers: Float32Array[],
  sampleRate: number
): Blob {
  const numChannels = channelBuffers.length;
  const numFrames = channelBuffers[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelBuffers[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function mergeChunks(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function extractPeaks(mono: Float32Array, buckets = 48): number[] {
  if (mono.length === 0) return Array(buckets).fill(0);
  const step = Math.max(1, Math.floor(mono.length / buckets));
  const peaks: number[] = [];
  for (let b = 0; b < buckets; b++) {
    const start = b * step;
    const end = Math.min(mono.length, start + step);
    let max = 0;
    for (let i = start; i < end; i++) {
      const abs = Math.abs(mono[i]);
      if (abs > max) max = abs;
    }
    peaks.push(max);
  }
  return peaks;
}

class LoopAudioRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private monitorGain: GainNode | null = null;
  private silentSink: GainNode | null = null;
  private recording = false;
  private channels: 1 | 2 = 2;
  private chunksL: Float32Array[] = [];
  private chunksR: Float32Array[] = [];
  private meter: MeterLevels = { rms: 0, peak: 0, clipping: false };

  public isConnected(): boolean {
    return Boolean(this.stream && this.ctx);
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public getMeterLevels(): MeterLevels {
    return this.meter;
  }

  public async listInputDevices(): Promise<AudioInputDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const list = await navigator.mediaDevices.enumerateDevices();
    return list
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Audio Input ${idx + 1}`,
      }));
  }

  public async connect(deviceId?: string, channels: 1 | 2 = 2, monitor = false): Promise<{
    sampleRate: number;
    devices: AudioInputDevice[];
  }> {
    this.disconnect();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Audio input capture is not supported in this browser.');
    }
    this.channels = channels;
    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: { ideal: channels },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') await ctx.resume();

    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(2048, channels, channels);
    const monitorGain = ctx.createGain();
    monitorGain.gain.value = monitor ? 1 : 0;
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;

    processor.onaudioprocess = (ev) => {
      const inL = ev.inputBuffer.getChannelData(0);
      const inR = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : inL;

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < inL.length; i++) {
        const sL = Math.abs(inL[i]);
        const sR = Math.abs(inR[i]);
        const m = Math.max(sL, sR);
        if (m > peak) peak = m;
        sumSq += inL[i] * inL[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, inL.length));
      this.meter = { rms, peak, clipping: peak >= 0.98 };

      if (this.recording) {
        this.chunksL.push(new Float32Array(inL));
        if (this.channels === 2) {
          this.chunksR.push(new Float32Array(inR));
        }
      }
    };

    source.connect(processor);
    processor.connect(silentSink);
    silentSink.connect(ctx.destination);
    source.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    this.ctx = ctx;
    this.stream = stream;
    this.sourceNode = source;
    this.processorNode = processor;
    this.monitorGain = monitorGain;
    this.silentSink = silentSink;

    const devices = await this.listInputDevices();
    return { sampleRate: ctx.sampleRate, devices };
  }

  public setMonitorEnabled(enabled: boolean): void {
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.015);
    }
  }

  public startCapture(): void {
    this.chunksL = [];
    this.chunksR = [];
    this.recording = true;
  }

  public stopCapture(meta: {
    name: string;
    loops: number | null;
    lengthSteps: number;
    bpm: number;
  }): RecordedTake | null {
    if (!this.recording) return null;
    this.recording = false;

    const sampleRate = this.getSampleRate();
    const left = mergeChunks(this.chunksL);
    if (left.length === 0) return null;

    const buffers =
      this.channels === 2 && this.chunksR.length > 0
        ? [left, mergeChunks(this.chunksR)]
        : [left];

    const blob = encodeWav16Bit(buffers, sampleRate);
    const url = URL.createObjectURL(blob);
    const durationSec = left.length / sampleRate;
    const peaks = extractPeaks(left, 48);

    this.chunksL = [];
    this.chunksR = [];

    return {
      id: `take-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: meta.name,
      url,
      blob,
      durationSec,
      sampleRate,
      channels: this.channels,
      loops: meta.loops,
      lengthSteps: meta.lengthSteps,
      bpm: meta.bpm,
      peaks,
      createdAt: Date.now(),
    };
  }

  public disconnect(): void {
    this.recording = false;
    this.chunksL = [];
    this.chunksR = [];
    this.meter = { rms: 0, peak: 0, clipping: false };

    try {
      this.processorNode?.disconnect();
      this.sourceNode?.disconnect();
      this.monitorGain?.disconnect();
      this.silentSink?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.processorNode = null;
    this.sourceNode = null;
    this.monitorGain = null;
    this.silentSink = null;

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const loopAudioRecorder = new LoopAudioRecorder();
