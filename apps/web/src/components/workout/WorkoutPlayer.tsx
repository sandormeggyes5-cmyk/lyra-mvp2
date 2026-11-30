import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WorkoutAvatar, avatarSourceFor, type AvatarSource, type BodyType } from '../ExerciseAvatar3D.tsx';
import { PainScale } from '../PainScale.tsx';
import { avatarTiming, clipTimeFor, repSeconds, type AvatarTiming } from '../../lib/avatarTiming.ts';
import { buildTimeline, estimatedSeconds, repProgress, type Step, type Tempo, type WorkoutExercise } from '../../lib/workout/timeline.ts';
import { WorkoutAudio, availableMusic, MUSIC_LABELS, type MusicChoice } from '../../lib/workout/audio.ts';
import { KameraFenster } from '../live/KameraFenster.tsx';
import { isLiveKorrekturEnabled } from '../../lib/live/flag.ts';

// Workout-Modus: spielt das Programm wie ein Mitmach-Video ab – exakt mit den
// Sätzen, Wiederholungen, Haltezeiten, Pausen und Seiten, die die Therapeut:in
// eingetragen hat. Nach jeder Übung Schmerz-Check; ab 7/10 endet das Training.

export interface WorkoutItem {
  exerciseId: string;
  name: string;
  sets: number;
  reps: number;
  holdSeconds: number | null;
  restSeconds: number;
  perSide: boolean;
  variant?: BodyType;
}

interface Props {
  programName: string;
  items: WorkoutItem[];
  /** Speichert eine erledigte Übung (mit optionalem Schmerzwert). */
  onLog: (exerciseId: string, painLevel: number | null) => Promise<void>;
  onClose: () => void;
}

type Phase = 'setup' | 'running' | 'stopped' | 'finished';
const PAIN_STOP_LEVEL = 7;

interface Prepared {
  exercises: WorkoutExercise[];
  sources: (AvatarSource | null)[];
  timings: (AvatarTiming | null)[];
}

function prepare(items: WorkoutItem[]): Prepared {
  const sources = items.map((i) => avatarSourceFor(i.name, i.variant));
  const timings = sources.map((s) => (s ? avatarTiming(s.key) : null));
  const exercises = items.map((i, idx) => ({
    exerciseId: i.exerciseId,
    name: i.name,
    sets: i.sets,
    reps: i.reps,
    holdSeconds: i.holdSeconds,
    restSeconds: i.restSeconds,
    perSide: i.perSide,
    repSeconds: repSeconds(timings[idx]),
    holdStart: timings[idx]?.holdStart ?? 0.5,
    holdEnd: timings[idx]?.holdEnd ?? 0.5,
  }));
  return { exercises, sources, timings };
}

