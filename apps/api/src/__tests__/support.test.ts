import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

// Hilfe & Kontakt: Problem-Meldungen von Therapeut:innen und aus dem Portal.

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    patient: { findUnique: vi.fn() },
    supportReport: { create: vi.fn(), findMany: vi.fn(), groupBy: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock('../lib/auth.js', () => ({
  auth: { handler: vi.fn(), api: { getSession: vi.fn() } },
}));

vi.mock('better-auth/node', () => ({
  toNodeHandler: vi.fn(function () {
    return function (_req: unknown, _res: unknown, next?: () => void) {
      next?.();
    };
  }),
  fromNodeHeaders: vi.fn(function (h: unknown) { return h; }),
}));

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn(() => ({ sendMail })) },
}));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function (this: Record<string, unknown>) {
    this.messages = { create: vi.fn() };
  }),
}));

import { prisma } from '../lib/prisma.js';
import { auth } from '../lib/auth.js';
import { app } from '../app.js';
import { sanitizePagePath, sanitizeTechInfo } from '../lib/support.js';
import { buildNotifyMail, resetTransporterForTests } from '../lib/supportNotify.js';

const valid = {
  category: 'bug',
  area: 'Programm-Builder',
  message: 'Beim Speichern erscheint eine Fehlermeldung.',
  includeTechInfo: true,
  techInfo: { page: '/programs/abc/edit?x=1', userAgent: 'Safari', secret: 'nope' },
};

function mockUser(email = 'konto@praxis.de') {
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'u-1', email, name: 'T', practiceId: 'pr-1', role: 'admin' },
    session: { token: 'tok' },
  } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetTransporterForTests();
  delete process.env.SMTP_HOST;
  delete process.env.SUPPORT_NOTIFY_EMAIL;
  process.env.SUPPORT_STAFF_EMAILS = 'team@physiopilot.de';
  vi.mocked(auth.api.getSession).mockResolvedValue({
    user: { id: 'u-1', email: 'konto@praxis.de', name: 'T', practiceId: 'pr-1', role: 'therapist' },
    session: { token: 'tok' },
  } as any);
  vi.mocked(prisma.supportReport.create).mockResolvedValue({ id: 'r-1', createdAt: new Date(), practice: { name: 'Praxis A' } } as any);
});

describe('POST /api/v1/support', () => {
  it('speichert die Meldung mit Konto-E-Mail und bereinigten Technik-Infos', async () => {
    const res = await request(app).post('/api/v1/support').send({ ...valid, replyEmail: 'fremd@x.de' });
    expect(res.status).toBe(201);
    const data = vi.mocked(prisma.supportReport.create).mock.calls[0][0].data;
    expect(data).toMatchObject({
      source: 'therapist',
      category: 'bug',
      area: 'Programm-Builder',
      replyEmail: 'konto@praxis.de',
      practiceId: 'pr-1',
      userId: 'u-1',
      techInfo: { page: '/programs/abc/edit', userAgent: 'Safari' },
    });
    expect((data.techInfo as Record<string, unknown>).secret).toBeUndefined();
  });

  it('lässt Technik-Infos weg, wenn nicht angehakt', async () => {
    await request(app).post('/api/v1/support').send({ ...valid, includeTechInfo: false });
    expect(vi.mocked(prisma.supportReport.create).mock.calls[0][0].data.techInfo).toBeUndefined();
  });

  it.each([
    [{ category: 'spam' }],
    [{ message: 'kurz' }],
    [{ message: 'x'.repeat(4001) }],
    [{ area: 'Admin-Konsole' }],
  ])('lehnt ungültige Eingaben ab: %j', async (patch) => {
    const res = await request(app).post('/api/v1/support').send({ ...valid, ...patch });
    expect(res.status).toBe(400);
    expect(prisma.supportReport.create).not.toHaveBeenCalled();
  });

  it('verlangt eine Anmeldung', async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null as any);
    const res = await request(app).post('/api/v1/support').send(valid);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/p/:token/support', () => {
  it('speichert nur die Praxis, keine Patient:in, und entfernt den Token aus dem Pfad', async () => {
    vi.mocked(prisma.patient.findUnique).mockResolvedValue({ practiceId: 'pr-1', magicLinkExpiresAt: null } as any);
    const res = await request(app).post('/api/v1/p/geheim123/support').send({
      message: 'Das Video lädt nicht auf meinem Handy.',
      includeTechInfo: true,
      techInfo: { page: '/p/geheim123' },
    });
    expect(res.status).toBe(201);
    const data = vi.mocked(prisma.supportReport.create).mock.calls[0][0].data;
    expect(data).toMatchObject({ source: 'patient', category: 'bug', area: 'Patientenportal (Link)', practiceId: 'pr-1' });
    expect(JSON.stringify(data)).not.toContain('geheim123');
    expect(data).not.toHaveProperty('userId');
  });

  it('lehnt ungültige oder abgelaufene Links ab', async () => {
    vi.mocked(prisma.patient.findUnique).mockResolvedValue({ practiceId: 'pr-1', magicLinkExpiresAt: new Date(0) } as any);
    const res = await request(app).post('/api/v1/p/alt/support').send({ message: 'Seite hängt beim Laden.' });
    expect(res.status).toBe(404);
    expect(prisma.supportReport.create).not.toHaveBeenCalled();
  });
});

