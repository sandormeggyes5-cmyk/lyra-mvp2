import { Router, type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth, type AuthRequest } from '../middleware/requireAuth.js';
import { programTemplatesEnabled } from '../lib/featureFlags.js';
import { BODY_REGIONS } from '../lib/exerciseTaxonomy.js';
import { parseValidationBody, validationFromBody, type ValidationBody } from '../lib/validation.js';

// ── Programmvorlagen (TASK_VORLAGEN.md, Teil B) ─────────────────────────────
//
// Regulatorisch verbindlich: Vorlagen sind Inhalte, keine Empfehlung. Keine
// Route hier nimmt eine Patienten-ID entgegen, liest Patientendaten oder
// sortiert/filtert nach Patientenmerkmalen. Die Therapeut:in wählt selbst aus;
// die Übernahme passiert im Browser, gespeichert wird über POST /programs.
// (Abgesichert durch den Guard-Test in templates.test.ts.)

const router = Router();
router.use(requireAuth);
router.use((_req: Request, res: Response, next: NextFunction) => {
  if (!programTemplatesEnabled()) {
    res.status(404).json({ error: 'Nicht gefunden' });
    return;
  }
  next();
});

const TITLE_MAX = 120;
const PHASE_LABEL_MAX = 80;
const DESCRIPTION_MAX = 2000;
const PROGRESSION_MAX = 2000;
const SOURCE_NOTE_MAX = 500;
const ITEM_NOTE_MAX = 500;
const ITEMS_MAX = 40;
const DURATION_DAYS_MAX = 365;

// Sichtbar: System-Vorlagen + eigene; archivierte nie in Listen.
function visibleToPractice(practiceId: string): Prisma.ProgramTemplateWhereInput {
  return { OR: [{ isSystem: true }, { practiceId }] };
}

const templateInclude = {
  items: {
    orderBy: { order: 'asc' as const },
    include: { exercise: true },
  },
} satisfies Prisma.ProgramTemplateInclude;

// GET /api/v1/templates?bodyRegion=Knie&includeUnvalidated=true
// Wie bei der Übungsliste: ungeprüfte Vorlagen nur auf ausdrücklichen Wunsch.
router.get('/', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const { bodyRegion, includeUnvalidated } = req.query as Record<string, string>;

  const templates = await prisma.programTemplate.findMany({
    where: {
      ...visibleToPractice(practiceId),
      archivedAt: null,
      ...(includeUnvalidated === 'true' ? {} : { isValidated: true }),
      ...(bodyRegion ? { bodyRegion } : {}),
    },
    include: templateInclude,
    orderBy: [{ isSystem: 'desc' }, { bodyRegion: 'asc' }, { titleDe: 'asc' }, { groupKey: 'asc' }, { phaseOrder: 'asc' }],
  });

  res.json({ templates });
});

// GET /api/v1/templates/:id — auch archivierte eigene, damit die Herkunft
// bestehender Programme auflösbar bleibt.
router.get('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const template = await prisma.programTemplate.findFirst({
    where: { id: req.params.id, ...visibleToPractice(practiceId) },
    include: templateInclude,
  });
  if (!template) {
    res.status(404).json({ error: 'Vorlage nicht gefunden' });
    return;
  }
  res.json({ template });
});

// ── Praxiseigene Vorlagen anlegen/bearbeiten ────────────────────────────────

type TemplateItemInput = {
  exerciseId?: unknown;
  sets?: unknown;
  reps?: unknown;
  holdSeconds?: unknown;
  frequencyPerWeek?: unknown;
  noteDe?: unknown;
};

type TemplateBody = {
  titleDe?: unknown;
  phaseLabelDe?: unknown;
  groupKey?: unknown;
  phaseOrder?: unknown;
  bodyRegion?: unknown;
  descriptionDe?: unknown;
  progressionNoteDe?: unknown;
  durationDays?: unknown;
  sourceNote?: unknown;
  validatedBy?: unknown;
  items?: unknown;
};

type ParsedItem = {
  exerciseId: string;
  sets: number;
  reps: number;
  holdSeconds: number | null;
  frequencyPerWeek: number;
  order: number;
  noteDe: string | null;
};

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(value: unknown, max: number, field: string): { value: string | null } | { error: string } {
  const text = trimmed(value);
  if (text.length > max) return { error: `${field} darf höchstens ${max} Zeichen haben` };
  return { value: text || null };
}

