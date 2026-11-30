import { useEffect, useMemo, useRef, useState } from 'react';
import { getExerciseKey } from '../ExerciseAvatar3D.tsx';
import { LiveAuswertung, type Momentaufnahme } from '../../lib/live/auswertung.ts';
import { liveKonfig } from '../../lib/live/uebungen.ts';
import type { KameraStatus } from '../../lib/live/usePoseKamera.ts';
import { usePoseKamera, zeichneSkelett } from '../../lib/live/usePoseKamera.ts';

// Kleines Kamerafenster im Training: läuft neben dem Avatar mit, zeigt das
// Skelett, den gemessenen Winkel und Korrekturen. Das Tempo gibt weiterhin
// der Avatar vor – die Kamera zählt hier nicht selbst, sie prüft die Form.
// Antippen schaltet zwischen klein und groß um.

const NUR_VALIDIERTE_REGELN = import.meta.env.VITE_NUR_VALIDIERTE_REGELN === 'true';
/** Mindestabstand zwischen zwei gesprochenen Korrekturen (Zählansagen haben Vorrang) */
const KORREKTUR_ABSTAND_MS = 5000;
const GLEICHER_TEXT_SPERRE_MS = 12000;

interface Props {
  exerciseName: string;
  /** true, solange gerade Wiederholungen laufen (nicht in Intro, Pause, Schmerzabfrage) */
  bewerten: boolean;
  /** Korrektur ansagen (über die Sprachausgabe des Trainings) */
  sage: (text: string) => void;
  /** Kamera starten/stoppen kommt vom Training */
  onStatus?: (status: KameraStatus) => void;
  startSignal: number;
}

export function KameraFenster({ exerciseName, bewerten, sage, onStatus, startSignal }: Props) {
  const konfig = useMemo(() => liveKonfig(getExerciseKey(exerciseName)), [exerciseName]);
  const auswertung = useRef(new LiveAuswertung(konfig, NUR_VALIDIERTE_REGELN));
  const bewertenRef = useRef(bewerten);
  bewertenRef.current = bewerten;
  const [snap, setSnap] = useState<Momentaufnahme | null>(null);
  const [gross, setGross] = useState(false);
  const zuletzt = useRef({ zeit: 0, texte: new Map<string, number>() });

  // Neue Übung → neue Auswertung (eigene Grenzwerte, eigener Zyklus)
  useEffect(() => {
    auswertung.current = new LiveAuswertung(konfig, NUR_VALIDIERTE_REGELN);
    setSnap(null);
  }, [konfig]);

  const kamera = usePoseKamera((bild, welt, jetzt) => {
    const s = auswertung.current.verarbeite(bild, welt, jetzt);
    const status = bewertenRef.current ? s.bewertung.status : 'neutral';
    zeichneSkelett(kamera.canvas.current, bild, s.markiert, status, !konfig && status === 'gut', 1.4);
    setSnap(s);
  });

  useEffect(() => { onStatus?.(kamera.status); }, [kamera.status, onStatus]);
  useEffect(() => {
    if (startSignal > 0) void kamera.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSignal]);

  // Korrekturen ansagen – nur bei stabilem Fehler während der Wiederholungen
  const text = snap?.bewertung.text ?? '';
  const falsch = snap?.bewertung.status === 'falsch';
  useEffect(() => {
    if (!bewerten || !falsch || !konfig) return;
    const t = window.setTimeout(() => {
      const jetzt = Date.now();
      const z = zuletzt.current;
      if (jetzt - z.zeit < KORREKTUR_ABSTAND_MS) return;
      if (jetzt - (z.texte.get(text) ?? 0) < GLEICHER_TEXT_SPERRE_MS) return;
      z.zeit = jetzt;
      z.texte.set(text, jetzt);
      sage(text);
    }, 600);
    return () => window.clearTimeout(t);
  }, [text, falsch, bewerten, konfig, sage]);

  const status = bewerten ? snap?.bewertung.status ?? 'neutral' : 'neutral';
  const rahmen = status === 'gut' ? 'border-[#34c759]' : status === 'falsch' ? 'border-[#ff3b30]' : status === 'unterwegs' ? 'border-[#ff7a3d]' : 'border-white/70';
  const winkel = snap?.wert;
  const zm = konfig?.version === 2 && konfig.zaehler ? konfig.messungen[konfig.zaehler] : null;
  const winkelText = winkel == null ? null : zm?.art === 'hoehe' ? `${Math.round(winkel * 100)} cm` : `${Math.round(winkel)}°`;

  const hinweis = kamera.status === 'laden'
    ? 'Kamera startet…'
    : kamera.status === 'fehler'
      ? kamera.fehler
      : !bewerten
        ? (konfig ? 'Bereit' : 'Spiegel')
        : !konfig
          ? (status === 'gut' ? 'Gut im Bild' : 'Ganz ins Bild')
          : text;

  if (kamera.status === 'aus') return null;

  return (
    <button
      type="button"
      onClick={() => setGross((g) => !g)}
      aria-label={gross ? 'Kamerabild verkleinern' : 'Kamerabild vergrößern'}
      className={`absolute top-3 left-3 z-10 flex flex-col rounded-2xl overflow-hidden border-[3px] bg-black shadow-lg transition-[width] duration-base text-left ${rahmen} ${
        gross ? 'w-[58%] max-w-[300px]' : 'w-[34%] max-w-[170px]'
      }`}
    >
      <div className="relative w-full aspect-[3/4] bg-black">
        <video ref={kamera.videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
        <canvas ref={kamera.canvasRef} className="absolute inset-0 w-full h-full object-cover -scale-x-100" />
        {winkelText && bewerten && (
          <span className="absolute top-1.5 left-1.5 rounded-md bg-black/70 text-white text-xs font-bold px-1.5 py-0.5 tabular-nums">{winkelText}</span>
        )}
        <span className="absolute top-1.5 right-1.5 rounded-md bg-black/60 text-white text-[10px] font-semibold px-1.5 py-0.5">LIVE</span>
      </div>
      {hinweis && (
        <p className={`px-2 py-1.5 text-[11px] leading-snug font-medium ${status === 'falsch' ? 'bg-danger text-white' : 'bg-white text-neutral-800'} `}>
          <span className={`block ${gross ? '' : 'line-clamp-3'}`}>{hinweis}</span>
        </p>
      )}
    </button>
  );
}
