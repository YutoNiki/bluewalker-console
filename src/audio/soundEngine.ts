// Procedural Web Audio API Tactical Sound Synthesizer (Zero external assets)
//
//   voices ─┬─> dry bus ────────────────┐
//           └─> send ─> generated hall ─┴─> master ─> limiter ─> analyser ─> speakers
//   ambience ─────────────────────────────^
//
// Everything passes through one master gain, so muting also cuts tails, reverb and ambience.

type FilterSpec = { type: BiquadFilterType; freq: number; to?: number; q?: number };

interface VoiceSpec {
  /** Start offset in seconds */
  at?: number;
  dur: number;
  gain: number;
  attack?: number;
  /** -1 (left) .. 1 (right) */
  pan?: number;
  panTo?: number;
  /** How much of this voice feeds the reverb */
  send?: number;
  filter?: FilterSpec;
}

interface ToneSpec extends VoiceSpec {
  freq: number;
  to?: number;
  type?: OscillatorType;
  detune?: number;
}

const MASTER_LEVEL = 0.95;
const AMBIENCE_LEVEL = 0.12;
const AMBIENCE_KEY = 'bw.ambience';

// One note per finished phase (D minor pentatonic), so a mission literally builds up to its finale
const PHASE_NOTES = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392, 440, 523.25];

// Physical key columns: strokes on the left of the keyboard sound on the left
const KEY_COLUMNS = ['1QAZ', '2WSX', '3EDC', '4RFV', '5TGB', '6YHN', '7UJM', '8IK', '9OL', '0P'];

function keyPan(code: string): number {
  const column = KEY_COLUMNS.findIndex((c) => c.includes(code.slice(-1)));
  return /^(Key|Digit)/.test(code) && column >= 0 ? (column / 9 - 0.5) * 0.9 : 0;
}