// Übernimmt bewusst nur Übung + Mengen + allgemeinen Hinweis. Therapeuten-
// Notizen und Anpassungen aus einem Programm sind patientenbezogen und
// gehören nicht in eine Vorlage — der Client schickt sie nicht mit, und
// selbst wenn: sie werden hier nicht gelesen.
function parseItems(raw: unknown): { items: ParsedItem[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: 'items ist erforderlich und darf nicht leer sein' };
  }
  if (raw.length > ITEMS_MAX) {
    return { error: `Eine Vorlage darf höchstens ${ITEMS_MAX} Übungen enthalten` };
  }
  const items: ParsedItem[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of (raw as TemplateItemInput[]).entries()) {
    const exerciseId = trimmed(entry?.exerciseId);
    if (!exerciseId) return { error: 'Jede Übung braucht eine exerciseId' };
    if (seen.has(exerciseId)) return { error: 'Eine Übung darf in einer Vorlage nur einmal vorkommen' };
    seen.add(exerciseId);
    if (!isIntInRange(entry.sets, 1, 100) || !isIntInRange(entry.reps, 1, 100) || !isIntInRange(entry.frequencyPerWeek, 1, 100)) {
      return { error: 'sets, reps und frequencyPerWeek müssen Ganzzahlen zwischen 1 und 100 sein' };
    }
    if (entry.holdSeconds != null && !isIntInRange(entry.holdSeconds, 1, 600)) {
      return { error: 'holdSeconds muss leer oder eine Ganzzahl zwischen 1 und 600 sein' };
    }
    const note = optionalText(entry.noteDe, ITEM_NOTE_MAX, 'noteDe');
    if ('error' in note) return note;
    items.push({
      exerciseId,
      sets: entry.sets,
      reps: entry.reps,
      holdSeconds: (entry.holdSeconds as number | null | undefined) ?? null,
      frequencyPerWeek: entry.frequencyPerWeek,
      order: index,
      noteDe: note.value,
    });
  }
  return { items };
}

type TemplateFields = {
  titleDe: string;
  phaseLabelDe: string | null;
  phaseOrder: number;
  bodyRegion: string;
  descriptionDe: string;
  progressionNoteDe: string | null;
  durationDays: number | null;
  sourceNote: string | null;
};

function parseTemplateBody(body: TemplateBody): { data: TemplateFields } | { error: string } {
  const titleDe = trimmed(body.titleDe);
  if (!titleDe || titleDe.length > TITLE_MAX) {
    return { error: `titleDe ist erforderlich (max. ${TITLE_MAX} Zeichen)` };
  }
  const descriptionDe = trimmed(body.descriptionDe);
  if (!descriptionDe || descriptionDe.length > DESCRIPTION_MAX) {
    return { error: `descriptionDe ist erforderlich (max. ${DESCRIPTION_MAX} Zeichen)` };
  }
  if (typeof body.bodyRegion !== 'string' || !(BODY_REGIONS as readonly string[]).includes(body.bodyRegion)) {
    return { error: `bodyRegion muss eine von: ${BODY_REGIONS.join(', ')} sein` };
  }
  const phaseOrder = body.phaseOrder ?? 0;
  if (!isIntInRange(phaseOrder, 0, 50)) {
    return { error: 'phaseOrder muss eine Ganzzahl zwischen 0 und 50 sein' };
  }
  if (body.durationDays != null && !isIntInRange(body.durationDays, 1, DURATION_DAYS_MAX)) {
    return { error: `durationDays muss leer oder eine Ganzzahl zwischen 1 und ${DURATION_DAYS_MAX} sein` };
  }
  const phaseLabel = optionalText(body.phaseLabelDe, PHASE_LABEL_MAX, 'phaseLabelDe');
  if ('error' in phaseLabel) return phaseLabel;
  const progression = optionalText(body.progressionNoteDe, PROGRESSION_MAX, 'progressionNoteDe');
  if ('error' in progression) return progression;
  const sourceNote = optionalText(body.sourceNote, SOURCE_NOTE_MAX, 'sourceNote');
  if ('error' in sourceNote) return sourceNote;

  return {
    data: {
      titleDe,
      phaseLabelDe: phaseLabel.value,
      phaseOrder,
      bodyRegion: body.bodyRegion,
      descriptionDe,
      progressionNoteDe: progression.value,
      durationDays: (body.durationDays as number | null | undefined) ?? null,
      sourceNote: sourceNote.value,
    },
  };
}

// Mandantenprüfung: jede Übung muss existieren und entweder zur Bibliothek
// oder zur eigenen Praxis gehören. Gleiche Meldung für "gibt es nicht" und
// "gehört einer anderen Praxis", damit nichts verraten wird.
async function assertExercisesUsable(items: ParsedItem[], practiceId: string): Promise<string | null> {
  const ids = items.map(i => i.exerciseId);
  const found = await prisma.exercise.findMany({
    where: { id: { in: ids }, OR: [{ isSystem: true }, { practiceId }] },
    select: { id: true },
  });
  return found.length === ids.length ? null : 'Eine oder mehrere exerciseIds sind ungültig';
}

// groupKey: ohne Angabe beginnt eine neue Gruppe. Mit Angabe muss die Gruppe
// bereits zu einer eigenen Vorlage gehören — praxiseigene Phasen lassen sich
// nicht in System-Gruppen oder fremde Gruppen einhängen.
async function resolveGroupKey(raw: unknown, practiceId: string): Promise<{ groupKey: string } | { error: string }> {
  const requested = trimmed(raw);
  if (!requested) return { groupKey: `praxis-${randomUUID()}` };
  const own = await prisma.programTemplate.findFirst({
    where: { groupKey: requested, isSystem: false, practiceId },
    select: { id: true },
  });
  return own ? { groupKey: requested } : { error: 'groupKey gehört zu keiner eigenen Vorlage' };
}

