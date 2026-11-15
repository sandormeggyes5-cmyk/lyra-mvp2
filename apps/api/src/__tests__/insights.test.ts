import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

// Praxis-Auswertung (TASK_VORLAGEN.md, Teil C1).

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    exerciseProgram: { findMany: vi.fn() },
    programTemplate: { findMany: vi.fn() },
    programSnapshot: { findMany: vi.fn() },
    exercise: { findMany: vi.fn() },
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

const item = (exerciseId: string, reps = 10) => ({ exerciseId, sets: 3, reps, holdSeconds: null, frequencyPerWeek: 3 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 't-A', email: 't@a.de', name: 'T', practiceId: PRACTICE_A, role: 'therapist' },
    session: { token: 'tok' },
  } as any);
  vi.mocked(prisma.exerciseProgram.findMany).mockResolvedValue([
    { id: 'prog-geheim-1', sourceTemplateId: 'tpl-1', items: [item('squat'), item('bridge')] },
    { id: 'prog-geheim-2', sourceTemplateId: 'tpl-1', items: [item('squat', 12), item('bridge'), item('quad')] },
    { id: 'prog-geheim-3', sourceTemplateId: null, items: [item('neck')] },
  ] as any);
  vi.mocked(prisma.programTemplate.findMany).mockResolvedValue([
    { id: 'tpl-1', titleDe: 'Knie', phaseLabelDe: 'Phase 1', isSystem: false, archivedAt: null, items: [item('squat'), item('bridge'), item('tke')] },
  ] as any);
  vi.mocked(prisma.programSnapshot.findMany).mockResolvedValue([
    { programId: 'prog-geheim-1', snapshot: { items: [item('squat'), item('bridge')] } },
    { programId: 'prog-geheim-2', snapshot: { items: [item('squat', 12), item('bridge'), item('quad')] } },
    { programId: 'prog-geheim-1', snapshot: { items: [item('neck')] } }, // späterer Stand, wird ignoriert
  ] as any);
  vi.mocked(prisma.exercise.findMany).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('GET /api/v1/insights/practice', () => {
  it('wertet nur Programme der eigenen Praxis aus', async () => {
    await request(app).get('/api/v1/insights/practice');

    const { where } = vi.mocked(prisma.exerciseProgram.findMany).mock.calls[0][0] as any;
    expect(where).toEqual({ patient: { practiceId: PRACTICE_A } });
    const exerciseWhere = (vi.mocked(prisma.exercise.findMany).mock.calls[0][0] as any).where;
    expect(exerciseWhere.OR).toEqual([{ isSystem: true }, { practiceId: PRACTICE_A }]);
    const templateWhere = (vi.mocked(prisma.programTemplate.findMany).mock.calls[0][0] as any).where;
    expect(templateWhere.OR).toEqual([{ isSystem: true }, { practiceId: PRACTICE_A }]);
  });

  it('liefert Kombinationen, Top-Übungen und Abweichungen bei der Übernahme', async () => {
    const res = await request(app).get('/api/v1/insights/practice');

    expect(res.status).toBe(200);
    expect(res.body.programCount).toBe(3);
    expect(res.body.bundles[0]).toMatchObject({ exerciseIds: ['bridge', 'squat'], programCount: 2 });
    expect(res.body.topExercises[0].programCount).toBe(2);
    const [usage] = res.body.templateUsage;
    expect(usage).toMatchObject({ uses: 2, template: { id: 'tpl-1', titleDe: 'Knie' } });
    expect(usage.removed).toEqual([{ exerciseId: 'tke', programCount: 2 }]);
    expect(usage.added).toEqual([{ exerciseId: 'quad', programCount: 1 }]);
    expect(usage.doseChanged).toEqual([{ exerciseId: 'squat', programCount: 1 }]);
  });

  it('enthält keine Programm- oder Patientenbezüge in der Antwort', async () => {
    const res = await request(app).get('/api/v1/insights/practice');

    const body = JSON.stringify(res.body);
    expect(body).not.toContain('prog-geheim');
    expect(body).not.toMatch(/patient/i);
  });

  it('ist in production ohne Flag aus (404)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await request(app).get('/api/v1/insights/practice');
    expect(res.status).toBe(404);
    expect(prisma.exerciseProgram.findMany).not.toHaveBeenCalled();
  });
});
