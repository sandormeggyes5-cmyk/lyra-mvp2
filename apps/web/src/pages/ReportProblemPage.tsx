import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api/client.ts';
import { AppLayout } from '../components/layout/AppLayout.tsx';
import { Button } from '../components/ui/Button.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { SUPPORT_AREAS, SUPPORT_EMAIL, areaForPath, collectTechInfo } from '../lib/support.ts';

// Hilfe & Kontakt → Problem melden (Design-Artboard „Problem melden“).
// Gespeichert über POST /api/v1/support; die Antwort-E-Mail nimmt der Server
// aus der Sitzung.

const CATEGORIES = [
  { value: 'bug', title: 'Etwas funktioniert nicht', hint: 'Fehler, falsche Anzeige' },
  { value: 'question', title: 'Ich habe eine Frage', hint: 'zur Bedienung' },
  { value: 'idea', title: 'Idee / Wunsch', hint: 'Verbesserungsvorschlag' },
] as const;

const PLACEHOLDER: Record<string, string> = {
  bug: 'z. B. Beim Speichern des Programms erscheint eine Fehlermeldung …',
  question: 'z. B. Wie übernehme ich eine Vorlage für mehrere Patient:innen?',
  idea: 'z. B. Es wäre hilfreich, wenn …',
};

export function ReportProblemPage() {
  const { user } = useAuth();
  // Von wo aus „Problem melden“ geöffnet wurde (AppLayout gibt das mit).
  const from = (useLocation().state as { from?: string } | null)?.from ?? '';

  const [category, setCategory] = useState<string>('bug');
  const [area, setArea] = useState<string>(areaForPath(from));
  const [message, setMessage] = useState('');
  const [includeTechInfo, setIncludeTechInfo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (message.trim().length < 10) {
      setError('Bitte beschreiben Sie das Problem in mindestens 10 Zeichen.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.post('/api/v1/support', {
        category,
        area,
        message,
        includeTechInfo,
        techInfo: includeTechInfo ? collectTechInfo(from || window.location.pathname) : undefined,
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Senden fehlgeschlagen. Bitte versuchen Sie es erneut.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppLayout>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <nav aria-label="Brotkrümel" className="flex items-center gap-2 text-body-sm text-neutral-500">
            <Link to="/hilfe" className="text-primary-700 hover:underline">Hilfe &amp; Kontakt</Link>
            <span aria-hidden="true">/</span>
            <span>Problem melden</span>
          </nav>
          <h1 className="font-display text-headline text-neutral-900">Problem melden</h1>
          <p className="text-body text-neutral-600 max-w-2xl">Beschreiben Sie kurz, was passiert ist. Je genauer, desto schneller können wir helfen.</p>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {sent ? (
            <div role="status" className="flex-1 w-full bg-white border border-neutral-200 rounded-xl p-8 flex flex-col gap-3">
              <h2 className="font-display text-subhead text-neutral-900">Danke – Ihre Meldung ist angekommen.</h2>
              <p className="text-body-sm text-neutral-600">
                Wir melden uns an <strong className="text-neutral-900">{user?.email}</strong>.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link to="/hilfe" className="inline-flex min-h-[44px] items-center rounded-md border border-neutral-300 px-4 text-button text-neutral-700 hover:bg-neutral-50">
                  Zurück zur Hilfe
                </Link>
                <Button variant="ghost" onClick={() => { setSent(false); setMessage(''); }}>Weitere Meldung</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex-1 min-w-0 w-full bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 flex flex-col gap-6">
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 text-body-sm font-semibold text-neutral-900">Worum geht es?</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  {CATEGORIES.map(c => {
                    const active = category === c.value;
                    return (
                      <label
                        key={c.value}
                        className={`flex gap-2.5 items-start p-4 rounded-xl cursor-pointer focus-within:ring-2 focus-within:ring-primary-500 ${
                          active ? 'border-2 border-primary-600 bg-primary-50' : 'border border-neutral-300 hover:bg-neutral-50'
                        }`}
                      >
                        <input type="radio" name="category" value={c.value} checked={active} onChange={() => setCategory(c.value)} className="mt-1 accent-primary-600" />
                        <span className="flex flex-col gap-0.5">
                          <span className={`text-body-sm font-semibold ${active ? 'text-primary-800' : 'text-neutral-900'}`}>{c.title}</span>
                          <span className={`text-xs ${active ? 'text-primary-800' : 'text-neutral-500'}`}>{c.hint}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <label className="flex flex-col gap-2 text-body-sm font-semibold text-neutral-900">
                Wo ist es passiert?
                <select
                  value={area}
                  onChange={e => setArea(e.target.value)}
                  className="min-h-[44px] rounded-md border border-neutral-300 bg-white px-3 text-body font-normal text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {SUPPORT_AREAS.map(a => <option key={a}>{a}</option>)}
                </select>
              </label>

              <label className="flex flex-col gap-2 text-body-sm font-semibold text-neutral-900">
                Was ist passiert?
                <textarea
                  rows={6}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  maxLength={4000}
                  placeholder={PLACEHOLDER[category]}
                  aria-describedby="privacy-hint"
                  className="rounded-md border border-neutral-300 px-3 py-3 text-body font-normal text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-y"
                />
              </label>

              <div id="privacy-hint" className="flex gap-3 items-start rounded-xl bg-primary-50 p-4 text-body-sm text-primary-800">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="flex-shrink-0">
                  <circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" />
                </svg>
                <span>
                  Bitte <strong>keine Patientennamen oder Gesundheitsdaten</strong> in die Beschreibung schreiben.
                  Wenn es um eine bestimmte Person geht, reicht „Patientin aus meiner Liste“.
                </span>
              </div>

              <label className="flex gap-2.5 items-start text-body-sm text-neutral-900">
                <input type="checkbox" checked={includeTechInfo} onChange={e => setIncludeTechInfo(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-primary-600" />
                <span>
                  Technische Infos mitsenden <span className="text-neutral-500">– aktuelle Seite, Browser, Uhrzeit. Keine Patientendaten.</span>
                </span>
              </label>

              {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-4">
                <span className="text-body-sm text-neutral-500">
                  Antwort geht an <strong className="text-neutral-900">{user?.email}</strong>
                </span>
                <Button type="submit" loading={busy} className="min-h-[48px] px-7 rounded-lg">Meldung senden</Button>
              </div>
            </form>
          )}

          <aside className="w-full lg:w-72 flex-shrink-0 flex flex-col gap-4">
            {SUPPORT_EMAIL && (
              <div className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col gap-2">
                <h2 className="text-body font-semibold text-neutral-900">Lieber direkt per E-Mail?</h2>
                <p className="text-body-sm text-neutral-500">Schreiben Sie an</p>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-body font-semibold text-primary-700 break-all">{SUPPORT_EMAIL}</a>
              </div>
            )}
            <div className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col gap-3">
              <h2 className="text-body font-semibold text-neutral-900">Das hilft uns beim Beheben</h2>
              <ul className="list-disc pl-5 flex flex-col gap-2 text-body-sm text-neutral-600">
                <li>Was Sie gerade tun wollten</li>
                <li>Was stattdessen passiert ist</li>
                <li>Ob es jedes Mal passiert</li>
                <li>Der genaue Wortlaut der Fehlermeldung</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
