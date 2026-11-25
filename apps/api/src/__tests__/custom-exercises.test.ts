import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

// Praxiseigene Übungen (TASK_VORLAGEN.md, Teil A): Anlegen, Bearbeiten,
// Löschen, Freigabe durch die eigene Praxis — und vor allem die
// Mandantentrennung beim Lesen und beim Verordnen.

const mockTx = {
  exerciseProgram: { create: vi.fn() },
  programSnapshot: { create: vi.fn() },
};

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    patient: { findFirst: vi.fn() },
    exercise: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    exerciseAdaptation: { findMany: vi.fn(), deleteMany: vi.fn() },
    programExercise: { count: vi.fn() },
    sessionLog: { count: vi.fn() },
    programTemplateItem: { count: vi.fn() },
    exerciseProgram: { create: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn(async (arg: unknown) =>
      typeof arg === 'function' ? (arg as (tx: typeof mockTx) => unknown)(mockTx) : Promise.all(arg as unknown[]),
    ),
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
const PRACTICE_B = 'practice-B';

function mockSession(practiceId: string, role = 'therapist') {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'therapist-A', email: 't@a.de', name: 'Therapeutin A', practiceId, role },
    session: { token: 'tok' },
  } as any);
}

const validBody = {
  nameDe: 'Quadrizeps-Anspannen',
  descriptionDe: 'Bein gestreckt, Kniekehle in die Unterlage drücken, 5 Sekunden halten.',
  bodyRegion: 'Knie',
  exerciseType: 'Kräftigung',
  position: 'Rückenlage',
  equipment: ['Matte'],
  difficulty: 1,
  defaultSets: 3,
  defaultReps: 10,
  defaultHoldSeconds: 5,
};

const ownExercise = {
  id: 'ex-eigen-A',
  ...validBody,
  isSystem: false,
  practiceId: PRACTICE_A,
  isValidated: true,
};

const foreignExercise = {
  id: 'ex-eigen-B',
  ...validBody,
  isSystem: false,
  practiceId: PRACTICE_B,
  isValidated: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSession(PRACTICE_A);
  vi.mocked(prisma.programTemplateItem.count).mockResolvedValue(0);
});

// ── Lesen: Mandantentrennung ────────────────────────────────────────────────

describe('GET /api/v1/exercises — praxiseigene Übungen', () => {
  it('fragt nur System-Übungen und die eigene Praxis ab', async () => {
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([]);

    await request(app).get('/api/v1/exercises');

    for (const [arg] of vi.mocked(prisma.exercise.findMany).mock.calls) {
      expect((arg as any).where.OR).toEqual([{ isSystem: true }, { practiceId: PRACTICE_A }]);
    }
  });

  it('Detail: Übung einer fremden Praxis ist nicht auffindbar (404)', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(null);

    const res = await request(app).get(`/api/v1/exercises/${foreignExercise.id}`);

    expect(res.status).toBe(404);
    expect(prisma.exercise.findFirst).toHaveBeenCalledWith({
      where: { id: foreignExercise.id, OR: [{ isSystem: true }, { practiceId: PRACTICE_A }] },
    });
  });
});

// ── Anlegen ─────────────────────────────────────────────────────────────────

