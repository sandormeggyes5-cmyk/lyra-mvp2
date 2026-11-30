// Übungen, die nach dem ersten Seed dazugekommen sind. Werden von seed.ts
// (Neuinstallation) und von add-exercises.ts (bestehende Datenbank, nur
// ergänzen, nichts löschen) verwendet.
import type { Prisma } from '@prisma/client';

export const ADDITIONAL_EXERCISES: Prisma.ExerciseCreateManyInput[] = [
  {
    nameDe: 'Bizeps-Curl mit Theraband',
    descriptionDe:
      'Stelle dich mit beiden Füßen auf die Mitte des Therabands, die Enden in den Händen, Handflächen zeigen nach vorn. Ellenbogen bleiben am Körper. Beuge abwechselnd einen Unterarm langsam bis vor die Schulter und senke ihn kontrolliert wieder ab – erst rechts, dann links.',
    bodyRegion: 'Ellenbogen',
    muscleGroups: ['Biceps brachii', 'Brachialis', 'Unterarmmuskulatur'],
    difficulty: 1,
    defaultSets: 3,
    defaultReps: 12,
    defaultHoldSeconds: null,
    exerciseType: 'Kräftigung',
    position: 'Stand',
    equipment: ['Theraband'],
    isValidated: false,
    sourceNote: 'LLM-Entwurf, ungeprüft',
  },
];
