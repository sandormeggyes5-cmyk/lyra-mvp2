# TASK: Programmvorlagen und praxiseigene Übungen

Status: **Teil A, B und C (C1 + C2 als Skript) umgesetzt** (nicht committet).
Vor echtem Einsatz offen: C3 (Rechtliches) und die Entscheidungen 4–6. Branch
`uebungsvorlagen`, basiert auf `avatare-blender`.

## Ziel

1. **Programmvorlagen:** Therapeut:innen können beim Anlegen eines Programms eine
   fertige Übungszusammenstellung übernehmen, z. B. „Nach VKB-Plastik – Phase 2
   (Woche 3–6)“, und sie danach frei anpassen.
2. **Praxiseigene Übungen:** Fehlt eine Übung in der Bibliothek, legt die Praxis
   sie selbst an. Sie ist nur in dieser Praxis sichtbar.
3. **Datenpool:** Programme merken sich ihre Vorlage. Daraus wird ausgewertet,
   welche Übungen Therapeut:innen oft wählen, ändern oder selbst anlegen. Das
   ist die Grundlage, um neue Vorlagen zu erstellen und die Bibliothek zu
   erweitern.

## Regulatorisch entscheidend — bitte im Code sichtbar machen

`PROJECT_BRIEF.md` legt fest: kein Medizinprodukt, kein Diagnosefeld, nichts aus
Diagnosen ableiten. Vorlagen mit Indikationsbezug sind dafür die heikelste Stelle
im Produkt. Leitplanken:

- **Vorlagen sind Inhalte, keine Empfehlung.** Das System schlägt nie von sich
  aus eine Vorlage vor, sortiert nicht nach Patient:in und filtert nicht nach
  Patientenmerkmalen. Die Therapeut:in sucht selbst aus der Liste aus.
- **Kein Diagnose-/Indikationsfeld am Patienten.** Die Indikation steht nur als
  Titel und Beschreibung an der Vorlage. Das Programm speichert zwar die
  Vorlagen-ID (`sourceTemplateId`, für den Datenpool). Damit lässt sich aber
  indirekt auf die Indikation schließen („nach VKB-Plastik“), also gilt das als
  Gesundheitsdatum (DSGVO Art. 9). Deshalb: nie im Patientenportal, nie an Kai,
  nie einzeln in Exporten. Ausgewertet wird nur aggregiert (Teil C).
- **Übernahme = Kopie.** Nach der Übernahme ist das ein normales Programm,
  vollständig editierbar, mit derselben Freigabe- und Snapshot-Logik wie heute.
- **Kein automatischer Phasenwechsel.** Weder die App noch Kai schalten weiter.
  Die nächste Phase legt die Therapeut:in als neues Programm an.
- **Kai** kennt Vorlagen nicht und spricht nicht über Indikationen.
- **Fachliche Freigabe** (`isValidated`) gilt für Vorlagen genauso wie für
  Übungen: Ungeprüfte Vorlagen sind in production nicht auswählbar.
- **Vor dem Livegang:** Ein Regulatory-Berater prüft die Einordnung
  (MDR Regel 11). Bis dahin bleibt das Feature hinter einem Flag.

## Bewusst nicht im MVP

- Phasen als eigenes Datenmodell mit Fortschrittskriterien und Statuswechsel.
- Medien-Upload (Video/Bild) für eigene Übungen; zuerst nur Text plus optionale URL.
- Avatare oder Live-Korrektur für eigene Übungen.

---

## Teil A — Praxiseigene Übungen ✅ umgesetzt

Umgesetzt wie unten beschrieben; Migration `20261115120000_custom_exercises`
(zusätzlich CHECK `isSystem = (practiceId IS NULL)`, `practiceId` mit
`ON DELETE RESTRICT`). Abweichungen vom ursprünglichen Plan:
- Freigabe durch die Therapeut:in selbst, direkt im Anlege-Dialog (Häkchen +
  Name/Qualifikation) oder über `PUT /:id/validation`. System-Übungen gibt
  weiterhin nur admin frei. Inhaltliche Änderungen heben die Freigabe auf.
- `GET /api/v1/exercises/taxonomy` liefert die Wertelisten für das Formular
  (`lib/exerciseTaxonomy.ts`).
