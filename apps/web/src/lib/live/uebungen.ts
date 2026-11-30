import type { Regel, UebungsKonfig } from './bewertung.ts';

// Formprüfungen der Live-Korrektur, nach Avatar-Schlüssel (siehe
// ExerciseAvatar3D.tsx `getExerciseKey`).
//
// WICHTIG: Alle Grenzwerte sind Entwürfe (aus den Avatar-Animationen bzw.
// allgemeinen Richtwerten abgeleitet, `validiert: false`) und müssen von
// Physiotherapeut:innen geprüft werden, bevor sie bei echten Patient:innen
// laufen. Sätze/Wiederholungen/Haltezeit/Pause kommen im Portal immer aus dem
// Programm der Therapeut:in – die Werte hier sind nur Ersatz, falls dort
// nichts eingetragen ist.
//
// Punktnamen: S = gemessene Seite, G = Gegenseite, M = Mitte links/rechts.
// Übungen ohne Eintrag laufen im Spiegel-Modus (Kamera + Skelett + Avatar,
// Sätze von Hand weiterschalten), ohne automatische Formprüfung.

const ENTWURF = { validiert: false } as const;
const r = (regel: Omit<Regel, 'validiert'>): Regel => ({ ...regel, ...ENTWURF });

const SEITLICH_BODEN = 'Handy seitlich auf Bodenhöhe aufstellen, damit der ganze Körper im Bild ist.';
const GANZKOERPER = 'Handy etwa 2–3 m entfernt aufstellen – der ganze Körper muss im Bild sein.';

// Kniebeugen-Familie teilt sich Messungen und Formregeln.
const kniebeugeMessungen = {
  knie: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniewinkel, Mittel beider Beine' },
  knieAbstand: { art: 'verhaeltnis', punkte: ['knieL', 'knieR', 'knoechelL', 'knoechelR'], beschreibung: 'Knieabstand / Knöchelabstand' },
  ferse: { art: 'hoehe', punkte: ['ferseS', 'zehS'], beschreibung: 'Ferse über der Fußspitze (m)' },
  rumpf: { art: 'neigung', punkte: ['hueftM', 'schulterM'], beschreibung: 'Rumpfneigung zur Senkrechten (Grad)' },
} as const;

function kniebeugeRegeln(id: string, rumpfMax: number, knieMin: number): Regel[] {
  return [
    r({ id: `${id}.knie-innen`, messung: 'knieAbstand', min: knieMin, phase: 'ziel', schwere: 'form',
      text: 'Knie nicht nach innen fallen lassen – über die zweite Zehe schieben.',
      beschreibung: `Knieabstand < ${Math.round(knieMin * 100)} % des Knöchelabstands in der Tiefe` }),
    r({ id: `${id}.ferse`, messung: 'ferse', max: 0.04, phase: 'immer', schwere: 'form',
      text: 'Fersen am Boden lassen, Gewicht auf den ganzen Fuß.',
      beschreibung: 'Ferse mehr als 4 cm über der Fußspitze' }),
    r({ id: `${id}.rumpf`, messung: 'rumpf', max: rumpfMax, phase: 'immer', schwere: 'hinweis',
      text: 'Oberkörper aufrecht, Brust bleibt offen.',
      beschreibung: `Rumpfneigung > ${rumpfMax}°` }),
  ];
}

