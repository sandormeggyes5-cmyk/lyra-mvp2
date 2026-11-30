import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Spinner } from '../components/ui/Spinner.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Modal } from '../components/ui/Modal.tsx';
import { ExerciseAvatar3D, type BodyType } from '../components/ExerciseAvatar3D.tsx';
import { MuscleMap } from '../components/MuscleMap.tsx';
import { KaiMark } from '../components/ui/BrandMarks.tsx';
import { PainScale } from '../components/PainScale.tsx';
import { WorkoutPlayer, type WorkoutItem } from '../components/workout/WorkoutPlayer.tsx';
import { LiveKorrektur, hatFormpruefung } from '../components/live/LiveKorrektur.tsx';
import { isLiveKorrekturEnabled } from '../lib/live/flag.ts';
import { collectTechInfo } from '../lib/support.ts';

// Prototyp (siehe Plan "3D-Avatar-Varianten — Prototyp Kniebeuge"): eine
// bereits vom Therapeuten zugewiesene ExerciseAdaptation kann eine
// passende Körperbau-/Haltungsvariante der 3D-Demo vorauswählen — keine
// automatische Ableitung aus Patientenmerkmalen, nur eine Konsequenz einer
// bereits getroffenen, expliziten Entscheidung. Bleibt in der 3D-Ansicht
// manuell überschreibbar (siehe ExerciseAvatar3D.tsx `preferredVariant`).
const ADAPTATION_LABEL_TO_VARIANT: Record<string, BodyType> = {
  'Körperbau: schlanker': 'schlank',
  'Körperbau: kräftiger': 'kraeftig',
  'Haltung: Hohlkreuz': 'hohlkreuz',
};

function preferredAvatarVariant(adaptations: { labelDe: string }[]): BodyType | undefined {
  for (const a of adaptations) {
    const variant = ADAPTATION_LABEL_TO_VARIANT[a.labelDe];
    if (variant) return variant;
  }
  return undefined;
}

// --- Typen ---
interface PortalExercise {
  id: string;
  nameDe: string;
  descriptionDe: string;
  videoUrl?: string | null;
  bodyRegion: string;
  muscleGroups: string[];
  difficulty: number;
}
interface PortalAdaptation {
  id: string;
  labelDe: string;
  instructionDe: string;
  category: string;
}
interface PortalItem {
  id: string;
  order: number;
  sets: number;
  reps: number;
  holdSeconds?: number | null;
  frequencyPerWeek: number;
  restSeconds?: number;
  perSide?: boolean;
  therapistNote?: string | null;
  adaptations: PortalAdaptation[];
  exercise: PortalExercise;
}
interface PortalProgram {
  id: string;
  name: string;
  notes?: string | null;
  items: PortalItem[];
  /** Übungen dieses Programms, die heute (Berliner Zeit) schon erledigt sind. */
  doneTodayExerciseIds?: string[];
}
interface PortalData {
  patient: { id: string; name: string; practice: { name: string } };
  programs: PortalProgram[];
  /** Tage in Folge mit mindestens einer erledigten Übung. */
  streakDays?: number;
}
interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// --- Hauptseite ---
export function PatientPortalPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'expired' | 'invalid'>('loading');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!token) return;
    fetch(`/api/v1/p/${token}`)
      .then(async (r) => {
        const json = await r.json();
        if (r.ok) { setData(json); setStatus('ok'); }
        else if (r.status === 410) { setErrorMsg(json.error); setStatus('expired'); }
        else { setStatus('invalid'); }
      })
      .catch(() => setStatus('invalid'));
  }, [token]);

  if (status === 'loading') return <FullPage><Spinner /></FullPage>;
  if (status === 'expired') return <ErrorPage title="Link abgelaufen" message={errorMsg} />;
  if (status === 'invalid' || !data) return <ErrorPage title="Ungültiger Link" message="Dieser Link ist nicht gültig. Bitte wende dich an deine Praxis." />;

  return <Portal data={data} token={token!} />;
}

