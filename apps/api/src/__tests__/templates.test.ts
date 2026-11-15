import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Programmvorlagen (TASK_VORLAGEN.md, Teil B): Sichtbarkeit, Mandanten-
// trennung, Freigabe, Archivieren und die Herkunft am Programm.

const mockTx = {
  programTemplateItem: { deleteMany: vi.fn() },
  programTemplate: { update: vi.fn() },
  exerciseProgram: { create: vi.fn() },
  programSnapshot: { create: vi.fn() },
};

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    patient: { findFirst: vi.fn() },
    exercise: { findMany: vi.fn() },
    exerciseAdaptation: { findMany: vi.fn() },
    exerciseProgram: { count: vi.fn(), create: vi.fn() },
    programTemplate: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => unknown) => cb(mockTx)),
  },
}));

vi.mock('../lib/auth.js', () => ({
  auth: {
    handler: vi.fn(),
    api: { getSession: vi.fn() },
  },
}));

vi.mock('better-auth/node', () => ({
  toNodeHandler: vi.fn(function () {
    return function (_req: unknown, _res: unknown, next?: () => void) {
      next?.();
    };
  }),
  fromNodeHeaders: vi.fn(function (h: unknown) { return h; }),
}));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function (this: Record<string, unknown>) {
    this.messages = { create: vi.fn() };
  }),
}));

import { prisma } from '../lib/prisma.js';
import { auth } from '../lib/auth.js';
import { app } from '../app.js';

const PRACTICE_A = 'practice-A';
const VISIBLE_A = [{ isSystem: true }, { practiceId: PRACTICE_A }];

function mockSession(role = 'therapist') {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'therapist-A', email: 't@a.de', name: 'Therapeutin A', practiceId: PRACTICE_A, role },
    session: { token: 'tok' },
  } as any);
}

const validBody = {
  titleDe: 'Knie-Stabilität Basis',
  phaseLabelDe: 'Phase 1',
  bodyRegion: 'Knie',
  descriptionDe: 'Grundkräftigung nach Knie-Belastung',
  durationDays: 14,
  items: [
    { exerciseId: 'ex-1', sets: 3, reps: 10, frequencyPerWeek: 3, therapistNote: 'Frau M. hat Schmerzen', adaptationIds: ['a1'] },
    { exerciseId: 'ex-2', sets: 2, reps: 12, holdSeconds: 5, frequencyPerWeek: 3 },
  ],
};

const ownTemplate = { id: 'tpl-A', isSystem: false, practiceId: PRACTICE_A, isValidated: true, titleDe: 'X', archivedAt: null };
const systemTemplate = { id: 'tpl-sys', isSystem: true, practiceId: null, isValidated: false, titleDe: 'Nach VKB-Plastik', archivedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  mockSession();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// ── Feature-Flag ────────────────────────────────────────────────────────────

describe('Feature-Flag PROGRAM_TEMPLATES_ENABLED', () => {
  it('ist in production ohne Flag aus (404)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await request(app).get('/api/v1/templates');
    expect(res.status).toBe(404);
    expect(prisma.programTemplate.findMany).not.toHaveBeenCalled();
  });

  it('ist in production mit Flag an', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PROGRAM_TEMPLATES_ENABLED', 'true');
    vi.mocked(prisma.programTemplate.findMany).mockResolvedValue([]);
    const res = await request(app).get('/api/v1/templates');
    expect(res.status).toBe(200);
  });
});

// ── Lesen ───────────────────────────────────────────────────────────────────

describe('GET /api/v1/templates', () => {
  beforeEach(() => {
    vi.mocked(prisma.programTemplate.findMany).mockResolvedValue([]);
  });

  it('liefert per Default nur freigegebene, nicht archivierte System- und eigene Vorlagen', async () => {
    await request(app).get('/api/v1/templates');

    const { where } = vi.mocked(prisma.programTemplate.findMany).mock.calls[0][0] as any;
    expect(where).toMatchObject({ OR: VISIBLE_A, archivedAt: null, isValidated: true });
  });

  it('mit includeUnvalidated=true auch ungeprüfte', async () => {
    await request(app).get('/api/v1/templates?includeUnvalidated=true');

    const { where } = vi.mocked(prisma.programTemplate.findMany).mock.calls[0][0] as any;
    expect(where.isValidated).toBeUndefined();
  });

  it('Detail einer fremden Vorlage → 404', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(null);

    const res = await request(app).get('/api/v1/templates/tpl-B');

    expect(res.status).toBe(404);
    expect((vi.mocked(prisma.programTemplate.findFirst).mock.calls[0][0] as any).where.OR).toEqual(VISIBLE_A);
  });
});

// ── Anlegen ─────────────────────────────────────────────────────────────────

