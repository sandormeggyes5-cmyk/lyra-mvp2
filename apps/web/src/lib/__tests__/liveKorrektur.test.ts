import { describe, it, expect } from 'vitest';
import { LiveAuswertung } from '../live/auswertung.ts';
import { LIVE_UEBUNGEN } from '../live/uebungen.ts';
import { benoetigtePunkte, markierteIndizes, punktIndex, type Punkt } from '../live/bewertung.ts';
import { createSprachCoach, PRIORITAET, WIEDERHOLUNGS_SPERRE_MS } from '../live/sprachCoach.ts';
import { avatarTiming } from '../avatarTiming.ts';

// Künstliches Skelett (MediaPipe-Weltkoordinaten: Meter, y nach unten),
// aufrecht stehend; `knie` = Kniewinkel beider Beine in Grad.
function stehend(knie = 178, sichtbar = 1): Punkt[] {
  const p: Punkt[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: sichtbar }));
  const set = (i: number, x: number, y: number, z: number) => { p[i] = { x, y, z, visibility: sichtbar }; };
  const phi = ((180 - knie) / 2) * (Math.PI / 180);
  for (const [seite, x] of [['L', -0.1], ['R', 0.1]] as const) {
    const o = seite === 'L' ? 0 : 1;
    const kx = x; const ky = 0.45 * Math.cos(phi); const kz = -0.45 * Math.sin(phi);
    const ay = ky + 0.42 * Math.cos(phi); const az = kz + 0.42 * Math.sin(phi);
    set(23 + o, x, 0, 0);                 // Hüfte
    set(25 + o, kx, ky, kz);              // Knie
    set(27 + o, x, ay, az);               // Knöchel
    set(29 + o, x, ay + 0.05, az + 0.05); // Ferse
    set(31 + o, x, ay + 0.05, az - 0.15); // Zehen
    set(11 + o, x * 1.6, -0.5, 0);        // Schulter
    set(13 + o, x * 1.8, -0.2, 0);        // Ellbogen
    set(15 + o, x * 1.8, 0.05, 0);        // Handgelenk
  }
  p[0] = { x: 0, y: -0.65, z: -0.05, visibility: sichtbar };
  return p;
}

describe('Live-Korrektur: Auswertung', () => {
  it('zählt eine Kniebeuge erst, wenn die Zieltiefe erreicht ist', () => {
    const a = new LiveAuswertung(LIVE_UEBUNGEN.squat);
    let t = 0;
    const frame = (knie: number) => { const s = stehend(knie); t += 33; return a.verarbeite(s, s, t); };

    for (let i = 0; i < 15; i++) frame(178);
    expect(a.wiederholungen).toBe(0);
    for (const k of [160, 140, 120, 100, 95, 95, 95]) frame(k);
    expect(a.wiederholungen).toBe(1);
    for (let i = 0; i < 20; i++) frame(178);
    for (const k of [150, 120, 95, 95]) frame(k);
    expect(a.wiederholungen).toBe(2);
  });

  it('meldet eine unvollständige Wiederholung', () => {
    const a = new LiveAuswertung(LIVE_UEBUNGEN.squat);
    let t = 0;
    let last = a.verarbeite(stehend(), stehend(), t);
    for (let i = 0; i < 15; i++) { t += 33; last = a.verarbeite(stehend(), stehend(), t); }
    for (let i = 0; i < 20; i++) { t += 33; last = a.verarbeite(stehend(140), stehend(140), t); }
    for (let i = 0; i < 40; i++) { t += 33; last = a.verarbeite(stehend(178), stehend(178), t); if (last.bewertung.status === 'falsch') break; }
    expect(a.wiederholungen).toBe(0);
    expect(last.bewertung.text).toBe(LIVE_UEBUNGEN.squat.version === 2 ? LIVE_UEBUNGEN.squat.textUnvollstaendig : '');
  });

  it('Haltezeit läuft nur bei korrekter Position (Wandsitz)', () => {
    const a = new LiveAuswertung(LIVE_UEBUNGEN['wall-sit']);
    let t = 0;
    let s = a.verarbeite(stehend(90), stehend(90), t);
    for (let i = 0; i < 60; i++) { t += 50; s = a.verarbeite(stehend(90), stehend(90), t); }
    expect(s.haltSekunden).toBeGreaterThan(2.9);
    t += 50;
    s = a.verarbeite(stehend(170), stehend(170), t);
    for (let i = 0; i < 12; i++) { t += 50; s = a.verarbeite(stehend(170), stehend(170), t); }
    expect(s.haltSekunden).toBe(0);
    expect(s.bewertung.status).toBe('falsch');
  });

  it('meldet verdeckte Gelenke statt falsch zu bewerten', () => {
    const a = new LiveAuswertung(LIVE_UEBUNGEN.squat);
    const s = a.verarbeite(stehend(178, 0.1), stehend(178, 0.1), 0);
    expect(s.bewertung.status).toBe('neutral');
  });

  it('Spiegel-Modus ohne Formprüfung prüft nur, ob der Körper im Bild ist', () => {
    const a = new LiveAuswertung(null);
    expect(a.verarbeite(stehend(), stehend(), 0).bewertung.status).toBe('gut');
    expect(a.verarbeite(stehend(178, 0.2), stehend(178, 0.2), 33).bewertung.status).toBe('neutral');
    expect(a.verarbeite(undefined, undefined, 66).bewertung.text).toBe('Keine Person erkannt.');
  });
});