// --- Portal-Inhalt ---
function Portal({ data, token }: { data: PortalData; token: string }) {
  // Serie lokal nachziehen: Die erste erledigte Übung des Tages verlängert sie um 1.
  const [streak, setStreak] = useState(data.streakDays ?? 0);
  const [loggedToday, setLoggedToday] = useState(
    data.programs.some((p) => (p.doneTodayExerciseIds?.length ?? 0) > 0),
  );
  function handleLogged() {
    if (loggedToday) return;
    setLoggedToday(true);
    setStreak((s) => s + 1);
  }

  return (
    <div className="min-h-screen bg-neutral-25">
      {/* Header */}
      <header className="bg-primary-600 text-white px-5 pt-10 pb-8 rounded-b-3xl">
        <p className="text-primary-100 text-body-sm mb-1">{data.patient.practice.name}</p>
        <h1 className="font-display text-display-sm">Hallo, {data.patient.name.split(' ')[0]}!</h1>
        <p className="text-primary-100 text-body-sm mt-1">Deine Übungsprogramme</p>
      </header>

      <main className="px-4 py-6 max-w-lg mx-auto flex flex-col gap-4 -mt-4">
        {data.programs.length === 0 ? (
          <div className="text-center py-10 text-body-sm text-neutral-400 bg-white rounded-xl shadow-sm">
            Dein Therapeut hat noch kein Programm für dich erstellt.
          </div>
        ) : (
          data.programs.map((program) => (
            <ProgramCard key={program.id} program={program} token={token} streak={streak} onLogged={handleLogged} />
          ))
        )}

        {/* Kai Chat */}
        <KaiChat token={token} patientName={data.patient.name} programs={data.programs} />

        <HowItWorks />
        <PortalHelp token={token} practiceName={data.patient.practice.name} />
      </main>
    </div>
  );
}

