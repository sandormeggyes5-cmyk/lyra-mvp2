import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { SUPPORT_EMAIL } from '../lib/support.ts';

// Hilfe & Kontakt für Therapeut:innen (Design „Hilfe & Kontakt – PhysioPilot
// & Kai“, Artboard „Hilfe-Seite“). Texte beschreiben nur, was die App heute
// tatsächlich kann — bitte beim Ändern von Funktionen mitpflegen.

const TOC = [
  { id: 'warum', label: 'Warum PhysioPilot' },
  { id: 'start', label: 'Erste Schritte' },
  { id: 'anleitungen', label: 'Anleitungen' },
  { id: 'faq', label: 'Häufige Fragen' },
  { id: 'kontakt', label: 'Kontakt' },
];

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-caption font-semibold uppercase tracking-wide text-primary-700">{children}</p>;
}

function Accordion({ title, badge, defaultOpen = false, children }: {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-neutral-200 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="w-full min-h-[52px] flex items-center justify-between gap-4 px-5 py-3 text-left text-body font-semibold text-neutral-900 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
      >
        <span className="flex items-center gap-2">
          {title}
          {badge && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600">{badge}</span>
          )}
        </span>
        <svg aria-hidden="true" className={`h-5 w-5 flex-shrink-0 text-neutral-500 transition-transform duration-base ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && <div className="px-5 pb-5 text-body-sm text-neutral-700">{children}</div>}
    </div>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="list-decimal pl-5 flex flex-col gap-1.5 leading-relaxed">
      {items.map(s => <li key={s}>{s}</li>)}
    </ol>
  );
}

export function HelpPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  return (
    <AppLayout>
      <div className="flex flex-col gap-8">
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-headline text-neutral-900">Hilfe &amp; Kontakt</h1>
          <p className="text-body text-neutral-600 max-w-2xl">
            Wofür PhysioPilot da ist, wie Sie es bedienen – und wie Sie uns erreichen, wenn etwas nicht funktioniert.
          </p>
        </header>

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {/* Inhaltsverzeichnis */}
          <nav aria-label="Auf dieser Seite" className="lg:sticky lg:top-24 lg:w-52 flex-shrink-0 flex lg:flex-col flex-wrap gap-1">
            <span className="hidden lg:block text-caption font-semibold uppercase tracking-wide text-neutral-500 px-3 mb-1">Auf dieser Seite</span>
            {TOC.map(t => (
              <a key={t.id} href={`#${t.id}`} className="rounded-md px-3 py-2 text-body-sm text-neutral-600 hover:bg-primary-50 hover:text-primary-700">
                {t.label}
              </a>
            ))}
          </nav>

          <div className="flex-1 min-w-0 flex flex-col gap-12">
            {/* Warum */}
            <section id="warum" aria-labelledby="warum-h" className="scroll-mt-24 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Eyebrow>Warum PhysioPilot</Eyebrow>
                <h2 id="warum-h" className="font-display text-subhead text-neutral-900">Therapie, die zwischen den Terminen weitergeht.</h2>
                <p className="text-body text-neutral-600 max-w-2xl">
                  Sie stellen den Übungsplan zusammen, Kai begleitet Ihre Patient:innen zu Hause – und vor dem nächsten Termin sehen Sie, wie es gelaufen ist.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  ['Pläne in Minuten', 'Übungen aus der Bibliothek oder einer Vorlage wählen, anpassen und per Link verschicken.'],
                  ['Kai begleitet zu Hause', 'Erklärt Übungen und motiviert – stellt aber keine Diagnosen und ändert keine Therapie.'],
                  ['Fortschritt vor dem Termin', 'Wie viele Einheiten protokolliert wurden, sehen Sie pro Programm in der Patient:innen-Ansicht.'],
                ].map(([title, text]) => (
                  <div key={title} className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col gap-1.5">
                    <h3 className="text-body font-semibold text-neutral-900">{title}</h3>
                    <p className="text-body-sm text-neutral-600">{text}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Erste Schritte */}
            <section id="start" aria-labelledby="start-h" className="scroll-mt-24 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Eyebrow>Erste Schritte</Eyebrow>
                <h2 id="start-h" className="font-display text-subhead text-neutral-900">In vier Schritten zum ersten Übungsplan.</h2>
              </div>
              <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Patient:in anlegen', 'Unter „Patient:innen“ auf „+ Patient anlegen“ – Name reicht, Kontaktweg ist optional.'],
                  ['Programm zusammenstellen', 'Übungen wählen, Sätze und Wiederholungen festlegen, bei Bedarf anpassen.'],
                  ['Link senden', 'Den Portal-Link kopieren und weitergeben – ohne Login, ohne App-Download.'],
                  ['Fortschritt ansehen', 'Vor dem nächsten Termin in der Patient:innen-Ansicht nachsehen.'],
                ].map(([title, text], i) => (
                  <li key={title} className="border-t-2 border-primary-600 pt-3 flex flex-col gap-1">
                    <span className="text-body font-bold text-primary-700">{i + 1}</span>
                    <span className="text-body-sm font-semibold text-neutral-900">{title}</span>
                    <span className="text-body-sm text-neutral-600">{text}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Anleitungen */}
            <section id="anleitungen" aria-labelledby="anl-h" className="scroll-mt-24 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Eyebrow>Anleitungen</Eyebrow>
                <h2 id="anl-h" className="font-display text-subhead text-neutral-900">Schritt für Schritt</h2>
              </div>
              <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                <Accordion title="Programm erstellen und anpassen" defaultOpen>
                  <Steps items={[
                    'Patient:in öffnen und „+ Neues Programm“ wählen.',
                    'Übungen hinzufügen – oder über „Aus Vorlage übernehmen“ starten.',
                    'Pro Übung Sätze, Wiederholungen oder Haltezeit eintragen.',
                    'Bei Bedarf eine Anpassung wählen – der Avatar zeigt dann die passende Variante.',
                    '„Programm speichern“. Über den Portal-Link ist es sofort sichtbar.',
                  ]} />
                </Accordion>
                <Accordion title="Patient:in anlegen">
                  <Steps items={[
                    'Auf der Startseite „+ Patient anlegen“ wählen.',
                    'Name eintragen; E-Mail/Telefon und Geburtsdatum sind optional.',
                    'Speichern – der persönliche Portal-Link wird automatisch erstellt.',
                    'Die Einwilligung zur Datennutzung erfassen Sie in der Patient:innen-Ansicht.',
                  ]} />
                </Accordion>
                <Accordion title="Link an Patient:in senden oder erneut senden">
                  <Steps items={[
                    'Patient:in öffnen. Oben steht der „Portal-Link“.',
                    '„Kopieren“ und per E-Mail, SMS oder Messenger weitergeben.',
                    'Ist der Link abgelaufen oder verloren gegangen: „Erneuern“ – der alte Link funktioniert danach nicht mehr.',
                  ]} />
                </Accordion>
                <Accordion title="Fortschritt ansehen">
                  <p className="leading-relaxed">
                    In der Patient:innen-Ansicht steht bei jedem Programm, wie viele Einheiten protokolliert wurden.
                    Patient:innen tragen nach dem Training „Einheit erledigt“ ein, optional mit Schmerzniveau und Notiz.
                  </p>
                </Accordion>
                <Accordion title="Eigene Vorlagen und Übungen">
                  <p className="leading-relaxed">
                    Unter <Link to="/vorlagen" className="text-primary-700 underline">Vorlagen</Link> verwalten Sie praxiseigene
                    Vorlagen und Übungen. Ein Programm speichern Sie im Programm-Builder über „Als Vorlage speichern“.
                  </p>
                </Accordion>
                {isAdmin && (
                  <Accordion title="Übungs-Bibliothek verwalten" badge="Nur Admin">
                    <p className="leading-relaxed">
                      In der <Link to="/exercises" className="text-primary-700 underline">Übungs-Bibliothek</Link> geben Sie Übungen
                      fachlich frei. Nur freigegebene Übungen können verordnet werden.
                    </p>
                  </Accordion>
                )}
              </div>
            </section>

            {/* FAQ */}
            <section id="faq" aria-labelledby="faq-h" className="scroll-mt-24 flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Eyebrow>Häufige Fragen</Eyebrow>
                <h2 id="faq-h" className="sr-only">Häufige Fragen</h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {[
                  ['Was macht Kai – und was nicht?', 'Kai erklärt Übungen und motiviert. Diagnosen oder Therapieänderungen trifft Kai nie; bei Schmerzen verweist Kai an Ihre Praxis.'],
                  ['Der Link öffnet sich bei meiner Patientin nicht.', 'Prüfen Sie in der Patient:innen-Ansicht, ob der Link abgelaufen ist, und erneuern Sie ihn. Hilft das nicht, melden Sie das Problem – mit dem Gerät, das sie nutzt.'],
                  ['Sehen Patient:innen meine Notizen?', 'Anmerkungen zu einzelnen Übungen und Programmnotizen sind im Portal sichtbar. Schreiben Sie dort nur, was Ihre Patient:in lesen soll.'],
                  ['Gehören Patientendaten in eine Problem-Meldung?', 'Nein. Beschreiben Sie das Problem ohne Namen oder Gesundheitsdaten – „Patientin aus meiner Liste“ reicht.'],
                ].map(([q, a]) => (
                  <div key={q} className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col gap-1.5">
                    <h3 className="text-body font-semibold text-neutral-900">{q}</h3>
                    <p className="text-body-sm text-neutral-600 leading-relaxed">{a}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Kontakt */}
            <section id="kontakt" aria-labelledby="kontakt-h" className="scroll-mt-24 bg-primary-800 text-white rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5 justify-between">
              <div className="flex flex-col gap-1.5 max-w-xl">
                <h2 id="kontakt-h" className="font-display text-subhead">Etwas läuft nicht wie erwartet?</h2>
                <p className="text-body-sm text-primary-100">
                  Melden Sie es direkt aus PhysioPilot – Seite und Browser können Sie automatisch mitschicken. Wir antworten an die E-Mail Ihres Kontos.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/hilfe/problem-melden" className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-5 text-button font-semibold text-primary-800 hover:bg-primary-50">
                  Problem melden
                </Link>
                {SUPPORT_EMAIL && (
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="text-body-sm font-semibold text-white underline">{SUPPORT_EMAIL}</a>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
