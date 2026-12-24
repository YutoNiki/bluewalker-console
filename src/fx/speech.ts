// Turns a transcript into something that looks like speech on a spectrogram: every character becomes
// a short sound with a pitch, three formants and some hiss. Nothing here is audible.

export interface Line {
  speaker: string;
  text: string;
  lang: string;
}

/** 0 and 1 are the two callers, 2 is the decoder talking about them */
export type Channel = 0 | 1 | 2;

interface Sound {
  at: number;
  formants: [number, number, number];
  voice: number;
  hiss: number;
}

export interface Utterance {
  channel: Channel;
  /** Seconds from the start of the recording */
  at: number;
  dur: number;
  sounds: Sound[];
  pitch: number;
}

export interface Recording {
  utterances: Utterance[];
  total: number;
}

export const TOP_HZ = 4000;

// a, i, u, e, o
const VOWELS: Array<[number, number, number]> = [
  [730, 1150, 2440],
  [290, 2270, 3010],
  [320, 930, 2240],
  [500, 1840, 2560],
  [540, 860, 2410],
];
const NEUTRAL: [number, number, number] = [480, 1480, 2500];

function soundOf(char: string): { sound: Omit<Sound, 'at'>; dur: number } {
  const code = char.codePointAt(0)!;
  const vowel = 'aiueo'.indexOf(char.toLowerCase());
  if (vowel >= 0) return { sound: { formants: VOWELS[vowel], voice: 1, hiss: 0 }, dur: 0.078 };
  if (/[sztfkpcxh]/i.test(char)) return { sound: { formants: NEUTRAL, voice: 0.08, hiss: 0.8 }, dur: 0.05 };
  if (/[a-z]/i.test(char)) return { sound: { formants: NEUTRAL, voice: 0.55, hiss: 0.1 }, dur: 0.046 };
  if (/\d/.test(char)) return { sound: { formants: VOWELS[code % 5], voice: 0.9, hiss: 0.25 }, dur: 0.12 };
  if (/[\s.,、。・!！?？:()（）>\-_]/.test(char)) return { sound: { formants: NEUTRAL, voice: 0, hiss: 0 }, dur: /\s/.test(char) ? 0.05 : 0.15 };
  return { sound: { formants: VOWELS[(code * 7) % 5], voice: 0.95, hiss: code % 3 ? 0.08 : 0.4 }, dur: code > 0x4e00 && code < 0xa000 ? 0.15 : 0.1 };
}

const flat = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Which end of the line a speaker tag such as "EXT-402" belongs to */
export function channelOf(speaker: string, callerA: string, callerB: string): Channel {
  const words = speaker.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const hits = (caller: string) => words.filter((word) => flat(caller).includes(word)).length;
  const [a, b] = [hits(callerA), hits(callerB)];
  return a === 0 && b === 0 ? 2 : a >= b ? 0 : 1;
}

export function record(lines: Line[], callerA: string, callerB: string): Recording {
  let clock = 0.35;
  const utterances = lines.map<Utterance>((line) => {
    const channel = channelOf(line.speaker, callerA, callerB);
    const at = clock;
    let dur = 0;
    const sounds: Sound[] = [];
    if (channel === 2) dur = 1.1;
    else {
      for (const char of line.text) {
        const next = soundOf(char);
        sounds.push({ ...next.sound, at: dur });
        dur += next.dur;
      }
    }
    clock = at + dur + 0.45;
    return { channel, at, dur, sounds, pitch: channel === 0 ? 112 : /IVR/.test(line.speaker) ? 196 : 148 };
  });
  return { utterances, total: clock };
}

export interface Voicing {
  /** 0..1 */
  level: number;
  /** Hz; 0 while this side of the call is not speaking */
  pitch: number;
  formants: [number, number, number];
  hiss: number;
}

const SILENCE: Voicing = { level: 0, pitch: 0, formants: NEUTRAL, hiss: 0 };

/** What one side of the call is doing at a moment of the recording */
export function voicingAt(recording: Recording, channel: Channel, sec: number): Voicing {
  const u = recording.utterances.find((x) => x.channel === channel && sec >= x.at && sec < x.at + x.dur);
  if (!u) return SILENCE;
  const local = sec - u.at;
  let lo = 0;
  let hi = u.sounds.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (u.sounds[mid].at <= local) lo = mid;
    else hi = mid - 1;
  }
  const now = u.sounds[lo];
  const next = u.sounds[Math.min(lo + 1, u.sounds.length - 1)];
  const end = lo + 1 < u.sounds.length ? next.at : u.dur;
  const k = Math.min(1, (local - now.at) / Math.max(0.01, end - now.at));
  // The mouth moves on to the next sound during the second half of this one
  const glide = Math.max(0, k * 2 - 1) ** 2;
  const mix = (a: number, b: number) => a + (b - a) * glide;
  const along = local / u.dur;
  return {
    level: mix(now.voice, next.voice) * (0.72 + 0.28 * Math.sin(k * Math.PI)),
    pitch: u.pitch * (1.14 - 0.26 * along) * (1 + 0.035 * Math.sin(local * 7.3) + 0.02 * Math.sin(local * 17)),
    formants: [0, 1, 2].map((f) => mix(now.formants[f], next.formants[f])) as [number, number, number],
    hiss: mix(now.hiss, next.hiss),
  };
}

/** Energy of a voice at one frequency, 0..1: harmonics of the pitch, shaped by the formants */
export function energyAt({ level, pitch, formants, hiss }: Voicing, hz: number): number {
  let energy = 0;
  if (level > 0.01) {
    const comb = (0.5 + 0.5 * Math.cos((Math.PI * 2 * hz) / pitch)) ** 2;
    let shape = 0.1;
    formants.forEach((f, i) => {
      const off = (hz - f) / (110 + i * 60);
      shape += [1, 0.95, 0.7][i] * Math.exp(-off * off * 0.5);
    });
    energy = level * comb * shape * (1.1 - hz / (TOP_HZ * 1.6));
  }
  return energy + hiss * 0.55 * Math.max(0, hz / TOP_HZ - 0.32) * (0.5 + Math.random());
}