const jitter = (amount: number) => (Math.random() * 2 - 1) * amount;

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambienceOn = true;
  private ambienceWanted = false;
  private tension = 0;

  private master!: GainNode;
  private dry!: GainNode;
  private reverbIn!: GainNode;
  private analyser!: AnalyserNode;
  private noiseBuffer!: AudioBuffer;
  private spectrum: Uint8Array<ArrayBuffer> = new Uint8Array(0);

  private ambience: { out: GainNode; tone: BiquadFilterNode; sources: AudioScheduledSourceNode[] } | null = null;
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
    limiter.threshold.value = -12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.72;
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.master.connect(limiter).connect(this.analyser).connect(ctx.destination);

    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noise = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;

    this.reverbIn = ctx.createGain();
    const hall = ctx.createConvolver();
    hall.buffer = this.createHall(ctx, 1.7);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverbIn.connect(hall).connect(wet).connect(this.master);
  }

  /** Stereo impulse response: decaying noise that also gets darker, like a concrete bunker */
  private createHall(ctx: AudioContext, seconds: number): AudioBuffer {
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

  // ---------------------------------------------------------------- voices

  private route(ctx: AudioContext, source: AudioScheduledSourceNode, v: VoiceSpec) {
    const t = ctx.currentTime + (v.at ?? 0);
    const env = ctx.createGain();
    const attack = Math.min(v.attack ?? 0.002, v.dur * 0.9);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, v.gain), t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + v.dur);

    let node: AudioNode = source;
    if (v.filter) {
      const f = ctx.createBiquadFilter();
      f.type = v.filter.type;
      f.Q.value = v.filter.q ?? 0.8;
      f.frequency.setValueAtTime(v.filter.freq, t);
      if (v.filter.to) f.frequency.exponentialRampToValueAtTime(v.filter.to, t + v.dur);
      node = node.connect(f);
    }
    node = node.connect(env);
    if (v.pan !== undefined) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(v.pan, t);
      if (v.panTo !== undefined) pan.pan.linearRampToValueAtTime(v.panTo, t + v.dur);
      node = node.connect(pan);
    }
    node.connect(this.dry);
    if (v.send) {
      const send = ctx.createGain();
      send.gain.value = v.send;
      node.connect(send).connect(this.reverbIn);
    }
    source.start(t);
    source.stop(t + v.dur + 0.02);
  }

  private tone(ctx: AudioContext, v: ToneSpec) {
    const osc = ctx.createOscillator();
    const t = ctx.currentTime + (v.at ?? 0);
    osc.type = v.type ?? 'sine';
    osc.frequency.setValueAtTime(v.freq, t);
    if (v.to) osc.frequency.exponentialRampToValueAtTime(v.to, t + v.dur);
    if (v.detune) osc.detune.value = v.detune;
    this.route(ctx, osc, v);
  }

  private noise(ctx: AudioContext, v: VoiceSpec) {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.loopStart = Math.random();
    src.loopEnd = 2;
    this.route(ctx, src, v);
  }

  // ---------------------------------------------------------------- state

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

  /** Mechanical switch: click on the way down, body of the key, softer click on the way up */
  public playKeystroke(code = ''): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pan = keyPan(code);
    const heavy = code === 'Space' ? 0.72 : 1;
    this.noise(ctx, { dur: 0.014, gain: 0.16, pan, filter: { type: 'bandpass', freq: (3400 + jitter(700)) * heavy, q: 1.1 } });
    this.tone(ctx, { type: 'triangle', freq: (232 + jitter(24)) * heavy, to: 92, dur: 0.04, gain: 0.13, pan });
    this.tone(ctx, { freq: 1890 + jitter(170), to: 1240, dur: 0.016, gain: 0.018, pan });
    this.noise(ctx, { at: 0.034 + Math.random() * 0.012, dur: 0.009, gain: 0.04, pan, filter: { type: 'highpass', freq: 5200 } });
  }

  public playBackspace(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, { dur: 0.022, gain: 0.12, pan: 0.4, filter: { type: 'bandpass', freq: 1900, to: 900, q: 1.2 } });
    this.tone(ctx, { type: 'triangle', freq: 170, to: 70, dur: 0.05, gain: 0.12, pan: 0.4 });
  }

  /** Enter: relay thump, rising charge, breath of air */
  public playCommandExec(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 96, to: 38, dur: 0.19, gain: 0.34 });
    this.noise(ctx, { dur: 0.018, gain: 0.2, filter: { type: 'bandpass', freq: 2300, q: 0.9 } });
    [523.25, 783.99, 1174.66].forEach((f, i) => {
      this.tone(ctx, { at: i * 0.034, freq: f, to: f * 1.24, dur: 0.1, gain: 0.055, send: 0.22, pan: -0.2 + i * 0.12 });
    });
    this.noise(ctx, { dur: 0.26, attack: 0.12, gain: 0.045, send: 0.3, filter: { type: 'bandpass', freq: 700, to: 5200, q: 1.6 } });
  }

  /** Small console controls (module buttons, toggles) */
  public playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, { dur: 0.01, gain: 0.1, filter: { type: 'bandpass', freq: 2900, q: 1.4 } });
    this.tone(ctx, { freq: 1320, to: 1760, dur: 0.045, gain: 0.045, send: 0.1 });
  }

  public playLogTick(isWarnOrErr = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (isWarnOrErr) {
      this.tone(ctx, { type: 'sawtooth', freq: 233, to: 208, dur: 0.075, gain: 0.05, filter: { type: 'lowpass', freq: 1500 } });
      this.tone(ctx, { type: 'square', freq: 247, dur: 0.05, gain: 0.018 });
      return;
    }
    const note = PHASE_NOTES[Math.floor(Math.random() * 5)] * 8;
    this.tone(ctx, { freq: note, dur: 0.034, gain: 0.085, pan: jitter(0.25), send: 0.05 });
  }

  // ---------------------------------------------------------------- windows

  /** Data packets racing from the prompt (left/center) to each window's position */
  public playDataLink(pans: number[], seconds: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    pans.slice(0, 4).forEach((target, lane) => {
      const packets = 9;
      for (let i = 0; i < packets; i++) {
        const u = i / (packets - 1);
        // Packets bunch up towards the end, exactly like the accelerating beam on screen
        this.tone(ctx, {
          at: seconds * Math.sqrt(u) * 0.92 + lane * 0.012,
          type: 'square',
          freq: 620 * 2 ** (u * 1.6 + lane * 0.17) + jitter(30),
          dur: 0.022,
          gain: 0.014 + 0.016 * u,
          pan: -0.35 + (target + 0.35) * u,
          send: 0.12,
          filter: { type: 'bandpass', freq: 1500 + 2600 * u, q: 1.2 },
        });
      }
      this.noise(ctx, { dur: seconds, attack: seconds * 0.85, gain: 0.03, pan: -0.35, panTo: target, filter: { type: 'bandpass', freq: 480, to: 3600, q: 2.2 } });
    });
  }

  /** Popups land. One soft impact per window, placed where the window is. */
  public playWindowOpen(pans: number[] = [0]): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    pans.slice(0, 5).forEach((pan, i) => {
      const at = i * 0.045;
      this.tone(ctx, { at, freq: 168, to: 62, dur: 0.12, gain: 0.24, pan: pan * 0.6 });
      this.noise(ctx, { at, dur: 0.05, gain: 0.09, pan, filter: { type: 'bandpass', freq: 3100, to: 900, q: 0.9 } });
      this.tone(ctx, { at, freq: 587.33 + i * 97, to: 1174.66 + i * 97, dur: 0.15, gain: 0.045, pan, send: 0.3 });
    });
  }

  public playWindowClose(pan = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, { freq: 880, to: 220, dur: 0.11, gain: 0.06, pan, send: 0.15 });
    this.noise(ctx, { dur: 0.09, gain: 0.06, pan, filter: { type: 'bandpass', freq: 2600, to: 380, q: 1.1 } });
  }

  /** Windows gliding to a new arrangement: servo whoosh with a latch at the end */
  public playLayoutShift(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, { dur: 0.3, attack: 0.1, gain: 0.1, pan: -0.5, panTo: 0.5, send: 0.15, filter: { type: 'bandpass', freq: 420, to: 1900, q: 1.5 } });
    this.tone(ctx, { type: 'triangle', freq: 130, to: 196, dur: 0.24, gain: 0.05 });
    this.noise(ctx, { at: 0.27, dur: 0.014, gain: 0.12, filter: { type: 'bandpass', freq: 2100, q: 1 } });
    this.tone(ctx, { at: 0.27, freq: 210, to: 90, dur: 0.06, gain: 0.12 });
  }

  /** Mission progress as a slowly rising motif */
  public playPhaseAdvance(stepIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const root = PHASE_NOTES[stepIndex % PHASE_NOTES.length];
    [1, 1.5, 2].forEach((ratio, i) => {
      this.tone(ctx, { at: i * 0.03, type: 'triangle', freq: root * ratio, dur: 0.62 - i * 0.1, attack: 0.012, gain: 0.05 / (i + 1), pan: (i - 1) * 0.3, send: 0.5 });
    });
  }

  public playBiometricPass(passNum: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const base = 440 * 2 ** (passNum * 0.42);
    [1, 1.25, 1.5].forEach((ratio, i) => {
      this.tone(ctx, { at: i * 0.05, type: 'triangle', freq: base * ratio, dur: 0.24, gain: 0.055, send: 0.32, pan: (i - 1) * 0.35 });
    });
    this.noise(ctx, { dur: 0.3, attack: 0.02, gain: 0.03, pan: -0.6, panTo: 0.6, filter: { type: 'bandpass', freq: 1400, to: 4800, q: 3 } });
  }

  // ---------------------------------------------------------------- fullscreen effects

  // Cybernetic zero-day breach arpeggio + sub drop
  public playBreachGlitch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    [220, 440, 880, 1320, 660, 1760, 990].forEach((f, i) => {
      this.tone(ctx, { at: i * 0.032, type: i % 2 ? 'square' : 'sawtooth', freq: f, dur: 0.06, gain: 0.07, pan: (i % 2 ? 1 : -1) * 0.5, send: 0.18, filter: { type: 'lowpass', freq: 5200, to: 1800, q: 4 } });
    });
    this.tone(ctx, { at: 0.2, freq: 150, to: 31, dur: 0.75, gain: 0.2 });
    this.noise(ctx, { at: 0.2, dur: 0.36, gain: 0.075, send: 0.4, filter: { type: 'lowpass', freq: 7200, to: 260, q: 1 } });
    [0.3, 0.37, 0.41, 0.5].forEach((at) => {
      this.noise(ctx, { at, dur: 0.02, gain: 0.1, pan: jitter(0.9), filter: { type: 'highpass', freq: 3800 } });
    });
  }

  // Satellite orbital lock sonar ping
  public playOrbitalLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    [0, 0.17, 0.31, 0.42].forEach((at, i) => {
      this.tone(ctx, { at, freq: 1046.5 * (1 + i * 0.06), dur: 0.05, gain: 0.05, pan: (i % 2 ? 1 : -1) * 0.7 });
    });
    [1318.51, 1975.53, 2637.02].forEach((f, i) => {
      this.tone(ctx, { at: 0.52, freq: f, to: f * 0.996, dur: 0.85 - i * 0.16, gain: 0.065 / (i + 1), send: 0.5, pan: (i - 1) * 0.25 });
    });
    this.tone(ctx, { at: 0.52, freq: 82, to: 55, dur: 0.5, gain: 0.13 });
    this.noise(ctx, { dur: 0.52, attack: 0.46, gain: 0.05, pan: -0.8, panTo: 0, filter: { type: 'bandpass', freq: 500, to: 3200, q: 5 } });
  }

  // Counter-trace evaded downward stealth sweep
  public playTraceEvade(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.tone(ctx, { type: 'triangle', freq: 1480, to: 196, dur: 0.42, gain: 0.1, pan: -0.8, panTo: 0.8, send: 0.4 });
    this.tone(ctx, { at: 0.05, type: 'sawtooth', freq: 740, to: 98, dur: 0.46, gain: 0.04, pan: 0.8, panTo: -0.8, filter: { type: 'lowpass', freq: 2600, to: 240, q: 5 } });
    this.noise(ctx, { dur: 0.6, attack: 0.03, gain: 0.08, send: 0.5, filter: { type: 'bandpass', freq: 5600, to: 220, q: 1.3 } });
    [293.66, 440].forEach((f, i) => {
      this.tone(ctx, { at: 0.44 + i * 0.09, freq: f, dur: 0.55, attack: 0.02, gain: 0.06, send: 0.6 });
    });
  }

  // EMP / DRFM RF Jamming burst
  public playEmpJam(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    for (let i = 0; i < 9; i++) {
      const at = i * 0.058;
      this.tone(ctx, { at, type: 'sawtooth', freq: 118 + (i % 3) * 260 + jitter(40), dur: 0.055, gain: 0.11, pan: jitter(0.8), filter: { type: 'bandpass', freq: 900 + (i % 4) * 620, q: 2.4 } });
      this.noise(ctx, { at: at + 0.02, dur: 0.03, gain: 0.12, pan: jitter(0.9), filter: { type: 'bandpass', freq: 1200 + Math.random() * 4200, q: 3 } });
    }
    this.tone(ctx, { freq: 52, to: 29, dur: 0.95, gain: 0.2 });
    this.noise(ctx, { at: 0.5, dur: 0.6, gain: 0.1, send: 0.55, filter: { type: 'lowpass', freq: 3800, to: 120, q: 2 } });
  }

  public playAlertKlaxon(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    for (let i = 0; i < 3; i++) {
      const at = i * 0.27;
      [-14, 0, 13].forEach((detune, n) => {
        this.tone(ctx, { at, type: n === 1 ? 'square' : 'sawtooth', freq: 466.16, to: 311.13, detune, dur: 0.235, attack: 0.008, gain: n === 1 ? 0.06 : 0.1, pan: (n - 1) * 0.5, send: 0.35, filter: { type: 'lowpass', freq: 2400, to: 1100, q: 2 } });
      });
      this.tone(ctx, { at, freq: 116, to: 58, dur: 0.22, gain: 0.24 });
    }
    this.noise(ctx, { dur: 0.9, gain: 0.045, send: 0.3, filter: { type: 'bandpass', freq: 3400, to: 1500, q: 0.8 } });
  }

  public playPassedChord(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // The minor motif of the mission finally resolves to D major
    [146.83, 293.66, 369.99, 440, 587.33, 739.99, 1174.66].forEach((freq, i) => {
      this.tone(ctx, { at: i * 0.036, type: i % 2 ? 'sine' : 'triangle', freq, dur: 1.05, attack: 0.01, gain: 0.085 - i * 0.006, pan: ((i % 3) - 1) * 0.45, send: 0.6 });
    });
    this.tone(ctx, { freq: 73.42, dur: 0.8, attack: 0.02, gain: 0.2 });
    this.noise(ctx, { at: 0.2, dur: 0.8, attack: 0.3, gain: 0.022, send: 0.8, filter: { type: 'highpass', freq: 6400 } });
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

  /** 0 = calm, 1 = about to be found. Opens the drone up and adds a heartbeat near the top. */
  public setTension(level: number): void {
    this.tension = Math.min(1, Math.max(0, level));
    if (this.ambience && this.ctx) {
      this.ambience.tone.frequency.setTargetAtTime(130 + this.tension * 420, this.ctx.currentTime, 0.9);
    }
  }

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
    tone.frequency.value = 130 + this.tension * 420;
    tone.connect(out);
    const sources: AudioScheduledSourceNode[] = [];
    // D1 drone, slightly out of tune with itself
    [[36.71, 0.11], [36.95, 0.11], [73.42, 0.05], [110.2, 0.028]].forEach(([freq, level]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain).connect(tone);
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
    fans.buffer = this.noiseBuffer;
    fans.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 310;
    band.Q.value = 0.5;
    const air = ctx.createGain();
    air.gain.value = 0.035;
    fans.connect(band).connect(air).connect(out);
    sources.push(fans);

    sources.forEach((s) => s.start());
    this.ambience = { out, tone, sources };
  }

  /** Sparse life in the background: distant telemetry chirps, and a pulse when the trace is close */
  private ambienceTick = () => {
    const { ctx } = this;
    if (!ctx || !this.ambience) return;
    if (this.tension > 0.78) {
      this.tone(ctx, { freq: 62, to: 40, dur: 0.17, gain: 0.2 });
      this.tone(ctx, { at: 0.21, freq: 56, to: 36, dur: 0.2, gain: 0.14 });
      this.ambienceTimer = window.setTimeout(this.ambienceTick, 940);
      return;
    }
    const pan = jitter(0.9);
    const f = 1400 + Math.random() * 1500;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      this.tone(ctx, { at: i * 0.085, freq: f * (1 + (i % 2) * 0.12), dur: 0.04, gain: 0.0075, pan, send: 0.7 });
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
  }
}

export const soundEngine = new TacticalSoundEngine();

// Dev only: without this, every hot reload would leave another drone running
import.meta.hot?.dispose(() => soundEngine.dispose());
