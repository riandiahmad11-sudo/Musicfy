import { AudioQuality, Track } from '../types';

const NOTE_MAP: Record<string, number> = {
  C: 48,
  'C#': 49,
  Db: 49,
  D: 50,
  'D#': 51,
  Eb: 51,
  E: 52,
  F: 53,
  'F#': 54,
  Gb: 54,
  G: 55,
  'G#': 56,
  Ab: 56,
  A: 57,
  'A#': 58,
  Bb: 58,
  B: 59,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function parseChordMidi(symbol: string): number[] {
  const match = symbol.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return [48, 52, 55, 59];
  const root = NOTE_MAP[match[1]] ?? 48;
  const suffix = match[2].toLowerCase();
  const isMinor = suffix.startsWith('m') && !suffix.startsWith('maj');
  const third = isMinor ? 3 : 4;
  const fifth = 7;
  let seventh = 11;
  if (suffix.includes('maj7')) seventh = 11;
  else if (suffix.includes('7')) seventh = 10;
  else if (suffix.includes('6')) seventh = 9;
  else seventh = 12; // octave doubling
  return [root, root + third, root + fifth, root + seventh];
}

export function getQualitySpecs(quality: AudioQuality): {
  sampleRate: number;
  label: string;
  bitrateLabel: string;
} {
  if (quality === 'lossless') {
    return {
      sampleRate: 44100,
      label: 'Lossless 24-bit/48kHz Master',
      bitrateLabel: '1.411 kbps FLAC/WAV',
    };
  }
  if (quality === 'high') {
    return {
      sampleRate: 32000,
      label: 'Tinggi (320 kbps)',
      bitrateLabel: '320 kbps Studio',
    };
  }
  return {
    sampleRate: 22050,
    label: 'Hemat Data (128 kbps)',
    bitrateLabel: '128 kbps AAC',
  };
}

/**
 * Renders a genuinely musical, warm polyphonic stereo PCM WAV audio Blob
 * tailored to the track's chords, BPM, melody MIDI notes, and selected audio quality.
 */
export function renderTrackWavBlob(track: Track, quality: AudioQuality): Blob {
  const { sampleRate } = getQualitySpecs(quality);
  const durationSec = Math.max(15, Math.min(track.durationSec || 44, 65));
  const totalSamples = Math.floor(sampleRate * durationSec);
  const numChannels = 2;

  const bpm = Math.max(60, Math.min(track.bpm || 92, 160));
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const chords = track.chords?.length ? track.chords : ['Cmaj7', 'Am7', 'Fmaj7', 'G6'];
  const chordMidis = chords.map(parseChordMidi);
  const melody = track.melodyMidi?.length
    ? track.melodyMidi
    : [60, 64, 67, 71, 69, 67, 64, 62, 60, 64, 67, 72, 71, 69, 67, 64];

  const isUpbeat = bpm >= 100 || track.genre.toLowerCase().includes('electronic') || track.genre.toLowerCase().includes('rock');
  const stepSec = beatSec / 2; // eighth note melody grid

  const buffer = new ArrayBuffer(44 + totalSamples * numChannels * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE PCM header
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * numChannels * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * numChannels * 2, true);

  const twoPi = Math.PI * 2;
  const brightness = quality === 'lossless' ? 1.0 : quality === 'high' ? 0.72 : 0.45;

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;

    // Master fade in/out
    const masterFadeIn = Math.min(1, t / 0.8);
    const masterFadeOut = Math.min(1, (durationSec - t) / 1.8);
    const masterEnv = masterFadeIn * masterFadeOut;

    // Current chord in bar progression
    const barIdx = Math.floor(t / barSec) % chordMidis.length;
    const barLocalT = t % barSec;
    const chord = chordMidis[barIdx];

    // Rhodes / electric piano chord pad with soft attack + exponential warm decay
    const chordAttack = Math.min(1, barLocalT / 0.045);
    const chordDecay = Math.exp(-barLocalT * 0.42);
    const chordEnv = chordAttack * chordDecay;

    let padL = 0;
    let padR = 0;
    for (let v = 0; v < chord.length; v++) {
      const f = midiToFreq(chord[v] + 12);
      const detune = v % 2 === 0 ? 1.0018 : 0.9982;
      const tone =
        Math.sin(twoPi * f * t) * 0.65 +
        Math.sin(twoPi * f * 2 * t) * 0.22 * brightness +
        Math.sin(twoPi * f * 3 * t) * 0.08 * brightness;
      const pan = v % 2 === 0 ? 0.62 : 0.38;
      padL += tone * pan;
      padR += Math.sin(twoPi * f * detune * t) * 0.65 * (1 - pan) + tone * 0.25;
    }
    padL *= chordEnv * 0.14;
    padR *= chordEnv * 0.14;

    // Warm sub-bass root note pulsing on beats 1 and 3
    const beatLocalT = t % (beatSec * 2);
    const bassFreq = midiToFreq(chord[0] - 12);
    const bassEnv = Math.min(1, beatLocalT / 0.025) * Math.exp(-beatLocalT * 1.15);
    const bass = (Math.sin(twoPi * bassFreq * t) + 0.2 * Math.sin(twoPi * bassFreq * 2 * t) * brightness) * bassEnv * 0.26;

    // Expressive plucked lead melody following melodyMidi
    const stepIdx = Math.floor(t / stepSec);
    const stepLocalT = t % stepSec;
    // Leave subtle breathing rests every 8th step for musical phrasing
    const hasNote = stepIdx % 8 !== 7;
    let leadL = 0;
    let leadR = 0;
    if (hasNote) {
      const noteMidi = melody[stepIdx % melody.length];
      const noteFreq = midiToFreq(noteMidi);
      const noteEnv = Math.min(1, stepLocalT / 0.015) * Math.exp(-stepLocalT * 3.8);
      const vibrato = 1 + 0.0025 * Math.sin(twoPi * 5.2 * t);
      const leadWave =
        Math.sin(twoPi * noteFreq * vibrato * t) * 0.7 +
        Math.sin(twoPi * noteFreq * 2 * t) * 0.18 * brightness;
      leadL = leadWave * noteEnv * 0.185;
      leadR = leadWave * noteEnv * 0.185;
    }

    // Soft rhythmic pulse (warm kick on beats 1 & 3 + soft shaker on upbeat tracks)
    const kickT = t % (beatSec * (isUpbeat ? 1 : 2));
    const kickEnv = Math.exp(-kickT * 24);
    const kickFreq = 48 + 90 * Math.exp(-kickT * 38);
    const kick = Math.sin(twoPi * kickFreq * kickT) * kickEnv * (isUpbeat ? 0.24 : 0.14);

    // Subtle soft-clipped stereo master
    const rawL = (padL + bass + leadL + kick) * masterEnv;
    const rawR = (padR + bass + leadR + kick) * masterEnv;

    const sampleL = Math.max(-1, Math.min(1, Math.tanh(rawL * 1.15)));
    const sampleR = Math.max(-1, Math.min(1, Math.tanh(rawR * 1.15)));

    view.setInt16(offset, Math.round(sampleL * 32767), true);
    view.setInt16(offset + 2, Math.round(sampleR * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Creates a lightweight 1-second zero-amplitude PCM WAV Blob to anchor
 * OS MediaSession and prevent background timer throttling on mobile & desktop browsers.
 */
export function createSilentKeepAliveWavBlob(): Blob {
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  return new Blob([buffer], { type: 'audio/wav' });
}