- Der Picker im Programm-Builder hat jetzt eine Namenssuche. Findet sie nichts,
  erscheint „Nicht dabei? Eigene Übung anlegen“, vorbelegt mit dem Suchbegriff.
  Freigegebene neue Übungen landen direkt im Programm.
- Bearbeiten/Löschen ist nur per API möglich. Die Oberfläche dafür kommt mit
  Teil B (die Bibliotheksseite ist bisher admin-only).

Wird zuerst gebaut, weil Vorlagen auf denselben Mandanten-Regeln aufsetzen.
Muster: `ExerciseAdaptation` (`isSystem` + `practiceId`) existiert schon.

### A1. Schema (`apps/api/prisma/schema.prisma`)

`Exercise` erhält:

```prisma
isSystem    Boolean   @default(true)   // false = von einer Praxis angelegt
practiceId  String?                     // nur bei isSystem = false; Mandantentrenner
practice    Practice? @relation(fields: [practiceId], references: [id])
createdById String?
createdBy   User?     @relation("ExerciseCreatedBy", fields: [createdById], references: [id])
createdAt   DateTime  @default(now())
@@index([practiceId])
```

Gegenrelationen an `Practice` und `User`. Migration nur additiv (Defaults
decken den Bestand ab), Muster wie `20261014120000_pilot_batch1_additive`.

### A2. API (`apps/api/src/routes/exercises.ts`)

- `GET /` und Regionsliste: `where` um `OR: [{ isSystem: true }, { practiceId }]`
  ergänzen.
- `GET /:id`: Übung einer fremden Praxis gibt **404**, nicht 403.
- **Neu** `POST /` (therapist): Pflichtfelder `nameDe`, `descriptionDe`,
  `bodyRegion`, `exerciseType`, `position`, `difficulty` (1–3),
  `defaultSets`/`defaultReps`, optional `defaultHoldSeconds`, `equipment[]`,
  `videoUrl` (nur `https:`), `sourceNote`. Für die festen Felder gelten dieselben
  Wertelisten wie in der Taxonomie. Wird immer mit `isSystem: false, practiceId`
  angelegt.
- **Neu** `PUT /:id` und `DELETE /:id`: nur für eigene Übungen. Löschen nur,
  wenn kein `ProgramExercise` darauf zeigt. Sonst 409 mit Hinweis
  („archivieren statt löschen“ als spätere Erweiterung).
- Freigabe eigener Übungen: siehe „Entscheidungen“, Punkt 1.

### A3. Mandanten-Lücke in `programs.ts` schließen (Pflicht!)

`POST /programs` und `PUT /programs/:id/items` prüfen Übungs-IDs heute nur auf
Existenz (`prisma.exercise.findMany({ where: { id: { in } } })`). Mit eigenen
Übungen könnte eine Praxis sonst die Übung einer anderen Praxis verordnen.
Neue Hilfsfunktion `assertExercisesBelongToTenant(found, practiceId)` direkt
neben `assertExercisesAreValidated`. Fehlertext wie bei unbekannten IDs, damit
nichts über fremde Daten verraten wird.

### A4. Patientenportal

`patient-portal.ts` liefert die Übung bereits über das Programm aus, es ist keine
Änderung nötig. `ExerciseAvatar3D` gibt für unbekannte Namen `null` zurück, und
die Übung wird ohne Avatar angezeigt. Prüfen, dass der Text-Fallback sauber
aussieht. Live-Korrektur und Avatar werden nicht angeboten.

### A5. Frontend

- `ExerciseLibraryPage.tsx`: Button „Eigene Übung anlegen“ plus Formular
  (Modal) und Kennzeichnung „Praxis“ an eigenen Übungen; Bearbeiten/Löschen nur
  dort.
- `ExercisePicker.tsx`: eigene Übungen erscheinen mit Kennzeichnung. Im
  Leerzustand der Suche den Link „Nicht gefunden? Eigene Übung anlegen“ zeigen.
  Das ist das „Plus“ aus der Idee.
- Typen in `apps/web/src/types.ts` erweitern (`isSystem`, `practiceId`).

### A6. Tests (`apps/api/src/__tests__/`)

Neu `custom-exercises.test.ts` (Mock-Muster wie `programs.test.ts`):
- Anlegen setzt immer `practiceId` aus der Session, ignoriert `practiceId`/`isSystem` aus dem Body.
- Validierung der Pflichtfelder und Wertelisten.
- Liste und Detail zeigen keine Übungen fremder Praxen (Detail → 404).
- Bearbeiten/Löschen fremder oder System-Übungen → 404/403. Löschen einer
  verwendeten Übung → 409.