describe('POST /api/v1/exercises — praxiseigene Übung anlegen', () => {
  beforeEach(() => {
    vi.mocked(prisma.exercise.create).mockImplementation((async ({ data }: any) => ({ id: 'neu', ...data })) as any);
  });

  it('setzt practiceId und isSystem immer serverseitig, nie aus dem Body', async () => {
    const res = await request(app)
      .post('/api/v1/exercises')
      .send({ ...validBody, practiceId: PRACTICE_B, isSystem: true, isValidated: true });

    expect(res.status).toBe(201);
    const { data } = vi.mocked(prisma.exercise.create).mock.calls[0][0] as any;
    expect(data.practiceId).toBe(PRACTICE_A);
    expect(data.isSystem).toBe(false);
    expect(data.createdById).toBe('therapist-A');
    // isValidated: true aus dem Body zählt nicht — ohne validatedBy ungeprüft.
    expect(data.isValidated).toBe(false);
  });

  it('gibt beim Anlegen frei, wenn Name + Qualifikation angegeben sind', async () => {
    const res = await request(app)
      .post('/api/v1/exercises')
      .send({ ...validBody, validatedBy: 'Anna Schmidt, Physiotherapeutin' });

    expect(res.status).toBe(201);
    const { data } = vi.mocked(prisma.exercise.create).mock.calls[0][0] as any;
    expect(data.isValidated).toBe(true);
    expect(data.validatedBy).toBe('Anna Schmidt, Physiotherapeutin');
    expect(data.validatedAt).toBeInstanceOf(Date);
  });

  it.each([
    ['ohne Namen', { nameDe: '  ' }, /nameDe/],
    ['ohne Beschreibung', { descriptionDe: '' }, /descriptionDe/],
    ['unbekannte Körperregion', { bodyRegion: 'Ellenbogen' }, /bodyRegion/],
    ['unbekannter Übungstyp', { exerciseType: 'Yoga' }, /exerciseType/],
    ['unbekannte Position', { position: 'Kopfstand' }, /position/],
    ['unbekanntes Hilfsmittel', { equipment: ['Kettlebell'] }, /equipment/],
    ['Schwierigkeit außerhalb', { difficulty: 9 }, /difficulty/],
    ['Wiederholungen keine Ganzzahl', { defaultReps: 2.5 }, /defaultReps/],
    ['Haltezeit zu lang', { defaultHoldSeconds: 9999 }, /defaultHoldSeconds/],
    ['Video ohne https', { videoUrl: 'http://example.com/v.mp4' }, /videoUrl/],
    ['Video mit javascript:', { videoUrl: 'javascript:alert(1)' }, /videoUrl/],
  ])('lehnt ab: %s (400)', async (_label, patch, errorPattern) => {
    const res = await request(app).post('/api/v1/exercises').send({ ...validBody, ...patch });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(errorPattern);
    expect(prisma.exercise.create).not.toHaveBeenCalled();
  });
});

// ── Bearbeiten ──────────────────────────────────────────────────────────────

describe('PUT /api/v1/exercises/:id — praxiseigene Übung bearbeiten', () => {
  it('sucht nur unter den eigenen praxiseigenen Übungen (fremde/System → 404)', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(null);

    const res = await request(app).put(`/api/v1/exercises/${foreignExercise.id}`).send(validBody);

    expect(res.status).toBe(404);
    expect(prisma.exercise.findFirst).toHaveBeenCalledWith({
      where: { id: foreignExercise.id, isSystem: false, practiceId: PRACTICE_A },
    });
    expect(prisma.exercise.update).not.toHaveBeenCalled();
  });

  it('hebt die Freigabe bei inhaltlicher Änderung ohne erneute Bestätigung auf', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(ownExercise as any);
    vi.mocked(prisma.exercise.update).mockResolvedValue(ownExercise as any);

    const res = await request(app)
      .put(`/api/v1/exercises/${ownExercise.id}`)
      .send({ ...validBody, defaultReps: 15 });

    expect(res.status).toBe(200);
    const { data } = vi.mocked(prisma.exercise.update).mock.calls[0][0] as any;
    expect(data).toMatchObject({ defaultReps: 15, isValidated: false, validatedBy: null });
  });
});

// ── Löschen ─────────────────────────────────────────────────────────────────

describe('DELETE /api/v1/exercises/:id', () => {
  it('verweigert das Löschen einer bereits verordneten Übung (409)', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(ownExercise as any);
    vi.mocked(prisma.programExercise.count).mockResolvedValue(2);
    vi.mocked(prisma.sessionLog.count).mockResolvedValue(0);

    const res = await request(app).delete(`/api/v1/exercises/${ownExercise.id}`);

    expect(res.status).toBe(409);
    expect(prisma.exercise.delete).not.toHaveBeenCalled();
  });

  it('verweigert das Löschen einer Übung, die in einer Vorlage steckt (409)', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(ownExercise as any);
    vi.mocked(prisma.programExercise.count).mockResolvedValue(0);
    vi.mocked(prisma.sessionLog.count).mockResolvedValue(0);
    vi.mocked(prisma.programTemplateItem.count).mockResolvedValue(1);

    const res = await request(app).delete(`/api/v1/exercises/${ownExercise.id}`);

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Vorlage/);
    expect(prisma.exercise.delete).not.toHaveBeenCalled();
  });

  it('löscht eine unbenutzte eigene Übung samt ihrer Anpassungen (204)', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(ownExercise as any);
    vi.mocked(prisma.programExercise.count).mockResolvedValue(0);
    vi.mocked(prisma.sessionLog.count).mockResolvedValue(0);

    const res = await request(app).delete(`/api/v1/exercises/${ownExercise.id}`);

    expect(res.status).toBe(204);
    expect(prisma.exerciseAdaptation.deleteMany).toHaveBeenCalledWith({ where: { exerciseId: ownExercise.id } });
    expect(prisma.exercise.delete).toHaveBeenCalledWith({ where: { id: ownExercise.id } });
  });

  it('fremde Übung → 404', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(null);

    const res = await request(app).delete(`/api/v1/exercises/${foreignExercise.id}`);

    expect(res.status).toBe(404);
    expect(prisma.exercise.delete).not.toHaveBeenCalled();
  });
});

