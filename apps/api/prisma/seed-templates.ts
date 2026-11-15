import { PrismaClient } from '@prisma/client';

// System-Vorlagen (TASK_VORLAGEN.md, Teil B4). Getrennt von seed.ts, damit
// Vorlagen unabhängig von der Übungsbibliothek nachgeladen werden können:
//   npm run db:seed-templates
//
// ACHTUNG: Reine ENTWÜRFE als Gesprächsgrundlage für die fachliche Prüfung.
// Nicht von einer Physiotherapeutin/einem Physiotherapeuten erstellt oder
// geprüft — isValidated bleibt false. Offene Fachfragen und Übungen, die der
// Bibliothek noch fehlen, stehen je Gruppe unter `missing` und in
// TASK_VORLAGEN.md.
//
// Idempotent: feste IDs (`sys-<groupKey>-<phaseOrder>`), die Übungsliste wird
// bei jedem Lauf neu geschrieben, eine erteilte Freigabe bleibt erhalten.
// Übungen werden über ihren exakten Namen (nameDe) aus seed.ts gefunden.

const prisma = new PrismaClient();

const SOURCE_NOTE = 'Entwurf PhysioPilot (KI-gestützt), fachlich ungeprüft — nicht verwenden';

type ItemSeed = { name: string; sets: number; reps: number; holdSeconds?: number; frequencyPerWeek: number; noteDe?: string };

type PhaseSeed = {
  phaseLabelDe: string;
  durationDays: number;
  descriptionDe: string;
  progressionNoteDe: string;
  items: ItemSeed[];
};

type GroupSeed = {
  groupKey: string;
  titleDe: string;
  bodyRegion: string;
  // Übungen, die fachlich dazugehören, aber in der Bibliothek noch fehlen.
  missing: string[];
  phases: PhaseSeed[];
};

// Kurzschreibweise: Wiederholungen bzw. Haltezeit (Sekunden, dann reps = 1).
function reps(name: string, sets: number, count: number, frequencyPerWeek: number, noteDe?: string): ItemSeed {
  return { name, sets, reps: count, frequencyPerWeek, noteDe };
}
function hold(name: string, sets: number, seconds: number, frequencyPerWeek: number, noteDe?: string): ItemSeed {
  return { name, sets, reps: 1, holdSeconds: seconds, frequencyPerWeek, noteDe };
}

