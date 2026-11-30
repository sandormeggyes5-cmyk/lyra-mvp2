import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { WorkoutAvatar, avatarSourceFor, getExerciseKey, type AvatarSource } from '../ExerciseAvatar3D.tsx';
import { PainScale } from '../PainScale.tsx';
import type { WorkoutItem } from '../workout/WorkoutPlayer.tsx';
import { avatarTiming } from '../../lib/avatarTiming.ts';
import { LiveAuswertung, zaehltWiederholungen, type Momentaufnahme } from '../../lib/live/auswertung.ts';
import { liveKonfig } from '../../lib/live/uebungen.ts';
import type { Bewertung, Status, UebungsKonfig } from '../../lib/live/bewertung.ts';
import { PRIORITAET, createSprachCoach } from '../../lib/live/sprachCoach.ts';
import { usePoseKamera, zeichneSkelett } from '../../lib/live/usePoseKamera.ts';

// Live-Korrektur: Kamera + Skelett + Avatar als Vorlage. Bei Übungen mit
// hinterlegter Formprüfung (lib/live/uebungen.ts) zählt die App Wiederholungen
// bzw. Haltezeit und sagt Korrekturen an. Bei allen anderen läuft der
// Spiegel-Modus: man sieht sich neben dem Avatar und schaltet Sätze selbst weiter.
//
// Datenschutz: Das Kamerabild wird ausschließlich im Browser ausgewertet
// (MediaPipe, Modell und WebAssembly liegen unter /mediapipe auf unserem eigenen
// Server). Es wird kein Bild und kein Video gespeichert oder übertragen.
//
// Sätze, Wiederholungen, Haltezeit und Pausen kommen aus dem Programm der
// Therapeut:in.

const NUR_VALIDIERTE_REGELN = import.meta.env.VITE_NUR_VALIDIERTE_REGELN === 'true';
const PAIN_STOP_LEVEL = 7;
const PAIN_MODERATE_LEVEL = 4;

type Phase = 'vorher' | 'laden' | 'aktiv' | 'nachher' | 'fertig' | 'fehler';

interface Props {
  item: WorkoutItem;
  onLog: (exerciseId: string, painLevel: number | null) => Promise<void>;
  onClose: () => void;
}

/** Gibt es für diese Übung eine automatische Formprüfung? */
export function hatFormpruefung(exerciseName: string): boolean {
  return liveKonfig(getExerciseKey(exerciseName)) !== null;
}

