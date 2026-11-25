import { Router, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/requireAuth.js';
import {
  BODY_REGIONS,
  DIFFICULTY_MAX,
  DIFFICULTY_MIN,
  EQUIPMENT,
  EXERCISE_TYPES,
  POSITIONS,
} from '../lib/exerciseTaxonomy.js';
import { parseValidationBody, validationFromBody, type ValidationBody } from '../lib/validation.js';

const router = Router();
router.use(requireAuth);

const ADAPTATION_CATEGORIES = ['haltung', 'koerperbau', 'beweglichkeit', 'hilfsmittel', 'schonung'];

// Mandantentrennung für Übungen: sichtbar sind die geteilte Bibliothek
// (isSystem: true) und die eigenen praxiseigenen Übungen. Übungen anderer
// Praxen tauchen nirgends auf — auch nicht als 403, sondern als 404, damit
// nichts über ihre Existenz verraten wird.
function visibleToPractice(practiceId: string): Prisma.ExerciseWhereInput {
  return { OR: [{ isSystem: true }, { practiceId }] };
}

// GET /api/v1/exercises?bodyRegion=Knie&difficulty=2&includeUnvalidated=true
//
// Fachlich nicht freigegebene Übungen (isValidated: false) werden per Default
// ausgeblendet — sie können ohnehin nicht verordnet werden (siehe
// programs.ts). Mit includeUnvalidated=true werden sie mitgeliefert, damit
// der Therapeut sie im UI bewusst einblenden kann (Toggle "Ungeprüfte
// anzeigen"). isValidated ist immer Teil der Response.
router.get('/', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const { bodyRegion, difficulty, includeUnvalidated } = req.query as Record<string, string>;
  const validationFilter = includeUnvalidated === 'true' ? {} : { isValidated: true };
  const baseFilter: Prisma.ExerciseWhereInput = { ...visibleToPractice(practiceId), ...validationFilter };

  const exercises = await prisma.exercise.findMany({
    where: {
      ...baseFilter,
      ...(bodyRegion ? { bodyRegion } : {}),
      ...(difficulty ? { difficulty: parseInt(difficulty) } : {}),
    },
    orderBy: [{ bodyRegion: 'asc' }, { difficulty: 'asc' }, { nameDe: 'asc' }],
  });

  // Alle verfügbaren Körperregionen für Filter zurückgeben (nur aus der
  // gerade sichtbaren Menge, damit die Auswahl keine leeren Regionen zeigt)
  const bodyRegions = await prisma.exercise.findMany({
    where: baseFilter,
    distinct: ['bodyRegion'],
    select: { bodyRegion: true },
    orderBy: { bodyRegion: 'asc' },
  });

  res.json({
    exercises,
    meta: { bodyRegions: bodyRegions.map(e => e.bodyRegion) },
  });
});

// Wertelisten für das Formular "Eigene Übung anlegen".
// Muss vor GET /:id stehen, sonst wird "taxonomy" als ID gelesen.
router.get('/taxonomy', (_req: Request, res: Response) => {
  res.json({
    bodyRegions: BODY_REGIONS,
    exerciseTypes: EXERCISE_TYPES,
    positions: POSITIONS,
    equipment: EQUIPMENT,
    difficulty: { min: DIFFICULTY_MIN, max: DIFFICULTY_MAX },
  });
});

// ── Praxiseigene Übungen ─────────────────────────────────────────────────────

type ExerciseBody = {
  nameDe?: unknown;
  descriptionDe?: unknown;
  bodyRegion?: unknown;
  exerciseType?: unknown;
  position?: unknown;
  equipment?: unknown;
  difficulty?: unknown;
  defaultSets?: unknown;
  defaultReps?: unknown;
  defaultHoldSeconds?: unknown;
  videoUrl?: unknown;
  sourceNote?: unknown;
  validatedBy?: unknown;
};

type ExerciseFields = Pick<
  Prisma.ExerciseUncheckedCreateInput,
  | 'nameDe' | 'descriptionDe' | 'bodyRegion' | 'exerciseType' | 'position' | 'equipment'
  | 'difficulty' | 'defaultSets' | 'defaultReps' | 'defaultHoldSeconds' | 'videoUrl' | 'sourceNote'
>;

const NAME_MAX = 120;
const DESCRIPTION_MAX = 4000;
const SOURCE_NOTE_MAX = 500;

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

