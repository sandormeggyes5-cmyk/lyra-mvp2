import { describe, it, expect } from 'vitest';
import { avatarTiming, clipTimeFor, repSeconds, FALLBACK_REP_SECONDS } from '../avatarTiming.ts';

describe('avatarTiming', () => {
  it('liefert für jede vermessene Übung plausible Werte', () => {
    const t = avatarTiming('squat')!;
    expect(t.duration).toBeGreaterThan(0);
    expect(t.reps).toBeGreaterThanOrEqual(1);
    expect(t.holdStart).toBeLessThanOrEqual(t.holdEnd);
  });

  it('übernimmt geprüfte Korrekturen vor der automatischen Messung', () => {
    const t = avatarTiming('bird-dog', { 'bird-dog': { reps: 2, holdStart: 0.2, holdEnd: 0.4, checked: true } })!;
    expect(t).toMatchObject({ reps: 2, holdStart: 0.2, holdEnd: 0.4, checked: true });
    expect(repSeconds(t)).toBeCloseTo(t.duration / 2);
  });

  it('erkennt statische Haltungen und hält dort sofort', () => {
    const t = avatarTiming('wall-sit')!;
    expect(t.isStatic).toBe(true);
    expect([t.holdStart, t.holdEnd]).toEqual([0, 1]);
  });

  it('nutzt 3 s pro Wiederholung, wenn es keinen Avatar gibt', () => {
    expect(avatarTiming('gibt-es-nicht')).toBeNull();
    expect(repSeconds(null)).toBe(FALLBACK_REP_SECONDS);
  });

  it('verteilt aufeinanderfolgende Wiederholungen auf die Wiederholungen im Clip', () => {
    const t = { duration: 9, reps: 3, holdStart: 0.5, holdEnd: 0.5, isStatic: false, checked: false };
    expect(clipTimeFor(t, 1, 0)).toBe(0);
    expect(clipTimeFor(t, 2, 0.5)).toBeCloseTo(4.5);
    expect(clipTimeFor(t, 4, 0)).toBe(0); // vierte Wdh. beginnt wieder beim ersten Abschnitt
  });
});
