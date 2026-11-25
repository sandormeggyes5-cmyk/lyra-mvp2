// Nutzungsauswertung (TASK_VORLAGEN.md, Teil C) — reine Funktionen ohne
// Datenbank, damit sie für die Praxis-Ansicht (routes/insights.ts) und den
// praxisübergreifenden Export (scripts/insights-export.ts) gleich rechnen.
//
// Leitplanke: Ergebnisse sind Zählungen über Programme. Sie enthalten nie
// Patienten-IDs oder -Namen und werden nie zu einer Empfehlung für eine
// bestimmte Patientin/einen bestimmten Patienten.

export interface DoseInput {
  exerciseId: string;
  sets: number;
  reps: number;
  holdSeconds: number | null;
  frequencyPerWeek: number;
}

export interface ProgramInput {
  programId: string;
  items: DoseInput[];
}

export interface Dose {
  sets: number;
  reps: number;
  holdSeconds: number | null;
  frequencyPerWeek: number;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

// Typische Dosierung: Median je Feld. Haltezeit nur, wenn die Mehrheit eine hat.
export function typicalDose(doses: Dose[]): Dose {
  const holds = doses.map(d => d.holdSeconds).filter((h): h is number => h != null);
  return {
    sets: median(doses.map(d => d.sets)),
    reps: median(doses.map(d => d.reps)),
    holdSeconds: holds.length * 2 > doses.length ? median(holds) : null,
    frequencyPerWeek: median(doses.map(d => d.frequencyPerWeek)),
  };
}

export interface ExerciseCount {
  exerciseId: string;
  programCount: number;
}

// Wie viele Programme enthalten die Übung?
export function exerciseCounts(programs: ProgramInput[]): ExerciseCount[] {
  const counts = new Map<string, number>();
  for (const p of programs) {
    for (const id of new Set(p.items.map(i => i.exerciseId))) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([exerciseId, programCount]) => ({ exerciseId, programCount }))
    .sort((a, b) => b.programCount - a.programCount || a.exerciseId.localeCompare(b.exerciseId));
}

export interface Bundle {
  exerciseIds: string[];
  // In wie vielen Programmen kommt die ganze Kombination vor?
  programCount: number;
  doses: Record<string, Dose>;
}

export interface BundleOptions {
  minPrograms?: number;
  minSize?: number;
  maxSize?: number;
  limit?: number;
  // Schutz gegen kombinatorische Explosion bei sehr großen Programmen.
  maxCandidatesPerLevel?: number;
}

function key(ids: string[]): string {
  return ids.join('|');
}

// "Häufig zusammen verordnet": Übungskombinationen, die in mindestens
// minPrograms Programmen gemeinsam vorkommen (Apriori, Ebene für Ebene).
// Zurück kommen nur maximale Kombinationen — keine, die vollständig in einer
// größeren, ebenso häufigen Kombination stecken.
export function frequentBundles(programs: ProgramInput[], options: BundleOptions = {}): Bundle[] {
  const { minPrograms = 2, minSize = 2, maxSize = 8, limit = 5, maxCandidatesPerLevel = 5000 } = options;
  const sets = programs.map(p => new Set(p.items.map(i => i.exerciseId)));
  const supportOf = (ids: string[]) => sets.filter(s => ids.every(id => s.has(id))).length;

  // Ebene 1
  let level: string[][] = exerciseCounts(programs)
    .filter(c => c.programCount >= minPrograms)
    .map(c => [c.exerciseId])
    .sort((a, b) => a[0].localeCompare(b[0]));
  const frequent = new Map<string, { ids: string[]; support: number }>();

  for (let size = 2; size <= maxSize && level.length > 1; size++) {
    const previous = new Set(level.map(key));
    const candidates: string[][] = [];
    for (let i = 0; i < level.length && candidates.length < maxCandidatesPerLevel; i++) {
      for (let j = i + 1; j < level.length && candidates.length < maxCandidatesPerLevel; j++) {
        const a = level[i];
        const b = level[j];
        if (key(a.slice(0, -1)) !== key(b.slice(0, -1))) break; // sortiert: kein gemeinsamer Präfix mehr
        const candidate = [...a, b[b.length - 1]];
        // Apriori-Bedingung: jede Teilmenge muss häufig sein.
        const allSubsetsFrequent = candidate.every((_, skip) =>
          previous.has(key(candidate.filter((__, k) => k !== skip))),
        );
        if (allSubsetsFrequent) candidates.push(candidate);
      }
    }
    level = [];
    for (const candidate of candidates) {
      const support = supportOf(candidate);
      if (support >= minPrograms) {
        level.push(candidate);
        frequent.set(key(candidate), { ids: candidate, support });
      }
    }
  }

  const all = [...frequent.values()].filter(f => f.ids.length >= minSize);
  const maximal = all.filter(f =>
    !all.some(g => g.ids.length > f.ids.length && g.support >= f.support && f.ids.every(id => g.ids.includes(id))),
  );
  maximal.sort((a, b) => b.support - a.support || b.ids.length - a.ids.length || key(a.ids).localeCompare(key(b.ids)));

  return maximal.slice(0, limit).map(f => {
    const supporting = programs.filter(p => f.ids.every(id => p.items.some(i => i.exerciseId === id)));
    const doses: Record<string, Dose> = {};
    for (const id of f.ids) {
      doses[id] = typicalDose(supporting.map(p => p.items.find(i => i.exerciseId === id)!));
    }
    return { exerciseIds: f.ids, programCount: f.support, doses };
  });
}

export interface TemplateDeviation {
  uses: number;
  // Je Übung: in wie vielen Übernahmen entfernt / ergänzt / umdosiert.
  removed: ExerciseCount[];
  added: ExerciseCount[];
  doseChanged: ExerciseCount[];
}

function sameDose(a: Dose, b: Dose): boolean {
  return a.sets === b.sets && a.reps === b.reps && (a.holdSeconds ?? null) === (b.holdSeconds ?? null)
    && a.frequencyPerWeek === b.frequencyPerWeek;
}

function toSortedCounts(map: Map<string, number>): ExerciseCount[] {
  return [...map.entries()]
    .map(([exerciseId, programCount]) => ({ exerciseId, programCount }))
    .sort((a, b) => b.programCount - a.programCount || a.exerciseId.localeCompare(b.exerciseId));
}

// Vergleicht die Vorlage mit dem Stand, in dem die Programme aus ihr
// angelegt wurden (erster Snapshot) — also was Therapeut:innen bei der
// Übernahme selbst angepasst haben.
export function templateDeviations(templateItems: DoseInput[], firstStates: ProgramInput[]): TemplateDeviation {
  const removed = new Map<string, number>();
  const added = new Map<string, number>();
  const doseChanged = new Map<string, number>();
  const inc = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  const templateById = new Map(templateItems.map(i => [i.exerciseId, i]));

  for (const state of firstStates) {
    const programById = new Map(state.items.map(i => [i.exerciseId, i]));
    for (const [id, t] of templateById) {
      const p = programById.get(id);
      if (!p) inc(removed, id);
      else if (!sameDose(t, p)) inc(doseChanged, id);
    }
    for (const id of programById.keys()) if (!templateById.has(id)) inc(added, id);
  }

  return {
    uses: firstStates.length,
    removed: toSortedCounts(removed),
    added: toSortedCounts(added),
    doseChanged: toSortedCounts(doseChanged),
  };
}