describe('sanitize', () => {
  it('entfernt Magic-Link-Tokens, Query und Hash', () => {
    expect(sanitizePagePath('/p/abc/x?token=1#h')).toBe('/p/[link]/x');
    expect(sanitizePagePath('/patients/1')).toBe('/patients/1');
  });
  it('ignoriert Nicht-Objekte', () => {
    expect(sanitizeTechInfo('x')).toBeNull();
    expect(sanitizeTechInfo([])).toBeNull();
  });
});

describe('E-Mail-Benachrichtigung', () => {
  it('verschickt nichts ohne SMTP-Konfiguration', async () => {
    const res = await request(app).post('/api/v1/support').send(valid);
    expect(res.status).toBe(201);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('schickt die Meldung mit Reply-To an die Support-Adresse', async () => {
    process.env.SMTP_HOST = 'smtp.test';
    process.env.SUPPORT_NOTIFY_EMAIL = 'support@physiopilot.de';
    sendMail.mockResolvedValue({});
    await request(app).post('/api/v1/support').send(valid);
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledTimes(1));
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('support@physiopilot.de');
    expect(mail.replyTo).toBe('konto@praxis.de');
    expect(mail.subject).toContain('Programm-Builder');
    expect(mail.text).toContain('Praxis A');
  });

  it('lässt die Meldung gelingen, auch wenn der Versand scheitert', async () => {
    process.env.SMTP_HOST = 'smtp.test';
    process.env.SUPPORT_NOTIFY_EMAIL = 'support@physiopilot.de';
    sendMail.mockRejectedValue(new Error('SMTP down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/api/v1/support').send(valid);
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    spy.mockRestore();
  });

  it('Portal-Meldungen haben kein Reply-To', () => {
    const mail = buildNotifyMail({ id: 'x', source: 'patient', category: 'bug', area: null, message: 'm', replyEmail: null, practiceName: null, techInfo: null });
    expect(mail.replyTo).toBeUndefined();
    expect(mail.text).toContain('Patientenportal');
  });
});

describe('Support-Übersicht', () => {
  it('ist für Praxis-Admins gesperrt (Rolle admin reicht nicht)', async () => {
    mockUser('chefin@praxis.de');
    expect((await request(app).get('/api/v1/support/reports')).status).toBe(403);
    expect((await request(app).patch('/api/v1/support/reports/r-1').send({ status: 'done' })).status).toBe(403);
    expect(prisma.supportReport.findMany).not.toHaveBeenCalled();
  });

  it('listet Meldungen für das Support-Team mit Filtern und Zählern', async () => {
    mockUser('Team@PhysioPilot.de');
    vi.mocked(prisma.supportReport.findMany).mockResolvedValue([{ id: 'r-1', status: 'open', practice: { name: 'Praxis A' } }] as any);
    vi.mocked(prisma.supportReport.groupBy).mockResolvedValue([{ status: 'open', _count: { _all: 3 } }] as any);
    const res = await request(app).get('/api/v1/support/reports?status=open&source=hacker');
    expect(res.status).toBe(200);
    expect(res.body.reports[0]).toMatchObject({ id: 'r-1', practiceName: 'Praxis A' });
    expect(res.body.counts).toEqual({ open: 3 });
    expect(res.body.nextCursor).toBeNull();
    expect(vi.mocked(prisma.supportReport.findMany).mock.calls[0][0]!.where).toEqual({ status: 'open' });
  });

  it('ändert den Status und prüft ihn', async () => {
    mockUser('team@physiopilot.de');
    vi.mocked(prisma.supportReport.updateMany).mockResolvedValue({ count: 1 });
    expect((await request(app).patch('/api/v1/support/reports/r-1').send({ status: 'done' })).status).toBe(200);
    expect((await request(app).patch('/api/v1/support/reports/r-1').send({ status: 'weg' })).status).toBe(400);
    vi.mocked(prisma.supportReport.updateMany).mockResolvedValue({ count: 0 });
    expect((await request(app).patch('/api/v1/support/reports/nix').send({ status: 'done' })).status).toBe(404);
  });

  it('/me meldet isSupportStaff', async () => {
    mockUser('team@physiopilot.de');
    expect((await request(app).get('/api/v1/auth/me')).body.user.isSupportStaff).toBe(true);
    mockUser('chefin@praxis.de');
    expect((await request(app).get('/api/v1/auth/me')).body.user.isSupportStaff).toBe(false);
  });
});
