// Reine Bewertungslogik der Live-Korrektur (ohne React/MediaPipe, testbar).
// Übernommen aus dem Kai-Prototyp (lyra-app/src/bewertung.js).
//
// Koordinaten: MediaPipe-worldLandmarks (Meter, Ursprung Hüftmitte, y zeigt
// nach UNTEN). Winkel werden in 3D gerechnet, damit die Messung nicht davon
// abhängt, ob die Person exakt seitlich zur Kamera steht.

export interface Punkt { x: number; y: number; z: number; visibility?: number }
export type Status = 'gut' | 'falsch' | 'neutral' | 'unterwegs';
export interface Bewertung {
  status: Status;
  text: string;
  regel?: Regel;
  erfuelltAnzahl?: number;
  gesamt?: number;
}

export interface Zone { min: number; max: number }
export type Schwere = 'sicherheit' | 'form' | 'hinweis';
export interface Regel {
  id: string;
  messung: string;
  min?: number;
  max?: number;
  phase?: 'immer' | 'ziel' | 'unterwegs';
  schwere?: Schwere;
  text: string;
  beschreibung: string;
  validiert: boolean;
}
export interface Messung {
  art: 'winkel' | 'abstand' | 'verhaeltnis' | 'hoehe' | 'neigung';
  punkte: readonly string[];
  beschreibung: string;
}
export type Lage = 'stand' | 'sitz' | 'ruecken' | 'bauch' | 'vierfuessler' | 'liegend';

interface Basis {
  label: string;
  markierteVerbindungen: [string, string][];
  kameraHinweis?: string;
  saetze: number;
  wiederholungenProSatz?: number;
  haltSekundenProSatz?: number;
  pauseSekunden: number;
  rumpfCheck?: boolean;
  textRumpfAbweichung?: string;
  textGut: string;
  textPause?: string;
}

/** Ein Gelenkwinkel (Version 1): Winkel am mittleren Punkt. */
export interface KonfigV1Wiederholung extends Basis {
  version: 1;
  typ: 'wiederholung';
  landmarks: [string, string, string];
  ruhe: Zone;
  ziel: Zone;
  textUnvollstaendig: string;
  textZuNiedrig: string;
  textZuHoch: string;
}
export interface KonfigV1Halten extends Basis {
  version: 1;
  typ: 'halten';
  landmarks: [string, string, string];
  min: number;
  max: number;
  textNiedrig: string;
  textHoch: string;
}
/** Mehrere Messungen, Formregeln, Lage- und Seitenerkennung (Version 2). */
export interface KonfigV2 extends Basis {
  version: 2;
  typ: 'wiederholung' | 'dehnung';
  lage?: Lage;
  textLage?: string;
  seite: 'rechts' | 'links' | 'beide' | 'sichtbar' | 'auto';
  seitenWahl?: { messung: string; groesser: boolean };
  messungen: Readonly<Record<string, Messung>>;
  zaehler?: string;
  ruhe?: Zone;
  ziel?: Zone;
  textUnvollstaendig?: string;
  textZuNiedrig?: string;
  textZuHoch?: string;
  regeln?: Regel[];
  schluesselpose?: Regel[];
}
export type UebungsKonfig = KonfigV1Wiederholung | KonfigV1Halten | KonfigV2;

export interface BewegungsPhase {
  stand: 'ruhe' | 'unterwegs' | 'ziel';
  zielErreichtImZyklus: boolean;
  wiederholungen: number;
}

// ── Geometrie ────────────────────────────────────────────────────────────────

const sub = (a: Punkt, b: Punkt) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v: { x: number; y: number; z: number }) => Math.hypot(v.x, v.y, v.z);
const OBEN = { x: 0, y: -1, z: 0 };

