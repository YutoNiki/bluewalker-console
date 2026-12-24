// Procedural Web Audio API Tactical Sound Synthesizer (Zero external assets)
//
//   voices ─┬─> dry bus ─────────────────┐
//           ├─> send ──> concrete bunker ─┤
//           └─> metal ─> steel hull ──────┴─> master ─> limiter ─> ceiling ─> analyser ─> speakers
//   ambience ───────────────────────────────^
//
// Everything passes through one master gain, so muting also cuts tails, reverb and ambience.
//
// House style: machines, not music. The raw material is noise, digital garbage, packet radio, struck
// metal and overdriven bass. No clean sine or triangle notes, nothing that slides upwards at the end,
// no major chords: those are what makes an interface sound like a toy. Danger is a semitone or a
// tritone, chopped 30 to 150 times a second, the roughness that screams and sirens share.

type FilterSpec = { type: BiquadFilterType; freq: number; to?: number; q?: number };

interface VoiceSpec {
  /** Start offset in seconds */
  at?: number;
  dur: number;
  gain: number;
  attack?: number;
  /** Seconds at full level before the decay; without it a voice is a hit */
  hold?: number;
  /** -1 (left) .. 1 (right) */
  pan?: number;
  panTo?: number;
  /** How much of this voice feeds the bunker reverb, and the steel hull */
  send?: number;
  metal?: number;
  /** Overdrive in front of the filter: 2 is warm, 10 is a torn speaker */
  drive?: number;
  /** Cuts the voice on and off this many times a second */
  chop?: number;
  filter?: FilterSpec;
}

interface StackSpec extends VoiceSpec {
  /** Oscillators that share one overdrive, so close pitches grind against each other */
  freqs: number[];
  /** Pitch at the end, as a factor */
  glide?: number;
  type?: OscillatorType;
}

interface MetalSpec extends VoiceSpec {
  freq: number;
  /** Modulator to carrier; anything but a whole number sounds like struck metal */
  ratio: number;
  index: number;
}

/** Looped material, made once: hiss, sample-and-hold garbage, 1200 baud packet radio, electric arcs */
type Material = 'noise' | 'bits' | 'modem' | 'arcs';

interface SampleSpec extends VoiceSpec {
  rate?: number;
  rateTo?: number;
}

interface Bus {
  dry: GainNode;
  hall: GainNode;
  hull: GainNode;
}

const MASTER_LEVEL = 0.5;
const AMBIENCE_LEVEL = 0.036;
const AMBIENCE_KEY = 'bw.ambience';

// D is home. The mission creeps up from it in semitones: no melody, only pressure.
const D1 = 36.71;
const PHASE_ROOTS = [0, 1, 3, 4, 5, 6, 7, 8, 9, 11].map((semitones) => D1 * 2 ** (1 + semitones / 12));

// Physical key columns: strokes on the left of the keyboard sound on the left
const KEY_COLUMNS = ['1QAZ', '2WSX', '3EDC', '4RFV', '5TGB', '6YHN', '7UJM', '8IK', '9OL', '0P'];

function keyPan(code: string): number {
  const column = KEY_COLUMNS.findIndex((c) => c.includes(code.slice(-1)));
  return /^(Key|Digit)/.test(code) && column >= 0 ? (column / 9 - 0.5) * 0.9 : 0;
}