describe('POST /api/v1/templates', () => {
  beforeEach(() => {
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([{ id: 'ex-1' }, { id: 'ex-2' }] as any);
    vi.mocked(prisma.programTemplate.create).mockImplementation((async ({ data }: any) => ({ id: 'neu', ...data })) as any);
  });

  it('legt eine praxiseigene Vorlage an — Praxis, Gruppe und Freigabe setzt der Server', async () => {
    const res = await request(app)
      .post('/api/v1/templates')
      .send({ ...validBody, practiceId: 'practice-B', isSystem: true, isValidated: true });

    expect(res.status).toBe(201);
    const { data } = vi.mocked(prisma.programTemplate.create).mock.calls[0][0] as any;
    expect(data).toMatchObject({ isSystem: false, practiceId: PRACTICE_A, createdById: 'therapist-A', isValidated: false });
    expect(data.groupKey).toMatch(/^praxis-/);
  });

  it('übernimmt keine Therapeuten-Notizen und keine Anpassungen in die Vorlage', async () => {
    await request(app).post('/api/v1/templates').send(validBody);

    const { data } = vi.mocked(prisma.programTemplate.create).mock.calls[0][0] as any;
    expect(data.items.create).toEqual([
      { exerciseId: 'ex-1', sets: 3, reps: 10, holdSeconds: null, frequencyPerWeek: 3, order: 0, noteDe: null },
      { exerciseId: 'ex-2', sets: 2, reps: 12, holdSeconds: 5, frequencyPerWeek: 3, order: 1, noteDe: null },
    ]);
    expect(JSON.stringify(data)).not.toContain('Frau M.');
  });

  it('gibt beim Anlegen frei, wenn Name + Qualifikation angegeben sind', async () => {
    await request(app).post('/api/v1/templates').send({ ...validBody, validatedBy: 'Anna Schmidt, PT' });

    const { data } = vi.mocked(prisma.programTemplate.create).mock.calls[0][0] as any;
    expect(data).toMatchObject({ isValidated: true, validatedBy: 'Anna Schmidt, PT' });
  });

  it('lehnt Übungen fremder Praxen ab (gleiche Meldung wie unbekannte IDs)', async () => {
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([{ id: 'ex-1' }] as any);

    const res = await request(app).post('/api/v1/templates').send(validBody);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Eine oder mehrere exerciseIds sind ungültig');
    const { where } = vi.mocked(prisma.exercise.findMany).mock.calls[0][0] as any;
    expect(where.OR).toEqual(VISIBLE_A);
    expect(prisma.programTemplate.create).not.toHaveBeenCalled();
  });

  it('hängt eine Phase nur an eine eigene Gruppe an', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(null);

    const res = await request(app).post('/api/v1/templates').send({ ...validBody, groupKey: 'vkb-plastik' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/groupKey/);
    expect(prisma.programTemplate.findFirst).toHaveBeenCalledWith({
      where: { groupKey: 'vkb-plastik', isSystem: false, practiceId: PRACTICE_A },
      select: { id: true },
    });
  });

  it.each([
    ['ohne Titel', { titleDe: '' }, /titleDe/],
    ['ohne Beschreibung', { descriptionDe: ' ' }, /descriptionDe/],
    ['unbekannte Region', { bodyRegion: 'Ellenbogen' }, /bodyRegion/],
    ['leere Übungsliste', { items: [] }, /items/],
    ['doppelte Übung', { items: [validBody.items[1], validBody.items[1]] }, /nur einmal/],
    ['Sätze außerhalb', { items: [{ exerciseId: 'ex-1', sets: 0, reps: 10, frequencyPerWeek: 3 }] }, /sets/],
    ['Dauer zu lang', { durationDays: 1000 }, /durationDays/],
  ])('lehnt ab: %s (400)', async (_label, patch, pattern) => {
    const res = await request(app).post('/api/v1/templates').send({ ...validBody, ...patch });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(pattern);
    expect(prisma.programTemplate.create).not.toHaveBeenCalled();
  });
});

// ── Bearbeiten, Löschen, Freigabe ───────────────────────────────────────────

describe('PUT/DELETE /api/v1/templates/:id', () => {
  it('bearbeitet nur eigene, nicht archivierte Vorlagen (System/fremd → 404)', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(null);

    const res = await request(app).put('/api/v1/templates/tpl-sys').send(validBody);

    expect(res.status).toBe(404);
    expect(prisma.programTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: 'tpl-sys', isSystem: false, practiceId: PRACTICE_A, archivedAt: null },
    });
  });

  it('ersetzt die Übungsliste und hebt die Freigabe ohne erneute Bestätigung auf', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(ownTemplate as any);
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([{ id: 'ex-1' }, { id: 'ex-2' }] as any);
    mockTx.programTemplate.update.mockResolvedValue(ownTemplate);

    const res = await request(app).put(`/api/v1/templates/${ownTemplate.id}`).send(validBody);

    expect(res.status).toBe(200);
    expect(mockTx.programTemplateItem.deleteMany).toHaveBeenCalledWith({ where: { templateId: ownTemplate.id } });
    const { data } = mockTx.programTemplate.update.mock.calls[0][0];
    expect(data).toMatchObject({ isValidated: false, validatedBy: null });
    expect(data.groupKey).toBeUndefined();
  });

  it('archiviert statt zu löschen, wenn Programme die Vorlage als Herkunft haben', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(ownTemplate as any);
    vi.mocked(prisma.exerciseProgram.count).mockResolvedValue(3);

    const res = await request(app).delete(`/api/v1/templates/${ownTemplate.id}`);

    expect(res.body).toEqual({ archived: true });
    expect(prisma.programTemplate.delete).not.toHaveBeenCalled();
    expect((vi.mocked(prisma.programTemplate.update).mock.calls[0][0] as any).data.archivedAt).toBeInstanceOf(Date);
  });

  it('löscht eine unbenutzte Vorlage', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(ownTemplate as any);
    vi.mocked(prisma.exerciseProgram.count).mockResolvedValue(0);

    const res = await request(app).delete(`/api/v1/templates/${ownTemplate.id}`);

    expect(res.body).toEqual({ archived: false });
    expect(prisma.programTemplate.delete).toHaveBeenCalledWith({ where: { id: ownTemplate.id } });
  });
});