const GROUPS: GroupSeed[] = [
  // ── Knie ───────────────────────────────────────────────────────────────────
  {
    groupKey: 'vkb-plastik',
    titleDe: 'Nach VKB-Plastik',
    bodyRegion: 'Knie',
    missing: ['Quadrizeps-Anspannen', 'Patellamobilisation', 'Passive Kniestreckung', 'Sprünge/Hops', 'Richtungswechsel'],
    phases: [
      {
        phaseLabelDe: 'Phase 1 · Woche 0–2',
        durationDays: 14,
        descriptionDe: 'Schwellung reduzieren, volle Streckung erreichen, Quadrizeps aktivieren, Beugung schrittweise steigern.',
        progressionNoteDe: 'Weiter, wenn: volle Streckung, Beugung ca. 90°, Bein ohne Streckdefizit anheben, Schwellung rückläufig. Vorgaben der Operateurin/des Operateurs gehen vor.',
        items: [
          reps('Fersenrutschen (Heel Slides)', 3, 10, 7),
          reps('Gestrecktes Beinanheben (Straight Leg Raise)', 3, 10, 7, 'Nur ohne Streckdefizit (Knie bleibt beim Anheben gestreckt).'),
          reps('Sprunggelenk-Kreisen', 2, 15, 7),
          reps('Brücke', 2, 10, 5),
        ],
      },
      {
        phaseLabelDe: 'Phase 2 · Woche 3–6',
        durationDays: 28,
        descriptionDe: 'Normales Gangbild, Kräftigung in geschlossener Kette, Gleichgewicht.',
        progressionNoteDe: 'Weiter, wenn: Gang ohne Hinken, Beugung ≥ 120°, Einbeinstand 30 s sicher, keine Schwellungszunahme nach Belastung.',
        items: [
          reps('Mini-Squat', 3, 12, 4),
          hold('Wandsitz', 3, 30, 4),
          reps('Terminale Knieextension (TKE)', 3, 15, 4),
          reps('Fersenstand (Calf Raise)', 3, 15, 4),
          reps('Clamshell', 3, 15, 4),
          hold('Einbeinstand', 3, 30, 5),
        ],
      },
      {
        phaseLabelDe: 'Phase 3 · Woche 7–12',
        durationDays: 42,
        descriptionDe: 'Einbeinige Kraft und Kontrolle, Beinachse stabil halten, Belastung steigern.',
        progressionNoteDe: 'Weiter, wenn: Beinachse bei einbeinigen Übungen stabil, Kraft im Seitenvergleich deutlich angenähert (Test durch Therapeut:in), keine Instabilitätsgefühle.',
        items: [
          reps('Step-Up', 3, 10, 3),
          reps('Ausfallschritt vorwärts', 3, 10, 3),
          reps('Seitlicher Ausfallschritt', 3, 10, 3),
          reps('Einbeinige Brücke', 3, 10, 3),
          hold('Wandsitz einbeinig', 3, 20, 3),
          hold('Einbeinstand mit Kopfdrehung', 3, 30, 5),
        ],
      },
      {
        phaseLabelDe: 'Phase 4 · ab Woche 12',
        durationDays: 56,
        descriptionDe: 'Kraftaufbau unter höherer Last, Laufbeginn, Vorbereitung auf sportartspezifisches Training.',
        progressionNoteDe: 'Laufbeginn und Sportrückkehr nur nach Testung und Freigabe durch Therapeut:in bzw. Operateur:in.',
        items: [
          reps('Bulgarian Split Squat', 3, 8, 3),
          reps('Kniebeuge', 3, 10, 3),
          hold('Joggen', 1, 600, 3, 'Erst nach ausdrücklicher Freigabe. Locker, ebener Untergrund.'),
        ],
      },
    ],
  },
  {
    groupKey: 'knie-tep',
    titleDe: 'Nach Knie-TEP',
    bodyRegion: 'Knie',
    missing: ['Quadrizeps-Anspannen', 'Patellamobilisation', 'Gehschule mit Unterarmgehstützen', 'Treppensteigen'],
    phases: [
      {
        phaseLabelDe: 'Phase 1 · Woche 0–2',
        durationDays: 14,
        descriptionDe: 'Thromboseprophylaxe, Streckung erhalten, Beugung verbessern, Quadrizeps aktivieren.',
        progressionNoteDe: 'Weiter, wenn: Beugung ca. 90°, Streckdefizit < 5°, sicheres Gehen mit Gehstützen, Wunde reizlos.',
        items: [
          reps('Sprunggelenk-Kreisen', 3, 20, 7),
          reps('Fersenrutschen (Heel Slides)', 3, 10, 7),
          reps('Gestrecktes Beinanheben (Straight Leg Raise)', 2, 10, 7),
          reps('Knieextension im Sitzen mit Theraband', 2, 10, 5, 'Anfangs ohne Theraband.'),
        ],
      },
      {
        phaseLabelDe: 'Phase 2 · Woche 3–6',
        durationDays: 28,
        descriptionDe: 'Gangbild normalisieren, Kraft in geschlossener Kette, Gleichgewicht.',
        progressionNoteDe: 'Weiter, wenn: Beugung ≥ 110°, Gehen ohne Hilfsmittel, Treppe im Wechselschritt möglich.',
        items: [
          reps('Mini-Squat', 3, 10, 4),
          reps('Step-Up', 3, 10, 4, 'Niedrige Stufe, mit Festhalten.'),
          reps('Fersenstand (Calf Raise)', 3, 12, 4),
          hold('Wandsitz', 3, 20, 4),
          hold('Einbeinstand', 3, 20, 5, 'Neben einer Stuhllehne.'),
          hold('Oberschenkelvorderseite dehnen', 2, 30, 5),
        ],
      },
      {
        phaseLabelDe: 'Phase 3 · ab Woche 7',
        durationDays: 42,
        descriptionDe: 'Alltagskraft und Ausdauer, sichere Balance, Rückkehr zu gewohnten Aktivitäten.',
        progressionNoteDe: 'Ziel erreicht, wenn Alltag und gewünschte Aktivitäten ohne Einschränkung möglich sind.',
        items: [
          reps('Kniebeuge', 3, 10, 3, 'Bis zu einem Stuhl als Tiefenbegrenzung.'),
          reps('Ausfallschritt vorwärts', 2, 8, 3),
          reps('Step-Up', 3, 12, 3, 'Höhere Stufe.'),
          hold('Einbeinstand mit Kopfdrehung', 3, 30, 5),
        ],
      },
    ],
  },
  {
    groupKey: 'gonarthrose',
    titleDe: 'Kniearthrose (konservativ)',
    bodyRegion: 'Knie',
    missing: ['Radfahren/Ergometer'],
    phases: [
      {
        phaseLabelDe: 'Stufe 1 · Einstieg',
        durationDays: 28,
        descriptionDe: 'Beweglichkeit erhalten, Quadrizeps und Hüfte kräftigen, Belastbarkeit aufbauen.',
        progressionNoteDe: 'Weiter, wenn die Übungen ohne Schmerzzunahme am Folgetag gelingen.',
        items: [
          reps('Knieextension im Sitzen mit Theraband', 3, 12, 3),
          reps('Gestrecktes Beinanheben (Straight Leg Raise)', 3, 10, 3),
          reps('Fersenrutschen (Heel Slides)', 2, 15, 5),
          reps('Brücke', 3, 10, 3),
          hold('Oberschenkelrückseite dehnen (Hamstring-Stretch)', 2, 30, 5),
          hold('Wadendehnung (stehend)', 2, 30, 5),
        ],
      },
      {
        phaseLabelDe: 'Stufe 2 · Aufbau',
        durationDays: 42,
        descriptionDe: 'Kraft unter Belastung, Treppen und Aufstehen erleichtern, Gleichgewicht.',
        progressionNoteDe: 'Als Dauerprogramm weiterführen; Last steigern, solange die Schmerzen am Folgetag nicht zunehmen.',
        items: [
          reps('Mini-Squat', 3, 12, 3),
          reps('Step-Up', 3, 10, 3),
          hold('Wandsitz', 3, 30, 3),
          reps('Seitliches Beinanheben', 3, 12, 3),
          reps('Fersenstand (Calf Raise)', 3, 15, 3),
          hold('Einbeinstand', 3, 30, 5),
        ],
      },
    ],
  },
  {
    groupKey: 'patellofemoral',
    titleDe: 'Patellofemorales Schmerzsyndrom',
    bodyRegion: 'Knie',
    missing: [],
    phases: [
      {
        phaseLabelDe: 'Stufe 1 · Hüfte und Knie',
        durationDays: 28,
        descriptionDe: 'Hüftabduktoren und -außenrotatoren kräftigen, Quadrizeps schmerzarm aktivieren.',
        progressionNoteDe: 'Weiter, wenn Treppensteigen und längeres Sitzen deutlich weniger schmerzen.',
        items: [
          reps('Clamshell', 3, 15, 4),
          reps('Seitliches Beinanheben', 3, 12, 4),
          reps('Hüftabduktion im Stand', 3, 12, 4),
          reps('Brücke', 3, 12, 4),
          reps('Terminale Knieextension (TKE)', 3, 15, 4),
          hold('Oberschenkelvorderseite dehnen', 2, 30, 5),
        ],
      },
      {
        phaseLabelDe: 'Stufe 2 · Belastung',
        durationDays: 42,
        descriptionDe: 'Einbeinige Kontrolle der Beinachse, Belastung für Alltag und Sport aufbauen.',
        progressionNoteDe: 'Schmerz bei Belastung bis ca. 3/10 tolerierbar, wenn er am Folgetag nicht höher ist.',
        items: [
          reps('Mini-Squat', 3, 12, 3),
          reps('Step-Up', 3, 10, 3, 'Knie bleibt über dem Fuß.'),
          reps('Einbeinige Brücke', 3, 10, 3),
          reps('Seitlicher Ausfallschritt', 3, 10, 3),
          hold('Einbeinstand', 3, 30, 5),
        ],
      },
    ],
  },
  // ── Hüfte ──────────────────────────────────────────────────────────────────
  {
    groupKey: 'hueft-tep',
    titleDe: 'Nach Hüft-TEP',
    bodyRegion: 'Hüfte',
    missing: ['Gehschule mit Unterarmgehstützen', 'Treppensteigen', 'Gesäß anspannen (isometrisch)'],
    phases: [
      {
        phaseLabelDe: 'Phase 1 · Woche 0–2',
        durationDays: 14,
        descriptionDe: 'Thromboseprophylaxe, Hüftmuskulatur aktivieren, sicher mobil werden.',
        progressionNoteDe: 'Bewegungseinschränkungen je nach OP-Zugang beachten (z. B. keine Beugung über 90°, Beine nicht überkreuzen). Weiter, wenn Transfers sicher und Gehen mit Gehstützen stabil.',
        items: [
          reps('Sprunggelenk-Kreisen', 3, 20, 7),
          reps('Fersenrutschen (Heel Slides)', 2, 10, 7, 'Hüftbeugung höchstens 90°.'),
          reps('Brücke', 2, 8, 5, 'Klein beginnen.'),
          reps('Hüftabduktion im Stand', 2, 10, 5, 'Mit beiden Händen festhalten.'),
          reps('Hüftextension im Stand', 2, 10, 5, 'Mit beiden Händen festhalten.'),
        ],
      },
      {
        phaseLabelDe: 'Phase 2 · Woche 3–6',
        durationDays: 28,
        descriptionDe: 'Gangbild ohne Hinken, Kraft der Hüftabduktoren, Gleichgewicht.',
        progressionNoteDe: 'Weiter, wenn: Gehen ohne Hinken (ggf. noch mit einer Gehstütze), Einbeinstand 15 s sicher.',
        items: [
          reps('Hüftabduktion im Stand', 3, 12, 4),
          reps('Hüftextension im Stand', 3, 12, 4),
          reps('Mini-Squat', 3, 10, 4),
          reps('Clamshell', 3, 12, 4, 'Kissen zwischen den Knien.'),
          reps('Step-Up', 2, 10, 4, 'Niedrige Stufe, mit Festhalten.'),
          hold('Einbeinstand', 3, 15, 5, 'Neben einer Stuhllehne.'),
        ],
      },
      {
        phaseLabelDe: 'Phase 3 · ab Woche 7',
        durationDays: 42,
        descriptionDe: 'Alltagskraft, Ausdauer und sichere Balance.',
        progressionNoteDe: 'Ziel erreicht, wenn Alltag und gewünschte Aktivitäten ohne Einschränkung möglich sind.',
        items: [
          reps('Seitliches Beinanheben', 3, 12, 3),
          reps('Einbeinige Brücke', 3, 8, 3),
          reps('Ausfallschritt vorwärts', 2, 8, 3),
          reps('Step-Up', 3, 12, 3),
          hold('Einbeinstand mit Kopfdrehung', 3, 30, 5),
        ],
      },
    ],
  },
  // ── Rücken ─────────────────────────────────────────────────────────────────
  {
    groupKey: 'kreuzschmerz',
    titleDe: 'Unspezifischer Kreuzschmerz',
    bodyRegion: 'LWS',
    missing: ['Gehen/Ausdauer'],
    phases: [
      {
        phaseLabelDe: 'Stufe 1 · Bewegung finden',
        durationDays: 14,
        descriptionDe: 'In Bewegung bleiben, Beweglichkeit der Lendenwirbelsäule, schmerzarme Aktivierung.',
        progressionNoteDe: 'Weiter, wenn Alltagsbewegungen wieder ohne Schonhaltung gelingen.',
        items: [
          reps('Beckenkippung im Rückenliegen', 2, 10, 7),
          hold('Knie zur Brust', 3, 20, 7),
          reps('Katze-Kuh (Mobilisation LWS)', 2, 10, 7),
          reps('Rumpfrotation im Liegen', 2, 10, 7),
          reps('Brücke', 2, 10, 5),
        ],
      },
      {
        phaseLabelDe: 'Stufe 2 · Rumpf stärken',
        durationDays: 42,
        descriptionDe: 'Rumpfstabilität und Belastbarkeit aufbauen, Rückfällen vorbeugen.',
        progressionNoteDe: 'Als Dauerprogramm weiterführen, dazu regelmäßige Alltagsaktivität (z. B. Gehen).',
        items: [
          reps('Vierfüßlerstand – Arm-/Beinstreckung (Bird-Dog)', 3, 10, 3),
          reps('Dead Bug', 3, 10, 3),
          hold('Planke', 3, 20, 3),
          hold('Seitstütz', 3, 15, 3),
          reps('Brücke', 3, 12, 3),
          hold('Hüftbeuger-Dehnung (Kniender Ausfallschritt)', 2, 30, 5),
        ],
      },
    ],
  },
  // ── Nacken ─────────────────────────────────────────────────────────────────
  {
    groupKey: 'nackenschmerz',
    titleDe: 'Nackenschmerz',
    bodyRegion: 'HWS',
    missing: [],
    phases: [
      {
        phaseLabelDe: 'Stufe 1 · Beweglichkeit und Haltung',
        durationDays: 14,
        descriptionDe: 'Halswirbelsäule schmerzarm bewegen, tiefe Nackenbeuger aktivieren, Schultergürtel entspannen.',
        progressionNoteDe: 'Weiter, wenn die Bewegungen weitgehend schmerzfrei gelingen.',
        items: [
          hold('Kinneinzug (Chin Tuck)', 3, 5, 7),
          reps('Nacken-Retraktion im Liegen', 2, 10, 7),
          reps('HWS-Rotation', 2, 10, 7),
          reps('Schulterheben und -senken', 2, 10, 7),
          hold('Oberer Trapezius Dehnung', 2, 30, 7),
        ],
      },
      {
        phaseLabelDe: 'Stufe 2 · Kräftigung',
        durationDays: 42,
        descriptionDe: 'Nacken- und Schulterblattmuskulatur kräftigen, Brustwirbelsäule mobilisieren.',
        progressionNoteDe: 'Als Dauerprogramm weiterführen, besonders bei viel Sitzen am Bildschirm.',
        items: [
          hold('Isometrische Nackenpresse vor/zurück', 3, 5, 4),
          hold('Isometrische Nackenpresse seitlich', 3, 5, 4),
          reps('Schulterblatt-Retraktion', 3, 12, 4),
          reps('Prone Y-T-W am Boden', 2, 8, 3),
          reps('BWS-Extension über Stuhllehne', 2, 10, 5),
          hold('Brustmuskeldehnung (Türrahmen-Stretch)', 2, 30, 5),
        ],
      },
    ],
  },
  // ── Schulter ───────────────────────────────────────────────────────────────
  {
    groupKey: 'schulter-impingement',
    titleDe: 'Subakromiales Schmerzsyndrom (Impingement)',
    bodyRegion: 'Schulter',
    missing: [],
    phases: [
      {
        phaseLabelDe: 'Phase 1 · Schmerzarm bewegen',
        durationDays: 14,
        descriptionDe: 'Schulter entlasten und schmerzarm bewegen, Schulterblatt-Kontrolle anbahnen.',
        progressionNoteDe: 'Weiter, wenn Armheben bis Schulterhöhe ohne deutliche Schmerzen gelingt.',
        items: [
          reps('Pendeln (Codman-Pendel)', 2, 20, 7),
          reps('Wand-Kriechgang', 2, 10, 7, 'Nur im schmerzarmen Bereich.'),
          reps('Schulterblatt-Retraktion', 3, 10, 7),
          hold('Brustmuskeldehnung (Türrahmen-Stretch)', 2, 30, 7),
        ],
      },
      {
        phaseLabelDe: 'Phase 2 · Rotatorenmanschette',
        durationDays: 28,
        descriptionDe: 'Rotatorenmanschette und Schulterblattstabilisatoren kräftigen.',
        progressionNoteDe: 'Weiter, wenn Rotationsübungen mit Theraband schmerzfrei gelingen.',
        items: [
          reps('Theraband Außenrotation', 3, 12, 4),
          reps('Außenrotation in Seitlage', 3, 12, 4),
          reps('Theraband Innenrotation', 3, 12, 4),
          reps('Prone Y-T-W am Boden', 3, 8, 3),
          reps('Wand-Engel', 2, 10, 5),
          reps('Skapula-Dips im Sitzen', 2, 10, 4),
        ],
      },
      {
        phaseLabelDe: 'Phase 3 · Über Kopf',
        durationDays: 28,
        descriptionDe: 'Belastbarkeit über Kopf und im Stütz aufbauen.',
        progressionNoteDe: 'Ziel erreicht, wenn Überkopfarbeiten und Sport ohne Beschwerden möglich sind.',
        items: [
          reps('Überkopf-Theraband-Zug', 3, 10, 3),
          reps('Seitliches Anheben (Lateral Raise)', 3, 10, 3),
          reps('Liegestütze', 3, 8, 3, 'An der Wand beginnen, dann schrittweise tiefer.'),
          reps('Wand-Engel', 2, 12, 3),
        ],
      },
    ],
  },
  // ── Sprunggelenk ───────────────────────────────────────────────────────────
  {
    groupKey: 'sprunggelenk-distorsion',
    titleDe: 'Sprunggelenk-Distorsion (Umknicken)',
    bodyRegion: 'Sprunggelenk',
    missing: ['Hüpfen/Sprünge', 'Balance auf instabilem Untergrund'],
    phases: [
      {
        phaseLabelDe: 'Phase 1 · Woche 0–1',
        durationDays: 7,
        descriptionDe: 'Schwellung reduzieren, Beweglichkeit im schmerzarmen Bereich, Fußmuskulatur aktivieren.',
        progressionNoteDe: 'Weiter, wenn Gehen mit voller Belastung weitgehend schmerzfrei möglich ist.',
        items: [
          reps('Sprunggelenk-Kreisen', 3, 15, 7),
          reps('Zehenheben (Toe Raise)', 2, 15, 7),
          reps('Handtuch-Greifen mit den Zehen', 2, 10, 7),
          reps('Widerstandsband Dorsalflexion', 2, 12, 5, 'Erst wenn schmerzarm.'),
        ],
      },
      {
        phaseLabelDe: 'Phase 2 · Woche 2–4',
        durationDays: 21,
        descriptionDe: 'Kraft der Peronäen und Wade, Gleichgewicht.',
        progressionNoteDe: 'Weiter, wenn Einbeinstand 30 s sicher und Zehenstand einbeinig möglich.',
        items: [
          reps('Widerstandsband Eversion/Inversion', 3, 15, 4),
          reps('Fersenstand (Calf Raise)', 3, 15, 4),
          hold('Wadendehnung (stehend)', 2, 30, 5),
          hold('Einbeinstand', 3, 30, 7),
        ],
      },
      {
        phaseLabelDe: 'Phase 3 · Woche 5–8',
        durationDays: 28,
        descriptionDe: 'Reaktive Stabilität, Belastung für Sport und Richtungswechsel.',
        progressionNoteDe: 'Rückkehr zum Sport nach Testung durch Therapeut:in; Tape oder Orthese ggf. weiter nutzen.',
        items: [
          hold('Einbeinstand mit Kopfdrehung', 3, 30, 5),
          reps('Seitlicher Ausfallschritt', 3, 10, 3),
          reps('Step-Up', 3, 10, 3),
          hold('Joggen', 1, 600, 3, 'Erst nach Freigabe. Ebener Untergrund.'),
        ],
      },
    ],
  },
];

