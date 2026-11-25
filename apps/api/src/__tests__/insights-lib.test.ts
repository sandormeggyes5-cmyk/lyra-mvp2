import { describe, it, expect } from 'vitest';
import { exerciseCounts, frequentBundles, median, templateDeviations, typicalDose, type ProgramInput } from '../lib/insights.js';

function program(id: string, exerciseIds: string[], dose: Partial<{ sets: number; reps: number; holdSeconds: number | null; frequencyPerWeek: number }> = {}): ProgramInput {
  return {
    programId: id,
    items: exerciseIds.map(exerciseId => ({ exerciseId, sets: 3, reps: 10, holdSeconds: null, frequencyPerWeek: 3, ...dose })),
  };
}

describe('median / typicalDose', () => {
  it('rechnet den Median (gerade Anzahl: gerundeter Mittelwert)', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([2, 3])).toBe(3);
  });

  it('Haltezeit nur, wenn die Mehrheit eine hat', () => {
    expect(typicalDose([
      { sets: 3, reps: 10, holdSeconds: 30, frequencyPerWeek: 3 },
      { sets: 2, reps: 12, holdSeconds: null, frequencyPerWeek: 4 },
      { sets: 4, reps: 8, holdSeconds: null, frequencyPerWeek: 3 },
    ])).toEqual({ sets: 3, reps: 10, holdSeconds: null, frequencyPerWeek: 3 });
  });
});

describe('exerciseCounts', () => {
  it('zählt Programme je Übung, absteigend', () => {
    const counts = exerciseCounts([program('p1', ['a', 'b']), program('p2', ['a']), program('p3', ['a', 'c'])]);
    expect(counts[0]).toEqual({ exerciseId: 'a', programCount: 3 });
    expect(counts).toHaveLength(3);
  });
});

describe('frequentBundles', () => {
  const programs = [
    program('p1', ['squat', 'bridge', 'calf', 'stretch']),
    program('p2', ['squat', 'bridge', 'calf']),
    program('p3', ['squat', 'bridge', 'calf', 'balance']),
    program('p4', ['neck', 'shoulder']),
    program('p5', ['neck', 'shoulder', 'stretch']),
    program('p6', ['bridge']),
  ];

  it('findet die maximale Kombination, die in genügend Programmen vorkommt', () => {
    const bundles = frequentBundles(programs, { minPrograms: 2 });

    expect(bundles[0]).toMatchObject({ exerciseIds: ['bridge', 'calf', 'squat'], programCount: 3 });
    expect(bundles.map(b => b.exerciseIds)).toContainEqual(['neck', 'shoulder']);
    // Teilmengen (z. B. bridge+squat) erscheinen nicht zusätzlich.
    expect(bundles.map(b => b.exerciseIds)).not.toContainEqual(['bridge', 'squat']);
  });

  it('respektiert minPrograms', () => {
    expect(frequentBundles(programs, { minPrograms: 4 })).toEqual([]);
  });

  it('liefert die typische Dosierung je Übung', () => {
    const withDoses = [program('p1', ['a', 'b'], { reps: 10 }), program('p2', ['a', 'b'], { reps: 14 }), program('p3', ['a', 'b'], { reps: 12 })];
    const [bundle] = frequentBundles(withDoses);
    expect(bundle.doses.a.reps).toBe(12);
  });

  it('bleibt bei großen Programmen begrenzt', () => {
    const big = Array.from({ length: 6 }, (_, i) => program(`p${i}`, Array.from({ length: 30 }, (_, k) => `ex${k}`)));
    const bundles = frequentBundles(big, { maxSize: 4, limit: 3 });
    expect(bundles.length).toBeLessThanOrEqual(3);
    expect(bundles.every(b => b.exerciseIds.length <= 4)).toBe(true);
  });
});

describe('templateDeviations', () => {
  const template = [
    { exerciseId: 'squat', sets: 3, reps: 12, holdSeconds: null, frequencyPerWeek: 4 },
    { exerciseId: 'tke', sets: 3, reps: 15, holdSeconds: null, frequencyPerWeek: 4 },
  ];

  it('zählt entfernte, ergänzte und umdosierte Übungen je Übernahme', () => {
    const result = templateDeviations(template, [
      { programId: 'p1', items: [{ exerciseId: 'squat', sets: 3, reps: 12, holdSeconds: null, frequencyPerWeek: 4 }, { exerciseId: 'quad', sets: 3, reps: 10, holdSeconds: 5, frequencyPerWeek: 7 }] },
      { programId: 'p2', items: [{ exerciseId: 'squat', sets: 2, reps: 12, holdSeconds: null, frequencyPerWeek: 4 }, { exerciseId: 'tke', sets: 3, reps: 15, holdSeconds: null, frequencyPerWeek: 4 }] },
    ]);

    expect(result.uses).toBe(2);
    expect(result.removed).toEqual([{ exerciseId: 'tke', programCount: 1 }]);
    expect(result.added).toEqual([{ exerciseId: 'quad', programCount: 1 }]);
    expect(result.doseChanged).toEqual([{ exerciseId: 'squat', programCount: 1 }]);
  });
});