// Prüft die fachlichen Felder einer praxiseigenen Übung. Felder wie
// practiceId, isSystem oder isValidated werden bewusst NICHT aus dem Body
// gelesen — sie setzt ausschließlich der Server.
function parseExerciseBody(body: ExerciseBody): { data: ExerciseFields } | { error: string } {
  const nameDe = trimmedString(body.nameDe);
  const descriptionDe = trimmedString(body.descriptionDe);
  if (!nameDe || nameDe.length > NAME_MAX) {
    return { error: `nameDe ist erforderlich (max. ${NAME_MAX} Zeichen)` };
  }
  if (!descriptionDe || descriptionDe.length > DESCRIPTION_MAX) {
    return { error: `descriptionDe ist erforderlich (max. ${DESCRIPTION_MAX} Zeichen)` };
  }
  if (!isOneOf(BODY_REGIONS, body.bodyRegion)) {
    return { error: `bodyRegion muss eine von: ${BODY_REGIONS.join(', ')} sein` };
  }
  if (!isOneOf(EXERCISE_TYPES, body.exerciseType)) {
    return { error: `exerciseType muss eine von: ${EXERCISE_TYPES.join(', ')} sein` };
  }
  if (!isOneOf(POSITIONS, body.position)) {
    return { error: `position muss eine von: ${POSITIONS.join(', ')} sein` };
  }
  const equipment = body.equipment ?? [];
  if (!Array.isArray(equipment) || !equipment.every(e => isOneOf(EQUIPMENT, e))) {
    return { error: `equipment muss eine Liste aus: ${EQUIPMENT.join(', ')} sein` };
  }
  if (!isIntInRange(body.difficulty, DIFFICULTY_MIN, DIFFICULTY_MAX)) {
    return { error: `difficulty muss eine Ganzzahl zwischen ${DIFFICULTY_MIN} und ${DIFFICULTY_MAX} sein` };
  }
  if (!isIntInRange(body.defaultSets, 1, 100) || !isIntInRange(body.defaultReps, 1, 100)) {
    return { error: 'defaultSets und defaultReps müssen Ganzzahlen zwischen 1 und 100 sein' };
  }
  const hold = body.defaultHoldSeconds;
  if (hold != null && !isIntInRange(hold, 1, 600)) {
    return { error: 'defaultHoldSeconds muss leer oder eine Ganzzahl zwischen 1 und 600 sein' };
  }
  const videoUrl = trimmedString(body.videoUrl);
  if (videoUrl) {
    let parsed: URL | null = null;
    try { parsed = new URL(videoUrl); } catch { /* unten behandelt */ }
    if (!parsed || parsed.protocol !== 'https:') {
      return { error: 'videoUrl muss eine https://-Adresse sein' };
    }
  }
  const sourceNote = trimmedString(body.sourceNote);
  if (sourceNote.length > SOURCE_NOTE_MAX) {
    return { error: `sourceNote darf höchstens ${SOURCE_NOTE_MAX} Zeichen haben` };
  }

  return {
    data: {
      nameDe,
      descriptionDe,
      bodyRegion: body.bodyRegion,
      exerciseType: body.exerciseType,
      position: body.position,
      equipment: [...new Set(equipment as string[])],
      difficulty: body.difficulty,
      defaultSets: body.defaultSets,
      defaultReps: body.defaultReps,
      defaultHoldSeconds: (hold as number | null | undefined) ?? null,
      videoUrl: videoUrl || null,
      sourceNote: sourceNote || null,
    },
  };
}

// POST /api/v1/exercises — praxiseigene Übung anlegen.
router.post('/', async (req: Request, res: Response) => {
  const { practiceId, id: userId } = (req as AuthRequest).authUser;
  const body = req.body as ExerciseBody;

  const parsed = parseExerciseBody(body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const validation = validationFromBody(body.validatedBy);
  if ('error' in validation) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const exercise = await prisma.exercise.create({
    data: {
      ...parsed.data,
      ...validation.data,
      muscleGroups: [],
      isSystem: false,
      practiceId,
      createdById: userId,
    },
  });

  res.status(201).json({ exercise });
});

// Lädt eine praxiseigene Übung der anfragenden Praxis oder null.
// System-Übungen und Übungen anderer Praxen liefern null.
async function findOwnExercise(id: string, practiceId: string) {
  return prisma.exercise.findFirst({ where: { id, isSystem: false, practiceId } });
}

// PUT /api/v1/exercises/:id — praxiseigene Übung bearbeiten.
// Inhaltliche Änderungen heben eine bestehende Freigabe auf, außer die
// Freigabe wird im selben Schritt erneut bestätigt (validatedBy im Body).
// Bereits verordnete Programme sehen die Änderung sofort — die
// ProgramSnapshots speichern nur die exerciseId, nicht den Inhalt.
router.put('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const body = req.body as ExerciseBody;

  const existing = await findOwnExercise(req.params.id, practiceId);
  if (!existing) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }

  const parsed = parseExerciseBody(body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const validation = validationFromBody(body.validatedBy);
  if ('error' in validation) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const exercise = await prisma.exercise.update({
    where: { id: existing.id },
    data: { ...parsed.data, ...validation.data },
  });
  res.json({ exercise });
});

// DELETE /api/v1/exercises/:id — praxiseigene Übung löschen.
// Nur solange sie in keinem Programm, Trainingsprotokoll oder keiner Vorlage steckt;
// sonst 409, damit keine Verordnungs- oder Trainingshistorie verloren geht.
router.delete('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;

  const existing = await findOwnExercise(req.params.id, practiceId);
  if (!existing) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }

  const [programUses, logUses, templateUses] = await Promise.all([
    prisma.programExercise.count({ where: { exerciseId: existing.id } }),
    prisma.sessionLog.count({ where: { exerciseId: existing.id } }),
    prisma.programTemplateItem.count({ where: { exerciseId: existing.id } }),
  ]);
  if (programUses > 0 || logUses > 0) {
    res.status(409).json({
      error: 'Die Übung wird bereits in Programmen verwendet und kann nicht gelöscht werden.',
    });
    return;
  }
  if (templateUses > 0) {
    res.status(409).json({
      error: 'Die Übung steckt in einer Vorlage. Bitte zuerst aus der Vorlage entfernen.',
    });
    return;
  }

  await prisma.$transaction([
    prisma.exerciseAdaptation.deleteMany({ where: { exerciseId: existing.id } }),
    prisma.exercise.delete({ where: { id: existing.id } }),
  ]);
  res.status(204).end();
});

