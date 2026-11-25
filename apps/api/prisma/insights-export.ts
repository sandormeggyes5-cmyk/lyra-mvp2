import { PrismaClient } from '@prisma/client';
import { exerciseCounts, frequentBundles, templateDeviations, type ProgramInput } from '../src/lib/insights.js';
import type { ProgramSnapshotContent } from '../src/lib/programSnapshot.js';

// Praxisübergreifende Nutzungsauswertung für PhysioPilot (TASK_VORLAGEN.md,
// Teil C2) — bewusst ein Skript, kein API-Endpunkt: es gibt noch keine
// Plattform-Rolle, und die Rechtsgrundlage (AVV/Anonymisierung, Teil C3) ist
// vor echtem Einsatz zu klären.
//
//   npm run insights:export                    # JSON auf stdout
//   npm run insights:export -- --min-practices=2   # nur für lokale Tests
//
// Anonymisierung durch Aggregation: Jede Kennzahl erscheint nur, wenn sie auf
// mindestens MIN_PRACTICES verschiedenen Praxen beruht. Ausgegeben werden nur
// System-Übungen/-Vorlagen (Namen aus der Bibliothek) und normalisierte Namen
// eigener Übungen — nie Praxis-, Patienten- oder Programm-Bezüge.

const DEFAULT_MIN_PRACTICES = 5;

function parseMinPractices(): number {
  const arg = process.argv.find(a => a.startsWith('--min-practices='));
  const value = arg ? Number(arg.split('=')[1]) : DEFAULT_MIN_PRACTICES;
  if (!Number.isInteger(value) || value < 1) throw new Error('--min-practices muss eine positive Ganzzahl sein');
  if (value < DEFAULT_MIN_PRACTICES) {
    console.error(`WARNUNG: --min-practices=${value} unterschreitet die Anonymisierungsschwelle (${DEFAULT_MIN_PRACTICES}). Nur für lokale Tests verwenden, Ergebnis nicht weitergeben.`);
  }
  return value;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

const prisma = new PrismaClient();

async function main() {
  const minPractices = parseMinPractices();

  const [programs, systemExercises, customExercises, systemTemplates] = await Promise.all([
    prisma.exerciseProgram.findMany({
      select: {
        id: true,
        sourceTemplateId: true,
        patient: { select: { practiceId: true } },
        items: { select: { exerciseId: true, sets: true, reps: true, holdSeconds: true, frequencyPerWeek: true } },
      },
    }),
    prisma.exercise.findMany({ where: { isSystem: true }, select: { id: true, nameDe: true } }),
    prisma.exercise.findMany({ where: { isSystem: false }, select: { nameDe: true, practiceId: true } }),
    prisma.programTemplate.findMany({
      where: { isSystem: true },
      select: {
        id: true, titleDe: true, phaseLabelDe: true,
        items: { select: { exerciseId: true, sets: true, reps: true, holdSeconds: true, frequencyPerWeek: true } },
      },
    }),
  ]);

  const systemName = new Map(systemExercises.map(e => [e.id, e.nameDe]));
  const practiceOf = new Map(programs.map(p => [p.id, p.patient.practiceId]));
  const practicesFor = (programIds: string[]) => new Set(programIds.map(id => practiceOf.get(id))).size;

  // Nur System-Übungen gehen in die Auswertung ein.
  const systemOnly: ProgramInput[] = programs.map(p => ({
    programId: p.id,
    items: p.items.filter(i => systemName.has(i.exerciseId)),
  }));

  // 1. Übungen: in wie vielen Praxen/Programmen verordnet?
  const exercises = exerciseCounts(systemOnly)
    .map(c => {
      const programIds = systemOnly.filter(p => p.items.some(i => i.exerciseId === c.exerciseId)).map(p => p.programId);
      return { nameDe: systemName.get(c.exerciseId)!, programs: c.programCount, practices: practicesFor(programIds) };
    })
    .filter(e => e.practices >= minPractices);

  // 2. Häufige Kombinationen (Kandidaten für neue System-Vorlagen).
  const bundles = frequentBundles(systemOnly, { minPrograms: minPractices, limit: 20 })
    .map(b => {
      const programIds = systemOnly
        .filter(p => b.exerciseIds.every(id => p.items.some(i => i.exerciseId === id)))
        .map(p => p.programId);
      return {
        exercises: b.exerciseIds.map(id => ({ nameDe: systemName.get(id)!, typicalDose: b.doses[id] })),
        programs: b.programCount,
        practices: practicesFor(programIds),
      };
    })
    .filter(b => b.practices >= minPractices);

  // 3. System-Vorlagen: Übernahmen und was dabei geändert wurde.
  const snapshots = await prisma.programSnapshot.findMany({
    where: { program: { sourceTemplateId: { in: systemTemplates.map(t => t.id) } } },
    orderBy: { createdAt: 'asc' },
    select: { programId: true, snapshot: true },
  });
  const firstState = new Map<string, ProgramInput>();
  for (const s of snapshots) {
    if (!firstState.has(s.programId)) {
      firstState.set(s.programId, { programId: s.programId, items: (s.snapshot as unknown as ProgramSnapshotContent).items ?? [] });
    }
  }
  const templates = systemTemplates
    .map(t => {
      const programIds = programs.filter(p => p.sourceTemplateId === t.id).map(p => p.id);
      const states = programIds.map(id => firstState.get(id)).filter((s): s is ProgramInput => s != null);
      const practices = practicesFor(programIds);
      const deviation = templateDeviations(t.items, states);
      // Je Übung zusätzlich die Praxis-Schwelle prüfen; ergänzte eigene Übungen weglassen.
      const describe = (list: { exerciseId: string; programCount: number }[], kind: 'removed' | 'added' | 'doseChanged') =>
        list
          .filter(e => systemName.has(e.exerciseId))
          .map(e => {
            const ids = states
              .filter(s => {
                const inProgram = s.items.some(i => i.exerciseId === e.exerciseId);
                return kind === 'removed' ? !inProgram : inProgram;
              })
              .map(s => s.programId);
            return { nameDe: systemName.get(e.exerciseId)!, programs: e.programCount, practices: practicesFor(ids) };
          })
          .filter(e => e.practices >= minPractices);
      return {
        titleDe: t.titleDe,
        phaseLabelDe: t.phaseLabelDe,
        uses: deviation.uses,
        practices,
        removed: describe(deviation.removed, 'removed'),
        added: describe(deviation.added, 'added'),
        doseChanged: describe(deviation.doseChanged, 'doseChanged'),
      };
    })
    .filter(t => t.practices >= minPractices);

  // 4. Eigene Übungen: welche Namen legen viele Praxen unabhängig an?
  //    (Kandidaten für die Bibliothek und die Avatar-Animation.)
  const practicesByName = new Map<string, Set<string>>();
  for (const e of customExercises) {
    const name = normalizeName(e.nameDe);
    practicesByName.set(name, (practicesByName.get(name) ?? new Set()).add(e.practiceId!));
  }
  const customExerciseNames = [...practicesByName.entries()]
    .map(([name, practices]) => ({ name, practices: practices.size }))
    .filter(e => e.practices >= minPractices)
    .sort((a, b) => b.practices - a.practices);

  const output = {
    generatedAt: new Date().toISOString(),
    minPractices,
    totals: { practices: new Set(practiceOf.values()).size, programs: programs.length },
    exercises,
    bundles,
    templates,
    customExerciseNames,
  };
  console.log(JSON.stringify(output, null, 2));
}

main()
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
