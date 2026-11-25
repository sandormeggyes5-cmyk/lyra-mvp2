import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { requireAuth, type AuthRequest } from '../middleware/requireAuth.js';
import { parseSupportBody, SUPPORT_CATEGORIES } from '../lib/support.js';
import { notifySupport } from '../lib/supportNotify.js';
import { isSupportStaff } from '../lib/supportStaff.js';

// Hilfe & Kontakt → „Problem melden“ für Therapeut:innen. Die Antwort geht an
// die E-Mail des Kontos; die wird serverseitig aus der Sitzung genommen,
// nicht aus dem Formular.

const router = Router();
router.use(requireAuth);

export const SUPPORT_STATUSES = ['open', 'in_progress', 'done'] as const;

// POST /api/v1/support
router.post('/', async (req: Request, res: Response) => {
  const { id: userId, email, practiceId } = (req as AuthRequest).authUser;

  const parsed = parseSupportBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const { category, area, message, techInfo } = parsed.data;

  const report = await prisma.supportReport.create({
    data: {
      source: 'therapist',
      category,
      area,
      message,
      techInfo: techInfo ?? undefined,
      replyEmail: email,
      practiceId,
      userId,
    },
    select: { id: true, createdAt: true, practice: { select: { name: true } } },
  });

  // Nicht abwarten: Mailversand soll die Antwort nicht verzögern.
  void notifySupport({
    id: report.id,
    source: 'therapist',
    category,
    area,
    message,
    replyEmail: email,
    practiceName: report.practice?.name ?? null,
    techInfo,
  });

  res.status(201).json({ id: report.id, createdAt: report.createdAt });
});

// ── Support-Übersicht (nur PhysioPilot-Team, siehe lib/supportStaff.ts) ─────

function requireSupportStaff(req: Request, res: Response, next: NextFunction) {
  if (!isSupportStaff((req as AuthRequest).authUser.email)) {
    res.status(403).json({ error: 'Keine Berechtigung' });
    return;
  }
  next();
}

const PAGE_SIZE = 50;

// GET /api/v1/support/reports?status=open&source=patient&category=bug&cursor=<id>
router.get('/reports', requireSupportStaff, async (req: Request, res: Response) => {
  const { status, source, category, cursor } = req.query as Record<string, string | undefined>;

  const where: Prisma.SupportReportWhereInput = {
    ...(status && (SUPPORT_STATUSES as readonly string[]).includes(status) ? { status } : {}),
    ...(source === 'therapist' || source === 'patient' ? { source } : {}),
    ...(category && (SUPPORT_CATEGORIES as readonly string[]).includes(category) ? { category } : {}),
  };

  const [items, counts] = await Promise.all([
    prisma.supportReport.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true, source: true, category: true, area: true, message: true,
        replyEmail: true, techInfo: true, status: true, createdAt: true,
        practice: { select: { name: true } },
      },
    }),
    prisma.supportReport.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);

  const hasMore = items.length > PAGE_SIZE;
  const page = hasMore ? items.slice(0, PAGE_SIZE) : items;

  res.json({
    reports: page.map(({ practice, ...r }) => ({ ...r, practiceName: practice?.name ?? null })),
    nextCursor: hasMore ? page[page.length - 1]!.id : null,
    counts: Object.fromEntries(counts.map(c => [c.status, c._count._all])),
  });
});

// PATCH /api/v1/support/reports/:id  { status }
router.patch('/reports/:id', requireSupportStaff, async (req: Request, res: Response) => {
  const { status } = (req.body ?? {}) as { status?: unknown };
  if (typeof status !== 'string' || !(SUPPORT_STATUSES as readonly string[]).includes(status)) {
    res.status(400).json({ error: `status muss einer von ${SUPPORT_STATUSES.join(', ')} sein` });
    return;
  }
  const result = await prisma.supportReport.updateMany({ where: { id: req.params.id }, data: { status } });
  if (result.count === 0) {
    res.status(404).json({ error: 'Meldung nicht gefunden' });
    return;
  }
  res.json({ id: req.params.id, status });
});

export { router as supportRouter };