// POST /api/v1/templates — praxiseigene Vorlage anlegen, z. B. über
// "Als Vorlage speichern" im Programm-Builder.
router.post('/', async (req: Request, res: Response) => {
  const { practiceId, id: userId } = (req as AuthRequest).authUser;
  const body = req.body as TemplateBody;

  const parsed = parseTemplateBody(body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const parsedItems = parseItems(body.items);
  if ('error' in parsedItems) {
    res.status(400).json({ error: parsedItems.error });
    return;
  }
  const validation = validationFromBody(body.validatedBy);
  if ('error' in validation) {
    res.status(400).json({ error: validation.error });
    return;
  }
  const exerciseError = await assertExercisesUsable(parsedItems.items, practiceId);
  if (exerciseError) {
    res.status(400).json({ error: exerciseError });
    return;
  }
  const group = await resolveGroupKey(body.groupKey, practiceId);
  if ('error' in group) {
    res.status(400).json({ error: group.error });
    return;
  }

  const template = await prisma.programTemplate.create({
    data: {
      ...parsed.data,
      ...validation.data,
      groupKey: group.groupKey,
      isSystem: false,
      practiceId,
      createdById: userId,
      items: { create: parsedItems.items },
    },
    include: templateInclude,
  });

  res.status(201).json({ template });
});

async function findOwnTemplate(id: string, practiceId: string) {
  return prisma.programTemplate.findFirst({ where: { id, isSystem: false, practiceId, archivedAt: null } });
}

// PUT /api/v1/templates/:id — eigene Vorlage vollständig ersetzen (Angaben +
// Übungsliste). Inhaltliche Änderungen heben die Freigabe auf, außer sie wird
// im selben Schritt bestätigt. groupKey bleibt unverändert. Bestehende
// Programme sind Kopien und ändern sich nicht.
router.put('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;
  const body = req.body as TemplateBody;

  const existing = await findOwnTemplate(req.params.id, practiceId);
  if (!existing) {
    res.status(404).json({ error: 'Vorlage nicht gefunden' });
    return;
  }
  const parsed = parseTemplateBody(body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const parsedItems = parseItems(body.items);
  if ('error' in parsedItems) {
    res.status(400).json({ error: parsedItems.error });
    return;
  }
  const validation = validationFromBody(body.validatedBy);
  if ('error' in validation) {
    res.status(400).json({ error: validation.error });
    return;
  }
  const exerciseError = await assertExercisesUsable(parsedItems.items, practiceId);
  if (exerciseError) {
    res.status(400).json({ error: exerciseError });
    return;
  }

  const template = await prisma.$transaction(async tx => {
    await tx.programTemplateItem.deleteMany({ where: { templateId: existing.id } });
    return tx.programTemplate.update({
      where: { id: existing.id },
      data: { ...parsed.data, ...validation.data, items: { create: parsedItems.items } },
      include: templateInclude,
    });
  });
  res.json({ template });
});

// DELETE /api/v1/templates/:id — eigene Vorlage entfernen.
// Wurde sie schon für Programme verwendet, wird sie nur archiviert: die
// Herkunft der Programme bleibt für die Auswertung erhalten (Teil C).
router.delete('/:id', async (req: Request, res: Response) => {
  const { practiceId } = (req as AuthRequest).authUser;

  const existing = await findOwnTemplate(req.params.id, practiceId);
  if (!existing) {
    res.status(404).json({ error: 'Vorlage nicht gefunden' });
    return;
  }

  const uses = await prisma.exerciseProgram.count({ where: { sourceTemplateId: existing.id } });
  if (uses > 0) {
    await prisma.programTemplate.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    res.json({ archived: true });
    return;
  }

  await prisma.programTemplate.delete({ where: { id: existing.id } });
  res.json({ archived: false });
});

// PUT /api/v1/templates/:id/validation
// - System-Vorlage: nur admin.
// - Praxiseigene Vorlage: alle Therapeut:innen der eigenen Praxis.
// - Fremde Vorlage: 404.
router.put('/:id/validation', async (req: Request, res: Response) => {
  const { practiceId, role } = (req as AuthRequest).authUser;
  const template = await prisma.programTemplate.findFirst({
    where: { id: req.params.id, ...visibleToPractice(practiceId), archivedAt: null },
  });
  if (!template) {
    res.status(404).json({ error: 'Vorlage nicht gefunden' });
    return;
  }
  if (template.isSystem && role !== 'admin') {
    res.status(403).json({ error: 'Keine Berechtigung' });
    return;
  }

  const result = parseValidationBody(req.body as ValidationBody);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const updated = await prisma.programTemplate.update({
    where: { id: template.id },
    data: result.data,
    include: templateInclude,
  });
  res.json({ template: updated });
});

export { router as templatesRouter };
