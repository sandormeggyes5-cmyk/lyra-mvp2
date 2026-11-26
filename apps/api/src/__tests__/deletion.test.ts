import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

// Ein „Transaktions-Client“, der jeden Aufruf als `modell.methode` protokolliert.
const calls = vi.hoisted(() => [] as { op: string; args: unknown }[]);
const tx = vi.hoisted(() => {
  const models = [
    'patient', 'exerciseProgram', 'sessionLog', 'programSnapshot', 'programExercise',
    'chatMessage', 'patientConsentEvent', 'user', 'programTemplate', 'exerciseAdaptation',
    'exercise', 'supportReport', 'practice',
  ];
  const client: Record<string, Record<string, (args: unknown) => Promise<unknown>>> = {};
  for (const m of models) {
    client[m] = new Proxy({}, {
      get: (_t, method: string) => async (args: unknown) => {
        calls.push({ op: `${m}.${method}`, args });
        if (method === 'findMany') {
          if (m === 'exerciseProgram') return [{ id: 'prog-1' }, { id: 'prog-2' }];
          if (m === 'patient') return [{ id: 'pat-1' }, { id: 'pat-2' }];
          if (m === 'user') return [{ id: 'user-1' }];
        }
        return {};
      },
    }) as Record<string, (args: unknown) => Promise<unknown>>;
  }
  return client;
});

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    patient: { findFirst: vi.fn() },
    $transaction: vi.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
  },
}));
vi.mock('../lib/auth.js', () => ({ auth: { handler: vi.fn(), api: { getSession: vi.fn() } } }));
vi.mock('better-auth/node', () => ({
  toNodeHandler: vi.fn(function () {
    return function (_req: unknown, _res: unknown, next?: () => void) { next?.(); };
  }),
  fromNodeHeaders: vi.fn(function (h: unknown) { return h; }),
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function (this: Record<string, unknown>) { this.messages = { create: vi.fn() }; }),
}));

import { prisma } from '../lib/prisma.js';
import { auth } from '../lib/auth.js';
import { app } from '../app.js';
import { deletePatientData, deletePracticeData } from '../lib/deletion.js';

const ops = () => calls.map(c => c.op);

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'therapist-1', email: 't@praxis.de', name: 'T', practiceId: 'practice-A', role: 'therapist' },
    session: { token: 'tok' },
  } as any);
});

describe('deletePatientData', () => {
  it('löscht alle abhängigen Daten vor der Patient:in', async () => {
    await deletePatientData(tx as any, 'pat-1');
    expect(ops()).toEqual([
      'exerciseProgram.findMany',
      'sessionLog.deleteMany',
      'programSnapshot.deleteMany',
      'programExercise.deleteMany',
      'exerciseProgram.deleteMany',
      'chatMessage.deleteMany',
      'patientConsentEvent.deleteMany',
      'patient.delete',
    ]);
    expect(calls[1].args).toEqual({ where: { programId: { in: ['prog-1', 'prog-2'] } } });
    expect(calls[5].args).toEqual({ where: { patientId: 'pat-1' } });
  });
});

describe('deletePracticeData', () => {
  it('löscht alle Patient:innen, dann Praxisinhalte, Benutzer und zuletzt die Praxis', async () => {
    await deletePracticeData(tx as any, 'practice-A');
    const o = ops();
    expect(o.filter(x => x === 'patient.delete')).toHaveLength(2);
    expect(o.indexOf('user.deleteMany')).toBeGreaterThan(o.lastIndexOf('patient.delete'));
    expect(o.at(-1)).toBe('practice.delete');
    for (const op of ['programTemplate.deleteMany', 'exerciseAdaptation.deleteMany', 'exercise.deleteMany', 'supportReport.deleteMany']) {
      expect(o).toContain(op);
    }
  });
});

describe('DELETE /api/v1/patients/:id', () => {
  it('gibt 404 zurück und löscht nichts, wenn die Patient:in nicht zur eigenen Praxis gehört', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null);

    const res = await request(app).delete('/api/v1/patients/pat-fremd');

    expect(res.status).toBe(404);
    expect(prisma.patient.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'pat-fremd', practiceId: 'practice-A' },
    }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('löscht die Patient:in in einer Transaktion und antwortet mit 204', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'pat-1' } as any);

    const res = await request(app).delete('/api/v1/patients/pat-1');

    expect(res.status).toBe(204);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(ops().at(-1)).toBe('patient.delete');
  });

  it('verlangt eine Anmeldung', async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
    const res = await request(app).delete('/api/v1/patients/pat-1');
    expect(res.status).toBe(401);
  });
});
