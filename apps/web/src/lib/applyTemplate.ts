import { REST_SECONDS_DEFAULT, defaultPerSide } from './workoutDefaults.ts';
import type { ProgramTemplate } from '../types.ts';
import type { BuilderItem } from '../components/program-builder/ProgramItemEditor.tsx';

// Übernahme einer Programmvorlage in den Programm-Builder
// (TASK_VORLAGEN.md, Teil B3). Rein clientseitig: das Ergebnis ist ein
// normales, frei editierbares Programm; gespeichert wird über POST /programs.
// Anpassungen werden nie aus Vorlagen übernommen — sie bleiben eine
// patientenbezogene, manuelle Entscheidung.

export type ApplyMode = 'replace' | 'append';

export interface AppliedTemplate {
  items: BuilderItem[];
  // Übungen, die beim Anhängen schon im Programm waren und übersprungen wurden.
  skippedNames: string[];
  suggestedName: string;
  // Enddatum aus durationDays, gerechnet ab startDate (YYYY-MM-DD) — oder null.
  suggestedEndDate: string | null;
}

export function templateDisplayName(template: Pick<ProgramTemplate, 'titleDe' | 'phaseLabelDe'>): string {
  return template.phaseLabelDe ? `${template.titleDe} – ${template.phaseLabelDe}` : template.titleDe;
}

function addDays(isoDate: string, days: number): string | null {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function applyTemplate(
  template: ProgramTemplate,
  existing: BuilderItem[],
  mode: ApplyMode,
  startDate: string,
): AppliedTemplate {
  const base = mode === 'replace' ? [] : existing;
  const present = new Set(base.map((i) => i.exerciseId));
  const skippedNames: string[] = [];

  const fromTemplate: BuilderItem[] = [];
  for (const item of [...template.items].sort((a, b) => a.order - b.order)) {
    if (present.has(item.exerciseId)) {
      skippedNames.push(item.exercise.nameDe);
      continue;
    }
    present.add(item.exerciseId);
    fromTemplate.push({
      exerciseId: item.exerciseId,
      exercise: item.exercise,
      sets: item.sets,
      reps: item.reps,
      holdSeconds: item.holdSeconds,
      frequencyPerWeek: item.frequencyPerWeek,
      restSeconds: REST_SECONDS_DEFAULT,
      perSide: defaultPerSide(item.exercise.nameDe),
      adaptationIds: [],
      // Allgemeiner Hinweis der Vorlage als editierbarer Startwert.
      therapistNote: item.noteDe ?? '',
    });
  }

  return {
    items: [...base, ...fromTemplate],
    skippedNames,
    suggestedName: templateDisplayName(template),
    suggestedEndDate: template.durationDays ? addDays(startDate, template.durationDays) : null,
  };
}

// Für "Als Vorlage speichern": nur Übung + Mengen. Therapeuten-Notizen und
// Anpassungen sind patientenbezogen und werden bewusst NICHT übernommen.
export function itemsForTemplate(items: BuilderItem[]) {
  return items.map((item) => ({
    exerciseId: item.exerciseId,
    sets: item.sets,
    reps: item.reps,
    holdSeconds: item.holdSeconds,
    frequencyPerWeek: item.frequencyPerWeek,
  }));
}
