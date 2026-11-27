export interface User {
  id: string;
  email: string;
  name: string;
  practiceId: string;
  role: 'admin' | 'therapist';
  // PhysioPilot-Team (SUPPORT_STAFF_EMAILS) — unabhängig von der Praxis-Rolle.
  isSupportStaff?: boolean;
}

export interface Patient {
  id: string;
  name: string;
  emailOrPhone?: string | null;
  dateOfBirth?: string | null;
  magicLinkToken: string;
  magicLink: string;
  magicLinkExpiresAt?: string | null;
  createdAt: string;
  _count?: { programs: number };
}

export interface Exercise {
  id: string;
  nameDe: string;
  descriptionDe: string;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  bodyRegion: string;
  muscleGroups: string[];
  difficulty: number;
  defaultSets: number;
  defaultReps: number;
  defaultHoldSeconds?: number | null;
  // Fachliche Freigabe: solange false, kann die Übung nicht verordnet werden
  // (serverseitig durchgesetzt in programs.ts).
  isValidated: boolean;
  validatedBy?: string | null;
  validatedAt?: string | null;
  sourceNote?: string | null;
  exerciseType: string;
  position: string;
  equipment: string[];
  // false = praxiseigene Übung (nur in der eigenen Praxis sichtbar, kein
  // Avatar, keine Live-Korrektur). Freigabe durch die eigene Praxis.
  isSystem: boolean;
  practiceId?: string | null;
}

// Programmvorlage (TASK_VORLAGEN.md, Teil B). Inhalt, keine Empfehlung:
// wird nie automatisch einer Patientin/einem Patienten zugeordnet.
export interface ProgramTemplateItem {
  id: string;
  exerciseId: string;
  exercise: Exercise;
  sets: number;
  reps: number;
  holdSeconds: number | null;
  frequencyPerWeek: number;
  order: number;
  noteDe: string | null;
}

export interface ProgramTemplate {
  id: string;
  titleDe: string;
  phaseLabelDe: string | null;
  groupKey: string;
  phaseOrder: number;
  bodyRegion: string;
  descriptionDe: string;
  progressionNoteDe: string | null;
  durationDays: number | null;
  isSystem: boolean;
  practiceId: string | null;
  isValidated: boolean;
  validatedBy: string | null;
  validatedAt: string | null;
  sourceNote: string | null;
  archivedAt: string | null;
  items: ProgramTemplateItem[];
}

// Nutzungsauswertung der eigenen Praxis (TASK_VORLAGEN.md, Teil C1) —
// nur Zählungen, keine Patienten- oder Programmbezüge.
export interface InsightCount {
  exerciseId: string;
  programCount: number;
}

export interface InsightDose {
  sets: number;
  reps: number;
  holdSeconds: number | null;
  frequencyPerWeek: number;
}

export interface PracticeInsights {
  programCount: number;
  minProgramsForBundle: number;
  exercises: Exercise[];
  topExercises: InsightCount[];
  bundles: { exerciseIds: string[]; programCount: number; doses: Record<string, InsightDose> }[];
  templateUsage: {
    template: { id: string; titleDe: string; phaseLabelDe: string | null; isSystem: boolean; archived: boolean };
    uses: number;
    removed: InsightCount[];
    added: InsightCount[];
    doseChanged: InsightCount[];
  }[];
}

export interface ExerciseTaxonomy {
  bodyRegions: string[];
  exerciseTypes: string[];
  positions: string[];
  equipment: string[];
  difficulty: { min: number; max: number };
}

export type AdaptationCategory = 'haltung' | 'koerperbau' | 'beweglichkeit' | 'hilfsmittel' | 'schonung';

// Vom Therapeuten manuell ausgewählte Anpassung — nie automatisch zugewiesen.
export interface ExerciseAdaptation {
  id: string;
  exerciseId: string;
  labelDe: string;
  instructionDe: string;
  category: AdaptationCategory;
  isSystem: boolean;
  // Fachliche Freigabe: solange false, kann die Anpassung nicht zugewiesen
  // werden (serverseitig durchgesetzt in programs.ts).
  isValidated: boolean;
  validatedBy?: string | null;
  validatedAt?: string | null;
}

export interface ProgramItem {
  id: string;
  order: number;
  sets: number;
  reps: number;
  holdSeconds?: number | null;
  frequencyPerWeek: number;
  restSeconds?: number;
  perSide?: boolean;
  therapistNote?: string | null;
  adaptations: ExerciseAdaptation[];
  exercise: Exercise;
}

export type ProgramStatus = 'active' | 'paused' | 'completed';

export interface Program {
  id: string;
  name: string;
  notes?: string | null;
  createdAt: string;
  startDate: string;
  endDate?: string | null;
  status: ProgramStatus;
  therapist: { id: string; name: string };
  items: ProgramItem[];
  _count?: { logs: number };
}

export interface PatientDetail extends Patient {
  programs: Program[];
}

export type ConsentEventType = 'granted' | 'declined' | 'revoked';

export interface ConsentEvent {
  id: string;
  type: ConsentEventType;
  occurredAt: string;
  textVersion: string;
  recordedBy: { id: string; name: string };
}