async function main() {
  const names = GROUPS.flatMap(g => g.phases.flatMap(p => p.items.map(i => i.name)));
  const exercises = await prisma.exercise.findMany({
    where: { isSystem: true, nameDe: { in: names } },
    select: { id: true, nameDe: true },
  });
  const idByName = new Map(exercises.map(e => [e.nameDe, e.id]));
  const missing = [...new Set(names.filter(n => !idByName.has(n)))];
  if (missing.length > 0) {
    throw new Error(`Übungen nicht in der Bibliothek (erst seed.ts laufen lassen?): ${missing.join(', ')}`);
  }

  let count = 0;
  for (const group of GROUPS) {
    for (const [index, phase] of group.phases.entries()) {
      const phaseOrder = index + 1;
      const id = `sys-${group.groupKey}-${phaseOrder}`;
      const data = {
        groupKey: group.groupKey,
        titleDe: group.titleDe,
        bodyRegion: group.bodyRegion,
        phaseLabelDe: phase.phaseLabelDe,
        phaseOrder,
        durationDays: phase.durationDays,
        descriptionDe: phase.descriptionDe,
        progressionNoteDe: phase.progressionNoteDe,
        sourceNote: SOURCE_NOTE,
        isSystem: true,
        practiceId: null,
      };
      const items = phase.items.map((item, order) => ({
        exerciseId: idByName.get(item.name)!,
        sets: item.sets,
        reps: item.reps,
        holdSeconds: item.holdSeconds ?? null,
        frequencyPerWeek: item.frequencyPerWeek,
        order,
        noteDe: item.noteDe ?? null,
      }));

      await prisma.$transaction([
        prisma.programTemplateItem.deleteMany({ where: { templateId: id } }),
        prisma.programTemplate.upsert({
          where: { id },
          // Freigabe wird beim erneuten Seeden nicht angefasst (update ohne isValidated).
          update: { ...data, items: { create: items } },
          create: { id, ...data, isValidated: false, items: { create: items } },
        }),
      ]);
      count++;
    }
  }

  console.log(`${count} Vorlagen in ${GROUPS.length} Gruppen geschrieben (ungeprüft).`);
  for (const g of GROUPS.filter(g => g.missing.length > 0)) {
    console.log(`  ${g.titleDe}: in der Bibliothek fehlen noch ${g.missing.join(', ')}`);
  }
}

main()
  .catch(err => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
