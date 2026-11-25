import { describe, it, expect } from 'vitest';
import { areaForPath } from '../support.ts';

describe('areaForPath', () => {
  it.each([
    ['/', 'Patient:innen-Liste'],
    ['/patients/abc', 'Patient:innen-Ansicht'],
    ['/patients/abc/programs/new', 'Programm-Builder'],
    ['/programs/xyz/edit', 'Programm-Builder'],
    ['/exercises', 'Übungs-Bibliothek'],
    ['/vorlagen', 'Vorlagen'],
    ['/hilfe', 'Anderes'],
  ])('%s → %s', (path, area) => {
    expect(areaForPath(path)).toBe(area);
  });
});