// --- Programm-Karte ---
// Fortschritt (heute erledigt), Serie und pro Übung ein Häkchen. Jedes Abhaken
// öffnet die Schmerzampel, damit jede erledigte Übung eine Schmerzangabe
// tragen kann; „Einheit erledigt“ hakt alle offenen Übungen auf einmal ab.
function ProgramCard({ program, token, streak, onLogged }: {
  program: PortalProgram;
  token: string;
  streak: number;
  onLogged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [doneIds, setDoneIds] = useState<Set<string>>(() => new Set(program.doneTodayExerciseIds ?? []));
  // null = kein Dialog; sonst die Übungen, die mit diesem Dialog abgehakt werden
  const [logTargets, setLogTargets] = useState<PortalItem[] | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState('');
  const [painLevel, setPainLevel] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [workoutOpen, setWorkoutOpen] = useState(false);
  const [liveItem, setLiveItem] = useState<WorkoutItem | null>(null);
  const liveEnabled = isLiveKorrekturEnabled();

  const workoutItems: WorkoutItem[] = program.items.map((i) => ({
    exerciseId: i.exercise.id,
    name: i.exercise.nameDe,
    sets: i.sets,
    reps: i.reps,
    holdSeconds: i.holdSeconds ?? null,
    restSeconds: i.restSeconds ?? 30,
    perSide: i.perSide ?? false,
    variant: preferredAvatarVariant(i.adaptations),
  }));

  // Workout-Modus: jede abgeschlossene Übung wird sofort eingetragen
  async function logFromWorkout(exerciseId: string, painLevel: number | null) {
    const r = await fetch(`/api/v1/p/${token}/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ programId: program.id, exerciseId, painLevel: painLevel ?? undefined }),
    });
    if (!r.ok) throw new Error('log failed');
    setDoneIds((prev) => new Set(prev).add(exerciseId));
    onLogged();
  }

  const total = program.items.length;
  const doneCount = program.items.filter((i) => doneIds.has(i.exercise.id)).length;
  const allDone = total > 0 && doneCount === total;
  const openItems = program.items.filter((i) => !doneIds.has(i.exercise.id));

  function startLog(items: PortalItem[]) {
    setPainLevel(null);
    setNote('');
    setLogError('');
    setLogTargets(items);
  }

  async function handleLog() {
    if (!logTargets) return;
    setLogLoading(true);
    setLogError('');
    try {
      const results = await Promise.all(
        logTargets.map((item) =>
          fetch(`/api/v1/p/${token}/log`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              programId: program.id,
              exerciseId: item.exercise.id,
              painLevel: painLevel ?? undefined,
              note: note.trim() || undefined,
            }),
          })
        )
      );
      if (results.some((r) => !r.ok)) throw new Error();
      setDoneIds((prev) => {
        const next = new Set(prev);
        logTargets.forEach((i) => next.add(i.exercise.id));
        return next;
      });
      onLogged();
      setLogTargets(null);
    } catch {
      setLogError('Speichern hat nicht geklappt. Bitte versuch es noch einmal.');
    } finally {
      setLogLoading(false);
    }
  }

  const modalTitle = logTargets?.length === 1
    ? `${logTargets[0].exercise.nameDe} erledigt`
    : 'Einheit protokollieren';

  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      {/* Programm-Header mit Fortschritt */}
      <button
        className="w-full flex flex-col gap-3 px-5 py-4 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div className="w-full flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display font-semibold text-neutral-900">{program.name}</p>
            <p className="text-body-sm text-neutral-400">{total} Übung{total !== 1 ? 'en' : ''}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {streak >= 2 && (
              <span className="rounded-full bg-accent-500 text-neutral-900 text-xs font-semibold px-2.5 py-1 whitespace-nowrap">
                {streak} Tage am Stück
              </span>
            )}
            <svg
              aria-hidden="true"
              className={`h-5 w-5 text-neutral-400 transition-transform duration-base ${open ? 'rotate-180' : ''}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
        {total > 0 && (
          <div className="w-full flex flex-col gap-1.5">
            <div
              role="progressbar"
              aria-label="Heute erledigt"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={doneCount}
              className="h-2 w-full rounded-full bg-primary-100 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-primary-600 transition-[width] duration-slow"
                style={{ width: `${(doneCount / total) * 100}%` }}
              />
            </div>
            <p className="text-xs text-neutral-500">
              {allDone ? 'Heute alles erledigt – stark!' : `${doneCount} von ${total} Übungen heute erledigt`}
            </p>
          </div>
        )}
      </button>

      {total > 0 && (
        <div className="px-5 pb-4 -mt-1">
          <button
            type="button"
            onClick={() => setWorkoutOpen(true)}
            className="w-full min-h-[48px] rounded-xl bg-primary-600 text-white font-semibold flex items-center justify-center gap-2 hover:bg-primary-700"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            Training starten
          </button>
        </div>
      )}

      {workoutOpen && (
        <WorkoutPlayer
          programName={program.name}
          items={workoutItems}
          onLog={logFromWorkout}
          onClose={() => setWorkoutOpen(false)}
        />
      )}

      {liveItem && (
        <LiveKorrektur item={liveItem} onLog={logFromWorkout} onClose={() => setLiveItem(null)} />
      )}

      {/* Übungsliste */}
      {open && (
        <div className="border-t border-neutral-100">
          {program.notes && (
            <p className="px-5 py-3 text-body-sm text-neutral-600 bg-neutral-50 border-b border-neutral-100">
              {program.notes}
            </p>
          )}
          <ul className="divide-y divide-neutral-100">
            {program.items.map((item, index) => {
              const done = doneIds.has(item.exercise.id);
              return (
              <li key={item.id} className="px-5 py-3">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => { if (!done) startLog([item]); }}
                    disabled={done}
                    aria-label={done ? `${item.exercise.nameDe}: heute erledigt` : `${item.exercise.nameDe} als erledigt markieren`}
                    className={`mt-0.5 flex-shrink-0 w-7 h-7 rounded-full border-2 flex items-center justify-center transition-colors duration-fast ${
                      done ? 'bg-primary-600 border-primary-600' : 'border-neutral-300 hover:border-primary-600'
                    }`}
                  >
                    {done && (
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className={`font-medium text-body-sm ${done ? 'text-neutral-500' : 'text-neutral-800'}`}>{item.exercise.nameDe}</p>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {item.sets} Sätze × {item.reps} Wdh.
                      {item.holdSeconds ? ` · ${item.holdSeconds}s halten` : ''}
                      {' · '}{item.frequencyPerWeek}× pro Woche
                    </p>
                  </div>
                </div>
                {item.exercise.descriptionDe && (
                  <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                    {item.exercise.descriptionDe}
                  </p>
                )}
                <ExerciseAvatar3D exerciseName={item.exercise.nameDe} preferredVariant={preferredAvatarVariant(item.adaptations)} />
                {liveEnabled && (
                  <button
                    type="button"
                    onClick={() => setLiveItem(workoutItems[index])}
                    className="mt-3 w-full min-h-[44px] rounded-lg border border-primary-200 bg-primary-50 text-primary-700 font-medium text-body-sm flex items-center justify-center gap-2 hover:bg-primary-100"
                  >
                    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M15 10l5.5-3v10L15 14M4 6h10a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z" />
                    </svg>
                    Live-Korrektur mit Kamera
                    <span className="text-xs font-normal text-primary-600">
                      {hatFormpruefung(item.exercise.nameDe) ? '· zählt & korrigiert' : '· Spiegel-Modus'}
                    </span>
                  </button>
                )}
                <MuscleMap mode="display" muscles={item.exercise.muscleGroups} className="mt-3" />

                {item.adaptations.length > 0 && (
                  <div className="mt-3 bg-primary-50 border border-primary-100 rounded-lg px-3 py-2.5">
                    <p className="text-xs font-semibold text-primary-700 mb-1.5">Für dich angepasst</p>
                    <ul className="flex flex-col gap-1.5">
                      {item.adaptations.map((a) => (
                        <li key={a.id} className="text-xs text-primary-900 leading-relaxed">
                          <span className="font-medium">{a.labelDe}:</span> {a.instructionDe}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.therapistNote && (
                  <div className="mt-2">
                    <p className="text-xs font-semibold text-neutral-500 mb-0.5">Anmerkung deiner Praxis</p>
                    <p className="text-xs text-neutral-600 italic leading-relaxed">{item.therapistNote}</p>
                  </div>
                )}
              </li>
              );
            })}
          </ul>
          <div className="px-5 py-4 border-t border-neutral-100">
            {allDone ? (
              <p className="text-body-sm text-success font-medium text-center">Einheit protokolliert!</p>
            ) : (
              <Button onClick={() => startLog(openItems)} className="w-full justify-center">
                {doneCount > 0 ? `Restliche ${openItems.length} erledigt` : 'Einheit erledigt'}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Log-Dialog mit Schmerzampel */}
      {logTargets && (
        <Modal
          title={modalTitle}
          onClose={() => setLogTargets(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setLogTargets(null)}>Abbrechen</Button>
              <Button onClick={handleLog} loading={logLoading}>Speichern</Button>
            </>
          }
        >
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-body-sm font-medium text-neutral-700 mb-2">
                Wie stark sind die Schmerzen gerade? <span className="text-neutral-400 font-normal">(optional)</span>
              </p>
              <PainScale value={painLevel} onChange={setPainLevel} />
              {painLevel !== null && painLevel >= 7 && (
                <p role="status" className="text-xs text-danger mt-2 leading-relaxed">
                  Das ist viel. Brich die Übung ab und sprich mit deiner Praxis, bevor du weitermachst.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="session-note" className="text-body-sm font-medium text-neutral-700 block mb-1">
                Notiz (optional)
              </label>
              <textarea
                id="session-note"
                rows={3}
                placeholder="Wie hat die Übung geklappt?"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-body-sm text-neutral-900 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
              />
            </div>
            {logError && <p role="alert" className="text-body-sm text-danger">{logError}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

// --- Kai Chat ---
function KaiChat({ token, patientName, programs }: { token: string; patientName: string; programs: PortalProgram[] }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: `Hallo ${patientName.split(' ')[0]}! Ich bin Kai, dein Übungsassistent. Ich kann dir bei Fragen zu deinen Übungen helfen. Wie kann ich dir helfen?` },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  async function sendMessage() {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', content: text }]);
    setLoading(true);

    try {
      const r = await fetch(`/api/v1/p/${token}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const json = await r.json();
      if (r.status === 429) {
        setLimitReached(true);
        setMessages((m) => [...m, { role: 'assistant', content: json.error }]);
      } else if (r.ok) {
        setMessages((m) => [...m, { role: 'assistant', content: json.content }]);
        setRemaining(json.remainingToday);
      } else {
        setMessages((m) => [...m, { role: 'assistant', content: 'Entschuldigung, ich bin gerade nicht erreichbar. Versuche es später.' }]);
      }
    } catch {
      setMessages((m) => [...m, { role: 'assistant', content: 'Entschuldigung, ich bin gerade nicht erreichbar. Versuche es später.' }]);
    } finally {
      setLoading(false);
    }
  }

  // suppress unused warning
  void programs;

  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-5 py-4 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div className="flex items-center gap-3">
          <KaiMark size={36} />
          <div>
            <p className="font-display font-semibold text-neutral-900">Kai — Übungsassistent</p>
            <p className="text-xs text-neutral-400">Fragen zu deinen Übungen</p>
          </div>
        </div>
        <svg
          aria-hidden="true"
          className={`h-5 w-5 text-neutral-400 transition-transform duration-base ${open ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="border-t border-neutral-100 flex flex-col" style={{ height: '420px' }}>
          {/* Nachrichten */}
          <div aria-live="polite" className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3 overscroll-contain">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-lg px-4 py-2.5 text-body-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-primary-600 text-white rounded-br-sm'
                      : 'bg-primary-100 text-primary-800 rounded-bl-sm'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-primary-100 rounded-lg rounded-bl-sm px-4 py-3">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 bg-primary-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-2 h-2 bg-primary-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-2 h-2 bg-primary-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Eingabe */}
          <div className="border-t border-neutral-100 px-3 py-3 flex gap-2">
            {remaining !== null && (
              <span className="text-xs text-neutral-400 self-center whitespace-nowrap">{remaining} übrig</span>
            )}
            <input
              type="text"
              aria-label="Nachricht an Kai"
              placeholder={limitReached ? 'Tageslimit erreicht' : 'Nachricht an Kai…'}
              disabled={limitReached || loading}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-body-sm outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:bg-neutral-50 disabled:text-neutral-400"
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || loading || limitReached}
              aria-label="Nachricht senden"
              className="w-9 h-9 rounded-md bg-primary-600 text-white flex items-center justify-center disabled:opacity-40 flex-shrink-0"
            >
              <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// --- So funktioniert's ---
function HowItWorks() {
  const steps = [
    'Programm antippen – der Avatar zeigt dir jede Übung vor.',
    'Nach dem Training „Einheit erledigt“ tippen und angeben, wie es sich angefühlt hat.',
    'Fragen zur Ausführung? Kai hilft dir im Chat weiter.',
  ];
  return (
    <section aria-labelledby="howto-title" className="bg-white rounded-xl shadow-sm px-5 py-5 flex flex-col gap-3.5">
      <h2 id="howto-title" className="font-display font-semibold text-neutral-900">So funktioniert's</h2>
      <ol className="flex flex-col gap-3">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-3 items-start">
            <span aria-hidden="true" className="flex-shrink-0 w-7 h-7 rounded-full bg-primary-100 text-primary-800 text-body-sm font-bold flex items-center justify-center">{i + 1}</span>
            <span className="text-body-sm text-neutral-700 leading-relaxed">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// --- Hilfe: zwei getrennte Wege ---
// Fachliches (Schmerzen, Fragen zur Übung) gehört zur Praxis, Technisches an
// uns. Die Meldung speichert keine Patientendaten, nur die Praxis.
function PortalHelp({ token, practiceName }: { token: string; practiceName: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [includeTechInfo, setIncludeTechInfo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function send() {
    if (message.trim().length < 10) {
      setError('Bitte beschreib das Problem in mindestens 10 Zeichen.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/v1/p/${token}/support`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          includeTechInfo,
          techInfo: includeTechInfo ? collectTechInfo(window.location.pathname) : undefined,
        }),
      });
      if (!r.ok) {
        const json = await r.json().catch(() => ({}));
        throw new Error(json.error ?? 'Senden fehlgeschlagen.');
      }
      setSent(true);
      setOpen(false);
      setMessage('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Senden fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="hilfe-titel" className="flex flex-col gap-3 pt-2">
      <h2 id="hilfe-titel" className="font-display font-semibold text-neutral-900">Brauchst du Hilfe?</h2>

      <div className="bg-white rounded-xl shadow-sm p-5 flex flex-col gap-2.5">
        <div className="flex gap-3 items-start">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-danger">
            <path d="M12 21s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.5-7 10-7 10z" />
          </svg>
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-neutral-900">Schmerzen oder Fragen zur Übung?</p>
            <p className="text-body-sm text-neutral-500">Wende dich bitte an {practiceName} – dort kennt man deinen Plan.</p>
          </div>
        </div>
        <p className="text-xs text-neutral-500 leading-relaxed">Bei starken oder plötzlichen Schmerzen: Training abbrechen und ärztlichen Rat holen.</p>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-5 flex flex-col gap-2.5">
        <div className="flex gap-3 items-start">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 text-primary-600">
            <rect x="6" y="2" width="12" height="20" rx="2" /><path d="M11 18h2" />
          </svg>
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-neutral-900">Technisches Problem?</p>
            <p className="text-body-sm text-neutral-500">Avatar lädt nicht, Seite hängt, Knopf reagiert nicht.</p>
          </div>
        </div>
        {sent ? (
          <p role="status" className="text-body-sm font-medium text-success text-center py-2">Danke! Deine Meldung ist angekommen.</p>
        ) : (
          <Button variant="secondary" onClick={() => setOpen(true)} className="w-full justify-center min-h-[48px]">
            Problem melden
          </Button>
        )}
      </div>

      {open && (
        <Modal
          title="Problem melden"
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>Abbrechen</Button>
              <Button onClick={send} loading={busy}>Meldung senden</Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <div>
              <label htmlFor="support-message" className="text-body-sm font-medium text-neutral-700 block mb-1">
                Beschreib kurz, was passiert ist
              </label>
              <textarea
                id="support-message"
                rows={4}
                maxLength={4000}
                placeholder="z. B. Der Avatar bleibt grau und lädt nicht."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-body text-neutral-900 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
              />
              <p className="text-xs text-neutral-500 mt-1">Bitte keine Angaben zu Beschwerden – die gehören an deine Praxis.</p>
            </div>
            <label className="flex gap-2.5 items-start text-body-sm text-neutral-800">
              <input type="checkbox" checked={includeTechInfo} onChange={(e) => setIncludeTechInfo(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-primary-600" />
              <span>Gerät und Browser mitsenden <span className="text-neutral-500">– keine persönlichen Daten.</span></span>
            </label>
            {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
          </div>
        </Modal>
      )}
    </section>
  );
}

// --- Hilfskomponenten ---
function FullPage({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-neutral-25 flex items-center justify-center">{children}</div>;
}

function ErrorPage({ title, message }: { title: string; message: string }) {
  return (
    <FullPage>
      <div className="text-center px-6 max-w-sm">
        <div className="w-14 h-14 rounded-full bg-danger-tint flex items-center justify-center mx-auto mb-4">
          <svg aria-hidden="true" className="h-7 w-7 text-danger" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>
        <h1 className="font-display text-headline text-neutral-900 mb-2">{title}</h1>
        <p className="text-body-sm text-neutral-500 leading-relaxed">{message}</p>
      </div>
    </FullPage>
  );
}
