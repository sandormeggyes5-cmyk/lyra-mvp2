import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client.ts';
import { AppLayout } from '../components/layout/AppLayout.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Spinner } from '../components/ui/Spinner.tsx';

// Support-Übersicht: alle Problem-Meldungen aller Praxen. Nur für das
// PhysioPilot-Team (SUPPORT_STAFF_EMAILS in der API-.env), nicht für
// Praxis-Admins — die Route ist in App.tsx entsprechend abgesichert, die API
// prüft zusätzlich selbst.

type Status = 'open' | 'in_progress' | 'done';

interface SupportReport {
  id: string;
  source: 'therapist' | 'patient';
  category: string;
  area: string | null;
  message: string;
  replyEmail: string | null;
  techInfo: Record<string, string> | null;
  status: Status;
  createdAt: string;
  practiceName: string | null;
}

interface ListResponse {
  reports: SupportReport[];
  nextCursor: string | null;
  counts: Partial<Record<Status, number>>;
}

const STATUS: { value: Status; label: string; tone: string }[] = [
  { value: 'open', label: 'Offen', tone: 'bg-warning-tint text-warning' },
  { value: 'in_progress', label: 'In Arbeit', tone: 'bg-primary-50 text-primary-800' },
  { value: 'done', label: 'Erledigt', tone: 'bg-success-tint text-success' },
];

const CATEGORY_LABEL: Record<string, string> = {
  bug: 'Funktioniert nicht',
  question: 'Frage',
  idea: 'Idee / Wunsch',
};

const TECH_LABEL: Record<string, string> = {
  page: 'Seite',
  userAgent: 'Browser',
  viewport: 'Fenster',
  language: 'Sprache',
  clientTime: 'Uhrzeit (Gerät)',
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
}

function ReportCard({ report, onStatus }: { report: SupportReport; onStatus: (id: string, s: Status) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [showTech, setShowTech] = useState(false);
  const status = STATUS.find(s => s.value === report.status) ?? STATUS[0]!;

  async function change(s: Status) {
    setBusy(true);
    try { await onStatus(report.id, s); } finally { setBusy(false); }
  }

  return (
    <li className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-semibold ${status.tone}`}>{status.label}</span>
        <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700">{CATEGORY_LABEL[report.category] ?? report.category}</span>
        <span className="rounded-full border border-neutral-200 px-2 py-0.5 text-neutral-600">
          {report.source === 'patient' ? 'Patientenportal' : 'Therapeut:in'}
        </span>
        {report.area && <span className="text-neutral-500">· {report.area}</span>}
        <span className="ml-auto text-neutral-500">{formatDate(report.createdAt)}</span>
      </div>

      <p className="text-body text-neutral-900 whitespace-pre-wrap break-words">{report.message}</p>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-body-sm text-neutral-600">
        <span>Praxis: <strong className="text-neutral-900">{report.practiceName ?? '–'}</strong></span>
        {report.replyEmail ? (
          <a
            href={`mailto:${report.replyEmail}?subject=${encodeURIComponent('Ihre Meldung bei PhysioPilot')}`}
            className="text-primary-700 font-semibold hover:underline"
          >
            Antworten an {report.replyEmail}
          </a>
        ) : (
          <span className="text-neutral-500">Keine Antwortadresse</span>
        )}
        {report.techInfo && (
          <button type="button" onClick={() => setShowTech(v => !v)} aria-expanded={showTech} className="text-primary-700 hover:underline">
            {showTech ? 'Technische Infos ausblenden' : 'Technische Infos'}
          </button>
        )}
      </div>

      {showTech && report.techInfo && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-neutral-50 p-3 text-xs">
          {Object.entries(report.techInfo).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-neutral-500">{TECH_LABEL[k] ?? k}</dt>
              <dd className="text-neutral-800 break-all font-mono">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
        {STATUS.filter(s => s.value !== report.status).map(s => (
          <Button key={s.value} variant="secondary" disabled={busy} onClick={() => change(s.value)} className="text-xs">
            {s.value === 'done' ? 'Als erledigt markieren' : s.value === 'in_progress' ? 'In Arbeit nehmen' : 'Wieder öffnen'}
          </Button>
        ))}
      </div>
    </li>
  );
}

export function SupportInboxPage() {
  const [filter, setFilter] = useState<Status | 'all'>('open');
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const query = useCallback((cursor?: string) => {
    const p = new URLSearchParams();
    if (filter !== 'all') p.set('status', filter);
    if (cursor) p.set('cursor', cursor);
    return api.get<ListResponse>(`/api/v1/support/reports?${p}`);
  }, [filter]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    query()
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setError(e instanceof ApiError ? e.message : 'Laden fehlgeschlagen.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [query]);

  async function loadMore() {
    if (!data?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await query(data.nextCursor);
      setData({ ...next, reports: [...data.reports, ...next.reports] });
    } finally {
      setLoadingMore(false);
    }
  }

  async function updateStatus(id: string, status: Status) {
    await api.patch(`/api/v1/support/reports/${id}`, { status });
    setData(d => {
      if (!d) return d;
      const old = d.reports.find(r => r.id === id)?.status;
      const counts = { ...d.counts };
      if (old) counts[old] = Math.max(0, (counts[old] ?? 1) - 1);
      counts[status] = (counts[status] ?? 0) + 1;
      // Im Statusfilter verschwindet die Meldung aus der Liste.
      const reports = filter === 'all'
        ? d.reports.map(r => (r.id === id ? { ...r, status } : r))
        : d.reports.filter(r => r.id !== id);
      return { ...d, reports, counts };
    });
  }

  const total = data ? Object.values(data.counts).reduce((a, b) => a + (b ?? 0), 0) : 0;
  const tabs: { value: Status | 'all'; label: string; count: number }[] = [
    ...STATUS.map(s => ({ value: s.value, label: s.label, count: data?.counts[s.value] ?? 0 })),
    { value: 'all', label: 'Alle', count: total },
  ];

  return (
    <AppLayout>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-headline text-neutral-900">Support-Meldungen</h1>
          <p className="text-body text-neutral-600 max-w-2xl">
            Alle Meldungen aus „Problem melden“ – von Therapeut:innen und aus dem Patientenportal. Nur für das PhysioPilot-Team sichtbar.
          </p>
        </header>

        <div role="tablist" aria-label="Status" className="flex flex-wrap gap-2">
          {tabs.map(t => (
            <button
              key={t.value}
              role="tab"
              aria-selected={filter === t.value}
              onClick={() => setFilter(t.value)}
              className={`min-h-[40px] rounded-full px-4 text-body-sm font-semibold transition-colors duration-base ${
                filter === t.value ? 'bg-primary-600 text-white' : 'bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              {t.label} <span className={filter === t.value ? 'text-primary-100' : 'text-neutral-500'}>{t.count}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <Spinner />
        ) : error ? (
          <p role="alert" className="text-body-sm text-danger">{error}</p>
        ) : !data || data.reports.length === 0 ? (
          <p className="rounded-xl bg-white border border-neutral-200 p-8 text-center text-body-sm text-neutral-500">
            Keine Meldungen in dieser Ansicht.
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {data.reports.map(r => <ReportCard key={r.id} report={r} onStatus={updateStatus} />)}
            </ul>
            {data.nextCursor && (
              <Button variant="secondary" onClick={loadMore} loading={loadingMore} className="self-center">Weitere laden</Button>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