- `programs.test.ts`: Verordnen einer fremden Praxisübung → 400.

---

## Teil B — Programmvorlagen ✅ umgesetzt

Umgesetzt am 15.11.2026; Migration `20261115140000_program_templates`, Route
`routes/templates.ts`, Seed `npm run db:seed-templates` (VKB-Entwurf, 4 Phasen,
ungeprüft). Oberfläche: „Aus Vorlage übernehmen“ und „Als Vorlage speichern“ im
Programm-Builder, neue Seite `/vorlagen` („Vorlagen & eigene Übungen“, für alle
Therapeut:innen). Abweichungen vom Plan unten:
- Ungeprüfte Vorlagen sind wie Übungen über `includeUnvalidated=true`
  einblendbar. Gesperrt wird beim Speichern des Programms: `POST /programs`
  lehnt eine ungeprüfte Vorlage als Herkunft ab (außer beim Dev-Bypass), und
  ungeprüfte Übungen ohnehin.
- Die Vorlagen-Detailroute filtert ungeprüfte Übungen nicht heraus. Der Picker
  zeigt sie markiert und warnt, dass das Programm so nicht speicherbar ist.
- `sourceTemplateId` kommt **nicht** in den Snapshot. Das Feld ist nach dem
  Anlegen unveränderlich, deshalb reicht es am Programm.
- „Als Vorlage speichern“ schickt die aktuelle Übungsliste aus dem Builder
  (kein `fromProgramId`). Das funktioniert auch für noch nicht gespeicherte
  Programme.
- Benutzte Vorlagen werden beim Entfernen archiviert (`archivedAt`), nicht
  gelöscht, damit die Herkunft für Teil C erhalten bleibt. Eigene Übungen, die
  in einer Vorlage stecken, lassen sich nicht löschen (409).
- Offen: Vorlagen inhaltlich bearbeiten geht nur per API (`PUT /templates/:id`).
  In der Oberfläche heißt das bisher: neu speichern und die alte entfernen.
- Bekannt, gilt auch für Übungen: Die Rolle `admin` ist Praxis-Admin, darf aber
  System-Inhalte freigeben. Wird mit der Plattform-Rolle (Entscheidung 5) gelöst.


### B1. Schema

```prisma
model ProgramTemplate {
  id            String  @id @default(cuid())
  titleDe       String  // "Nach VKB-Plastik"
  phaseLabelDe  String? // "Phase 2 · Woche 3–6"
  phaseOrder    Int     @default(0) // Sortierung innerhalb einer Gruppe
  groupKey      String  // fasst Phasen zusammen, z. B. "vkb-plastik"
  bodyRegion    String  // für den Filter, gleiche Werte wie Exercise
  descriptionDe String  // Zielsetzung der Phase
  progressionNoteDe String? // Kriterien für den Wechsel, nur Text für die Therapeut:in
  durationDays  Int?    // Vorschlag für endDate, frei änderbar

  isSystem    Boolean   @default(true)  // CHECK isSystem = (practiceId IS NULL), wie bei Exercise
  practiceId  String?                    // praxiseigene Vorlage
  practice    Practice? @relation(fields: [practiceId], references: [id], onDelete: Restrict)
  createdById String?

  isValidated Boolean   @default(false)
  validatedBy String?
  validatedAt DateTime?
  sourceNote  String?   // Pflicht beim Seed: Leitlinie/Quelle

  items     ProgramTemplateItem[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model ProgramTemplateItem {
  id               String          @id @default(cuid())
  templateId       String
  template         ProgramTemplate @relation(fields: [templateId], references: [id], onDelete: Cascade)
  exerciseId       String
  exercise         Exercise        @relation(fields: [exerciseId], references: [id])
  sets             Int
  reps             Int
  holdSeconds      Int?
  frequencyPerWeek Int
  order            Int
  noteDe           String?         // wird zu ProgramExercise.therapistNote
  @@unique([templateId, order])
}
```

Phase = eigene Vorlage mit gemeinsamem `groupKey`. Das spart ein Phasen-Modell
und passt dazu, dass ein Phasenwechsel ein neues Programm ist.

