// Ton für den Workout-Modus: Sprachansagen, eigener Beat im Takt der
// Wiederholungen und zwei Plätze für lizenzfreie Musik.
// Alles läuft im Browser – es werden keine Daten an Dritte geschickt
// (Ausnahme: manche Desktop-Browser nutzen für Stimmen einen Online-Dienst;
// die Ansagen enthalten nur allgemeine Wörter wie „Pause“, keine Patientendaten).

export type MusicChoice = 'motivierend' | 'ruhig' | 'beat' | 'aus';
export type BeatMode = 'work' | 'hold' | 'rest' | 'silent';

export const MUSIC_FILES: Partial<Record<MusicChoice, string>> = {
  motivierend: '/music/motivierend.mp3',
  ruhig: '/music/ruhig.mp3',
};

export const MUSIC_LABELS: Record<MusicChoice, string> = {
  motivierend: 'Motivierend',
  ruhig: 'Ruhig & meditativ',
  beat: 'Neutraler Beat',
  aus: 'Aus',
};

/** Prüft, welche Musikdateien wirklich vorhanden sind (fehlende werden ausgeblendet). */
export async function availableMusic(): Promise<MusicChoice[]> {
  const result: MusicChoice[] = [];
  for (const [choice, url] of Object.entries(MUSIC_FILES) as [MusicChoice, string][]) {
    try {
      const r = await fetch(url, { method: 'HEAD' });
      const type = r.headers.get('content-type') ?? '';
      if (r.ok && type.startsWith('audio')) result.push(choice);
    } catch {
      // nicht vorhanden
    }
  }
  return [...result, 'beat', 'aus'];
}

/** Beat-Tempo aus der Dauer einer Wiederholung: 2 Schläge pro Wiederholung, in einen angenehmen Bereich gefaltet. */
export function beatsPerMinute(secondsPerRep: number): number {
  let bpm = 120 / Math.max(0.2, secondsPerRep);
  while (bpm > 140) bpm /= 2;
  while (bpm < 60) bpm *= 2;
  return Math.round(bpm);
}

export class WorkoutAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private noise!: AudioBuffer;
  private element: HTMLAudioElement | null = null;
  private music: MusicChoice = 'aus';
  private voiceOn = true;
  private voice: SpeechSynthesisVoice | null = null;
  private bpm = 90;
  private mode: BeatMode = 'silent';
  private nextBeatTime = 0;
  private beatIndex = 0;
  private timer: number | null = null;
  private paused = false;

  /** Muss aus einem Klick heraus aufgerufen werden (Autoplay-Regeln der Browser). */
  start(music: MusicChoice, voiceOn: boolean): void {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.6;
    this.musicGain.connect(this.master);
    this.noise = this.makeNoise();
    this.voiceOn = voiceOn;
    this.pickVoice();
    this.setMusic(music);
    this.nextBeatTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
    // iOS: Sprachausgabe einmal im Klick-Kontext „aufwecken“
    if (voiceOn && 'speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }

  setMusic(choice: MusicChoice): void {
    this.music = choice;
    if (this.element) {
      this.element.pause();
      this.element = null;
    }
    const url = MUSIC_FILES[choice];
    if (url && this.ctx) {
      const el = new Audio(url);
      el.loop = true;
      el.crossOrigin = 'anonymous';
      this.ctx.createMediaElementSource(el).connect(this.musicGain);
      this.element = el;
      if (!this.paused) void el.play().catch(() => undefined);
    }
  }

  setVoice(on: boolean): void {
    this.voiceOn = on;
    if (!on && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  /** Beat an die aktuelle Phase anpassen. */
  setBeat(mode: BeatMode, secondsPerRep?: number): void {
    this.mode = mode;
    if (secondsPerRep) this.bpm = beatsPerMinute(secondsPerRep);
  }

  say(text: string): void {
    if (!this.voiceOn || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    // Kurze Zahlen-Countdowns nicht stapeln lassen
    if (synth.speaking || synth.pending) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    if (this.voice) u.voice = this.voice;
    u.rate = 1.05;
    u.onstart = () => this.duck(true);
    u.onend = () => this.duck(false);
    u.onerror = () => this.duck(false);
    synth.speak(u);
  }

  pause(): void {
    this.paused = true;
    this.element?.pause();
    void this.ctx?.suspend();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  resume(): void {
    this.paused = false;
    void this.ctx?.resume().then(() => {
      if (this.ctx) this.nextBeatTime = this.ctx.currentTime + 0.05;
    });
    if (this.element) void this.element.play().catch(() => undefined);
  }

  stop(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = null;
    this.element?.pause();
    this.element = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    void this.ctx?.close();
    this.ctx = null;
  }

  // ── intern ────────────────────────────────────────────────────────────────

  private pickVoice(): void {
    if (!('speechSynthesis' in window)) return;
    const choose = () => {
      const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('de'));
      this.voice = voices.find((v) => v.localService) ?? voices[0] ?? null;
    };
    choose();
    window.speechSynthesis.onvoiceschanged = choose;
  }

  private duck(on: boolean): void {
    if (!this.ctx) return;
    const target = on ? 0.15 : 0.6;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** Vorausplanung der Schläge (Web-Audio-Scheduler), damit der Takt sauber bleibt. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    if (this.nextBeatTime < ctx.currentTime - 0.2) this.nextBeatTime = ctx.currentTime + 0.05;
    while (this.nextBeatTime < ctx.currentTime + 0.12) {
      if (this.music === 'beat') this.playBeat(this.nextBeatTime, this.beatIndex);
      const restBpm = 80;
      const bpm = this.mode === 'rest' ? restBpm : this.bpm;
      this.nextBeatTime += 60 / bpm / 2; // Achtel
      this.beatIndex = (this.beatIndex + 1) % 8;
    }
  }

  /** Ein Achtel: Kick auf 1 und 5, Snare auf 3 und 7, Hi-Hats dazwischen. */
  private playBeat(time: number, eighth: number): void {
    const vol = this.mode === 'work' ? 1 : this.mode === 'hold' ? 0.45 : this.mode === 'rest' ? 0.3 : 0;
    if (vol === 0) return;
    if (this.mode === 'work' && (eighth === 0 || eighth === 4)) this.kick(time, 0.9 * vol);
    if (this.mode === 'work' && (eighth === 2 || eighth === 6)) this.snare(time, 0.35 * vol);
    if (this.mode === 'rest' && eighth === 0) this.tone(time, 220, 0.18 * vol, 0.6);
    this.hat(time, (eighth % 2 === 0 ? 0.16 : 0.09) * vol);
  }

  private kick(time: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
    osc.connect(g).connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.32);
  }

  private snare(time: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    src.connect(bp).connect(g).connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.16);
  }

  private hat(time: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    src.connect(hp).connect(g).connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.06);
  }

  private tone(time: number, freq: number, vol: number, length: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(vol, time + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(g).connect(this.musicGain);
    osc.start(time);
    osc.stop(time + length + 0.02);
  }
}
