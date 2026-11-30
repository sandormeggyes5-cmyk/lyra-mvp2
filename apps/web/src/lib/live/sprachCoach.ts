// Sprachausgabe der Live-Korrektur (Web Speech API, läuft komplett auf dem
// Gerät). Die Bewertung ändert sich bis zu 30× pro Sekunde, deshalb:
//   - Wichtigeres unterbricht Unwichtigeres, nie umgekehrt.
//   - Gleicher Text frühestens nach WIEDERHOLUNGS_SPERRE_MS erneut.
// Übernommen aus dem Kai-Prototyp (lyra-app/src/sprachCoach.js).

export const PRIORITAET = { info: 0, korrektur: 1, satz: 2, sicherheit: 3 } as const;
export type Prioritaet = (typeof PRIORITAET)[keyof typeof PRIORITAET];
export const WIEDERHOLUNGS_SPERRE_MS = 6000;

const BEVORZUGTE_STIMMEN = [/^anna\b/i, /premium|enhanced|neural|natural/i, /google/i];

export function waehleStimme(stimmen: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const deutsch = stimmen.filter((s) => s.lang?.toLowerCase().replace('_', '-').startsWith('de'));
  if (deutsch.length === 0) return null;
  for (const muster of BEVORZUGTE_STIMMEN) {
    const treffer = deutsch.find((s) => muster.test(s.name));
    if (treffer) return treffer;
  }
  return deutsch[0];
}

export interface SprachCoach {
  verfuegbar: boolean;
  sage(text: string, prioritaet?: Prioritaet): boolean;
  entsperren(): void;
  setAktiv(wert: boolean): void;
  stopp(): void;
  zuruecksetzen(): void;
  aufraeumen(): void;
}

export function createSprachCoach({
  synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined,
  Utterance = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : undefined,
  jetzt = () => Date.now(),
}: {
  synth?: SpeechSynthesis;
  Utterance?: typeof SpeechSynthesisUtterance;
  jetzt?: () => number;
} = {}): SprachCoach {
  const verfuegbar = Boolean(synth && Utterance);
  let aktiv = true;
  let stimme: SpeechSynthesisVoice | null = null;
  let laufendePrioritaet = -1;
  const zuletztGesagt = new Map<string, number>();

  const ladeStimme = () => { if (synth) stimme = waehleStimme(synth.getVoices()); };
  if (verfuegbar) {
    ladeStimme();
    synth!.addEventListener?.('voiceschanged', ladeStimme);
  }

  const coach: SprachCoach = {
    verfuegbar,
    sage(text, prioritaet = PRIORITAET.info) {
      if (!verfuegbar || !aktiv || !text) return false;
      const t = jetzt();
      const letzte = zuletztGesagt.get(text);
      if (letzte !== undefined && t - letzte < WIEDERHOLUNGS_SPERRE_MS) return false;
      if (synth!.speaking) {
        if (prioritaet < laufendePrioritaet) return false;
        synth!.cancel();
      }
      if (!stimme) ladeStimme();
      const u = new Utterance!(text);
      u.lang = 'de-DE';
      if (stimme) u.voice = stimme;
      u.rate = 1.05;
      u.onend = u.onerror = () => { if (laufendePrioritaet === prioritaet) laufendePrioritaet = -1; };
      laufendePrioritaet = prioritaet;
      zuletztGesagt.set(text, t);
      synth!.speak(u);
      return true;
    },
    // iOS Safari spricht nur, wenn die erste Ausgabe synchron aus einem Klick kommt.
    entsperren() {
      if (!verfuegbar || !aktiv) return;
      const u = new Utterance!(' ');
      u.volume = 0;
      synth!.speak(u);
    },
    setAktiv(wert) {
      aktiv = wert;
      if (!wert) coach.stopp();
    },
    stopp() {
      if (!verfuegbar) return;
      synth!.cancel();
      laufendePrioritaet = -1;
    },
    zuruecksetzen() { zuletztGesagt.clear(); },
    aufraeumen() {
      coach.stopp();
      synth?.removeEventListener?.('voiceschanged', ladeStimme);
    },
  };
  return coach;
}
