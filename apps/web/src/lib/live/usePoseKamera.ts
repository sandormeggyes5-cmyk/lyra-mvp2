import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Punkt, Status } from './bewertung.ts';
import { blockiereTelemetrie } from './keineTelemetrie.ts';

// Kamera + MediaPipe-Bewegungserkennung als Hook – gemeinsam genutzt von der
// Einzelübung (LiveKorrektur) und dem Training (KameraFenster).
// Alles läuft im Browser; Modell und WebAssembly liegen unter /mediapipe.

export type KameraStatus = 'aus' | 'laden' | 'an' | 'fehler';
export type ErgebnisHandler = (bild: Punkt[] | undefined, welt: Punkt[] | undefined, jetztMs: number) => void;

let landmarkerPromise: Promise<PoseLandmarker> | null = null;

/** Modell nur einmal pro Seite laden – auch wenn mehrere Übungen nacheinander die Kamera nutzen. */
function ladeLandmarker(): Promise<PoseLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      blockiereTelemetrie();
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const vision = await FilesetResolver.forVisionTasks('/mediapipe');
      const erstelle = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: '/mediapipe/pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      // Ältere Handys ohne passende Grafikunterstützung: auf CPU ausweichen
      return erstelle('GPU').catch(() => erstelle('CPU'));
    })().catch((e) => { landmarkerPromise = null; throw e; });
  }
  return landmarkerPromise;
}

export function kameraFehlerText(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'unsicher') return 'Die Kamera funktioniert nur über eine sichere Verbindung (https) oder auf localhost.';
  if (name === 'NotAllowedError') return 'Der Kamera-Zugriff wurde nicht erlaubt. Du kannst ihn in den Browser-Einstellungen für diese Seite freigeben.';
  if (name === 'NotFoundError') return 'Es wurde keine Kamera gefunden.';
  return 'Die Kamera konnte nicht gestartet werden.';
}

export function usePoseKamera(onErgebnis: ErgebnisHandler) {
  const [status, setStatus] = useState<KameraStatus>('aus');
  const [fehler, setFehler] = useState('');
  const handler = useRef(onErgebnis);
  handler.current = onErgebnis;

  const stream = useRef<MediaStream | null>(null);
  const landmarker = useRef<PoseLandmarker | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const raf = useRef(0);
  const letzteZeit = useRef(-1);
  const lebt = useRef(true);

  const schleife = useCallback(() => {
    const v = video.current;
    const lm = landmarker.current;
    if (!v || !lm || !stream.current) return;
    if (v.readyState >= 2 && v.currentTime !== letzteZeit.current) {
      letzteZeit.current = v.currentTime;
      const jetzt = performance.now();
      lm.detectForVideo(v, jetzt, (res) => handler.current(res.landmarks[0], res.worldLandmarks[0], jetzt));
    }
    raf.current = requestAnimationFrame(schleife);
  }, []);

  const verbinde = useCallback(() => {
    const v = video.current;
    if (!v || !stream.current || v.srcObject === stream.current) return;
    v.srcObject = stream.current;
    const los = () => {
      if (canvas.current) {
        canvas.current.width = v.videoWidth;
        canvas.current.height = v.videoHeight;
      }
      void v.play().catch(() => {});
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(schleife);
    };
    if (v.readyState >= 1) los();
    else v.onloadedmetadata = los;
  }, [schleife]);

  /** Callback-Refs: das Video-Element kann später erscheinen als der Stream */
  const videoRef = useCallback((el: HTMLVideoElement | null) => { video.current = el; verbinde(); }, [verbinde]);
  const canvasRef = useCallback((el: HTMLCanvasElement | null) => { canvas.current = el; }, []);

  const stopp = useCallback(() => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    letzteZeit.current = -1;
    if (lebt.current) setStatus('aus');
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    setStatus('laden');
    setFehler('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsicher');
      const [lm, s] = await Promise.all([
        ladeLandmarker(),
        stream.current
          ? Promise.resolve(stream.current)
          : navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 720 }, height: { ideal: 1280 }, facingMode: 'user' }, audio: false }),
      ]);
      if (!lebt.current) { s.getTracks().forEach((t) => t.stop()); return false; }
      landmarker.current = lm;
      stream.current = s;
      setStatus('an');
      verbinde();
      return true;
    } catch (err) {
      stopp();
      if (lebt.current) { setFehler(kameraFehlerText(err)); setStatus('fehler'); }
      return false;
    }
  }, [stopp, verbinde]);

  useEffect(() => {
    lebt.current = true;
    return () => { lebt.current = false; stopp(); };
  }, [stopp]);

  return { status, fehler, start, stopp, videoRef, canvasRef, canvas };
}

// ── Skelett zeichnen ─────────────────────────────────────────────────────────

const VERBINDUNGEN: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];
// Signalfarben aufs Kamerabild – Marken-Teal wäre auf dem Video kaum zu sehen.
export const SKELETT_FARBE: Record<Status, string> = { gut: '#34c759', falsch: '#ff3b30', neutral: '#d4d4d4', unterwegs: '#ff7a3d' };

export function zeichneSkelett(
  c: HTMLCanvasElement | null,
  bild: Punkt[] | undefined,
  markiert: [number, number][],
  status: Status,
  allesHervorheben = false,
  dicke = 1,
): void {
  const ctx = c?.getContext('2d');
  if (!c || !ctx) return;
  ctx.clearRect(0, 0, c.width, c.height);
  if (!bild) return;
  const istMarkiert = (a: number, b: number) => markiert.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  ctx.lineCap = 'round';
  for (const [a, b] of VERBINDUNGEN) {
    const p = bild[a];
    const q = bild[b];
    if (!p || !q || (p.visibility ?? 1) < 0.3 || (q.visibility ?? 1) < 0.3) continue;
    const hervor = istMarkiert(a, b) || allesHervorheben;
    ctx.lineWidth = (hervor ? 7 : 4) * dicke;
    ctx.strokeStyle = hervor ? SKELETT_FARBE[status] : 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(p.x * c.width, p.y * c.height);
    ctx.lineTo(q.x * c.width, q.y * c.height);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const p = bild[i];
    if (!p || (p.visibility ?? 1) < 0.3) continue;
    ctx.beginPath();
    ctx.arc(p.x * c.width, p.y * c.height, 5 * dicke, 0, Math.PI * 2);
    ctx.fill();
  }
}