export function LiveKorrektur({ item, onLog, onClose }: Props) {
  const konfig = useMemo(() => liveKonfig(getExerciseKey(item.name)), [item.name]);
  const source = useMemo(() => avatarSourceFor(item.name, item.variant), [item.name, item.variant]);
  const zaehltReps = zaehltWiederholungen(konfig);
  const haltZiel = item.holdSeconds ?? (konfig && 'haltSekundenProSatz' in konfig ? konfig.haltSekundenProSatz ?? 30 : 30);
  const pauseSekunden = item.restSeconds;
  const seitenFaktor = item.perSide ? 2 : 1;
  const geplanteSaetze = Math.max(1, item.sets) * seitenFaktor;

  const [phase, setPhase] = useState<Phase>('vorher');
  const [snap, setSnap] = useState<Momentaufnahme | null>(null);
  const [satz, setSatz] = useState(1);
  const [zielSaetze, setZielSaetze] = useState(geplanteSaetze);
  const [repsImSatz, setRepsImSatz] = useState(0);
  const [pauseRest, setPauseRest] = useState(0);
  const [schmerzVorher, setSchmerzVorher] = useState<number | null>(null);
  const [schmerzNachher, setSchmerzNachher] = useState<number | null>(null);
  const [schmerzOffen, setSchmerzOffen] = useState(false);
  const [hinweisModerat, setHinweisModerat] = useState(false);
  const [abbruchWegenSchmerz, setAbbruchWegenSchmerz] = useState(false);
  const [speichern, setSpeichern] = useState<'idle' | 'busy' | 'fehler'>('idle');
  const [stimmeAn, setStimmeAn] = useState(() => {
    try { return localStorage.getItem('pp-live-stimme') !== 'aus'; } catch { return true; }
  });

  const auswertung = useRef(new LiveAuswertung(konfig, NUR_VALIDIERTE_REGELN));
  const satzRef = useRef({ satz: 1, ziel: geplanteSaetze, training: true, repsStart: 0 });
  const pauseTimer = useRef<number | null>(null);
  const clipTime = useRef(0);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const coach = useRef(createSprachCoach()).current;

  // ── Kamera & Erkennung ─────────────────────────────────────────────────────

  const kamera = usePoseKamera((bild, welt, jetzt) => {
    const s = auswertung.current.verarbeite(bild, welt, jetzt);
    zeichneSkelett(kamera.canvas.current, bild, s.markiert, s.bewertung.status, !konfig && s.bewertung.status === 'gut');
    setSnap(s);
    pruefeFortschritt(s);
  });

  function kameraStopp() {
    kamera.stopp();
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }

  useEffect(() => {
    coach.setAktiv(stimmeAn);
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = body;
      void wakeLock.current?.release().catch(() => {});
      if (pauseTimer.current) window.clearInterval(pauseTimer.current);
      coach.aufraeumen();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Avatar-Vorlage läuft in Endlosschleife mit
  useEffect(() => {
    const dauer = source ? avatarTiming(source.key)?.duration ?? 0 : 0;
    if (!dauer) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      clipTime.current = (((performance.now() - t0) / 1000) % dauer);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [source]);

  async function starten() {
    coach.entsperren(); // synchron im Klick, sonst bleibt iOS Safari stumm
    setPhase('laden');
    if (!(await kamera.start())) {
      setPhase('fehler');
      return;
    }
    auswertung.current.neueSitzung();
    setPhase('aktiv');
    try { wakeLock.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
    coach.sage(konfig
      ? 'Los geht\'s. Ich sage dir Bescheid, wenn etwas nicht stimmt.'
      : 'Los geht\'s. Mach die Bewegung wie der Avatar.', PRIORITAET.satz);
  }

  // ── Sätze, Pausen ──────────────────────────────────────────────────────────

  function pruefeFortschritt(s: Momentaufnahme) {
    const st = satzRef.current;
    if (!st.training || !konfig) return;
    if (zaehltReps) {
      const reps = s.wiederholungen - st.repsStart;
      setRepsImSatz(Math.min(reps, item.reps));
      if (reps >= item.reps) satzGeschafft();
    } else if (s.haltSekunden >= haltZiel) {
      satzGeschafft();
    }
  }

  function satzGeschafft() {
    const st = satzRef.current;
    if (!st.training) return;
    st.training = false;
    if (st.satz >= st.ziel) {
      coach.sage('Geschafft! Alle Sätze erledigt. Super gemacht.', PRIORITAET.satz);
      beenden();
      return;
    }
    const seitenwechsel = item.perSide && st.satz % 2 === 1;
    coach.sage(`${seitenwechsel ? 'Seite wechseln.' : `Satz geschafft.`} ${pauseSekunden > 0 ? `${pauseSekunden} Sekunden Pause.` : ''}`, PRIORITAET.satz);
    if (pauseSekunden <= 0) { naechsterSatz(); return; }
    setPauseRest(pauseSekunden);
    let rest = pauseSekunden;
    pauseTimer.current = window.setInterval(() => {
      rest -= 1;
      if (rest === 3) coach.sage('Noch drei Sekunden.', PRIORITAET.info);
      if (rest <= 0) naechsterSatz();
      else setPauseRest(rest);
    }, 1000);
    setPauseRest(rest);
  }

  function naechsterSatz() {
    if (pauseTimer.current) { window.clearInterval(pauseTimer.current); pauseTimer.current = null; }
    const st = satzRef.current;
    st.satz += 1;
    st.repsStart = auswertung.current.wiederholungen;
    st.training = true;
    auswertung.current.neuerSatz();
    setSatz(st.satz);
    setRepsImSatz(0);
    setPauseRest(0);
    coach.sage(`Weiter geht's: ${satzText(st.satz, st.ziel)}.`, PRIORITAET.satz);
  }

  function satzText(n: number, ziel: number) {
    if (!item.perSide) return `Satz ${n} von ${ziel}`;
    return `Satz ${Math.ceil(n / 2)} von ${Math.ceil(ziel / 2)}, ${n % 2 === 1 ? 'erste' : 'zweite'} Seite`;
  }

  function reduziereSaetze(neu: number) {
    const st = satzRef.current;
    st.ziel = Math.max(st.satz, Math.min(st.ziel, neu));
    setZielSaetze(st.ziel);
  }

  function beenden() {
    if (pauseTimer.current) { window.clearInterval(pauseTimer.current); pauseTimer.current = null; }
    kameraStopp();
    setPhase('nachher');
  }

  // ── Schmerz ────────────────────────────────────────────────────────────────

  function schmerzVorherGewaehlt(n: number) {
    setSchmerzVorher(n);
    // Vor dem Start darf die Auswahl noch geändert werden – Satzzahl immer neu ab Plan
    const moderat = n >= PAIN_MODERATE_LEVEL && n < PAIN_STOP_LEVEL;
    satzRef.current.ziel = moderat ? Math.max(seitenFaktor, geplanteSaetze - seitenFaktor) : geplanteSaetze;
    setZielSaetze(satzRef.current.ziel);
    setHinweisModerat(moderat);
  }

  function schmerzWaehrend(n: number) {
    setSchmerzOffen(false);
    if (n >= PAIN_STOP_LEVEL) {
      coach.sage('Hohe Schmerzen. Wir hören hier auf. Bitte sprich mit deiner Praxis.', PRIORITAET.sicherheit);
      setAbbruchWegenSchmerz(true);
      setSchmerzNachher(n);
      beenden();
    } else if (n >= PAIN_MODERATE_LEVEL) {
      coach.sage('Moderate Schmerzen. Du musst heute nicht die volle Bewegungsweite schaffen. Hör auf deinen Körper.', PRIORITAET.sicherheit);
      reduziereSaetze(satzRef.current.ziel - seitenFaktor);
      setHinweisModerat(true);
    }
  }

  async function speichernUndFertig() {
    setSpeichern('busy');
    try {
      await onLog(item.exerciseId, schmerzNachher);
      setSpeichern('idle');
      setPhase('fertig');
    } catch {
      setSpeichern('fehler');
    }
  }

  // ── Sprachausgabe der Korrekturen ─────────────────────────────────────────

  const status = snap?.bewertung.status;
  const text = snap?.bewertung.text ?? '';
  useEffect(() => {
    if (phase !== 'aktiv' || pauseRest > 0 || !text) return;
    let verzoegerung: number | null = null;
    let prio: (typeof PRIORITAET)[keyof typeof PRIORITAET] = PRIORITAET.korrektur;
    if (status === 'falsch') verzoegerung = 400;
    else if (status === 'neutral') { verzoegerung = 1800; prio = PRIORITAET.info; }
    if (verzoegerung === null) return;
    const t = window.setTimeout(() => coach.sage(text, prio), verzoegerung);
    return () => window.clearTimeout(t);
  }, [text, status, phase, pauseRest, coach]);

  useEffect(() => {
    if (phase === 'aktiv' && repsImSatz > 0) coach.sage(String(repsImSatz), PRIORITAET.info);
  }, [repsImSatz, phase, coach]);

  const haltAnzeige = Math.floor(snap?.haltSekunden ?? 0);
  useEffect(() => {
    if (phase === 'aktiv' && haltAnzeige > 0 && haltAnzeige % 5 === 0) coach.sage(`${haltAnzeige} Sekunden`, PRIORITAET.info);
  }, [haltAnzeige, phase, coach]);

  const rumpf = Boolean(snap?.rumpfAbweichung && konfig?.rumpfCheck);
  useEffect(() => {
    if (rumpf && phase === 'aktiv' && konfig?.textRumpfAbweichung) coach.sage(konfig.textRumpfAbweichung, PRIORITAET.sicherheit);
  }, [rumpf, phase, konfig, coach]);

  function stimmeUmschalten() {
    const neu = !stimmeAn;
    setStimmeAn(neu);
    coach.setAktiv(neu);
    if (neu) { coach.entsperren(); coach.sage('Sprachausgabe an.', PRIORITAET.satz); }
    try { localStorage.setItem('pp-live-stimme', neu ? 'an' : 'aus'); } catch { /* egal */ }
  }

  // ── Ansicht ────────────────────────────────────────────────────────────────

  const dosis = `${item.sets} × ${item.holdSeconds ? `${item.holdSeconds} s halten` : `${item.reps} Wdh.`}${item.perSide ? ' pro Seite' : ''}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Live-Korrektur: ${item.name}`}
      className="fixed inset-0 z-50 bg-primary-800 text-white flex flex-col"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* Kopfzeile */}
      <div className="flex items-center gap-3 px-4 py-3 max-w-lg mx-auto w-full">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-primary-100">Live-Korrektur</p>
          <h1 className="font-display font-semibold truncate">{item.name}</h1>
        </div>
        {coach.verfuegbar && (
          <button
            type="button"
            onClick={stimmeUmschalten}
            aria-pressed={stimmeAn}
            className={`h-10 px-3 rounded-full text-xs font-semibold border ${stimmeAn ? 'bg-white text-primary-800 border-white' : 'border-white/40 text-white'}`}
          >
            Stimme {stimmeAn ? 'an' : 'aus'}
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Schließen" className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" /></svg>
        </button>
      </div>

      {phase === 'vorher' && (
        <div className="flex-1 overflow-y-auto px-5 pb-6 max-w-lg mx-auto w-full flex flex-col gap-5">
          <div className="bg-white/10 rounded-xl p-4 flex flex-col gap-2">
            <p className="font-medium">{dosis}</p>
            <p className="text-body-sm text-primary-100 leading-relaxed">
              {konfig
                ? 'Die App erkennt deine Bewegung, zählt mit und sagt dir, wenn du etwas korrigieren solltest.'
                : 'Du siehst dich selbst neben dem Avatar und kannst die Ausführung vergleichen. Für diese Übung gibt es noch keine automatische Formprüfung – Sätze schaltest du selbst weiter.'}
            </p>
            {konfig?.kameraHinweis && <p className="text-body-sm text-accent-500">📱 {konfig.kameraHinweis}</p>}
            <p className="text-xs text-primary-100">🔒 Das Kamerabild bleibt auf deinem Gerät. Es wird nichts aufgenommen oder gesendet.</p>
          </div>

          <div>
            <p className="text-body-sm font-medium mb-2">Wie stark sind deine Schmerzen gerade?</p>
            <div className="bg-white rounded-xl p-3 text-neutral-900">
              <PainScale value={schmerzVorher} onChange={schmerzVorherGewaehlt} />
            </div>
            {schmerzVorher !== null && schmerzVorher >= PAIN_STOP_LEVEL && (
              <p role="alert" className="mt-3 text-body-sm bg-danger rounded-lg px-3 py-2 leading-relaxed">
                Das ist viel. Bitte trainiere heute nicht und sprich zuerst mit deiner Praxis.
              </p>
            )}
            {hinweisModerat && schmerzVorher !== null && schmerzVorher < PAIN_STOP_LEVEL && (
              <p role="status" className="mt-3 text-body-sm bg-accent-500 text-neutral-900 rounded-lg px-3 py-2 leading-relaxed">
                Heute ein Satz weniger. Du musst nicht die volle Bewegungsweite schaffen – hör auf deinen Körper.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void starten()}
            disabled={schmerzVorher === null || schmerzVorher >= PAIN_STOP_LEVEL}
            className="mt-auto w-full min-h-[56px] rounded-xl bg-accent-500 text-neutral-900 font-display font-semibold text-lg disabled:opacity-40"
          >
            Kamera starten
          </button>
        </div>
      )}

      {phase === 'laden' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="w-10 h-10 rounded-full border-4 border-white/30 border-t-white animate-spin" />
          <p className="text-body-sm text-primary-100">Kamera und Bewegungserkennung werden geladen…</p>
        </div>
      )}

      {phase === 'fehler' && (
        <div role="alert" className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto">
          <p className="text-body leading-relaxed">{kamera.fehler}</p>
          <button type="button" onClick={() => setPhase('vorher')} className="min-h-[48px] px-6 rounded-xl bg-white text-primary-800 font-semibold">Zurück</button>
        </div>
      )}

      {phase === 'aktiv' && (
        <div className="flex-1 min-h-0 flex flex-col max-w-lg mx-auto w-full px-3 pb-3 gap-3">
          <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden bg-black">
            <video ref={kamera.videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
            <canvas ref={kamera.canvasRef} className="absolute inset-0 w-full h-full object-cover -scale-x-100" />

            {source && <Vorlage source={source} clipTimeRef={clipTime} />}

            {rumpf && pauseRest === 0 && (
              <div className="absolute top-2 left-2 rounded-full bg-danger px-3 py-1 text-xs font-semibold">Rumpf schwingt mit</div>
            )}

            {pauseRest > 0 && (
              <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center gap-2 text-center px-6">
                <p className="font-semibold">{item.perSide && satz % 2 === 1 ? 'Seite wechseln' : `Satz geschafft!`}</p>
                <p className="text-body-sm text-primary-100">Weiter mit {satzText(satz + 1, zielSaetze)} in</p>
                <p className="font-display text-5xl font-bold tabular-nums">{pauseRest}s</p>
                <button type="button" onClick={naechsterSatz} className="mt-2 min-h-[44px] px-5 rounded-xl bg-white/15 font-semibold text-body-sm">Pause überspringen</button>
              </div>
            )}

            {schmerzOffen && (
              <div className="absolute inset-x-2 bottom-2 rounded-xl bg-white p-3 text-neutral-900 shadow-lg">
                <p className="text-body-sm font-medium mb-2">Wie stark sind die Schmerzen jetzt?</p>
                <PainScale value={null} onChange={schmerzWaehrend} />
                <button type="button" onClick={() => setSchmerzOffen(false)} className="mt-2 text-xs text-neutral-500 underline">Abbrechen</button>
              </div>
            )}
          </div>

          {/* Status & Zähler */}
          <div className="bg-white rounded-2xl p-4 text-neutral-900 flex flex-col gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <StatusPill status={status ?? 'neutral'} spiegel={!konfig} />
              <span className="text-body-sm text-neutral-600">
                {satzText(satz, zielSaetze)}
                {konfig && (zaehltReps
                  ? <> · <strong className="text-neutral-900 tabular-nums">{repsImSatz}</strong>/{item.reps} Wdh.</>
                  : <> · <strong className="text-neutral-900 tabular-nums">{haltAnzeige}</strong>/{haltZiel} s</>)}
                {!konfig && <> · Ziel: {item.holdSeconds ? `${item.holdSeconds} s halten` : `${item.reps} Wdh.`}</>}
              </span>
            </div>
            <p className="text-body-sm min-h-[40px] leading-snug" aria-live="polite">{text || 'Stell dich vor die Kamera.'}</p>
            {konfig && <Messanzeige konfig={konfig} wert={snap?.wert ?? null} bewertung={snap?.bewertung} />}
            {zielSaetze < geplanteSaetze && (
              <p className="text-xs text-neutral-700 font-medium">Satzanzahl wegen Schmerzen angepasst (geplant: {item.sets}).</p>
            )}
            {hinweisModerat && (
              <p className="text-xs text-neutral-500">Du musst heute nicht die volle Bewegungsweite schaffen.</p>
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setSchmerzOffen((v) => !v)} className="min-h-[44px] px-4 rounded-xl border border-danger text-danger font-semibold text-body-sm">
                Schmerzen
              </button>
              {!konfig ? (
                <button type="button" onClick={satzGeschafft} disabled={pauseRest > 0} className="flex-1 min-h-[44px] rounded-xl bg-primary-600 text-white font-semibold text-body-sm disabled:opacity-40">
                  {satz >= zielSaetze ? 'Übung fertig' : 'Satz geschafft'}
                </button>
              ) : (
                <button type="button" onClick={beenden} className="flex-1 min-h-[44px] rounded-xl bg-neutral-100 text-neutral-800 font-semibold text-body-sm">
                  Übung beenden
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {phase === 'nachher' && (
        <div className="flex-1 overflow-y-auto px-5 pb-6 max-w-lg mx-auto w-full flex flex-col gap-5">
          {abbruchWegenSchmerz ? (
            <div role="alert" className="bg-danger rounded-xl p-4 leading-relaxed">
              <p className="font-semibold">Wir hören hier auf</p>
              <p className="text-body-sm mt-1">Du hast starke Schmerzen angegeben. Bitte trainiere heute nicht weiter und sprich mit deiner Praxis.</p>
            </div>
          ) : (
            <div className="bg-white/10 rounded-xl p-4">
              <p className="font-display text-lg font-semibold">Gut gemacht!</p>
              <p className="text-body-sm text-primary-100 mt-1">Wie stark sind die Schmerzen jetzt, nach der Übung?</p>
            </div>
          )}
          <div className="bg-white rounded-xl p-3 text-neutral-900">
            <PainScale value={schmerzNachher} onChange={setSchmerzNachher} />
          </div>
          {schmerzVorher !== null && schmerzNachher !== null && (
            <p className="text-body-sm text-primary-100">{schmerzVergleich(schmerzVorher, schmerzNachher)}</p>
          )}
          {speichern === 'fehler' && <p role="alert" className="text-body-sm bg-danger rounded-lg px-3 py-2">Speichern hat nicht geklappt. Bitte versuch es noch einmal.</p>}
          <button
            type="button"
            onClick={() => void speichernUndFertig()}
            disabled={speichern === 'busy'}
            className="mt-auto w-full min-h-[56px] rounded-xl bg-accent-500 text-neutral-900 font-display font-semibold text-lg disabled:opacity-50"
          >
            {speichern === 'busy' ? 'Wird gespeichert…' : 'Als erledigt speichern'}
          </button>
          <button type="button" onClick={onClose} className="text-body-sm text-primary-100 underline">Ohne Speichern schließen</button>
        </div>
      )}

      {phase === 'fertig' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto">
          <div className="w-16 h-16 rounded-full bg-accent-500 text-neutral-900 flex items-center justify-center">
            <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
          <h2 className="font-display text-display-sm">Gespeichert</h2>
          <p className="text-body-sm text-primary-100">Deine Praxis sieht, dass du die Übung heute gemacht hast.</p>
          <button type="button" onClick={onClose} className="min-h-[48px] px-8 rounded-xl bg-white text-primary-800 font-semibold">Fertig</button>
        </div>
      )}
    </div>
  );
}

// Eigene, gemerkte Komponente: die Kamera-Schleife rendert bis zu 30× pro
// Sekunde neu, der 3D-Avatar soll davon nicht jedes Mal mitgerissen werden.
const Vorlage = memo(function Vorlage({ source, clipTimeRef }: { source: AvatarSource; clipTimeRef: { current: number } }) {
  return (
    <div className="absolute top-2 right-2 w-24 h-32 sm:w-32 sm:h-44 rounded-xl overflow-hidden bg-black/50 border border-white/25 pointer-events-none">
      <WorkoutAvatar source={source} clipTimeRef={clipTimeRef} mirrored height="100%" />
      <span className="absolute bottom-0 inset-x-0 text-center text-[10px] uppercase tracking-wide bg-black/60 py-0.5">Vorlage</span>
    </div>
  );
});

/** Gemessener Gelenkwinkel (bzw. Fersenhöhe) mit Ziel- und Ruhebereich */
function Messanzeige({ konfig, wert, bewertung }: { konfig: UebungsKonfig; wert: number | null; bewertung?: Bewertung }) {
  if (konfig.version === 2 && konfig.typ === 'dehnung') {
    return (
      <p className="text-xs text-neutral-500">
        Schlüsselpose: <strong className="text-base text-neutral-900 tabular-nums">{bewertung?.gesamt ? `${bewertung.erfuelltAnzahl}/${bewertung.gesamt}` : '–'}</strong> erfüllt
      </p>
    );
  }
  const zm = konfig.version === 2 && konfig.zaehler ? konfig.messungen[konfig.zaehler] : null;
  const inCm = zm?.art === 'hoehe';
  const fmt = (v: number) => (inCm ? `${Math.round(v * 100)} cm` : `${Math.round(v)}°`);
  const label = inCm ? 'Fersenhöhe' : zm?.beschreibung.split(/[(,]/)[0].trim() || 'Gelenkwinkel';
  const bereich = konfig.typ === 'halten'
    ? `Ziel ${fmt(konfig.min)}–${fmt(konfig.max)}`
    : konfig.ziel && konfig.ruhe ? `Ziel ${fmt(konfig.ziel.min)}–${fmt(konfig.ziel.max)} · Start ${fmt(konfig.ruhe.min)}–${fmt(konfig.ruhe.max)}` : '';
  return (
    <p className="text-xs text-neutral-500 flex items-baseline gap-2 flex-wrap">
      <span>{label}:</span>
      <strong className="text-xl text-neutral-900 tabular-nums">{wert === null ? '–' : fmt(wert)}</strong>
      <span>{bereich}</span>
    </p>
  );
}

function StatusPill({ status, spiegel }: { status: Status; spiegel: boolean }) {
  const map: Record<Status, [string, string]> = {
    gut: [spiegel ? 'Im Bild' : 'Korrekt', 'bg-primary-100 text-primary-800'],
    falsch: ['Korrigieren', 'bg-danger text-white'],
    unterwegs: ['In Bewegung', 'bg-accent-tint text-neutral-900'],
    neutral: ['Bereit', 'bg-neutral-100 text-neutral-700'],
  };
  const [label, cls] = map[status];
  return <span className={`rounded-full px-3 py-1 text-xs font-bold ${cls}`}>{label}</span>;
}

function schmerzVergleich(vorher: number, nachher: number): string {
  const d = nachher - vorher;
  if (d <= -1) return `Schmerzen gesunken: ${vorher} → ${nachher}. Gutes Zeichen.`;
  if (d >= 2) return `Schmerzen deutlich gestiegen: ${vorher} → ${nachher}. Bitte sag deiner Praxis Bescheid.`;
  if (d >= 1) return `Schmerzen leicht gestiegen: ${vorher} → ${nachher}.`;
  return `Schmerzen unverändert: ${vorher} → ${nachher}.`;
}