export function WorkoutPlayer({ programName, items, onLog, onClose }: Props) {
  const prepared = useMemo(() => prepare(items), [items]);
  const [phase, setPhase] = useState<Phase>('setup');
  const [tempo, setTempo] = useState<Tempo>('normal');
  const [music, setMusic] = useState<MusicChoice>('beat');
  const [musicOptions, setMusicOptions] = useState<MusicChoice[]>(['beat', 'aus']);
  const [voiceOn, setVoiceOn] = useState(true);
  const [paused, setPaused] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [, setTick] = useState(0);
  const [pain, setPain] = useState<number | null>(null);
  const [logError, setLogError] = useState('');
  const [logged, setLogged] = useState<string[]>([]);
  const [confirmStop, setConfirmStop] = useState(false);
  // Live-Korrektur: Kamera läuft als kleines Fenster neben dem Avatar mit
  const liveVerfuegbar = isLiveKorrekturEnabled();
  const [kameraAn, setKameraAn] = useState(liveVerfuegbar);
  const [kameraStart, setKameraStart] = useState(0);
  const sageKorrektur = useCallback((text: string) => audio.current?.say(text), []);

  const steps = useMemo(() => buildTimeline(prepared.exercises, tempo), [prepared, tempo]);
  const audio = useRef<WorkoutAudio | null>(null);
  const elapsed = useRef(0);
  const fired = useRef<Set<number>>(new Set());
  const clipTime = useRef(0);
  const stepRef = useRef(0);
  const pausedRef = useRef(false);
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  useEffect(() => { void availableMusic().then(setMusicOptions); }, []);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  const goTo = useCallback((index: number) => {
    stepRef.current = index;
    elapsed.current = 0;
    fired.current = new Set();
    setStepIndex(index);
    setPain(null);
    setLogError('');
  }, []);

  // ── Taktgeber ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'running') return;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const step = steps[stepRef.current];
      if (step && !pausedRef.current) {
        elapsed.current += dt;
        const t = elapsed.current;
        step.cues.forEach((c, i) => {
          if (t >= c.at && !fired.current.has(i)) {
            fired.current.add(i);
            audio.current?.say(c.text);
          }
        });
        updateAvatarAndBeat(step, t);
        if (step.duration != null && t >= step.duration) {
          const next = stepRef.current + 1;
          if (next < steps.length) goTo(next);
        }
      }
      if (now - lastUi > 100) { lastUi = now; setTick((n) => n + 1); }
      raf = requestAnimationFrame(loop);
    };
    const updateAvatarAndBeat = (step: Step, t: number) => {
      const timing = prepared.timings[step.exIndex];
      const ex = prepared.exercises[step.exIndex];
      if (step.kind === 'rep') {
        const p = repProgress(t, step.moveSeconds, step.holdSeconds, ex.holdStart, ex.holdEnd);
        clipTime.current = timing ? clipTimeFor(timing, step.rep, p.fraction) : 0;
        audio.current?.setBeat(p.holding ? 'hold' : 'work', step.moveSeconds);
      } else if (step.kind === 'intro' || step.kind === 'rest' || step.kind === 'switchSide') {
        clipTime.current = 0;
        audio.current?.setBeat('rest');
      } else {
        audio.current?.setBeat('silent');
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, steps, prepared, goTo]);

  // Aufräumen beim Schließen
  useEffect(() => () => {
    audio.current?.stop();
    void wakeLock.current?.release().catch(() => undefined);
  }, []);

  async function start() {
    audio.current = new WorkoutAudio();
    audio.current.start(music, voiceOn);
    try {
      wakeLock.current = await navigator.wakeLock?.request('screen');
    } catch {
      // Bildschirm-Sperre nicht verfügbar – kein Problem
    }
    if (liveVerfuegbar && kameraAn) setKameraStart((n) => n + 1);
    goTo(0);
    setPhase('running');
  }

  function togglePause() {
    const p = !paused;
    setPaused(p);
    if (p) audio.current?.pause();
    else audio.current?.resume();
  }

  function skipExercise() {
    const cur = steps[stepRef.current];
    const next = steps.findIndex((s, i) => i > stepRef.current && (s.kind === 'intro' || s.kind === 'done') && s.exIndex >= cur.exIndex);
    goTo(next === -1 ? steps.length - 1 : next);
  }

  async function submitPain(skip: boolean) {
    const step = steps[stepRef.current];
    const ex = prepared.exercises[step.exIndex];
    const level = skip ? null : pain;
    try {
      await onLog(ex.exerciseId, level);
      setLogged((l) => [...l, ex.name]);
    } catch {
      setLogError('Konnte nicht gespeichert werden – wir versuchen es beim nächsten Mal erneut.');
    }
    if (level != null && level >= PAIN_STOP_LEVEL) {
      audio.current?.say('Wir hören hier auf. Bitte sprich mit deiner Praxis.');
      audio.current?.setBeat('silent');
      setPhase('stopped');
      return;
    }
    goTo(stepRef.current + 1);
  }

  function finish() {
    audio.current?.stop();
    audio.current = null;
    void wakeLock.current?.release().catch(() => undefined);
    onClose();
  }

  const totalMinutes = Math.max(1, Math.round(estimatedSeconds(steps) / 60));

  // ── Startbildschirm ────────────────────────────────────────────────────────
  if (phase === 'setup') {
    return (
      <Overlay>
        <div className="flex-1 overflow-y-auto px-5 py-6 max-w-lg mx-auto w-full flex flex-col gap-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-primary-100 text-body-sm">Training</p>
              <h1 className="font-display text-display-sm">{programName}</h1>
              <p className="text-primary-100 text-body-sm mt-1">{items.length} Übungen · ca. {totalMinutes} Min.</p>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          <ol className="flex flex-col gap-2">
            {prepared.exercises.map((ex, i) => (
              <li key={ex.exerciseId} className="flex gap-3 items-start bg-white/10 rounded-lg px-3 py-2.5">
                <span className="w-6 h-6 rounded-full bg-white/20 text-xs font-bold flex items-center justify-center flex-shrink-0">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-medium text-body-sm">{ex.name}</p>
                  <p className="text-xs text-primary-100">{doseText(ex)}</p>
                </div>
              </li>
            ))}
          </ol>

          <Choice label="Tempo" value={tempo} onChange={setTempo} options={[['normal', 'Normal'], ['langsam', 'Langsamer']]} />
          <Choice
            label="Musik"
            value={music}
            onChange={setMusic}
            options={musicOptions.map((m) => [m, MUSIC_LABELS[m]] as [MusicChoice, string])}
          />
          <label className="flex items-center gap-3 text-body-sm">
            <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} className="h-5 w-5 accent-accent-500" />
            Sprachansagen („Noch drei“, „Halten“, „Pause“)
          </label>
          {liveVerfuegbar && (
            <label className="flex items-start gap-3 text-body-sm">
              <input type="checkbox" checked={kameraAn} onChange={(e) => setKameraAn(e.target.checked)} className="h-5 w-5 mt-0.5 accent-accent-500" />
              <span>
                Live-Korrektur mit Kamera
                <span className="block text-xs text-primary-100 mt-0.5">Du siehst dich klein neben dem Avatar, die App prüft deine Haltung. Das Bild bleibt auf deinem Gerät.</span>
              </span>
            </label>
          )}

          <p className="text-xs text-primary-100 leading-relaxed">
            Bei Schmerzen sofort aufhören. Nach jeder Übung fragen wir kurz nach, wie es sich anfühlt.
          </p>
        </div>
        <div className="px-5 pb-6 pt-2 max-w-lg mx-auto w-full">
          <button onClick={() => void start()} className="w-full min-h-[56px] rounded-xl bg-accent-500 text-neutral-900 font-display font-semibold text-lg flex items-center justify-center gap-2">
            <PlayIcon /> Training starten
          </button>
        </div>
      </Overlay>
    );
  }

  // ── Abbruch wegen Schmerz ──────────────────────────────────────────────────
  if (phase === 'stopped') {
    return (
      <Overlay>
        <div role="alert" className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-4 max-w-md mx-auto">
          <div className="w-16 h-16 rounded-full bg-danger flex items-center justify-center text-3xl font-bold">!</div>
          <h1 className="font-display text-display-sm">Wir hören hier auf</h1>
          <p className="text-body text-primary-100 leading-relaxed">
            Du hast starke Schmerzen angegeben. Bitte trainiere heute nicht weiter und sprich mit deiner Praxis, bevor du die Übungen wiederholst.
          </p>
          <p className="text-body-sm text-primary-100">Bei sehr starken oder plötzlichen Schmerzen: ärztlichen Rat holen.</p>
          <button onClick={finish} className="mt-4 min-h-[48px] px-6 rounded-xl bg-white text-primary-800 font-semibold">Schließen</button>
        </div>
      </Overlay>
    );
  }

  const step = steps[stepIndex];
  const ex = prepared.exercises[step.exIndex];
  const source = prepared.sources[step.exIndex];
  const t = elapsed.current;
  const mirrored = (step.kind === 'rep' && step.side === 'rechts') || step.kind === 'switchSide';

  // ── Fertig ─────────────────────────────────────────────────────────────────
  if (step.kind === 'done' || phase === 'finished') {
    return (
      <Overlay>
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-4 max-w-md mx-auto">
          <div className="w-20 h-20 rounded-full bg-accent-500 flex items-center justify-center">
            <svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#0e2422" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
          <h1 className="font-display text-display-sm">Training geschafft!</h1>
          <p className="text-body text-primary-100">{logged.length} von {items.length} Übungen eingetragen.</p>
          <button onClick={finish} className="mt-4 min-h-[48px] px-8 rounded-xl bg-white text-primary-800 font-semibold">Fertig</button>
        </div>
      </Overlay>
    );
  }

  // ── Laufendes Training ─────────────────────────────────────────────────────
  return (
    <Overlay>
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
        <div className="min-w-0">
          <p className="text-xs text-primary-100">Übung {step.exIndex + 1} von {prepared.exercises.length}</p>
          <p className="font-display font-semibold truncate">{ex.name}</p>
        </div>
        <CloseButton onClick={() => { if (!paused) togglePause(); setConfirmStop(true); }} label="Training beenden" />
      </header>

      <div className="relative flex-1 min-h-0 mx-3 rounded-2xl overflow-hidden bg-neutral-25">
        {source ? (
          <WorkoutAvatar key={source.path} source={source} clipTimeRef={clipTime} mirrored={mirrored} height="100%" bottomInset={step.kind === 'rep' ? 90 : 0} />
        ) : (
          <div className="h-full flex items-center justify-center text-neutral-500 text-body-sm px-6 text-center">{ex.name}</div>
        )}
        <StepOverlay step={step} t={t} ex={ex} />
        {liveVerfuegbar && kameraAn && (
          <KameraFenster
            exerciseName={ex.name}
            bewerten={step.kind === 'rep' && !paused}
            sage={sageKorrektur}
            startSignal={kameraStart}
          />
        )}
      </div>

      {step.kind === 'pain' ? (
        <div className="px-5 py-4 bg-white text-neutral-900 rounded-t-2xl mt-3 flex flex-col gap-3">
          <p className="font-semibold">Wie stark sind die Schmerzen gerade?</p>
          <PainScale value={pain} onChange={setPain} />
          {pain != null && pain >= PAIN_STOP_LEVEL && (
            <p className="text-xs text-danger">Bei diesem Wert beenden wir das Training zu deiner Sicherheit.</p>
          )}
          {logError && <p role="alert" className="text-xs text-danger">{logError}</p>}
          <div className="flex gap-2">
            <button onClick={() => void submitPain(true)} className="flex-1 min-h-[48px] rounded-xl border border-neutral-300 font-semibold">Überspringen</button>
            <button onClick={() => void submitPain(false)} disabled={pain == null} className="flex-1 min-h-[48px] rounded-xl bg-primary-600 text-white font-semibold disabled:opacity-40">Weiter</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-3 px-4 py-4">
          <button onClick={togglePause} aria-label={paused ? 'Weiter' : 'Pause'} className="w-16 h-16 rounded-full bg-white text-primary-800 flex items-center justify-center">
            {paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button onClick={skipExercise} className="min-h-[48px] px-4 rounded-xl bg-white/15 text-body-sm font-semibold">Übung überspringen</button>
        </div>
      )}

      {confirmStop && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-6">
          <div className="bg-white text-neutral-900 rounded-2xl p-6 max-w-sm w-full flex flex-col gap-4">
            <p className="font-display font-semibold text-lg">Training beenden?</p>
            <p className="text-body-sm text-neutral-600">Bereits abgeschlossene Übungen bleiben eingetragen.</p>
            <div className="flex gap-2">
              <button onClick={() => { setConfirmStop(false); togglePause(); }} className="flex-1 min-h-[48px] rounded-xl border border-neutral-300 font-semibold">Weitermachen</button>
              <button onClick={() => { setConfirmStop(false); setPhase('finished'); audio.current?.setBeat('silent'); }} className="flex-1 min-h-[48px] rounded-xl bg-danger text-white font-semibold">Beenden</button>
            </div>
          </div>
        </div>
      )}
    </Overlay>
  );
}