const jitter = (amount: number) => (Math.random() * 2 - 1) * amount;
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambienceOn = true;
  private ambienceWanted = false;
  private tension = 0;

  private master!: GainNode;
  private analyser!: AnalyserNode;
  private materials!: Record<Material, AudioBuffer>;
  private curves = new Map<number, Float32Array<ArrayBuffer>>();
  private spectrum: Uint8Array<ArrayBuffer> = new Uint8Array(0);

  /** Where new voices go: the main bus, or the one of the fullscreen effect being built */
  private bus!: Bus;
  private mainBus!: Bus;
  private effectBus: Bus | null = null;

  private ambience: {
    out: GainNode;
    tone: BiquadFilterNode;
    dread: GainNode;
    sources: AudioScheduledSourceNode[];
  } | null = null;
  private ambienceTimer = 0;
  private suspendTimer = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.ambienceOn = window.localStorage.getItem(AMBIENCE_KEY) !== 'off';
    } catch {
      // Storage blocked: keep the default
    }
    document.addEventListener('visibilitychange', this.syncAmbience);
  }

  // ---------------------------------------------------------------- graph

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this.buildGraph(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext) {
    this.master = ctx.createGain();
    this.master.gain.value = MASTER_LEVEL;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.knee.value = 8;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    // Whatever the limiter is too slow for is rounded off here instead of clipping in the sound card
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = this.ceilingCurve();
    const headroom = ctx.createGain();
    headroom.gain.value = 0.25;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.72;
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.master.connect(limiter).connect(headroom).connect(ceiling).connect(this.analyser).connect(ctx.destination);

    const reverb = (impulse: AudioBuffer, level: number) => {
      const input = ctx.createGain();
      const room = ctx.createConvolver();
      room.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = level;
      input.connect(room).connect(wet).connect(this.master);
      return input;
    };
    this.mainBus = {
      dry: ctx.createGain(),
      hall: reverb(this.createBunker(ctx, 1.7), 0.55),
      hull: reverb(this.createHull(ctx, 0.9), 0.6),
    };
    this.mainBus.dry.connect(this.master);
    this.bus = this.mainBus;
    this.materials = this.createMaterials(ctx);
  }

  private createMaterials(ctx: AudioContext): Record<Material, AudioBuffer> {
    const record = (next: (i: number) => number) => {
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = next(i);
      return buffer;
    };
    let held = 0;
    let left = 0;
    let phase = 0;
    let bit = true;
    let spark = 0;
    const samplesPerBit = Math.round(ctx.sampleRate / 1200);
    return {
      noise: record(() => Math.random() * 2 - 1),
      bits: record(() => {
        if (left-- <= 0) {
          held = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.5 ? 1 : 0.3);
          left = 4 + Math.floor(Math.random() * 11);
        }
        return held;
      }),
      // Bell 202 tones with random payload
      modem: record((i) => {
        if (i % samplesPerBit === 0) bit = Math.random() < 0.5;
        phase += (Math.PI * 2 * (bit ? 1200 : 2200)) / ctx.sampleRate;
        return Math.sin(phase);
      }),
      arcs: record(() => {
        if (Math.random() < 0.0014) spark = jitter(1);
        spark *= 0.94;
        return spark * between(0.3, 1);
      }),
    };
  }

  /** Stereo impulse response: decaying noise that also gets darker, like a concrete bunker */
  private createBunker(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        low += (Math.random() * 2 - 1 - low) * (0.62 * (1 - t) + 0.05);
        data[i] = low * (1 - t) ** 3.4;
      }
    }
    return buffer;
  }

  /** Impulse response of a steel hull: a few dozen resonances that fit no scale */
  private createHull(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let mode = 0; mode < 26; mode++) {
        const w = (Math.PI * 2 * 170 * 1.155 ** mode * between(0.96, 1.04)) / ctx.sampleRate;
        const r = Math.exp(-1 / (ctx.sampleRate * (0.24 - mode * 0.007)));
        const [a, b] = [2 * r * Math.cos(w), -r * r];
        // One ringing resonator per mode, kicked at the first sample
        let y1 = Math.sin(w) / (1 + mode * 0.1);
        let y2 = 0;
        for (let i = 0; i < length; i++) {
          data[i] += y1 * Math.min(1, (length - i) / (length * 0.3));
          const y = a * y1 + b * y2;
          y2 = y1;
          y1 = y;
        }
      }
    }
    return buffer;
  }

  // ---------------------------------------------------------------- voices

  private driveCurve(amount: number): Float32Array<ArrayBuffer> {
    let curve = this.curves.get(amount);
    if (!curve) {
      curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * amount) / Math.tanh(amount);
      this.curves.set(amount, curve);
    }
    return curve;
  }

  /** Straight up to 0.5, then bending towards 0.85. The input arrives at a quarter of its level. */
  private ceilingCurve(): Float32Array<ArrayBuffer> {
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 2048 - 1) * 4;
      const over = Math.abs(x) - 0.5;
      curve[i] = over <= 0 ? x : Math.sign(x) * (0.5 + 0.35 * Math.tanh(over / 0.35));
    }
    return curve;
  }

  /** input -> overdrive -> filter -> chopper -> envelope -> pan -> buses */
  private route(ctx: AudioContext, input: AudioNode, sources: AudioScheduledSourceNode[], v: VoiceSpec) {
    const t = ctx.currentTime + (v.at ?? 0);
    const end = t + v.dur;
    let node = input;
    if (v.drive) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.driveCurve(v.drive);
      shaper.oversample = '2x';
      node = node.connect(shaper);
    }
    if (v.filter) {
      const f = ctx.createBiquadFilter();
      f.type = v.filter.type;
      f.Q.value = v.filter.q ?? 0.8;
      f.frequency.setValueAtTime(v.filter.freq, t);
      if (v.filter.to) f.frequency.exponentialRampToValueAtTime(v.filter.to, end);
      node = node.connect(f);
    }
    if (v.chop) {
      const gate = ctx.createGain();
      gate.gain.value = 0.5;
      const depth = ctx.createGain();
      depth.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = v.chop;
      lfo.connect(depth).connect(gate.gain);
      sources = [...sources, lfo];
      node = node.connect(gate);
    }
    const env = ctx.createGain();
    const attack = Math.min(v.attack ?? 0.002, v.dur * 0.9);
    const peak = Math.max(0.0002, v.gain);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + attack);
    if (v.hold) env.gain.setValueAtTime(peak, t + attack + v.hold);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    node = node.connect(env);
    if (v.pan !== undefined) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(v.pan, t);
      if (v.panTo !== undefined) pan.pan.linearRampToValueAtTime(v.panTo, end);
      node = node.connect(pan);
    }
    node.connect(this.bus.dry);
    const feed = (level: number | undefined, bus: GainNode) => {
      if (!level) return;
      const send = ctx.createGain();
      send.gain.value = level;
      node.connect(send).connect(bus);
    };
    feed(v.send, this.bus.hall);
    feed(v.metal, this.bus.hull);
    sources.forEach((source) => {
      source.start(t);
      source.stop(end + 0.02);
    });
  }

  private stack(ctx: AudioContext, v: StackSpec) {
    const t = ctx.currentTime + (v.at ?? 0);
    const mix = ctx.createGain();
    mix.gain.value = 0.9 / Math.sqrt(v.freqs.length);
    const oscillators = v.freqs.map((freq) => {
      const osc = ctx.createOscillator();
      osc.type = v.type ?? 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      if (v.glide) osc.frequency.exponentialRampToValueAtTime(freq * v.glide, t + v.dur);
      osc.connect(mix);
      return osc;
    });
    this.route(ctx, mix, oscillators, v);
  }

  /** Struck metal: frequency modulation whose depth dies away faster than the tone */
  private clang(ctx: AudioContext, v: MetalSpec) {
    const t = ctx.currentTime + (v.at ?? 0);
    const carrier = ctx.createOscillator();
    carrier.frequency.value = v.freq;
    const modulator = ctx.createOscillator();
    modulator.frequency.value = v.freq * v.ratio;
    const depth = ctx.createGain();
    const deviation = v.index * v.freq * v.ratio;
    depth.gain.setValueAtTime(deviation, t);
    depth.gain.exponentialRampToValueAtTime(deviation * 0.03, t + v.dur * 0.7);
    modulator.connect(depth).connect(carrier.frequency);
    this.route(ctx, carrier, [carrier, modulator], v);
  }

  private sample(ctx: AudioContext, material: Material, v: SampleSpec) {
    const t = ctx.currentTime + (v.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.materials[material];
    src.loop = true;
    src.loopStart = Math.random();
    src.loopEnd = 2;
    src.playbackRate.setValueAtTime(v.rate ?? 1, t);
    if (v.rateTo) src.playbackRate.exponentialRampToValueAtTime(v.rateTo, t + v.dur);
    this.route(ctx, src, [src], v);
  }

  // Recurring gestures

  /** Bass hit. The overdrive adds the overtones that small speakers can still play. */
  private thud(ctx: AudioContext, at: number, from: number, to: number, dur: number, gain: number, pan?: number) {
    this.stack(ctx, { at, type: 'sine', freqs: [from], glide: to / from, dur, gain, pan, drive: 3.5 });
  }

  /** Hard contact, a few milliseconds */
  private snap(ctx: AudioContext, at: number, gain: number, pan?: number, freq = 3200) {
    this.sample(ctx, 'noise', { at, dur: 0.008, attack: 0.0005, gain, pan, filter: { type: 'highpass', freq } });
  }

  /** Builds a fullscreen effect on its own bus, so that skipping the overlay can cut it */
  private effect(build: (ctx: AudioContext) => void) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.hushEffects();
    const { dry, hall, hull } = this.mainBus;
    const tap = (target: GainNode) => {
      const gain = ctx.createGain();
      gain.connect(target);
      return gain;
    };
    this.effectBus = { dry: tap(dry), hall: tap(hall), hull: tap(hull) };
    this.bus = this.effectBus;
    build(ctx);
    this.bus = this.mainBus;
  }

  // ---------------------------------------------------------------- state

  /** Silences the running fullscreen effect, tail included */
  public hushEffects(): void {
    if (!this.effectBus || !this.ctx) return;
    const now = this.ctx.currentTime;
    Object.values(this.effectBus).forEach((gain) => gain.gain.setTargetAtTime(0, now, 0.03));
    this.effectBus = null;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    window.clearTimeout(this.suspendTimer);
    const { ctx } = this;
    if (!ctx) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    if (mute) {
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      this.suspendTimer = window.setTimeout(() => ctx.suspend().catch(() => {}), 90);
    } else {
      ctx.resume().catch(() => {});
      this.master.gain.setTargetAtTime(MASTER_LEVEL, ctx.currentTime, 0.02);
    }
    this.syncAmbience();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Log-spaced magnitudes (0..1) of what is audible right now. False while silent or muted. */
  public readSpectrum(out: Float32Array): boolean {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    this.analyser.getByteFrequencyData(this.spectrum);
    const bins = this.spectrum.length;
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      const from = Math.floor(2 * (bins / 2.4) ** (i / out.length));
      const to = Math.max(from + 1, Math.floor(2 * (bins / 2.4) ** ((i + 1) / out.length)));
      let max = 0;
      for (let b = from; b < to && b < bins; b++) max = Math.max(max, this.spectrum[b]);
      out[i] = max / 255;
      peak = Math.max(peak, out[i]);
    }
    return peak > 0.02;
  }

  // ---------------------------------------------------------------- shell

  /** The console comes up: breaker, transformer hum, first handshake */
  public playBoot(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.snap(ctx, 0, 0.27, 0, 2200);
    this.thud(ctx, 0, 112, 34, 0.4, 0.38);
    this.clang(ctx, { freq: 118, ratio: 2.76, index: 5, dur: 0.4, gain: 0.09, metal: 0.5 });
    this.stack(ctx, { at: 0.05, freqs: [D1, 55, 73.8], dur: 1.5, attack: 0.9, gain: 0.12, drive: 5, send: 0.3, filter: { type: 'lowpass', freq: 80, to: 1300, q: 3 } });
    [0.22, 0.34, 0.5, 0.56].forEach((at) => this.snap(ctx, at, 0.12, jitter(0.8)));
    this.sample(ctx, 'modem', { at: 0.42, rate: 1.7, dur: 0.6, attack: 0.02, hold: 0.36, gain: 0.045, drive: 3, pan: 0.6, panTo: -0.6, send: 0.25, filter: { type: 'bandpass', freq: 2300, q: 0.9 } });
  }

  /** Steel leaf, dull case, a scrap of the character going down the line. No pitch anywhere. */
  public playKeystroke(code = ''): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pan = keyPan(code);
    const heavy = code === 'Space' ? 0.7 : 1;
    this.snap(ctx, 0, 0.077, pan, (2500 + jitter(400)) * heavy);
    this.sample(ctx, 'noise', { dur: 0.042, gain: 1.43, pan, filter: { type: 'bandpass', freq: (420 + jitter(80)) * heavy, to: 200, q: 1.3 } });
    this.sample(ctx, 'bits', { at: 0.006, rate: between(0.8, 1.8), dur: between(0.016, 0.028), gain: 0.055, pan, filter: { type: 'bandpass', freq: 2300 + jitter(800), q: 2 } });
    this.snap(ctx, 0.045 + Math.random() * 0.014, 0.022, pan, 3800);
  }

  public playBackspace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.sample(ctx, 'noise', { dur: 0.055, gain: 0.36, pan: 0.4, filter: { type: 'bandpass', freq: 1500, to: 230, q: 1.5 } });
    this.sample(ctx, 'bits', { rate: 2.4, rateTo: 0.4, dur: 0.055, gain: 0.06, pan: 0.4, filter: { type: 'bandpass', freq: 2600, to: 700, q: 1.4 } });
  }

  /** Enter: a breaker slams shut, the line loads up, the packet leaves */
  public playCommandExec(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.snap(ctx, 0, 0.2, 0, 2600);
    this.thud(ctx, 0, 124, 33, 0.3, 0.3);
    this.clang(ctx, { freq: 164, ratio: 2.76, index: 5, dur: 0.24, gain: 0.082, metal: 0.4 });
    this.sample(ctx, 'modem', { at: 0.05, rate: 2.2, dur: 0.17, attack: 0.004, hold: 0.1, gain: 0.037, drive: 3, pan: 0, panTo: 0.5, send: 0.15, filter: { type: 'bandpass', freq: 3000, q: 0.8 } });
    this.stack(ctx, { at: 0.03, freqs: [D1, D1 * 1.007], glide: 1.5, dur: 0.44, attack: 0.3, gain: 0.082, drive: 5, filter: { type: 'lowpass', freq: 200, to: 1700, q: 3 } });
  }

  /** Small console controls (module buttons, toggles): a relay */
  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.snap(ctx, 0, 0.08, 0, 2400);
    this.sample(ctx, 'noise', { dur: 0.03, gain: 1.1, filter: { type: 'bandpass', freq: 620, to: 260, q: 1.5 } });
    this.clang(ctx, { at: 0.004, freq: 740, ratio: 1.414, index: 3, dur: 0.05, gain: 0.03, metal: 0.3 });
    this.snap(ctx, 0.032, 0.04, 0, 3400);
  }

  /** One line of output: teletype grit. Warnings growl, errors tear. */
  public playLogTick(level: 'plain' | 'warn' | 'err' = 'plain'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (level === 'plain') {
      const pan = jitter(0.3);
      this.sample(ctx, 'bits', { rate: between(0.7, 1.7), dur: between(0.018, 0.034), attack: 0.001, gain: 0.2, pan, filter: { type: 'bandpass', freq: between(1300, 3000), q: 2.2 } });
      this.snap(ctx, 0, 0.06, pan, 4200);
      return;
    }
    const torn = level === 'err';
    this.stack(ctx, { freqs: torn ? [73.42, 77.78, 155.56] : [92.5, 98], type: 'square', dur: torn ? 0.24 : 0.12, hold: torn ? 0.15 : 0.06, gain: torn ? 0.18 : 0.09, drive: torn ? 9 : 5, chop: torn ? 46 : undefined, metal: torn ? 0.3 : 0.1, filter: { type: 'bandpass', freq: torn ? 1250 : 850, q: 0.7 } });
    if (!torn) return;
    this.thud(ctx, 0, 90, 36, 0.24, 0.31);
    this.sample(ctx, 'arcs', { dur: 0.3, hold: 0.14, gain: 0.31, pan: -0.6, panTo: 0.6, filter: { type: 'highpass', freq: 2400 } });
  }

  /** Someone keys the radio. The decoder's own lines (channel 2) are a burst of packet data instead. */
  public playSquelch(channel: 0 | 1 | 2): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pan = [-0.5, 0.5, 0][channel];
    if (channel === 2) {
      this.sample(ctx, 'modem', { rate: 1.4, dur: 0.3, attack: 0.003, hold: 0.22, gain: 0.03, drive: 3, pan, send: 0.15, filter: { type: 'bandpass', freq: 1900, q: 0.9 } });
      return;
    }
    this.snap(ctx, 0, 0.1, pan, 1800);
    this.sample(ctx, 'noise', { at: 0.004, dur: 0.13, hold: 0.07, gain: 0.13, drive: 3, pan, filter: { type: 'bandpass', freq: 1700, q: 0.8 } });
    this.sample(ctx, 'arcs', { at: 0.13, dur: 0.5, hold: 0.3, gain: 0.07, pan, filter: { type: 'bandpass', freq: 2000, q: 0.7 } });
  }

  // ---------------------------------------------------------------- windows

  /** Packets tearing from the prompt (left/center) to each window's position; pressure until they land */
  public playDataLink(pans: number[], seconds: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    pans.slice(0, 4).forEach((target, lane) => {
      this.sample(ctx, 'modem', { rate: 1.1 + lane * 0.3, rateTo: 2.9 + lane * 0.4, dur: seconds, attack: seconds * 0.8, gain: 0.024, drive: 3, chop: 23 + lane * 7, pan: -0.35, panTo: target, send: 0.1, filter: { type: 'bandpass', freq: 1300, to: 3900, q: 1.3 } });
      this.sample(ctx, 'arcs', { at: seconds * 0.45, dur: seconds * 0.55, attack: seconds * 0.4, gain: 0.11, pan: -0.1, panTo: target, filter: { type: 'highpass', freq: 2600 } });
    });
    if (pans.length > 0) {
      this.sample(ctx, 'noise', { dur: seconds, attack: seconds * 0.88, gain: 0.058, filter: { type: 'bandpass', freq: 150, to: 1500, q: 1.8 } });
    }
  }

  /** Popups land like armour plates, each one where its window is */
  public playWindowOpen(pans: number[] = [0]): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    pans.slice(0, 5).forEach((pan, i) => {
      const at = i * 0.055;
      this.snap(ctx, at, 0.16, pan, 2600);
      this.thud(ctx, at, 128 - i * 6, 40, 0.17, 0.24, pan * 0.5);
      this.clang(ctx, { at, freq: 97 + i * 13, ratio: 3.17, index: 6, dur: 0.22, gain: 0.064, pan, metal: 0.4 });
      [0.03, 0.052, 0.068].forEach((late) => {
        this.sample(ctx, 'bits', { at: at + late, rate: between(1, 2), dur: 0.012, gain: 0.04, pan, filter: { type: 'bandpass', freq: 2900, q: 1.4 } });
      });
    });
  }

  /** Power cut to one panel */
  public playWindowClose(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stack(ctx, { freqs: [196, 207.7], glide: 0.16, dur: 0.2, gain: 0.11, drive: 5, pan, filter: { type: 'lowpass', freq: 2300, to: 140, q: 4 } });
    this.sample(ctx, 'bits', { rate: 2, rateTo: 0.35, dur: 0.12, gain: 0.05, pan, filter: { type: 'bandpass', freq: 2200, to: 500, q: 1 } });
    this.snap(ctx, 0.15, 0.13, pan, 2200);
  }

  /** Windows gliding to a new arrangement: servo under load, then the latch */
  public playLayoutShift(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stack(ctx, { freqs: [61, 64.6], glide: 1.35, dur: 0.29, attack: 0.05, hold: 0.16, gain: 0.059, drive: 6, chop: 51, pan: -0.5, panTo: 0.5, filter: { type: 'bandpass', freq: 480, to: 1050, q: 2.2 } });
    this.sample(ctx, 'noise', { dur: 0.3, attack: 0.12, gain: 0.045, pan: -0.5, panTo: 0.5, filter: { type: 'bandpass', freq: 340, to: 1200, q: 1.4 } });
    this.snap(ctx, 0.27, 0.099, 0, 2400);
    this.thud(ctx, 0.27, 116, 42, 0.15, 0.14);
    this.clang(ctx, { at: 0.27, freq: 139, ratio: 2.76, index: 4, dur: 0.2, gain: 0.032, metal: 0.4 });
  }

  /** Mission progress: the floor hums one semitone higher every time */
  public playPhaseAdvance(stepIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const root = PHASE_ROOTS[stepIndex % PHASE_ROOTS.length];
    this.stack(ctx, { freqs: [root, root * 1.006, root / 2], dur: 0.95, attack: 0.06, gain: 0.055, drive: 4, send: 0.35, filter: { type: 'lowpass', freq: 1100, to: 130, q: 3 } });
    this.clang(ctx, { at: 0.02, freq: root * 3, ratio: 1.414, index: 2.4, dur: 0.5, gain: 0.014, pan: jitter(0.5), send: 0.4, metal: 0.4 });
  }

  /** Scan line over the face, then two hard confirmations. The last pass locks with a hit. */
  public playBiometricPass(passNum: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.sample(ctx, 'noise', { dur: 0.32, attack: 0.03, hold: 0.2, gain: 0.22, pan: -0.7, panTo: 0.7, filter: { type: 'bandpass', freq: 900, to: 4600, q: 11 } });
    this.sample(ctx, 'bits', { rate: 0.8, rateTo: 2, dur: 0.3, attack: 0.02, hold: 0.2, gain: 0.03, chop: 31, pan: -0.7, panTo: 0.7, filter: { type: 'bandpass', freq: 2600, q: 1.2 } });
    [0.3, 0.385].forEach((at, i) => {
      this.stack(ctx, { at, type: 'square', freqs: [233, 247], dur: 0.06 + i * 0.05, hold: 0.04 + i * 0.03, gain: 0.053, drive: 4, metal: 0.35, filter: { type: 'bandpass', freq: 1500, q: 1.1 } });
    });
    if (passNum < 3) return;
    this.thud(ctx, 0.385, 120, 35, 0.4, 0.22);
    this.clang(ctx, { at: 0.385, freq: 132, ratio: 3.53, index: 5, dur: 0.6, gain: 0.06, metal: 0.6, send: 0.3 });
  }

  // ---------------------------------------------------------------- fullscreen effects

  /** BREACH: the same splinter again and again, faster, until the door gives way */
  public playBreachGlitch(): void {
    this.effect((ctx) => {
      [0, 0.09, 0.16, 0.215, 0.26, 0.295, 0.325, 0.35].forEach((at, i) => {
        const pan = i % 2 ? 0.65 : -0.65;
        this.stack(ctx, { at, freqs: i % 2 ? [103.83, 110] : [73.42, 77.78], dur: 0.05, hold: 0.025, gain: 0.26, drive: 10, pan, filter: { type: 'bandpass', freq: 1000 + i * 260, q: 0.9 } });
        this.sample(ctx, 'bits', { at, rate: 0.6 + i * 0.25, dur: 0.03, gain: 0.16, pan: -pan, filter: { type: 'highpass', freq: 1500 } });
      });
      const open = 0.385;
      this.snap(ctx, open, 0.4, 0, 1800);
      this.thud(ctx, open, 142, 25, 1, 0.6);
      this.sample(ctx, 'noise', { at: open, dur: 0.6, gain: 0.34, send: 0.5, filter: { type: 'lowpass', freq: 9000, to: 160, q: 1.5 } });
      this.stack(ctx, { at: open, freqs: [D1, 38.89, 73.42, 103.83], dur: 0.95, hold: 0.1, gain: 0.24, drive: 9, send: 0.3, filter: { type: 'lowpass', freq: 3000, to: 130, q: 3 } });
      [1870, 2630, 3410, 4480].forEach((freq, i) => {
        this.clang(ctx, { at: open + i * 0.035, freq, ratio: 1.47, index: 2.6, dur: 0.24, gain: 0.03, pan: i % 2 ? 0.8 : -0.8, metal: 0.8 });
      });
      this.sample(ctx, 'modem', { at: open + 0.1, rate: 2.6, rateTo: 1.1, dur: 0.6, hold: 0.25, gain: 0.07, drive: 4, chop: 19, pan: 0.7, panTo: -0.7, send: 0.3, filter: { type: 'bandpass', freq: 2500, to: 900, q: 0.9 } });
    });
  }

  /** SATELLITE_LOCK: seeker ticks close in over a slewing dish, then steel locks on steel */
  public playOrbitalLock(): void {
    this.effect((ctx) => {
      [0, 0.16, 0.29, 0.39, 0.465, 0.52].forEach((at, i) => {
        const pan = i % 2 ? 0.6 : -0.6;
        this.clang(ctx, { at, freq: 620, ratio: 1.414, index: 3.2, dur: 0.035, gain: 0.09, pan, metal: 0.3 });
        this.snap(ctx, at, 0.13, pan);
      });
      this.stack(ctx, { freqs: [49, 51.9], glide: 1.5, dur: 0.58, attack: 0.3, hold: 0.2, gain: 0.14, drive: 6, chop: 37, pan: -0.8, panTo: 0, filter: { type: 'bandpass', freq: 320, to: 1000, q: 2.4 } });
      const lock = 0.57;
      this.snap(ctx, lock, 0.34, 0, 2000);
      this.thud(ctx, lock, 118, 34, 0.55, 0.52);
      this.clang(ctx, { at: lock, freq: 146.83, ratio: 3.53, index: 4.5, dur: 1.1, gain: 0.15, metal: 0.7, send: 0.45 });
      [0.02, 0.13].forEach((late) => {
        this.stack(ctx, { at: lock + late, type: 'square', freqs: [440, 466.2], dur: 0.08, hold: 0.06, gain: 0.07, drive: 4, chop: 68, metal: 0.25, filter: { type: 'bandpass', freq: 1500, q: 0.9 } });
      });
      this.sample(ctx, 'modem', { at: lock + 0.26, rate: 1.9, dur: 0.42, hold: 0.3, attack: 0.004, gain: 0.05, drive: 3, pan: 0.5, panTo: -0.5, send: 0.3, filter: { type: 'bandpass', freq: 2500, q: 1 } });
    });
  }

  /** TRACE_EVADED: everything they had on us winds down; what is left is a pulse in the dark */
  public playTraceEvade(): void {
    this.effect((ctx) => {
      this.stack(ctx, { freqs: [196, 207.7], glide: 0.12, dur: 0.66, hold: 0.1, gain: 0.26, drive: 8, pan: -0.7, panTo: 0.7, send: 0.2, filter: { type: 'lowpass', freq: 3400, to: 80, q: 5 } });
      this.sample(ctx, 'bits', { rate: 2.6, rateTo: 0.16, dur: 0.6, hold: 0.1, gain: 0.1, pan: 0.7, panTo: -0.7, filter: { type: 'bandpass', freq: 3000, to: 300, q: 1 } });
      this.sample(ctx, 'noise', { dur: 0.8, attack: 0.02, gain: 0.3, send: 0.5, filter: { type: 'bandpass', freq: 5200, to: 110, q: 2 } });
      [0.7, 0.88].forEach((at, i) => this.thud(ctx, at, 66, 35, 0.2, 0.42 - i * 0.12));
      this.clang(ctx, { at: 0.7, freq: 73.42, ratio: 2.76, index: 2.5, dur: 0.8, gain: 0.07, send: 0.7, metal: 0.4 });
    });
  }

  /** EMP_JAM: the coil whines up, discharges, and the mains hum dies with it */
  public playEmpJam(): void {
    this.effect((ctx) => {
      this.stack(ctx, { freqs: [92, 97.5], glide: 17, dur: 0.33, attack: 0.28, gain: 0.17, drive: 7, filter: { type: 'bandpass', freq: 600, to: 5000, q: 2 } });
      const burst = 0.33;
      this.snap(ctx, burst, 0.5, 0, 900);
      this.thud(ctx, burst, 168, 21, 1.15, 0.7);
      this.sample(ctx, 'noise', { at: burst, dur: 1, gain: 0.5, send: 0.6, filter: { type: 'lowpass', freq: 12000, to: 80, q: 1 } });
      this.stack(ctx, { at: burst, freqs: [50, 100.6, 150.3], glide: 0.32, dur: 1.05, hold: 0.3, gain: 0.24, drive: 10, chop: 25, filter: { type: 'lowpass', freq: 1700, to: 110, q: 2 } });
      this.sample(ctx, 'arcs', { at: burst, dur: 1.1, hold: 0.7, gain: 0.7, pan: -0.8, panTo: 0.8, metal: 0.3, filter: { type: 'highpass', freq: 1600 } });
      for (let i = 0; i < 8; i++) {
        this.sample(ctx, 'noise', { at: burst + between(0.08, 0.95), dur: between(0.015, 0.05), gain: 0.24, pan: jitter(0.95), filter: { type: 'bandpass', freq: between(1800, 6500), q: 3 } });
      }
    });
  }

  /**
   * ALERT: a hit against the hull, then action stations. The horn never slides (that would be a toy
   * siren): clashing notes, chopped into the range where a sound reads as danger, and every blast comes
   * sooner than the one before, the last ones from higher up.
   */
  public playAlertKlaxon(): void {
    this.effect((ctx) => {
      this.snap(ctx, 0, 0.62, 0, 1200);
      this.thud(ctx, 0, 136, 27, 0.7, 0.75);
      this.sample(ctx, 'noise', { dur: 0.5, gain: 0.38, send: 0.5, metal: 0.2, filter: { type: 'lowpass', freq: 7000, to: 200, q: 1.2 } });
      this.stack(ctx, { freqs: [D1, 38.89, 73.42, 77.78, 103.83], dur: 1.45, attack: 0.006, hold: 0.08, gain: 0.33, drive: 9, send: 0.25, metal: 0.15, filter: { type: 'lowpass', freq: 2100, to: 260, q: 2 } });
      const blasts = [0.15, 0.46, 0.73, 0.96, 1.16];
      blasts.forEach((at, i) => {
        const dur = i < 4 ? (blasts[i + 1] - at) * 0.68 : 0.24;
        const step = i < 3 ? 1 : 2 ** (1 / 12);
        const horn = { at, dur, attack: 0.003, hold: dur - 0.02, drive: 7, send: 0.12 };
        this.stack(ctx, { ...horn, type: 'square', freqs: [415.3, 440, 587.33].map((f) => f * step), gain: 0.38, chop: 64, pan: -0.35, metal: 0.35, filter: { type: 'bandpass', freq: 1750, q: 0.6 } });
        this.stack(ctx, { ...horn, freqs: [207.65, 220, 293.66].map((f) => f * step), gain: 0.35, chop: 64, pan: 0.35, metal: 0.25, filter: { type: 'bandpass', freq: 1000, q: 0.6 } });
        this.thud(ctx, at, 82, 40, dur, 0.45);
        this.snap(ctx, at, 0.25, 0, 2400);
      });
      this.sample(ctx, 'arcs', { dur: 1.35, hold: 1, gain: 0.43, pan: -0.8, panTo: 0.8, filter: { type: 'highpass', freq: 2600 } });
    });
  }

  /** PASSED: two bolts draw back and the vault opens on a bare fifth. Won, but not a jingle. */
  public playPassedChord(): void {
    this.effect((ctx) => {
      [0, 0.11].forEach((at, i) => {
        this.snap(ctx, at, 0.34, i ? 0.4 : -0.4, 2000);
        this.thud(ctx, at, 130 - i * 14, 38, 0.24, 0.42);
        this.clang(ctx, { at, freq: 123 - i * 18, ratio: 2.76, index: 6, dur: 0.36, gain: 0.15, pan: i ? 0.4 : -0.4, metal: 0.6 });
      });
      [-0.6, 0.6].forEach((pan, i) => {
        const wide = i ? 1.005 : 0.995;
        this.stack(ctx, { at: 0.17, freqs: [D1 * 2, 110, 146.83, 220].map((f) => f * wide), dur: 1.35, attack: 0.05, hold: 0.45, gain: 0.13, drive: 3, pan, send: 0.45, filter: { type: 'lowpass', freq: 320, to: 3600, q: 2 } });
      });
      this.thud(ctx, 0.17, 73.42, D1, 0.9, 0.28);
      this.sample(ctx, 'modem', { at: 0.26, rate: 2.7, dur: 0.15, hold: 0.11, attack: 0.003, gain: 0.05, drive: 3, pan: 0.6, panTo: -0.2, send: 0.2, filter: { type: 'bandpass', freq: 3300, q: 0.9 } });
      this.sample(ctx, 'noise', { at: 0.2, dur: 1.2, attack: 0.5, gain: 0.03, send: 0.7, filter: { type: 'highpass', freq: 5200 } });
    });
  }

  // ---------------------------------------------------------------- ambience

  /** The operations room starts humming once a mission is running */
  public startAmbience(): void {
    this.ambienceWanted = true;
    this.syncAmbience();
  }

  public setAmbience(on: boolean): void {
    this.ambienceOn = on;
    try {
      window.localStorage.setItem(AMBIENCE_KEY, on ? 'on' : 'off');
    } catch {
      // Storage blocked: the choice lasts for this session
    }
    this.syncAmbience();
  }

  public isAmbienceOn(): boolean {
    return this.ambienceOn;
  }

  /** 0 = calm, 1 = about to be found. The drone opens up, goes sour, and a heartbeat sets in near the top. */
  public setTension(level: number): void {
    this.tension = Math.min(1, Math.max(0, level));
    if (!this.ambience || !this.ctx) return;
    const { tone, dread } = this.ambience;
    tone.frequency.setTargetAtTime(this.droneTone(), this.ctx.currentTime, 0.9);
    dread.gain.setTargetAtTime(this.tension ** 2 * 0.16, this.ctx.currentTime, 0.9);
  }

  private droneTone = () => 120 + this.tension * 430;

  private syncAmbience = () => {
    const audible = this.ambienceWanted && this.ambienceOn && !this.muted && !document.hidden;
    if (audible && !this.ambience) this.buildAmbience();
    if (!this.ambience || !this.ctx) return;
    const { out } = this.ambience;
    out.gain.cancelScheduledValues(this.ctx.currentTime);
    out.gain.setTargetAtTime(audible ? AMBIENCE_LEVEL : 0, this.ctx.currentTime, audible ? 1.4 : 0.12);
    window.clearTimeout(this.ambienceTimer);
    if (audible) this.ambienceTimer = window.setTimeout(this.ambienceTick, 2200);
  };

  private buildAmbience() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master);

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 3;
    tone.frequency.value = this.droneTone();
    const grit = ctx.createWaveShaper();
    grit.curve = this.driveCurve(2.5);
    grit.connect(tone).connect(out);
    const dread = ctx.createGain();
    dread.gain.value = this.tension ** 2 * 0.16;
    dread.connect(grit);
    const sources: AudioScheduledSourceNode[] = [];
    // D1 drone, slightly out of tune with itself; the semitone above it only comes with the danger
    [[D1, 0.2, grit], [D1 * 1.0065, 0.2, grit], [D1 * 2, 0.09, grit], [D1 * 3, 0.05, grit], [38.89, 1, dread], [77.78, 0.6, dread], [155.56, 0.3, dread]].forEach(([freq, level, into]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq as number;
      const gain = ctx.createGain();
      gain.gain.value = level as number;
      osc.connect(gain).connect(into as AudioNode);
      sources.push(osc);
    });
    // Slow breathing
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 45;
    lfo.connect(depth).connect(tone.frequency);
    sources.push(lfo);
    // Rack fans
    const fans = ctx.createBufferSource();
    fans.buffer = this.materials.noise;
    fans.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 270;
    band.Q.value = 0.5;
    const air = ctx.createGain();
    air.gain.value = 0.045;
    fans.connect(band).connect(air).connect(out);
    sources.push(fans);

    sources.forEach((s) => s.start());
    this.ambience = { out, tone, dread, sources };
  }

  /** Sparse life in the background: radio traffic, a stray spark, the hull working. A pulse when the trace is close. */
  private ambienceTick = () => {
    const { ctx } = this;
    if (!ctx || !this.ambience) return;
    if (this.tension > 0.78) {
      this.thud(ctx, 0, 64, 38, 0.18, 0.17);
      this.thud(ctx, 0.21, 58, 35, 0.2, 0.11);
      // An alarm behind several doors
      this.stack(ctx, { at: 0.42, type: 'square', freqs: [207.65, 220], dur: 0.3, attack: 0.03, hold: 0.2, gain: 0.02, drive: 5, pan: 0.6, send: 0.9, filter: { type: 'lowpass', freq: 620, q: 1 } });
      this.ambienceTimer = window.setTimeout(this.ambienceTick, 940);
      return;
    }
    const pan = jitter(0.9);
    const kind = Math.random();
    if (kind < 0.55) {
      this.sample(ctx, 'modem', { rate: between(0.8, 1.6), dur: between(0.12, 0.34), attack: 0.004, hold: 0.08, gain: 0.009, drive: 3, pan, send: 0.8, filter: { type: 'bandpass', freq: between(1100, 2000), q: 1.6 } });
    } else if (kind < 0.8) {
      this.sample(ctx, 'arcs', { dur: 0.7, attack: 0.2, gain: 0.05, pan, send: 0.7, filter: { type: 'bandpass', freq: 2600, q: 0.8 } });
    } else {
      this.clang(ctx, { freq: between(58, 84), ratio: 2.76, index: 2.2, dur: 1.6, attack: 0.05, gain: 0.03, pan, send: 1, metal: 0.4 });
    }
    this.ambienceTimer = window.setTimeout(this.ambienceTick, 3800 + Math.random() * 6200);
  };

  public dispose(): void {
    window.clearTimeout(this.ambienceTimer);
    window.clearTimeout(this.suspendTimer);
    document.removeEventListener('visibilitychange', this.syncAmbience);
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.ambience = null;
    this.effectBus = null;
  }
}

export const soundEngine = new TacticalSoundEngine();

// Dev only: without this, every hot reload would leave another drone running
import.meta.hot?.dispose(() => soundEngine.dispose());
