import { Router, type NextFunction, type Request, type Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, type AuthRequest } from '../middleware/requireAuth.js';
import { programTemplatesEnabled } from '../lib/featureFlags.js';
import type { ProgramSnapshotContent } from '../lib/programSnapshot.js';
import { exerciseCounts, frequentBundles, templateDeviations, type ProgramInput } from '../lib/insights.js';

// ── Nutzungsauswertung der eigenen Praxis (TASK_VORLAGEN.md, Teil C1) ───────
//
// Leitplanken:
// - Nur Programme der eigenen Praxis (über patient.practiceId).
// - Antwort enthält ausschließlich Zählungen und Übungen — keine Patienten-IDs,
//   -Namen, Programm-IDs oder Programmnamen (Guard-Test in insights.test.ts).
// - Keine Empfehlung für eine bestimmte Patientin/einen bestimmten Patienten:
//   die Route nimmt keine Patienten-ID entgegen und filtert nicht nach
//   Patientenmerkmalen.

const router = Router();
router.use(requireAuth);
router.use((_req: Request, res: Response, next: NextFunction) => {
  if (!programTemplatesEnabled()) {
    res.status(404).json({ error: 'Nicht gefunden' });
    return;
  }
  next();
});

// Ab so vielen Programmen gilt eine Kombination als "häufig".
export const MIN_PROGRAMS_FOR_BUNDLE = 2;
const TOP_EXERCISES = 10;
const BUNDLES = 6;

const exerciseSelect = {
  id: true, nameDe: true, bodyRegion: true, isSystem: true, isValidated: true,
  defaultSets: true, defaultReps: true, defaultHoldSeconds: true, difficulty: true,
  descriptionDe: true, exerciseType: true, position: true, equipment: true, muscleGroups: true,
} as const;

router.get('/practice', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;

  const programs = await prisma.exerciseProgram.findMany({
    where: { patient: { practiceId } },
    select: {
      id: true,
      sourceTemplateId: true,
      items: { select: { exerciseId: true, sets: true, reps: true, holdSeconds: true, frequencyPerWeek: true } },
    },
  });
  const inputs: ProgramInput[] = programs.map(p => ({ programId: p.id, items: p.items }));

  const topExercises = exerciseCounts(inputs).slice(0, TOP_EXERCISES);
  const bundles = frequentBundles(inputs, { minPrograms: MIN_PROGRAMS_FOR_BUNDLE, limit: BUNDLES });

  // Herkunft: wie oft wurde welche Vorlage übernommen, was wurde dabei geändert?
  const byTemplate = new Map<string, string[]>();
  for (const p of programs) {
    if (p.sourceTemplateId) byTemplate.set(p.sourceTemplateId, [...(byTemplate.get(p.sourceTemplateId) ?? []), p.id]);
  }
  const templates = byTemplate.size
    ? await prisma.programTemplate.findMany({
        where: { id: { in: [...byTemplate.keys()] }, OR: [{ isSystem: true }, { practiceId }] },
        select: {
          id: true, titleDe: true, phaseLabelDe: true, isSystem: true, archivedAt: true,
          items: { select: { exerciseId: true, sets: true, reps: true, holdSeconds: true, frequencyPerWeek: true } },
        },
      })
    : [];
  const snapshots = byTemplate.size
    ? await prisma.programSnapshot.findMany({
        where: { programId: { in: [...byTemplate.values()].flat() } },
        orderBy: { createdAt: 'asc' },
        select: { programId: true, snapshot: true },
      })
    : [];
  const firstState = new Map<string, ProgramInput>();
  for (const s of snapshots) {
    if (firstState.has(s.programId)) continue;
    const content = s.snapshot as unknown as ProgramSnapshotContent;
    firstState.set(s.programId, { programId: s.programId, items: content.items ?? [] });
  }
  const templateUsage = templates
    .map(t => ({
      template: { id: t.id, titleDe: t.titleDe, phaseLabelDe: t.phaseLabelDe, isSystem: t.isSystem, archived: t.archivedAt != null },
      ...templateDeviations(
        t.items,
        (byTemplate.get(t.id) ?? []).map(id => firstState.get(id)).filter((s): s is ProgramInput => s != null),
      ),
    }))
    .sort((a, b) => b.uses - a.uses);

  // Übungen für alle genannten IDs nachladen (nur sichtbare: System + eigene).
  const ids = new Set<string>([
    ...topExercises.map(e => e.exerciseId),
    ...bundles.flatMap(b => b.exerciseIds),
    ...templateUsage.flatMap(u => [...u.removed, ...u.added, ...u.doseChanged].map(e => e.exerciseId)),
  ]);
  const exercises = ids.size
    ? await prisma.exercise.findMany({
        where: { id: { in: [...ids] }, OR: [{ isSystem: true }, { practiceId }] },
        select: exerciseSelect,
      })
    : [];

  res.json({
    programCount: programs.length,
    minProgramsForBundle: MIN_PROGRAMS_FOR_BUNDLE,
    exercises,
    topExercises,
    bundles,
    templateUsage,
  });
});

export { router as insightsRouter };