export const LIVE_UEBUNGEN: Record<string, UebungsKonfig> = {
  // ── aus dem Kai-Prototyp übernommen ───────────────────────────────────────
  'lateral-raise': {
    version: 1, typ: 'wiederholung', label: 'Seitliches Armheben',
    landmarks: ['hueftS', 'schulterS', 'ellbogenS'],
    ruhe: { min: 0, max: 25 }, ziel: { min: 70, max: 105 },
    textGut: 'Richtig! Zielposition erreicht.',
    textUnvollstaendig: 'Nicht ganz hochgekommen – nächstes Mal bis Schulterhöhe.',
    textZuNiedrig: 'Arm hinter den Körper geraten – bitte korrigieren.',
    textZuHoch: 'Arm zu hoch – nicht über Schulterhöhe, Schulter schonen.',
    markierteVerbindungen: [['schulterS', 'ellbogenS'], ['ellbogenS', 'handgelenkS']],
    kameraHinweis: 'Frontal vor die Kamera stellen, Oberkörper und Arme im Bild.',
    saetze: 3, wiederholungenProSatz: 12, pauseSekunden: 30,
    rumpfCheck: true,
    textRumpfAbweichung: 'Rumpf schwingt mit – nicht mit dem Oberkörper Schwung holen, nur den Arm heben.',
  },
  'push-up': {
    version: 1, typ: 'wiederholung', label: 'Liegestütze',
    landmarks: ['schulterS', 'ellbogenS', 'handgelenkS'],
    ruhe: { min: 150, max: 180 }, ziel: { min: 75, max: 115 },
    textGut: 'Gute Tiefe! Jetzt hochdrücken.',
    textUnvollstaendig: 'Nicht tief genug – Brust näher zum Boden.',
    textZuNiedrig: 'Sehr tief – Ellbogen und Schulter schonen, nicht weiter absenken.',
    textZuHoch: 'Arm zu weit überstreckt.',
    markierteVerbindungen: [['schulterS', 'ellbogenS'], ['ellbogenS', 'handgelenkS']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, wiederholungenProSatz: 8, pauseSekunden: 45,
  },
  jogging: {
    version: 1, typ: 'wiederholung', label: 'Laufen auf der Stelle',
    landmarks: ['schulterS', 'hueftS', 'knieS'],
    ruhe: { min: 155, max: 180 }, ziel: { min: 70, max: 140 },
    textGut: 'Gute Kniehebe!',
    textUnvollstaendig: 'Knie etwas höher heben.',
    textZuNiedrig: 'Knie sehr hoch – kontrolliert bewegen, nicht übertreiben.',
    textZuHoch: 'Bein zu weit nach hinten.',
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: GANZKOERPER,
    saetze: 3, wiederholungenProSatz: 20, pauseSekunden: 30,
  },
  'bicep-curl': {
    version: 1, typ: 'wiederholung', label: 'Bizeps-Curl',
    landmarks: ['schulterS', 'ellbogenS', 'handgelenkS'],
    ruhe: { min: 150, max: 180 }, ziel: { min: 30, max: 65 },
    textGut: 'Gut gebeugt – jetzt langsam wieder absenken.',
    textUnvollstaendig: 'Nicht ganz hochgekommen – Unterarm weiter Richtung Schulter beugen.',
    textZuNiedrig: 'Zu stark gebeugt – nicht mit dem Handgelenk nachhelfen.',
    textZuHoch: 'Arm unten nicht überstrecken.',
    markierteVerbindungen: [['schulterS', 'ellbogenS'], ['ellbogenS', 'handgelenkS']],
    kameraHinweis: 'Seitlich oder schräg vor die Kamera stellen, Oberkörper und Arme im Bild.',
    saetze: 3, wiederholungenProSatz: 12, pauseSekunden: 30,
    rumpfCheck: true,
    textRumpfAbweichung: 'Oberkörper schwingt mit – nur den Unterarm bewegen.',
  },
  plank: {
    version: 1, typ: 'halten', label: 'Planke',
    landmarks: ['schulterS', 'hueftS', 'knoechelS'],
    min: 162, max: 180,
    textGut: 'Perfekte Linie! Position halten.',
    textNiedrig: 'Körperlinie nicht gerade – Hüfte nicht durchhängen lassen.',
    textHoch: 'Fast perfekt, minimal nachjustieren.',
    markierteVerbindungen: [['schulterS', 'hueftS'], ['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, haltSekundenProSatz: 20, pauseSekunden: 30,
  },
  'mini-squat': {
    version: 2, typ: 'wiederholung', label: 'Mini-Squat', lage: 'stand',
    textLage: 'Stell dich aufrecht hin, ganzer Körper im Bild.',
    seite: 'beide', messungen: kniebeugeMessungen, zaehler: 'knie',
    ruhe: { min: 160, max: 180 }, ziel: { min: 125, max: 152 },
    textGut: 'Gut, das reicht als Tiefe. Langsam wieder hoch.',
    textUnvollstaendig: 'Etwas tiefer – Knie ungefähr 30 Grad beugen.',
    textZuNiedrig: 'Zu tief für einen Mini-Squat – nur leicht in die Knie gehen.',
    textZuHoch: 'Knie nicht durchdrücken.',
    regeln: kniebeugeRegeln('minisquat', 35, 0.85),
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: GANZKOERPER,
    saetze: 3, wiederholungenProSatz: 15, pauseSekunden: 30,
  },
  bridge: {
    version: 2, typ: 'wiederholung', label: 'Brücke', lage: 'ruecken',
    textLage: 'Leg dich auf den Rücken, Füße aufgestellt, seitlich zur Kamera.',
    seite: 'sichtbar',
    messungen: {
      huefte: { art: 'winkel', punkte: ['schulterS', 'hueftS', 'knieS'], beschreibung: 'Hüftwinkel (Schulter–Hüfte–Knie)' },
      knie: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniewinkel' },
      knieBreite: { art: 'verhaeltnis', punkte: ['knieL', 'knieR', 'hueftL', 'hueftR'], beschreibung: 'Knieabstand / Hüftbreite' },
    },
    zaehler: 'huefte',
    ruhe: { min: 105, max: 148 }, ziel: { min: 160, max: 180 },
    textGut: 'Oben – Schultern, Hüfte und Knie in einer Linie. Langsam ablegen.',
    textUnvollstaendig: 'Becken noch etwas höher heben.',
    textZuNiedrig: 'Füße etwas weiter weg vom Gesäß stellen.',
    textZuHoch: 'Nicht ins Hohlkreuz drücken.',
    regeln: [
      r({ id: 'bridge.knie-90', messung: 'knie', min: 65, max: 115, phase: 'immer', schwere: 'hinweis',
        text: 'Füße so aufstellen, dass die Knie etwa 90 Grad gebeugt sind.', beschreibung: 'Kniewinkel außerhalb 65–115°' }),
      r({ id: 'bridge.knie-breite', messung: 'knieBreite', min: 0.6, max: 2.2, phase: 'immer', schwere: 'form',
        text: 'Knie hüftbreit halten – nicht zusammen- oder auseinanderfallen lassen.', beschreibung: 'Knieabstand < 60 % oder > 220 % der Hüftbreite' }),
    ],
    markierteVerbindungen: [['schulterS', 'hueftS'], ['hueftS', 'knieS']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, wiederholungenProSatz: 10, pauseSekunden: 30,
  },
  'bird-dog': {
    version: 2, typ: 'wiederholung', label: 'Bird-Dog', lage: 'vierfuessler',
    textLage: 'Geh in den Vierfüßlerstand: Hände unter den Schultern, Knie unter der Hüfte.',
    seite: 'auto', seitenWahl: { messung: 'bein', groesser: true },
    messungen: {
      bein: { art: 'winkel', punkte: ['schulterS', 'hueftS', 'knieS'], beschreibung: 'Hüftstreckung des Arbeitsbeins' },
      knieStreck: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniestreckung des Arbeitsbeins' },
      armGegen: { art: 'winkel', punkte: ['hueftG', 'schulterG', 'handgelenkG'], beschreibung: 'Armhebung der Gegenseite' },
      beinHoehe: { art: 'hoehe', punkte: ['knieS', 'hueftS'], beschreibung: 'Knie über Hüfthöhe (m)' },
      becken: { art: 'hoehe', punkte: ['hueftS', 'hueftG'], beschreibung: 'Becken dreht auf (m)' },
    },
    zaehler: 'bein',
    ruhe: { min: 70, max: 112 }, ziel: { min: 150, max: 180 },
    textGut: 'Lang machen – kurz halten, dann kontrolliert zurück.',
    textUnvollstaendig: 'Bein ganz nach hinten strecken, bis es in einer Linie mit dem Rücken ist.',
    textZuNiedrig: 'Knie nicht unter den Bauch ziehen.',
    textZuHoch: 'Bein nicht überstrecken.',
    regeln: [
      r({ id: 'birddog.bein-zu-hoch', messung: 'beinHoehe', max: 0.08, phase: 'ziel', schwere: 'form',
        text: 'Bein nur bis Hüfthöhe heben – kein Hohlkreuz.', beschreibung: 'Knie > 8 cm über Hüfthöhe' }),
      r({ id: 'birddog.becken', messung: 'becken', max: 0.05, phase: 'ziel', schwere: 'form',
        text: 'Becken waagerecht halten, nicht zur Seite aufdrehen.', beschreibung: 'Hüfte des Arbeitsbeins > 5 cm über der anderen' }),
      r({ id: 'birddog.knie', messung: 'knieStreck', min: 150, phase: 'ziel', schwere: 'hinweis',
        text: 'Bein ganz strecken, die Ferse schiebt nach hinten.', beschreibung: 'Knie < 150° gestreckt' }),
      r({ id: 'birddog.arm', messung: 'armGegen', min: 140, phase: 'ziel', schwere: 'hinweis',
        text: 'Den gegenüberliegenden Arm mit nach vorn strecken.', beschreibung: 'Gegenarm < 140° gehoben' }),
    ],
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS'], ['schulterG', 'ellbogenG'], ['ellbogenG', 'handgelenkG']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, wiederholungenProSatz: 8, pauseSekunden: 30,
  },
  'piriformis-stretch': {
    version: 2, typ: 'dehnung', label: 'Piriformis-Dehnung', lage: 'ruecken',
    textLage: 'Leg dich auf den Rücken, seitlich zur Kamera.',
    seite: 'auto', seitenWahl: { messung: 'kreuz', groesser: false },
    messungen: {
      kreuz: { art: 'abstand', punkte: ['knoechelS', 'knieG'], beschreibung: 'Knöchel des Dehnbeins zum Knie des Stützbeins (m)' },
      zugHuefte: { art: 'winkel', punkte: ['schulterG', 'hueftG', 'knieG'], beschreibung: 'Hüftwinkel des Stützbeins' },
    },
    schluesselpose: [
      r({ id: 'piriformis.knoechel', messung: 'kreuz', max: 0.2, schwere: 'form',
        text: 'Knöchel auf den anderen Oberschenkel legen, knapp über dem Knie.', beschreibung: 'Abstand höchstens 20 cm' }),
      r({ id: 'piriformis.zug', messung: 'zugHuefte', max: 110, schwere: 'form',
        text: 'Oberschenkel mit den Händen weiter zur Brust ziehen.', beschreibung: 'Hüftwinkel höchstens 110°' }),
    ],
    textGut: 'Gut so – Dehnung im Gesäß halten und ruhig atmen.',
    textPause: 'Seite wechseln.',
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS'], ['hueftG', 'knieG']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 2, haltSekundenProSatz: 30, pauseSekunden: 10,
  },

  // ── neue Entwürfe für PhysioPilot ─────────────────────────────────────────
  squat: {
    version: 2, typ: 'wiederholung', label: 'Kniebeuge', lage: 'stand',
    textLage: 'Stell dich aufrecht hin, ganzer Körper im Bild.',
    seite: 'beide', messungen: kniebeugeMessungen, zaehler: 'knie',
    ruhe: { min: 160, max: 180 }, ziel: { min: 70, max: 115 },
    textGut: 'Gute Tiefe! Über die Fersen wieder hochdrücken.',
    textUnvollstaendig: 'Etwas tiefer – Oberschenkel Richtung waagerecht.',
    textZuNiedrig: 'Sehr tief – nur so weit, wie es schmerzfrei geht.',
    textZuHoch: 'Knie oben nicht durchdrücken.',
    regeln: kniebeugeRegeln('squat', 50, 0.85),
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: GANZKOERPER,
    saetze: 3, wiederholungenProSatz: 12, pauseSekunden: 45,
  },
  'sumo-squat': {
    version: 2, typ: 'wiederholung', label: 'Sumo-Kniebeuge', lage: 'stand',
    textLage: 'Breiter Stand, ganzer Körper im Bild.',
    seite: 'beide', messungen: kniebeugeMessungen, zaehler: 'knie',
    ruhe: { min: 160, max: 180 }, ziel: { min: 80, max: 125 },
    textGut: 'Gut! Knie bleiben über den Füßen – jetzt hoch.',
    textUnvollstaendig: 'Etwas tiefer in die Knie gehen.',
    textZuNiedrig: 'Sehr tief – nur so weit, wie es schmerzfrei geht.',
    textZuHoch: 'Knie oben nicht durchdrücken.',
    regeln: kniebeugeRegeln('sumosquat', 40, 1.0),
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: GANZKOERPER,
    saetze: 3, wiederholungenProSatz: 12, pauseSekunden: 45,
  },
  lunge: {
    version: 2, typ: 'wiederholung', label: 'Ausfallschritt', lage: 'stand',
    textLage: 'Stell dich aufrecht hin, seitlich zur Kamera.',
    seite: 'auto', seitenWahl: { messung: 'knie', groesser: false },
    messungen: {
      knie: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniewinkel des vorderen Beins' },
      rumpf: { art: 'neigung', punkte: ['hueftM', 'schulterM'], beschreibung: 'Rumpfneigung (Grad)' },
    },
    zaehler: 'knie',
    ruhe: { min: 155, max: 180 }, ziel: { min: 75, max: 112 },
    textGut: 'Gut – zurück in den Stand.',
    textUnvollstaendig: 'Etwas tiefer – das vordere Knie Richtung 90 Grad.',
    textZuNiedrig: 'Zu tief – das Knie nicht weiter beugen.',
    textZuHoch: 'Knie nicht durchdrücken.',
    regeln: [
      r({ id: 'lunge.rumpf', messung: 'rumpf', max: 25, phase: 'immer', schwere: 'hinweis',
        text: 'Oberkörper aufrecht lassen, nicht nach vorn kippen.', beschreibung: 'Rumpfneigung > 25°' }),
    ],
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: 'Seitlich zur Kamera stellen, ganzer Körper im Bild.',
    saetze: 3, wiederholungenProSatz: 10, pauseSekunden: 45,
  },
  'wall-sit': {
    version: 1, typ: 'halten', label: 'Wandsitz',
    landmarks: ['hueftS', 'knieS', 'knoechelS'],
    min: 75, max: 115,
    textGut: 'Gute Position – halten und ruhig atmen.',
    textNiedrig: 'Zu tief – etwas an der Wand hochrutschen.',
    textHoch: 'Tiefer rutschen, bis die Knie etwa 90 Grad haben.',
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: 'Handy seitlich aufstellen, damit Hüfte, Knie und Fuß im Bild sind.',
    saetze: 3, haltSekundenProSatz: 30, pauseSekunden: 45,
  },
  'side-plank': {
    version: 1, typ: 'halten', label: 'Seitstütz',
    landmarks: ['schulterS', 'hueftS', 'knoechelS'],
    min: 158, max: 180,
    textGut: 'Gerade Linie – halten!',
    textNiedrig: 'Hüfte anheben, nicht durchhängen lassen.',
    textHoch: 'Fast perfekt, minimal nachjustieren.',
    markierteVerbindungen: [['schulterS', 'hueftS'], ['hueftS', 'knoechelS']],
    kameraHinweis: 'Handy vor dir auf Bodenhöhe aufstellen, Blick zur Kamera.',
    saetze: 3, haltSekundenProSatz: 20, pauseSekunden: 30,
  },
  'single-leg-bridge': {
    version: 2, typ: 'wiederholung', label: 'Einbeinige Brücke', lage: 'ruecken',
    textLage: 'Leg dich auf den Rücken, seitlich zur Kamera.',
    seite: 'sichtbar',
    messungen: {
      huefte: { art: 'winkel', punkte: ['schulterS', 'hueftS', 'knieS'], beschreibung: 'Hüftwinkel' },
      becken: { art: 'hoehe', punkte: ['hueftS', 'hueftG'], beschreibung: 'Becken kippt (m)' },
    },
    zaehler: 'huefte',
    ruhe: { min: 105, max: 148 }, ziel: { min: 158, max: 180 },
    textGut: 'Oben – Becken gerade halten, langsam ablegen.',
    textUnvollstaendig: 'Becken noch etwas höher heben.',
    textZuNiedrig: 'Fuß etwas weiter weg vom Gesäß stellen.',
    textZuHoch: 'Nicht ins Hohlkreuz drücken.',
    regeln: [
      r({ id: 'singlelegbridge.becken', messung: 'becken', min: -0.06, max: 0.06, phase: 'ziel', schwere: 'form',
        text: 'Becken waagerecht halten, nicht zur Seite absinken lassen.', beschreibung: 'Hüften mehr als 6 cm Höhenunterschied' }),
    ],
    markierteVerbindungen: [['schulterS', 'hueftS'], ['hueftS', 'knieS']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, wiederholungenProSatz: 8, pauseSekunden: 30,
  },
  'straight-leg-raise': {
    version: 2, typ: 'wiederholung', label: 'Gestrecktes Beinanheben', lage: 'ruecken',
    textLage: 'Leg dich auf den Rücken, seitlich zur Kamera.',
    seite: 'auto', seitenWahl: { messung: 'knieStreck', groesser: true },
    messungen: {
      huefte: { art: 'winkel', punkte: ['schulterS', 'hueftS', 'knieS'], beschreibung: 'Hüftwinkel des gestreckten Beins' },
      knieStreck: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniestreckung' },
    },
    zaehler: 'huefte',
    ruhe: { min: 160, max: 180 }, ziel: { min: 125, max: 150 },
    textGut: 'Gut – kurz halten, langsam absenken.',
    textUnvollstaendig: 'Bein etwas höher heben, etwa bis zum anderen Knie.',
    textZuNiedrig: 'Nicht zu hoch – bis zur Höhe des anderen Knies reicht.',
    textZuHoch: 'Bein ganz ablegen.',
    regeln: [
      r({ id: 'slr.knie', messung: 'knieStreck', min: 155, phase: 'immer', schwere: 'form',
        text: 'Knie gestreckt lassen, Oberschenkel anspannen.', beschreibung: 'Knie des Arbeitsbeins < 155° gestreckt' }),
    ],
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: SEITLICH_BODEN,
    saetze: 3, wiederholungenProSatz: 10, pauseSekunden: 30,
  },
  'standing-hip-abduction': {
    version: 2, typ: 'wiederholung', label: 'Hüftabduktion im Stand', lage: 'stand',
    textLage: 'Stell dich aufrecht hin, frontal zur Kamera.',
    seite: 'auto', seitenWahl: { messung: 'abduktion', groesser: true },
    messungen: {
      abduktion: { art: 'winkel', punkte: ['hueftG', 'hueftS', 'knieS'], beschreibung: 'Winkel Gegenhüfte–Hüfte–Knie (90° = Bein senkrecht)' },
      rumpf: { art: 'neigung', punkte: ['hueftM', 'schulterM'], beschreibung: 'Rumpfneigung (Grad)' },
    },
    zaehler: 'abduktion',
    ruhe: { min: 80, max: 102 }, ziel: { min: 112, max: 140 },
    textGut: 'Gut – Bein langsam wieder absenken.',
    textUnvollstaendig: 'Bein etwas weiter seitlich abspreizen.',
    textZuNiedrig: 'Bein nicht vor dem anderen kreuzen.',
    textZuHoch: 'Nicht zu hoch – sonst kippt das Becken.',
    regeln: [
      r({ id: 'hipabd.rumpf', messung: 'rumpf', max: 12, phase: 'immer', schwere: 'form',
        text: 'Oberkörper gerade lassen, nicht zur Seite lehnen.', beschreibung: 'Rumpfneigung > 12°' }),
    ],
    markierteVerbindungen: [['hueftS', 'knieS'], ['knieS', 'knoechelS']],
    kameraHinweis: GANZKOERPER,
    saetze: 3, wiederholungenProSatz: 12, pauseSekunden: 30,
  },
  'calf-raise': {
    version: 2, typ: 'wiederholung', label: 'Fersenheben', lage: 'stand',
    textLage: 'Stell dich aufrecht hin, seitlich zur Kamera.',
    seite: 'beide',
    messungen: {
      ferse: { art: 'hoehe', punkte: ['ferseS', 'zehS'], beschreibung: 'Ferse über der Fußspitze (m)' },
      knie: { art: 'winkel', punkte: ['hueftS', 'knieS', 'knoechelS'], beschreibung: 'Kniewinkel' },
    },
    zaehler: 'ferse',
    ruhe: { min: -0.05, max: 0.02 }, ziel: { min: 0.045, max: 0.2 },
    textGut: 'Oben – kurz halten, langsam absenken.',
    textUnvollstaendig: 'Noch höher auf die Zehenspitzen.',
    textZuNiedrig: 'Fersen ganz abstellen.',
    textZuHoch: 'Sehr hoch – Gleichgewicht halten.',
    regeln: [
      r({ id: 'calfraise.knie', messung: 'knie', min: 160, phase: 'immer', schwere: 'hinweis',
        text: 'Knie gestreckt lassen.', beschreibung: 'Kniewinkel < 160°' }),
    ],
    markierteVerbindungen: [['knieS', 'knoechelS'], ['knoechelS', 'ferseS']],
    kameraHinweis: 'Handy seitlich auf Bodenhöhe, die Füße müssen gut sichtbar sein.',
    saetze: 3, wiederholungenProSatz: 15, pauseSekunden: 30,
  },
};

export function liveKonfig(avatarKey: string | null): UebungsKonfig | null {
  return avatarKey ? LIVE_UEBUNGEN[avatarKey] ?? null : null;
}
