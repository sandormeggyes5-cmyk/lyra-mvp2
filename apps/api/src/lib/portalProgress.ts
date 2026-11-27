// Fortschritt fürs Patientenportal: was heute erledigt ist und wie viele Tage
// am Stück trainiert wurde. Tage zählen nach Berliner Ortszeit, damit ein
// Training um 23:30 nicht schon als „morgen“ gilt.

const TIME_ZONE = 'Europe/Berlin';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Kalendertag in Berliner Zeit als `YYYY-MM-DD`. */
export function berlinDayKey(date: Date): string {
  return dayFormatter.format(date);
}

function previousDayKey(key: string): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface LogLike {
  programId: string;
  exerciseId: string;
  completedAt: Date;
}

/**
 * Tage in Folge mit mindestens einer erledigten Übung. Ist heute noch nichts
 * erledigt, zählt die Serie bis gestern weiter — sie reißt erst, wenn ein
 * ganzer Tag fehlt.
 */
export function streakDays(logs: LogLike[], now: Date = new Date()): number {
  const days = new Set(logs.map(l => berlinDayKey(l.completedAt)));
  let key = berlinDayKey(now);
  if (!days.has(key)) key = previousDayKey(key);
  let streak = 0;
  while (days.has(key)) {
    streak++;
    key = previousDayKey(key);
  }
  return streak;
}

/** Übungs-IDs pro Programm, die heute (Berliner Zeit) erledigt wurden. */
export function doneTodayByProgram(logs: LogLike[], now: Date = new Date()): Map<string, Set<string>> {
  const today = berlinDayKey(now);
  const result = new Map<string, Set<string>>();
  for (const l of logs) {
    if (berlinDayKey(l.completedAt) !== today) continue;
    if (!result.has(l.programId)) result.set(l.programId, new Set());
    result.get(l.programId)!.add(l.exerciseId);
  }
  return result;
}