describe('Live-Korrektur: Konfiguration', () => {
  it('jede Formprüfung gehört zu einer vorhandenen Avatar-Animation', () => {
    for (const key of Object.keys(LIVE_UEBUNGEN)) expect(avatarTiming(key), key).not.toBeNull();
  });

  it('alle Punktnamen sind gültig', () => {
    for (const [key, k] of Object.entries(LIVE_UEBUNGEN)) {
      expect(() => markierteIndizes(k, 'beide'), key).not.toThrow();
      if (k.version === 2) expect(() => benoetigtePunkte(k, 'L'), key).not.toThrow();
      else expect(() => k.landmarks.map((n) => punktIndex(n, 'L')), key).not.toThrow();
    }
  });

  it('keine Regel gilt als fachlich geprüft, solange niemand sie freigegeben hat', () => {
    for (const k of Object.values(LIVE_UEBUNGEN)) {
      if (k.version !== 2) continue;
      for (const r of [...(k.regeln ?? []), ...(k.schluesselpose ?? [])]) expect(r.validiert).toBe(false);
    }
  });
});

describe('Live-Korrektur: Sprach-Coach', () => {
  function fakeSynth() {
    const gesagt: string[] = [];
    const synth = {
      speaking: false,
      getVoices: () => [],
      speak: (u: { text: string }) => { gesagt.push(u.text); },
      cancel: () => {},
    } as unknown as SpeechSynthesis;
    class U { text: string; lang = ''; rate = 1; volume = 1; voice = null; onend = null; onerror = null; constructor(t: string) { this.text = t; } }
    return { synth, Utterance: U as unknown as typeof SpeechSynthesisUtterance, gesagt };
  }

  it('wiederholt denselben Satz nicht sofort', () => {
    let now = 0;
    const f = fakeSynth();
    const c = createSprachCoach({ synth: f.synth, Utterance: f.Utterance, jetzt: () => now });
    expect(c.sage('Knie nach außen', PRIORITAET.korrektur)).toBe(true);
    expect(c.sage('Knie nach außen', PRIORITAET.korrektur)).toBe(false);
    now += WIEDERHOLUNGS_SPERRE_MS + 1;
    expect(c.sage('Knie nach außen', PRIORITAET.korrektur)).toBe(true);
    expect(f.gesagt).toEqual(['Knie nach außen', 'Knie nach außen']);
  });

  it('bleibt stumm, wenn die Stimme aus ist', () => {
    const f = fakeSynth();
    const c = createSprachCoach({ synth: f.synth, Utterance: f.Utterance });
    c.setAktiv(false);
    expect(c.sage('Hallo')).toBe(false);
  });
});

describe('Live-Korrektur: keine Daten an Google', () => {
  it('erkennt den Statistik-Endpunkt von MediaPipe', async () => {
    const { istBlockiert } = await import('../live/keineTelemetrie.ts');
    expect(istBlockiert('https://odml.pa.googleapis.com/v1/log')).toBe(true);
    expect(istBlockiert('/api/v1/p/abc/log')).toBe(false);
    expect(istBlockiert('/mediapipe/pose_landmarker_lite.task')).toBe(false);
  });
});