// GET /api/v1/exercises/:id?includeUnvalidated=true
// Liefert die Übung inkl. verfügbarer Anpassungen für die Verordnung:
// System-Anpassungen (isSystem: true) + die eigenen praxiseigenen.
// Anpassungen anderer Praxen sind hier nie sichtbar (Mandantentrennung).
// Fachlich nicht freigegebene Anpassungen werden wie bei der Übungsliste per
// Default ausgeblendet, außer includeUnvalidated=true ist gesetzt.
router.get('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const { includeUnvalidated } = req.query as Record<string, string>;

  const exercise = await prisma.exercise.findFirst({
    where: { id: req.params.id, ...visibleToPractice(practiceId) },
  });

  if (!exercise) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }

  const adaptations = await prisma.exerciseAdaptation.findMany({
    where: {
      exerciseId: exercise.id,
      OR: [{ isSystem: true }, { practiceId }],
      ...(includeUnvalidated === 'true' ? {} : { isValidated: true }),
    },
    orderBy: [{ category: 'asc' }, { order: 'asc' }],
  });

  res.json({ exercise, adaptations });
});

// POST /api/v1/exercises/:id/adaptations — praxiseigene Anpassung anlegen.
//
// Regulatorisch verbindlich: Diese Route legt nur die Auswahlmöglichkeit an.
// Sie weist NICHTS automatisch zu, leitet nichts aus Diagnosen oder anderen
// Patientenmerkmalen ab. Die tatsächliche Zuweisung zu einem Patienten
// erfolgt ausschließlich manuell durch den Therapeuten in programs.ts.
router.post('/:id/adaptations', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const { labelDe, instructionDe, category } = req.body as {
    labelDe?: string;
    instructionDe?: string;
    category?: string;
  };

  const exercise = await prisma.exercise.findFirst({
    where: { id: req.params.id, ...visibleToPractice(practiceId) },
  });
  if (!exercise) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }

  if (!labelDe?.trim() || !instructionDe?.trim()) {
    res.status(400).json({ error: 'labelDe und instructionDe sind erforderlich' });
    return;
  }

  if (!category || !ADAPTATION_CATEGORIES.includes(category)) {
    res.status(400).json({
      error: `category muss eine von: ${ADAPTATION_CATEGORIES.join(', ')} sein`,
    });
    return;
  }

  const adaptation = await prisma.exerciseAdaptation.create({
    data: {
      exerciseId: exercise.id,
      labelDe: labelDe.trim(),
      instructionDe: instructionDe.trim(),
      category,
      isSystem: false,
      practiceId,
    },
  });

  res.status(201).json({ adaptation });
});

// PUT /api/v1/exercises/:id/validation
// Setzt/entzieht die fachliche Freigabe einer Übung. Erst danach kann sie
// laut programs.ts verordnet werden.
// - System-Übung: nur admin.
// - Praxiseigene Übung: alle Therapeut:innen der eigenen Praxis
//   (Entscheidung in TASK_VORLAGEN.md).
// - Übung einer anderen Praxis: 404.
router.put('/:id/validation', async (req: Request, res: Response) => {
  const { practiceId, role } = (req as AuthRequest).authUser;
  const exercise = await prisma.exercise.findFirst({
    where: { id: req.params.id, ...visibleToPractice(practiceId) },
  });
  if (!exercise) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  if (exercise.isSystem && role !== 'admin') {
    res.status(403).json({ error: 'Keine Berechtigung' });
    return;
  }

  const result = parseValidationBody(req.body as ValidationBody);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const updated = await prisma.exercise.update({ where: { id: exercise.id }, data: result.data });
  res.json({ exercise: updated });
});

// PUT /api/v1/exercises/:exerciseId/adaptations/:adaptationId/validation — admin-only.
// Setzt/entzieht die fachliche Freigabe einer Anpassung.
router.put('/:exerciseId/adaptations/:adaptationId/validation', requireRole('admin'), async (req: Request, res: Response) => {
  const adaptation = await prisma.exerciseAdaptation.findUnique({ where: { id: req.params.adaptationId } });
  if (!adaptation || adaptation.exerciseId !== req.params.exerciseId) {
    res.status(404).json({ error: 'Anpassung nicht gefunden' });
    return;
  }

  const result = parseValidationBody(req.body as ValidationBody);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const updated = await prisma.exerciseAdaptation.update({ where: { id: adaptation.id }, data: result.data });
  res.json({ adaptation: updated });
});

export { router as exercisesRouter };
