import { describe, it, expect } from 'vitest';
import { berlinDayKey, doneTodayByProgram, streakDays, type LogLike } from '../lib/portalProgress.js';

const log = (iso: string, exerciseId = 'e1', programId = 'p1'): LogLike => ({ programId, exerciseId, completedAt: new Date(iso) });
const NOW = new Date('2026-11-26T10:00:00Z'); // Donnerstag, 11:00 in Berlin

describe('berlinDayKey', () => {
  it('rechnet in Berliner Ortszeit', () => {
    // 23:30 UTC = 00:30 Berlin am nächsten Tag
    expect(berlinDayKey(new Date('2026-11-25T23:30:00Z'))).toBe('2026-11-26');
    expect(berlinDayKey(new Date('2026-11-25T22:30:00Z'))).toBe('2026-11-25');
  });
});

describe('streakDays', () => {
  it('ist 0 ohne Einträge', () => {
    expect(streakDays([], NOW)).toBe(0);
  });

  it('zählt aufeinanderfolgende Tage inklusive heute', () => {
    const logs = [log('2026-11-26T08:00:00Z'), log('2026-11-25T08:00:00Z'), log('2026-11-24T08:00:00Z'), log('2026-11-24T09:00:00Z')];
    expect(streakDays(logs, NOW)).toBe(3);
  });

  it('läuft weiter, wenn heute noch nichts erledigt ist', () => {
    const logs = [log('2026-11-25T08:00:00Z'), log('2026-11-24T08:00:00Z')];
    expect(streakDays(logs, NOW)).toBe(2);
  });

  it('reißt bei einem fehlenden Tag ab', () => {
    const logs = [log('2026-11-26T08:00:00Z'), log('2026-11-24T08:00:00Z')];
    expect(streakDays(logs, NOW)).toBe(1);
    expect(streakDays([log('2026-11-23T08:00:00Z')], NOW)).toBe(0);
  });
});

describe('doneTodayByProgram', () => {
  it('sammelt nur heutige Übungen pro Programm', () => {
    const logs = [
      log('2026-11-26T08:00:00Z', 'e1', 'p1'),
      log('2026-11-26T09:00:00Z', 'e1', 'p1'),
      log('2026-11-26T09:00:00Z', 'e2', 'p1'),
      log('2026-11-25T09:00:00Z', 'e3', 'p1'),
      log('2026-11-26T09:00:00Z', 'e9', 'p2'),
    ];
    const done = doneTodayByProgram(logs, NOW);
    expect([...done.get('p1')!].sort()).toEqual(['e1', 'e2']);
    expect([...done.get('p2')!]).toEqual(['e9']);
  });
});