`ExerciseProgram` erhält `sourceTemplateId String?` (Relation zu
`ProgramTemplate`, `onDelete: SetNull`). Gesetzt wird das Feld nur beim Anlegen
aus einer Vorlage, ändern lässt es sich später nicht. Es kommt in den
`ProgramSnapshot`, damit die Auswertung den Stand „wie übernommen“ mit dem
Stand „wie verordnet“ vergleichen kann.

Template-Items enthalten bewusst **keine** Anpassungen (`ExerciseAdaptation`).
Anpassungen sind patientenbezogen und bleiben eine manuelle Entscheidung
(TASK_ADAPTATIONS.md).

### B2. API — neue Route `apps/api/src/routes/templates.ts`

- `GET /api/v1/templates?bodyRegion=Knie`: geprüfte System-Vorlagen, gruppiert
  nach `groupKey`, sortiert nach `phaseOrder`. Ungeprüfte nur, wenn
  `unvalidatedExercisesAllowed()` true ist. **Keine** Parameter, die sich auf
  Patient:innen beziehen.
- `GET /api/v1/templates/:id`: Vorlage inklusive Items und Übungen. Ein Item,
  dessen Übung ungeprüft ist, wird in production markiert und nicht
  mitgeliefert, damit die Übernahme nicht beim Speichern scheitert.
- `PUT /api/v1/templates/:id/validation`: System-Vorlagen nur admin,
  praxiseigene die eigene Praxis (wie bei Übungen). `parseValidationBody` dafür
  aus `exercises.ts` nach `lib/validation.ts` verschieben.
- **Praxiseigene Vorlagen:** `POST /api/v1/templates` (leer oder
  `fromProgramId`), `PUT /:id`, `DELETE /:id`, jeweils nur für die eigene
  Praxis. „Programm als Vorlage speichern“ übernimmt Übungen, Sätze,
  Wiederholungen, Haltezeit und Häufigkeit, aber **keine** Therapeuten-Notizen
  und **keine** Anpassungen, weil die patientenbezogen sein können. Alle
  Übungen der Vorlage müssen System-Übungen oder eigene sein (Tenant-Prüfung
  wie bei Programmen).
- `GET` liefert System-Vorlagen und die eigenen.
- In `app.ts` einhängen, hinter dem Flag `PROGRAM_TEMPLATES_ENABLED` (in
  `featureFlags.ts`; in production ohne Flag gibt die Route 404).

**Keine** neue Schreibroute für Programme. Die Übernahme läuft im Browser, das
Speichern über das bestehende `POST /programs` (neues optionales Feld
`sourceTemplateId`, mit Tenant- und Existenzprüfung). Damit greifen Freigabe-, Tenant-
und Snapshot-Prüfungen unverändert.

### B3. Frontend

- `ProgramBuilderPage.tsx`, nur im Modus „neu“: Button „Aus Vorlage
  übernehmen“ öffnet `components/program-builder/TemplatePicker.tsx`.
  - Filter nach Körperregion, Gruppen aufklappbar, Phasen als Liste mit
    Beschreibung, Fortschrittshinweis und Quelle.
  - Übernehmen füllt `items` (über das vorhandene `buildItemFromExercise` plus
    Werte aus der Vorlage), `name` (= Titel plus Phase) und `endDate` (aus
    `durationDays`). Sind schon Items da, wird vorher nachgefragt
    (ersetzen/anhängen).
  - Hinweiszeile im Picker: „Vorlagen sind ein Ausgangspunkt. Prüfe und passe
    jede Übung für deine Patientin/deinen Patienten an.“
- Programm-Builder, Modus „bearbeiten“: Button „Als Vorlage speichern“ mit
  Titel, Phase und Region. Daneben ein Hinweis, dass Notizen und Anpassungen
  nicht übernommen werden.
- Seite „Vorlagen“ (für alle Therapeut:innen): eigene Vorlagen ansehen,
  umbenennen, freigeben, löschen. Dort kommt auch die Verwaltung eigener
  Übungen hin (Bearbeiten/Löschen).
- `PatientDetailPage.tsx` bekommt bei einem abgeschlossenen Programm **keine**
  „Nächste Phase“-Logik. Die Therapeut:in legt das nächste Programm wie gewohnt
  an. Erweiterung später möglich.

### B4. Inhalte und Seed

