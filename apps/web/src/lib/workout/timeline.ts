// Ablaufplan für den Workout-Modus – reine Logik ohne UI, damit testbar.
// Aus dem Plan der Therapeut:in (Sätze, Wiederholungen, Halten, Pause, pro Seite)
// wird eine Folge von Schritten mit Dauer und Sprachansagen.

export type Side = 'links' | 'rechts' | null;

export interface WorkoutExercise {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  holdSeconds: number | null;
  restSeconds: number;
  perSide: boolean;
  /** Dauer einer Wiederholung bei normalem Tempo (ohne Halten), Sekunden */
  repSeconds: number;
  /** Stelle im Bewegungsablauf (0–1), an der gehalten wird … */
  holdStart: number;
  /** … und an der es danach weitergeht (überspringt eingebaute Haltephasen) */
  holdEnd: number;
}

export interface Cue {
  /** Sekunden nach Schrittbeginn */
  at: number;
  text: string;
}

interface StepBase {
  exIndex: number;
  /** Dauer in Sekunden; null = wartet auf Eingabe */
  duration: number | null;
  cues: Cue[];
}

export type Step =
  | (StepBase & { kind: 'intro' })
  | (StepBase & { kind: 'rep'; set: number; rep: number; side: Side; moveSeconds: number; holdSeconds: number })
  | (StepBase & { kind: 'rest'; nextSet: number })
  | (StepBase & { kind: 'switchSide'; set: number })
  | (StepBase & { kind: 'pain' })
  | (StepBase & { kind: 'done' });

export const INTRO_SECONDS = 6;
export const SWITCH_SIDE_SECONDS = 5;
export const TEMPO = { normal: 1, langsam: 0.7 } as const;
export type Tempo = keyof typeof TEMPO;