// ── Anzeige über dem Avatar ──────────────────────────────────────────────────
function StepOverlay({ step, t, ex }: { step: Step; t: number; ex: WorkoutExercise }) {
  const remaining = step.duration != null ? Math.max(0, Math.ceil(step.duration - t)) : 0;

  if (step.kind === 'intro') {
    return (
      <Panel>
        <p className="text-body-sm text-neutral-500">Gleich geht's los</p>
        <p className="font-display font-semibold text-xl text-neutral-900">{ex.name}</p>
        <p className="text-xs text-neutral-500">{doseText(ex)}</p>
        <BigNumber value={remaining <= 3 ? String(remaining || 'Los') : ''} />
      </Panel>
    );
  }
  if (step.kind === 'rest' || step.kind === 'switchSide') {
    const label = step.kind === 'rest' ? 'Pause' : 'Seitenwechsel – jetzt rechts';
    return (
      <Panel>
        <Ring fraction={step.duration ? 1 - t / step.duration : 0} label={String(remaining)} sub="Sek." />
        <p className="font-display font-semibold text-lg text-neutral-900">{label}</p>
        {step.kind === 'rest' && <p className="text-body-sm text-neutral-500">Gleich: Satz {step.nextSet} von {ex.sets}</p>}
      </Panel>
    );
  }
  if (step.kind === 'rep') {
    const p = repProgress(t, step.moveSeconds, step.holdSeconds, ex.holdStart, ex.holdEnd);
    return (
      <div className="absolute inset-x-0 bottom-0 p-3 flex items-end justify-between gap-2 pointer-events-none">
        <div className="bg-white/95 rounded-xl px-4 py-2.5 shadow">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Satz {step.set}/{ex.sets}{step.side ? ` · ${step.side === 'links' ? 'Links' : 'Rechts'}` : ''}
          </p>
          <p className="font-display font-bold text-3xl text-neutral-900 tabular-nums">{step.rep}<span className="text-neutral-400 text-xl"> / {ex.reps}</span></p>
        </div>
        {p.holding && (
          <div className="bg-accent-500 text-neutral-900 rounded-xl px-4 py-2.5 shadow text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wide">Halten</p>
            <p className="font-display font-bold text-3xl tabular-nums">{p.holdRemaining}</p>
          </div>
        )}
      </div>
    );
  }
  return null;
}