**Stand 15.11.2026:** `prisma/seed-templates.ts` enthält 9 Gruppen mit 24
Phasen, alle als ungeprüfte Entwürfe: VKB-Plastik, Knie-TEP, Kniearthrose,
Patellofemorales Schmerzsyndrom, Hüft-TEP, unspezifischer Kreuzschmerz,
Nackenschmerz, subakromiales Schmerzsyndrom, Sprunggelenk-Distorsion. Je
Gruppe ist unter `missing` aufgeführt, welche Übungen der Bibliothek noch
fehlen (das Skript gibt sie beim Lauf aus). Der Text unten ist die
ursprüngliche Planung für VKB.


- `apps/api/prisma/seed-templates.ts` (getrennt von `seed.ts`), alle mit
  `isValidated: false` und `sourceNote`.
- MVP-Inhalt: **eine** Gruppe, „Nach VKB-Plastik“, 4 Phasen. Geschrieben und
  freigegeben von einer Therapeut:in der Pilotpraxis, **nicht** von KI ohne
  Freigabe. Der Entwurf unten ist nur ein Gerüst für das Gespräch:

| Phase | Übungen aus der Bibliothek | Fehlen in der Bibliothek |
|---|---|---|
| 1 · Woche 0–2 | Fersenrutschen, Gestrecktes Beinanheben, Sprunggelenk-Kreisen, Knieextension im Sitzen mit Theraband | Quadrizeps-Anspannen, Patellamobilisation, passive Kniestreckung |
| 2 · Woche 3–6 | Mini-Squat, Brücke, Wandsitz, Fersenstand, Einbeinstand, Clamshell, Terminale Knieextension (TKE) | – |
| 3 · Woche 7–12 | Step-Up, Ausfallschritt vorwärts, Seitlicher Ausfallschritt, Einbeinige Brücke, Einbeinstand mit Kopfdrehung, Wandsitz einbeinig | – |
| 4 · ab Woche 12 | Bulgarian Split Squat, Joggen | Sprünge/Hops, Richtungswechsel |

  Zu klären mit der Therapeut:in: Transplantat (Semitendinosus vs.
  Patellarsehne) und Begleitverletzungen (Meniskusnaht). Ergebnis ist entweder
  eine Variante je Fall oder ein Hinweis im `progressionNoteDe`.
- Fehlende Übungen kommen in die Bibliothek (Seed) und in die Animationsliste
  (`lyra-app/blender/ANIMATIONEN.md`).

### B5. Tests

Neu `templates.test.ts`:
- Liste und Detail zeigen in production nur geprüfte Vorlagen. Bei aktivem
  Flag-Bypass erscheinen auch ungeprüfte.
- Detail filtert Items mit ungeprüften Übungen heraus.
- Validierungsroute nur für admin, `validatedBy` ist Pflicht.
- Flag aus → 404.
- Guard-Test, analog zu `kai-guardrail.test.ts`: Die Routen akzeptieren keine
  Patienten-ID und lesen kein Patientenmodell (Leitplanke festschreiben).

Web: Unit-Test für die Übernahme-Funktion (Vorlage → `BuilderItem[]`),
ausgelagert in `apps/web/src/lib/applyTemplate.ts`.

---

---

## Teil C — Datenpool und Nutzungsauswertung ✅ C1 + C2 umgesetzt

Umgesetzt am 15.11.2026:
- Rechenlogik rein und getestet in `lib/insights.ts`: Zählungen je Übung,
  „häufig zusammen“ als maximale Kombinationen (Apriori, ab 2 Programmen in
  der Praxis), typische Dosierung als Median, Abweichungen bei der Übernahme
  (erster Snapshot gegen die Vorlage: entfernt, ergänzt, umdosiert).
- C1: `GET /api/v1/insights/practice` (hinter demselben Flag wie die Vorlagen).
  Auf `/vorlagen` gibt es dafür den Bereich „Aus deinen Programmen“, mit
  „Als Vorlage speichern“ je Kombination (typische Werte vorbelegt).
- C2: `npm run insights:export` (`prisma/insights-export.ts`) gibt JSON aus.
  Jede Kennzahl erscheint erst ab 5 Praxen (`--min-practices=N` nur für lokale
  Tests, mit Warnung). Ausgegeben werden nur System-Übungen und -Vorlagen sowie
  normalisierte Namen eigener Übungen.
