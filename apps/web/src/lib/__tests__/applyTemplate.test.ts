import { describe, it, expect } from 'vitest';
import { applyTemplate, itemsForTemplate, templateDisplayName } from '../applyTemplate.ts';
import type { Exercise, ProgramTemplate } from '../../types.ts';
import type { BuilderItem } from '../../components/program-builder/ProgramItemEditor.tsx';

function exercise(id: string, nameDe: string): Exercise {
  return {
    id, nameDe, descriptionDe: '', bodyRegion: 'Knie', muscleGroups: [], difficulty: 1,
    defaultSets: 1, defaultReps: 1, isValidated: true, exerciseType: 'Kräftigung', position: 'Stand',
    equipment: [], isSystem: true,
  };
}

const template: ProgramTemplate = {
  id: 'tpl-1', titleDe: 'Nach VKB-Plastik', phaseLabelDe: 'Phase 2 · Woche 3–6', groupKey: 'vkb', phaseOrder: 2,
  bodyRegion: 'Knie', descriptionDe: '', progressionNoteDe: null, durationDays: 28, isSystem: true, practiceId: null,
  isValidated: false, validatedBy: null, validatedAt: null, sourceNote: null, archivedAt: null,
  items: [
    { id: 'i2', exerciseId: 'ex-b', exercise: exercise('ex-b', 'Wandsitz'), sets: 3, reps: 1, holdSeconds: 30, frequencyPerWeek: 4, order: 1, noteDe: null },
    { id: 'i1', exerciseId: 'ex-a', exercise: exercise('ex-a', 'Mini-Squat'), sets: 3, reps: 12, holdSeconds: null, frequencyPerWeek: 4, order: 0, noteDe: 'Knie über Fuß' },
  ],
};

const existingItem: BuilderItem = {
  exerciseId: 'ex-b', exercise: exercise('ex-b', 'Wandsitz'), sets: 5, reps: 1, holdSeconds: 45,
  frequencyPerWeek: 2, restSeconds: 60, perSide: false, adaptationIds: ['adapt-1'], therapistNote: 'eigene Notiz',
};

describe('applyTemplate', () => {
  it('ersetzt die Liste in der Reihenfolge der Vorlage, ohne Anpassungen', () => {
    const result = applyTemplate(template, [existingItem], 'replace', '2026-11-15');

    expect(result.items.map((i) => i.exerciseId)).toEqual(['ex-a', 'ex-b']);
    expect(result.items[0]).toMatchObject({ sets: 3, reps: 12, holdSeconds: null, frequencyPerWeek: 4, restSeconds: 30, perSide: false, adaptationIds: [], therapistNote: 'Knie über Fuß' });
    expect(result.items[1]).toMatchObject({ sets: 3, holdSeconds: 30, adaptationIds: [], therapistNote: '' });
    expect(result.skippedNames).toEqual([]);
  });

  it('hängt an und überspringt Übungen, die schon im Programm sind (bestehende bleiben unverändert)', () => {
    const result = applyTemplate(template, [existingItem], 'append', '2026-11-15');

    expect(result.items.map((i) => i.exerciseId)).toEqual(['ex-b', 'ex-a']);
    expect(result.items[0]).toBe(existingItem);
    expect(result.skippedNames).toEqual(['Wandsitz']);
  });

  it('schlägt Name und Enddatum vor', () => {
    const result = applyTemplate(template, [], 'replace', '2026-11-15');

    expect(result.suggestedName).toBe('Nach VKB-Plastik – Phase 2 · Woche 3–6');
    expect(result.suggestedEndDate).toBe('2026-12-13');
  });

  it('ohne Dauer kein Enddatum, ohne Phase nur der Titel', () => {
    const result = applyTemplate({ ...template, durationDays: null, phaseLabelDe: null }, [], 'replace', '2026-11-15');

    expect(result.suggestedEndDate).toBeNull();
    expect(result.suggestedName).toBe('Nach VKB-Plastik');
    expect(templateDisplayName({ titleDe: 'A', phaseLabelDe: 'B' })).toBe('A – B');
  });
});

describe('itemsForTemplate', () => {
  it('übernimmt keine Therapeuten-Notizen und keine Anpassungen', () => {
    const [item] = itemsForTemplate([existingItem]);

    expect(item).toEqual({ exerciseId: 'ex-b', sets: 5, reps: 1, holdSeconds: 45, frequencyPerWeek: 2 });
    expect(JSON.stringify(item)).not.toContain('eigene Notiz');
  });
});
