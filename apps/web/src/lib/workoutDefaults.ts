// Voreinstellungen für den Workout-Modus. Nur Startwerte im Programm-Builder –
// die Therapeut:in kann beides pro Übung ändern.

export const REST_SECONDS_DEFAULT = 30;
export const REST_SECONDS_MIN = 0;
export const REST_SECONDS_MAX = 600;

// Übungen, die typischerweise einseitig ausgeführt werden (erst links, dann
// rechts). Exakte Namen wie in der Übungsbibliothek, kein Raten per Teilstring.
const ONE_SIDED_EXERCISES = new Set<string>([
  'Einbeinige Brücke',
  'Seitstütz',
  'Clamshell',
  'Seitliches Beinanheben',
  'Hüftextension im Stand',
  'Hüftabduktion im Stand',
  'Piriformis-Dehnung',
  'Außenrotation in Seitlage',
  'Seitlicher Ausfallschritt',
  'Ausfallschritt vorwärts',
  'Einbeinstand',
  'Einbeinstand mit Kopfdrehung',
  'Oberschenkelvorderseite dehnen',
  'Oberschenkelrückseite dehnen (Hamstring-Stretch)',
  'IT-Band-Dehnung',
  'Oberer Trapezius Dehnung',
  'Skalenus-Dehnung',
  'Hüftrotation im Sitzen (Figure-4)',
  'Wandsitz einbeinig',
  'Wadendehnung (stehend)',
  'Step-Up',
  'Bulgarian Split Squat',
  'Hüftbeuger-Dehnung (Kniender Ausfallschritt)',
  'Gestrecktes Beinanheben (Straight Leg Raise)',
  'Knieextension im Sitzen mit Theraband',
  'Terminale Knieextension (TKE)',
  'Theraband Außenrotation',
  'Theraband Innenrotation',
]);

export function defaultPerSide(exerciseName: string): boolean {
  return ONE_SIDED_EXERCISES.has(exerciseName);
}