- Bewusst nicht: ein Vorschlag, der von selbst erscheint, wenn man ein
  Programm anlegt. Die Auswertung steht nur auf der Vorlagen-Seite.


Ziel: aus echter Nutzung lernen, welche Übungen zusammen verordnet, aus
Vorlagen entfernt, ergänzt oder umparametriert werden und welche eigenen
Übungen Praxen häufig anlegen. Daraus entstehen neue Vorlagen, neue
Bibliotheksübungen und Prioritäten für die Avatar-Animation. Die Rohdaten gibt
es schon: `ProgramSnapshot` (append-only), dazu `sourceTemplateId` aus Teil B.

### C1. Auswertung pro Praxis (für Therapeut:innen)

- `GET /api/v1/insights/practice`: zählt für die eigene Praxis die
  meistverordneten Übungen, häufige Übungs-Kombinationen (Paare/Gruppen je
  Programm) und je Vorlage, wie oft sie übernommen wurde und was danach
  typischerweise geändert wurde.
- Oberfläche: Karte „Häufig zusammen verordnet“ mit dem Button „Als Vorlage
  speichern“. So legt die Praxis aus ihren eigenen Mustern mit einem Klick eine
  Vorlage an.
- Keine Patientennamen, keine Einzelprogramme, nur Zählungen.

### C2. Praxisübergreifende Auswertung (für PhysioPilot)

- Nur aggregiert und erst ab einer Mindestzahl (z. B. ≥ 5 Praxen je
  Kennzahl), damit nichts auf eine einzelne Praxis oder Person zurückführbar
  ist.
- Kennzahlen: Übernahmen je System-Vorlage, Entfernt-/Hinzugefügt-Rate je
  Übung in der Vorlage, Median der Parameter-Änderungen, häufige Namen eigener
  Übungen (Kandidaten für Bibliothek und Animation).
- Braucht eine **Plattform-Rolle**. Die heutige Rolle `admin` ist
  Praxis-Admin, eine Rolle für PhysioPilot-Mitarbeitende gibt es noch nicht.
  Bis dahin: Auswertung als Skript (`scripts/insights-export.ts`) gegen die
  Datenbank, kein API-Endpunkt.

### C3. Rechtliches (vor C2 klären)

Praxen sind für ihre Patientendaten verantwortlich, PhysioPilot verarbeitet sie
im Auftrag (AVV). Eine eigene praxisübergreifende Auswertung braucht entweder
echte Anonymisierung (Aggregation plus Mindestzahlen wie oben) oder eine
ausdrückliche Regelung im AVV oder den AGB. Mit Datenschutz und Regulatory
zusammen klären. Die Auswertung darf nie in eine automatische Empfehlung
an Therapeut:innen umschlagen („Patienten mit X bekommen meist Y“), siehe
Leitplanken oben.

### C4. Tests

- Praxis-Insights zählen nur Programme der eigenen Praxis.
- Antworten enthalten keine Patienten-IDs/-Namen (Guard-Test).
- Mindestzahl-Filter im Export-Skript.

### C5. Animations-Backlog: oft verordnet, aber nicht animiert

Ziel: Wir sehen, welche Übungen Therapeut:innen häufig verordnen, für die es
keinen Avatar gibt, und animieren gezielt diese zuerst. Kein neues Freitextfeld
nötig, die Daten entstehen schon durch Verordnungen. Zwei Quellen:

1. **Praxiseigene Übungen** (`isSystem = false`): fehlen ganz in der Bibliothek.
2. **Bibliotheksübungen ohne Avatar**: Stand heute hat etwa die Hälfte der 83
   Übungen einen Avatar (`lyra-app/blender/ANIMATIONEN.md`).

**Avatar-Status ins Backend holen.** Heute steht nur in
`apps/web/src/components/ExerciseAvatar3D.tsx` (Namensliste), welche Übung einen
Avatar hat. Für die Auswertung braucht das Backend diese Info: entweder ein Feld
`hasAvatar` an `Exercise` (vom Seed bzw. beim Übertragen neuer Avatare gesetzt)
oder eine gemeinsame Liste in `packages/shared`, die Frontend und Export-Skript
beide lesen. *Empfehlung:* gemeinsame Liste, damit es nur eine Quelle gibt.