// ── Freigabe ────────────────────────────────────────────────────────────────

describe('PUT /api/v1/exercises/:id/validation — praxiseigene Übung', () => {
  it('Therapeutin darf eine Übung der eigenen Praxis freigeben', async () => {
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue({ ...ownExercise, isValidated: false } as any);
    vi.mocked(prisma.exercise.update).mockResolvedValue(ownExercise as any);

    const res = await request(app)
      .put(`/api/v1/exercises/${ownExercise.id}/validation`)
      .send({ isValidated: true, validatedBy: 'Anna Schmidt, Physiotherapeutin' });

    expect(res.status).toBe(200);
    expect(prisma.exercise.update).toHaveBeenCalled();
  });

  it('Übung einer fremden Praxis → 404, auch für admin', async () => {
    mockSession(PRACTICE_A, 'admin');
    vi.mocked(prisma.exercise.findFirst).mockResolvedValue(null);

    const res = await request(app)
      .put(`/api/v1/exercises/${foreignExercise.id}/validation`)
      .send({ isValidated: true, validatedBy: 'Dr. X' });

    expect(res.status).toBe(404);
    expect(prisma.exercise.update).not.toHaveBeenCalled();
  });
});

// ── Mission-kritisch: Verordnen einer fremden Praxisübung ───────────────────

describe('POST /api/v1/programs — Mandantentrennung bei praxiseigenen Übungen (mission critical)', () => {
  beforeEach(() => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'patient-1', practiceId: PRACTICE_A } as any);
    vi.mocked(prisma.exerciseAdaptation.findMany).mockResolvedValue([]);
  });

  it('lehnt eine Übung von Praxis B ab, wenn Praxis A sie verordnen will', async () => {
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([foreignExercise] as any);

    const res = await request(app)
      .post('/api/v1/programs')
      .send({
        patientId: 'patient-1',
        name: 'Knie',
        items: [{ exerciseId: foreignExercise.id, sets: 3, reps: 10, frequencyPerWeek: 3 }],
      });

    expect(res.status).toBe(400);
    // Gleiche Meldung wie bei unbekannten IDs — verrät nichts über Praxis B.
    expect(res.body.error).toBe('Eine oder mehrere exerciseIds sind ungültig');
    expect(mockTx.exerciseProgram.create).not.toHaveBeenCalled();
  });

  it('erlaubt die eigene Praxisübung', async () => {
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([ownExercise] as any);
    mockTx.exerciseProgram.create.mockResolvedValue({
      id: 'prog-1',
      startDate: new Date(),
      endDate: null,
      status: 'active',
      items: [],
      patient: { id: 'patient-1', name: 'P' },
    });

    const res = await request(app)
      .post('/api/v1/programs')
      .send({
        patientId: 'patient-1',
        name: 'Knie',
        items: [{ exerciseId: ownExercise.id, sets: 3, reps: 10, frequencyPerWeek: 3 }],
      });

    expect(res.status).toBe(201);
    expect(mockTx.exerciseProgram.create).toHaveBeenCalled();
  });

  it('PUT /programs/:id/items lehnt eine Übung von Praxis B ebenso ab', async () => {
    vi.mocked(prisma.exerciseProgram.findFirst).mockResolvedValue({ id: 'prog-1' } as any);
    vi.mocked(prisma.exercise.findMany).mockResolvedValue([foreignExercise] as any);

    const res = await request(app)
      .put('/api/v1/programs/prog-1/items')
      .send({ items: [{ exerciseId: foreignExercise.id, sets: 3, reps: 10, frequencyPerWeek: 3 }] });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Eine oder mehrere exerciseIds sind ungültig');
  });
});