function doseText(ex: WorkoutExercise): string {
  const parts = [`${ex.sets} × ${ex.reps}${ex.perSide ? ' pro Seite' : ''}`];
  if (ex.holdSeconds) parts.push(`${ex.holdSeconds} s halten`);
  if (ex.sets > 1 && ex.restSeconds > 0) parts.push(`${ex.restSeconds} s Pause`);
  return parts.join(' · ');
}

// ── kleine Bausteine ─────────────────────────────────────────────────────────
function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Training" className="fixed inset-0 z-50 bg-primary-800 text-white flex flex-col" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      {children}
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-x-3 bottom-3 bg-white/95 rounded-2xl p-4 shadow flex flex-col items-center text-center gap-1">
      {children}
    </div>
  );
}

function BigNumber({ value }: { value: string }) {
  return <p aria-live="assertive" className="font-display font-bold text-5xl text-primary-700 tabular-nums min-h-[3.5rem]">{value}</p>;
}

function Ring({ fraction, label, sub }: { fraction: number; label: string; sub: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-24 h-24">
      <svg viewBox="0 0 80 80" className="w-24 h-24 -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-primary-100)" strokeWidth="7" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-primary-600)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fraction)))} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display font-bold text-2xl text-neutral-900 tabular-nums">{label}</span>
        <span className="text-[10px] text-neutral-500 -mt-1">{sub}</span>
      </div>
    </div>
  );
}

function Choice<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void; options: [T, string][];
}) {
  return (
    <fieldset>
      <legend className="text-body-sm font-semibold mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
            className={`min-h-[44px] px-4 rounded-full text-body-sm font-semibold border ${value === v ? 'bg-white text-primary-800 border-white' : 'border-white/40 text-white'}`}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function CloseButton({ onClick, label = 'Schließen' }: { onClick: () => void; label?: string }) {
  return (
    <button onClick={onClick} aria-label={label} className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}

function PlayIcon() {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>;
}

function PauseIcon() {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>;
}