**Auswertung** (Teil des Export-Skripts aus C2, gleiche Regeln: nur
aggregiert, Mindestzahl, nur Plattform-Rolle bzw. Skript):
- Gruppiert nach vereinheitlichtem Namen (klein, Umlaute/Bindestriche/Leerzeichen
  angeglichen, „Quadriceps“ = „Quadrizeps“). Gleiche Übungen mehrerer Praxen
  zählen zusammen. Eine Zuordnungstabelle für Synonyme pflegen wir von Hand
  nach (`scripts/exercise-synonyms.json`).
- Sortiert nach **Anzahl der Praxen**, Verordnungen und Trend (30 Tage) als
  zweite Kennzahlen. So verzerrt eine einzelne große Praxis die Liste nicht.
- Mitgeliefert: häufigste Schreibweise, Körperregion, Bewegungsart,
  Ausgangsstellung, Hilfsmittel. Das ist die Vorlage fürs Animieren.
- Gelesen werden nur Übungsfelder und Zählungen, **nie** `therapistNote`,
  Patient:innen oder Programmdetails. Beschreibungen eigener Übungen
  (`descriptionDe`) erscheinen nur bei Gruppen über der Mindestzahl.

**Wenn die Animation fertig ist (Rückweg):**
- Die Übung kommt als System-Übung in die Bibliothek (mit Freigabe wie jede
  andere), der Avatar nach `apps/web/public/avatars/`.
- Neues optionales Feld `Exercise.libraryEquivalentId` an der praxiseigenen
  Übung (von uns gesetzt, nur Verweis). Die Praxis sieht in Bibliothek und
  Programm-Builder den Hinweis: „Für deine Übung X gibt es jetzt eine animierte
  Version in der Bibliothek“ mit Button „Ansehen“.
- **Nie automatisch tauschen.** Bestehende Programme bleiben unverändert, die
  Therapeut:in ersetzt selbst (Leitplanke: klinische Entscheidung, Freigabe- und
  Snapshot-Logik).

**Tests:** Gruppierung/Normalisierung (Unit), Mindestzahl greift, Export
enthält keine Notizen oder Patientenbezug, Hinweis erscheint nur der Praxis,
der die verknüpfte Übung gehört.

---

## Reihenfolge und Commits

1. A1–A3 + A6 (Schema, API, Tenant-Prüfung, Tests) — ein Commit.
2. A4–A5 (UI für eigene Übungen) — ein Commit.
3. B1–B2 + B5 (Vorlagen-Schema, Route, Flag, Tests) — ein Commit.
4. B3 (TemplatePicker, Übernahme) — ein Commit.
5. Praxiseigene Vorlagen + „Als Vorlage speichern“ + Vorlagen-Seite.
6. C1 (Praxis-Insights).
7. B4, sobald der fachliche Inhalt freigegeben ist.
8. C2 nach Klärung von C3 und der Plattform-Rolle.
9. C5: Avatar-Liste nach `packages/shared` und `libraryEquivalentId` können
   vorher kommen. Die praxisübergreifende Auswertung folgt zusammen mit C2.

Je Schritt: `npx prisma migrate dev`, `npm test` und `npm run build` in
`apps/api`, `npx tsc --noEmit`, `npm run build` und `npm test` in `apps/web`.
UI per Screenshot prüfen.

## Entscheidungen

Getroffen am 15.11.2026:

1. **Freigabe eigener Übungen** durch die Therapeut:innen der eigenen Praxis,
   mit Name und Qualifikation. ✅ umgesetzt.
2. **Praxiseigene Vorlagen** gehören zum MVP (Teil B).
3. **Herkunft am Programm speichern** (`sourceTemplateId`): ja, für den
   Datenpool (Teil C), mit den Einschränkungen aus den Leitplanken.

Offen:

4. **Nur echte Praxen dürfen sich registrieren.** Heute kann jede:r über
   `/register` eine Praxis anlegen. Weil Therapeut:innen jetzt selbst freigeben,
   hängt die Qualität der Freigaben an dieser Hürde. Vorschlag: Praxis-Konten
   starten als „unbestätigt“ (Verordnen gesperrt), bis die Praxis nachgewiesen
   ist (IK-Nummer bzw. Kassenzulassung, manuell geprüft). Eigene Task-Datei.
5. **Plattform-Rolle** für PhysioPilot-Mitarbeitende (Voraussetzung für C2).
6. **Regulatory-Berater** vor dem Freischalten der Vorlagen in production,
   Datenschutz-Klärung vor C2.
