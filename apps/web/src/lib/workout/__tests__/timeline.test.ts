import { describe, it, expect } from 'vitest';
import { buildTimeline, estimatedSeconds, repProgress, type WorkoutExercise, INTRO_SECONDS, SWITCH_SIDE_SECONDS } from '../timeline.ts';

function ex(overrides: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return {
    exerciseId: 'e1', name: 'Kniebeuge', sets: 2, reps: 5, holdSeconds: null, restSeconds: 30,
    perSide: false, repSeconds: 2, holdStart: 0.5, holdEnd: 0.5, ...overrides,
  };
}

const kinds = (steps: ReturnType<typeof buildTimeline>) => steps.map((s) => s.kind);
const allCues = (steps: ReturnType<typeof buildTimeline>) => steps.flatMap((s) => s.cues.map((c) => c.text));

describe('buildTimeline', () => {
  it('hält Sätze, Wiederholungen und Pausen genau wie eingetragen ein', () => {
    const steps = buildTimeline([ex({ sets: 3, reps: 5, restSeconds: 30 })]);
    expect(steps.filter((s) => s.kind === 'rep')).toHaveLength(15);
    const rests = steps.filter((s) => s.kind === 'rest');
    expect(rests).toHaveLength(2); // nur zwischen den Sätzen, nicht nach dem letzten
    expect(rests.every((r) => r.duration === 30)).toBe(true);
    expect(kinds(steps)[0]).toBe('intro');
    expect(kinds(steps).slice(-2)).toEqual(['pain', 'done']);
  });

  it('lässt die Pause weg, wenn 0 Sekunden eingetragen sind', () => {
    const steps = buildTimeline([ex({ sets: 3, restSeconds: 0 })]);
    expect(steps.some((s) => s.kind === 'rest')).toBe(false);
  });

  it('macht bei „pro Seite“ erst links, dann Seitenwechsel, dann rechts – in jedem Satz', () => {
    const steps = buildTimeline([ex({ sets: 2, reps: 3, perSide: true })]);
    const reps = steps.filter((s) => s.kind === 'rep');
    expect(reps).toHaveLength(12);
    expect(reps.slice(0, 3).every((s) => s.kind === 'rep' && s.side === 'links')).toBe(true);
    expect(reps.slice(3, 6).every((s) => s.kind === 'rep' && s.side === 'rechts')).toBe(true);
    expect(steps.filter((s) => s.kind === 'switchSide')).toHaveLength(2);
    expect(steps.find((s) => s.kind === 'switchSide')!.duration).toBe(SWITCH_SIDE_SECONDS);
  });

  it('verlängert jede Wiederholung um die Haltezeit', () => {
    const steps = buildTimeline([ex({ sets: 1, reps: 2, holdSeconds: 30, repSeconds: 4 })]);
    const rep = steps.find((s) => s.kind === 'rep')!;
    expect(rep.duration).toBe(34);
    expect(rep.cues.map((c) => c.text)).toEqual(['Los', 'Halten', 'Noch fünf Sekunden', 'Und lösen']);
  });

  it('wird im Tempo „langsam“ entsprechend langsamer, Halte- und Pausenzeiten bleiben gleich', () => {
    const normal = buildTimeline([ex({ holdSeconds: 10 })], 'normal');
    const slow = buildTimeline([ex({ holdSeconds: 10 })], 'langsam');
    const repN = normal.find((s) => s.kind === 'rep')!;
    const repS = slow.find((s) => s.kind === 'rep')!;
    expect(repS.duration! - 10).toBeCloseTo((repN.duration! - 10) / 0.7);
    expect(slow.find((s) => s.kind === 'rest')!.duration).toBe(30);
  });

  it('sagt „Noch drei / Noch zwei / Letzte“, Satznummer, Pause und Countdown an', () => {
    const texts = allCues(buildTimeline([ex({ sets: 2, reps: 6 })]));
    expect(texts).toContain("Los geht's! Erste Übung: Kniebeuge");
    expect(texts).toContain('Satz eins, Los');
    expect(texts).toContain('Satz zwei, Los');
    expect(texts.filter((t) => t === 'Noch drei')).toHaveLength(2);
    expect(texts.filter((t) => t === 'Letzte')).toHaveLength(2);
    expect(texts).toContain('Pause. 30 Sekunden');
    expect(texts).toContain('Training geschafft! Super gemacht.');
    const intro = buildTimeline([ex()])[0];
    expect(intro.cues.slice(1).map((c) => [c.at, c.text])).toEqual([[INTRO_SECONDS - 3, 'Drei'], [INTRO_SECONDS - 2, 'Zwei'], [INTRO_SECONDS - 1, 'Eins']]);
  });

  it('kündigt bei mehreren Übungen die nächste an und fragt nach jeder Übung den Schmerz ab', () => {
    const steps = buildTimeline([ex(), ex({ exerciseId: 'e2', name: 'Wandsitz' })]);
    expect(allCues(steps)).toContain('Nächste Übung: Wandsitz');
    expect(steps.filter((s) => s.kind === 'pain').map((s) => s.exIndex)).toEqual([0, 1]);
  });

  it('schätzt die Dauer ohne Warteschritte', () => {
    const steps = buildTimeline([ex({ sets: 2, reps: 5, repSeconds: 2, restSeconds: 30 })]);
    expect(estimatedSeconds(steps)).toBe(INTRO_SECONDS + 10 * 2 + 30);
  });
});

describe('repProgress', () => {
  it('läuft ohne Halten linear durch die Wiederholung', () => {
    expect(repProgress(1, 2, 0, 0.5, 0.5).fraction).toBeCloseTo(0.5);
    expect(repProgress(3, 2, 0, 0.5, 0.5).fraction).toBe(1);
  });

  it('bleibt beim Halten an holdStart stehen und zählt die Sekunden herunter', () => {
    const p = repProgress(1 + 12, 2, 30, 0.5, 0.5);
    expect(p).toEqual({ fraction: 0.5, holding: true, holdRemaining: 18 });
  });

  it('überspringt eine eingebaute Haltephase des Clips (holdStart → holdEnd)', () => {
    // Clip: 0–0.3 Hinweg, 0.3–0.8 eingebautes Halten, 0.8–1 Rückweg
    const move = 5, hold = 10;
    const after = repProgress(5 * (0.3 / 0.5) + hold + 0.001, move, hold, 0.3, 0.8);
    expect(after.holding).toBe(false);
    expect(after.fraction).toBeGreaterThanOrEqual(0.8);
    expect(repProgress(move + hold, move, hold, 0.3, 0.8).fraction).toBeCloseTo(1);
  });
});

describe('statische Haltungen (Wandsitz, Planke)', () => {
  it('hält nach halber Einnahmezeit statt erst nach der ganzen Clip-Länge', () => {
    const p = repProgress(1, 1.5, 30, 0, 1);
    expect(p.holding).toBe(true);
    expect(p.holdRemaining).toBe(30);
  });
});