describe('PUT /api/v1/templates/:id/validation', () => {
  it('Therapeutin darf eigene Vorlage freigeben', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue({ ...ownTemplate, isValidated: false } as any);
    vi.mocked(prisma.programTemplate.update).mockResolvedValue(ownTemplate as any);

    const res = await request(app)
      .put(`/api/v1/templates/${ownTemplate.id}/validation`)
      .send({ isValidated: true, validatedBy: 'Anna Schmidt, PT' });

    expect(res.status).toBe(200);
  });

  it('Therapeutin darf System-Vorlage nicht freigeben (403)', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(systemTemplate as any);

    const res = await request(app)
      .put(`/api/v1/templates/${systemTemplate.id}/validation`)
      .send({ isValidated: true, validatedBy: 'Anna Schmidt, PT' });

    expect(res.status).toBe(403);
    expect(prisma.programTemplate.update).not.toHaveBeenCalled();
  });
});

// ── Herkunft am Programm (POST /programs) ───────────────────────────────────

describe('POST /api/v1/programs — sourceTemplateId', () => {
  const programBody = {
    patientId: 'patient-1',
    name: 'Knie',
    items: [{ exerciseId: 'ex-1', sets: 3, reps: 10, frequencyPerWeek: 3 }],
  };

  beforeEach(() => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'patient-1', practiceId: PRACTICE_A } as any);
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([{ id: 'ex-1', nameDe: 'Brücke', isValidated: true, practiceId: null }] as any);
    vi.mocked(prisma.exerciseAdaptation.findMany).mockResolvedValue([]);
    mockTx.exerciseProgram.create.mockImplementation(async ({ data }: any) => ({
      id: 'prog-1', ...data, startDate: new Date(), endDate: null, status: 'active', items: [], patient: { id: 'patient-1', name: 'P' },
    }));
  });

  it('speichert die Herkunft einer freigegebenen eigenen Vorlage', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(ownTemplate as any);

    const res = await request(app).post('/api/v1/programs').send({ ...programBody, sourceTemplateId: ownTemplate.id });

    expect(res.status).toBe(201);
    expect((vi.mocked(prisma.programTemplate.findFirst).mock.calls[0][0] as any).where.OR).toEqual(VISIBLE_A);
    expect(mockTx.exerciseProgram.create.mock.calls[0][0].data.sourceTemplateId).toBe(ownTemplate.id);
  });

  it('lehnt eine fremde/unbekannte Vorlage ab', async () => {
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(null);

    const res = await request(app).post('/api/v1/programs').send({ ...programBody, sourceTemplateId: 'tpl-B' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('sourceTemplateId ist ungültig');
    expect(mockTx.exerciseProgram.create).not.toHaveBeenCalled();
  });

  it('lehnt in production eine ungeprüfte Vorlage ab', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('PROGRAM_TEMPLATES_ENABLED', 'true');
    vi.mocked(prisma.programTemplate.findFirst).mockResolvedValue(systemTemplate as any);

    const res = await request(app).post('/api/v1/programs').send({ ...programBody, sourceTemplateId: systemTemplate.id });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/nicht freigegeben/);
  });

  it('ohne Vorlage bleibt die Herkunft leer', async () => {
    const res = await request(app).post('/api/v1/programs').send(programBody);

    expect(res.status).toBe(201);
    expect(mockTx.exerciseProgram.create.mock.calls[0][0].data.sourceTemplateId).toBeNull();
  });
});

// ── Leitplanke: keine Patientendaten in der Vorlagen-Route ──────────────────

describe('Leitplanke: Vorlagen sind Inhalte, keine Empfehlung', () => {
  const source = readFileSync(fileURLToPath(new URL('../routes/templates.ts', import.meta.url)), 'utf8');
  const code = source.split('\n').filter(line => !line.trim().startsWith('//')).join('\n');

  it('liest keine Patientendaten und nimmt keine Patienten-ID entgegen', () => {
    expect(code).not.toMatch(/prisma\.patient\b/);
    expect(code).not.toMatch(/patientId/);
    expect(code).not.toMatch(/sessionLog|chatMessage|consent/i);
  });
});