const SET_WORDS = ['', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'];

function countdownCues(duration: number): Cue[] {
  return duration >= 4
    ? [{ at: duration - 3, text: 'Drei' }, { at: duration - 2, text: 'Zwei' }, { at: duration - 1, text: 'Eins' }]
    : [];
}

/** Zeitpunkt (s) innerhalb einer Wiederholung, an dem das Halten beginnt */
export function holdBeginsAt(moveSeconds: number, holdStart: number, holdEnd: number): number {
  const inMove = holdStart;
  const outMove = 1 - holdEnd;
  // Statische Haltung (holdStart 0, holdEnd 1): halbe Zeit einnehmen, halbe lösen
  if (inMove + outMove < 0.001) return moveSeconds / 2;
  return moveSeconds * (inMove / (inMove + outMove));
}

function repCues(ex: WorkoutExercise, set: number, rep: number, sideIndex: number, moveSeconds: number, hold: number): Cue[] {
  const cues: Cue[] = [];
  if (rep === 1) {
    const parts: string[] = [];
    if (sideIndex === 0 && ex.sets > 1) parts.push(`Satz ${SET_WORDS[set] ?? set}`);
    if (sideIndex === 0 && ex.perSide) parts.push('links');
    parts.push('Los');
    cues.push({ at: 0, text: parts.join(', ') });
  } else if (ex.reps >= 4) {
    const remaining = ex.reps - rep + 1;
    if (remaining === 3) cues.push({ at: 0, text: 'Noch drei' });
    if (remaining === 2) cues.push({ at: 0, text: 'Noch zwei' });
    if (remaining === 1) cues.push({ at: 0, text: 'Letzte' });
  }
  if (hold > 0) {
    const holdAt = holdBeginsAt(moveSeconds, ex.holdStart, ex.holdEnd);
    cues.push({ at: holdAt, text: 'Halten' });
    if (hold >= 10) cues.push({ at: holdAt + hold - 5, text: 'Noch fünf Sekunden' });
    cues.push({ at: holdAt + hold, text: 'Und lösen' });
  }
  return cues;
}

/** Baut den kompletten Ablauf aus dem Plan der Therapeut:in. */
export function buildTimeline(exercises: WorkoutExercise[], tempo: Tempo = 'normal'): Step[] {
  const steps: Step[] = [];
  const factor = TEMPO[tempo];

  exercises.forEach((ex, exIndex) => {
    const introText = exIndex === 0 ? `Los geht's! Erste Übung: ${ex.name}` : `Nächste Übung: ${ex.name}`;
    steps.push({ kind: 'intro', exIndex, duration: INTRO_SECONDS, cues: [{ at: 0, text: introText }, ...countdownCues(INTRO_SECONDS)] });

    const sides: Side[] = ex.perSide ? ['links', 'rechts'] : [null];
    const moveSeconds = ex.repSeconds / factor;
    const hold = ex.holdSeconds ?? 0;

    for (let set = 1; set <= ex.sets; set++) {
      sides.forEach((side, sideIndex) => {
        if (sideIndex > 0) {
          steps.push({
            kind: 'switchSide', exIndex, set, duration: SWITCH_SIDE_SECONDS,
            cues: [{ at: 0, text: 'Seitenwechsel. Jetzt rechts' }, ...countdownCues(SWITCH_SIDE_SECONDS)],
          });
        }
        for (let rep = 1; rep <= ex.reps; rep++) {
          steps.push({
            kind: 'rep', exIndex, set, rep, side, moveSeconds, holdSeconds: hold,
            duration: moveSeconds + hold,
            cues: repCues(ex, set, rep, sideIndex, moveSeconds, hold),
          });
        }
      });
      if (set < ex.sets && ex.restSeconds > 0) {
        const r = ex.restSeconds;
        steps.push({
          kind: 'rest', exIndex, nextSet: set + 1, duration: r,
          cues: [{ at: 0, text: r >= 10 ? `Pause. ${r} Sekunden` : 'Kurze Pause' }, ...countdownCues(r)],
        });
      }
    }
    steps.push({ kind: 'pain', exIndex, duration: null, cues: [{ at: 0, text: 'Geschafft. Wie fühlt es sich an?' }] });
  });

  steps.push({ kind: 'done', exIndex: Math.max(0, exercises.length - 1), duration: null, cues: [{ at: 0, text: 'Training geschafft! Super gemacht.' }] });
  return steps;
}

/**
 * Wo im Bewegungsablauf einer Wiederholung der Avatar steht (0–1), wenn
 * `elapsed` Sekunden vergangen sind. Beim Halten bleibt er bei holdStart stehen
 * und springt danach zu holdEnd – eine im Clip eingebaute Haltephase wird so
 * durch die von der Therapeut:in festgelegte Haltezeit ersetzt.
 */
export function repProgress(
  elapsed: number,
  moveSeconds: number,
  holdSeconds: number,
  holdStart: number,
  holdEnd: number,
): { fraction: number; holding: boolean; holdRemaining: number } {
  if (holdSeconds <= 0) {
    return { fraction: clamp01(elapsed / moveSeconds), holding: false, holdRemaining: 0 };
  }
  const tIn = holdBeginsAt(moveSeconds, holdStart, holdEnd);
  const tOut = moveSeconds - tIn;
  if (elapsed < tIn) return { fraction: (elapsed / Math.max(0.001, tIn)) * holdStart, holding: false, holdRemaining: holdSeconds };
  if (elapsed < tIn + holdSeconds) {
    return { fraction: holdStart, holding: true, holdRemaining: Math.ceil(tIn + holdSeconds - elapsed) };
  }
  const t = elapsed - tIn - holdSeconds;
  return { fraction: Math.min(1, holdEnd + (t / Math.max(0.001, tOut)) * (1 - holdEnd)), holding: false, holdRemaining: 0 };
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** Gesamtdauer ohne Warteschritte (Schmerz-Check), für die Anzeige „ca. X Min.“ */
export function estimatedSeconds(steps: Step[]): number {
  return steps.reduce((sum, s) => sum + (s.duration ?? 0), 0);
}