export function winkelZwischenVektoren(v1: { x: number; y: number; z: number }, v2: { x: number; y: number; z: number }): number | null {
  const l1 = len(v1);
  const l2 = len(v2);
  if (l1 === 0 || l2 === 0) return null;
  const cos = Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (l1 * l2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function winkelAnPunkt(a: Punkt, b: Punkt, c: Punkt): number | null {
  return winkelZwischenVektoren(sub(a, b), sub(c, b));
}

export function mittelpunkt(a: Punkt, b: Punkt): Punkt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

export const MIN_SICHTBARKEIT = 0.5;
export function ausreichendSichtbar(punkte: (Punkt | undefined)[]): boolean {
  return punkte.every((p) => p !== undefined && (p.visibility ?? 1) >= MIN_SICHTBARKEIT);
}

/** Vektor Hüftmitte → Schultermitte (für die Rumpf-Stabilitätsprüfung). */
export function rumpfVektor(welt: Punkt[]) {
  return sub(mittelpunkt(welt[11], welt[12]), mittelpunkt(welt[23], welt[24]));
}
export const RUMPF_TOLERANZ_GRAD = 15;

/** Exponentielle Glättung gegen Tracking-Zittern. */
export const GLAETTUNG_ALPHA = 0.25;
export function glaetten(letzter: number | null, neu: number | null): number | null {
  if (letzter === null || neu === null) return neu;
  return letzter + GLAETTUNG_ALPHA * (neu - letzter);
}
/** Bewertet wird ein kurzes Fenster roher Werte (~0,3 s), damit kurze Spitzen zählen. */
export const FENSTER_GROESSE = 10;

// ── Punktnamen ───────────────────────────────────────────────────────────────

const IDX: Record<string, number> = {
  nase: 0, ohrL: 7, ohrR: 8,
  schulterL: 11, schulterR: 12, ellbogenL: 13, ellbogenR: 14, handgelenkL: 15, handgelenkR: 16,
  hueftL: 23, hueftR: 24, knieL: 25, knieR: 26, knoechelL: 27, knoechelR: 28,
  ferseL: 29, ferseR: 30, zehL: 31, zehR: 32,
};

/** "knieS" + Seite "L" → MediaPipe-Index (S = gemessene Seite, G = Gegenseite). */
export function punktIndex(name: string, seite: 'L' | 'R' = 'R'): number {
  const gegen = seite === 'L' ? 'R' : 'L';
  const n = name.replace(/S$/, seite).replace(/G$/, gegen);
  if (!(n in IDX)) throw new Error(`Unbekannter Punkt: ${name}`);
  return IDX[n];
}

function punkt(welt: Punkt[], name: string, seite: 'L' | 'R'): Punkt | undefined {
  if (name.endsWith('M')) {
    const basis = name.slice(0, -1);
    const a = welt[IDX[basis + 'L']];
    const b = welt[IDX[basis + 'R']];
    return a && b ? mittelpunkt(a, b) : undefined;
  }
  return welt[punktIndex(name, seite)];
}

const MESSARTEN: Record<Messung['art'], (P: Punkt[]) => number | null> = {
  winkel: (P) => winkelAnPunkt(P[0], P[1], P[2]),
  abstand: (P) => len(sub(P[0], P[1])),
  verhaeltnis: (P) => { const n = len(sub(P[2], P[3])); return n > 1e-6 ? len(sub(P[0], P[1])) / n : null; },
  hoehe: (P) => P[1].y - P[0].y,
  neigung: (P) => winkelZwischenVektoren(sub(P[1], P[0]), OBEN),
};

export function messeEine(welt: Punkt[], def: Messung, seite: 'L' | 'R'): number | null {
  const P = def.punkte.map((n) => punkt(welt, n, seite));
  if (P.some((p) => !p)) return null;
  return MESSARTEN[def.art](P as Punkt[]);
}

export function benoetigtePunkte(konfig: KonfigV2, seite: 'L' | 'R'): number[] {
  const out = new Set<number>();
  for (const def of Object.values(konfig.messungen)) {
    for (const n of def.punkte) {
      if (n.endsWith('M')) { out.add(IDX[n.slice(0, -1) + 'L']); out.add(IDX[n.slice(0, -1) + 'R']); }
      else out.add(punktIndex(n, seite));
    }
  }
  return [...out];
}

// ── Lage und Seite ───────────────────────────────────────────────────────────

/** Grobe Lage-Erkennung, um offensichtlich falsche Ausgangsstellungen abzufangen. */
export function erkenneLage(welt: Punkt[]): Lage | null {
  const H = mittelpunkt(welt[23], welt[24]);
  const S = mittelpunkt(welt[11], welt[12]);
  const K = mittelpunkt(welt[25], welt[26]);
  const neig = winkelZwischenVektoren(sub(S, H), OBEN);
  if (neig === null) return null;
  if (neig < 45) return K.y - H.y > 0.3 ? 'stand' : 'sitz';
  if (neig > 55) {
    const knieTief = Math.max(welt[25].y, welt[26].y) - H.y;
    const handTief = Math.max(welt[15].y, welt[16].y) - S.y;
    if (knieTief > 0.25 && handTief > 0.3) return 'vierfuessler';
    const nase = welt[0];
    if (nase.y < S.y - 0.04) return 'ruecken';
    if (nase.y > S.y - 0.01) return 'bauch';
    return 'liegend';
  }
  return null;
}

export function lagePasst(erkannt: Lage | null, gefordert?: Lage): boolean {
  if (!gefordert) return true;
  if (erkannt === null) return false;
  if (gefordert === 'liegend') return ['ruecken', 'bauch', 'liegend'].includes(erkannt);
  if (gefordert === 'ruecken' && erkannt === 'liegend') return true;
  return erkannt === gefordert;
}

export function waehleSeite(welt: Punkt[], konfig: KonfigV2): 'L' | 'R' | 'beide' {
  const s = konfig.seite;
  if (s === 'rechts') return 'R';
  if (s === 'links') return 'L';
  if (s === 'beide') return 'beide';
  if (s === 'sichtbar') {
    const sicht = (sd: 'L' | 'R') => benoetigtePunkte(konfig, sd).reduce((acc, i) => acc + (welt[i]?.visibility ?? 1), 0);
    return sicht('L') > sicht('R') ? 'L' : 'R';
  }
  const wahl = konfig.seitenWahl!;
  const def = konfig.messungen[wahl.messung];
  const l = messeEine(welt, def, 'L');
  const r = messeEine(welt, def, 'R');
  if (l === null) return 'R';
  if (r === null) return 'L';
  return (wahl.groesser ? l > r : l < r) ? 'L' : 'R';
}

export function messeAlle(welt: Punkt[], konfig: KonfigV2) {
  const seite = waehleSeite(welt, konfig);
  const werte: Record<string, number | null> = {};
  for (const [name, def] of Object.entries(konfig.messungen)) {
    if (seite === 'beide' && def.punkte.some((n) => /[SG]$/.test(n))) {
      const l = messeEine(welt, def, 'L');
      const r = messeEine(welt, def, 'R');
      werte[name] = l === null || r === null ? null : (l + r) / 2;
    } else {
      werte[name] = messeEine(welt, def, seite === 'beide' ? 'R' : seite);
    }
  }
  return { seite, werte };
}

// ── Bewertung ────────────────────────────────────────────────────────────────

export function inZone(w: number, z: Zone): boolean {
  return w >= z.min && w <= z.max;
}

/** Gehaltene Position: ist der Bereich im aktuellen Fenster getroffen? */
export function bewerteHaltung(fenster: number[], k: KonfigV1Halten): Bewertung {
  if (fenster.length === 0) return { status: 'neutral', text: 'Nicht vollständig erkannt.' };
  if (fenster.some((w) => w >= k.min && w <= k.max)) return { status: 'gut', text: k.textGut };
  const distanz = (w: number) => (w < k.min ? k.min - w : w - k.max);
  const naechster = fenster.reduce((best, w) => (distanz(w) < distanz(best) ? w : best));
  return { status: 'falsch', text: naechster < k.min ? k.textNiedrig : k.textHoch };
}

interface WiederholungsGrenzen {
  ruhe: Zone; ziel: Zone; textGut: string;
  textUnvollstaendig: string; textZuNiedrig: string; textZuHoch: string;
}

/**
 * Wiederholung als Zyklus Ruhe → unterwegs → Ziel → zurück. Die Bewegung
 * dazwischen ist korrekt („unterwegs“); falsch ist nur: umkehren ohne Ziel
 * (unvollständig) oder über den normalen Bewegungsweg hinaus.
 * `phase` wird zwischen den Aufrufen weitergereicht und verändert.
 */
export function bewerteWiederholung(fenster: number[], geglaettet: number | null, k: WiederholungsGrenzen, phase: BewegungsPhase): Bewertung {
  if (fenster.length === 0 || geglaettet === null) return { status: 'neutral', text: 'Nicht vollständig erkannt.' };

  if (fenster.some((w) => inZone(w, k.ziel))) {
    if (phase.stand !== 'ziel') phase.wiederholungen += 1;
    phase.stand = 'ziel';
    phase.zielErreichtImZyklus = true;
    return { status: 'gut', text: k.textGut };
  }

  if (inZone(geglaettet, k.ruhe)) {
    const ohneZiel = phase.stand === 'unterwegs' && !phase.zielErreichtImZyklus;
    phase.stand = 'ruhe';
    phase.zielErreichtImZyklus = false;
    return ohneZiel
      ? { status: 'falsch', text: k.textUnvollstaendig }
      : { status: 'neutral', text: 'Bereit für die nächste Wiederholung.' };
  }

  const unten = Math.min(k.ruhe.min, k.ziel.min);
  const oben = Math.max(k.ruhe.max, k.ziel.max);
  phase.stand = 'unterwegs';
  if (geglaettet < unten) return { status: 'falsch', text: k.textZuNiedrig };
  if (geglaettet > oben) return { status: 'falsch', text: k.textZuHoch };
  return { status: 'unterwegs', text: 'Gute Bewegung – weiter so.' };
}

const SCHWERE_RANG: Record<Schwere, number> = { sicherheit: 0, form: 1, hinweis: 2 };

export function aktiveRegeln(regeln: Regel[] = [], nurValidierte = false): Regel[] {
  return nurValidierte ? regeln.filter((r) => r.validiert) : regeln;
}

export function erfuellt(wert: number | null | undefined, r: Pick<Regel, 'min' | 'max'>): boolean | null {
  if (wert === null || wert === undefined) return null;
  if (r.min !== undefined && wert < r.min) return false;
  if (r.max !== undefined && wert > r.max) return false;
  return true;
}

/** Wichtigste verletzte Formregel der aktuellen Phase (Sicherheit vor Form vor Hinweis). */
export function pruefeRegeln(werte: Record<string, number | null>, regeln: Regel[], phaseStand: BewegungsPhase['stand']): Regel | null {
  const verletzt = regeln
    .filter((r) => (r.phase ?? 'immer') === 'immer' || r.phase === phaseStand)
    .filter((r) => erfuellt(werte[r.messung], r) === false)
    .sort((a, b) => SCHWERE_RANG[a.schwere ?? 'form'] - SCHWERE_RANG[b.schwere ?? 'form']);
  return verletzt[0] ?? null;
}

/** Dehnung: Haltezeit läuft nur, solange alle Bedingungen der Schlüsselpose erfüllt sind. */
export function bewerteDehnung(werte: Record<string, number | null>, k: KonfigV2, regeln: Regel[] = k.schluesselpose ?? []): Bewertung {
  const offen = regeln.filter((r) => erfuellt(werte[r.messung], r) !== true);
  const erfuelltAnzahl = regeln.length - offen.length;
  const gesamt = regeln.length;
  if (offen.length === 0) return { status: 'gut', text: k.textGut, erfuelltAnzahl, gesamt };
  if (offen.some((r) => werte[r.messung] === null || werte[r.messung] === undefined)) {
    return { status: 'neutral', text: 'Gelenk verdeckt – bitte anders zur Kamera legen.', erfuelltAnzahl, gesamt };
  }
  return { status: 'falsch', text: offen[0].text, regel: offen[0], erfuelltAnzahl, gesamt };
}

/** Markierte Verbindungen (Punktnamen) → Index-Paare der gemessenen Seite. */
export function markierteIndizes(k: UebungsKonfig, seite: 'L' | 'R' | 'beide'): [number, number][] {
  const seiten: ('L' | 'R')[] = seite === 'beide' ? ['L', 'R'] : [seite];
  const out: [number, number][] = [];
  for (const sd of seiten) for (const [a, b] of k.markierteVerbindungen) out.push([punktIndex(a, sd), punktIndex(b, sd)]);
  return out;
}

/** Wichtigste Punkte für „ganzer Körper im Bild“ (Schultern, Hüften, Knie, Knöchel). */
export const KOERPER_PUNKTE = [11, 12, 23, 24, 25, 26, 27, 28];
