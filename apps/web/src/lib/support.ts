// Hilfe & Kontakt — gemeinsam für Therapeuten-Oberfläche und Patientenportal.

export const SUPPORT_EMAIL: string | null = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || null;

export const SUPPORT_AREAS = [
  'Programm-Builder',
  'Patient:innen-Liste',
  'Patient:innen-Ansicht',
  'Übungs-Bibliothek',
  'Vorlagen',
  'Patientenportal (Link)',
  'Anderes',
] as const;

// Ordnet die Seite, von der aus „Problem melden“ geöffnet wurde, einem
// Bereich zu — damit das Formular schon passend vorausgewählt ist.
export function areaForPath(path: string): (typeof SUPPORT_AREAS)[number] {
  if (/^\/(patients\/[^/]+\/programs\/new|programs\/[^/]+\/edit)/.test(path)) return 'Programm-Builder';
  if (path.startsWith('/patients/')) return 'Patient:innen-Ansicht';
  if (path === '/') return 'Patient:innen-Liste';
  if (path.startsWith('/exercises')) return 'Übungs-Bibliothek';
  if (path.startsWith('/vorlagen')) return 'Vorlagen';
  if (path.startsWith('/p/')) return 'Patientenportal (Link)';
  return 'Anderes';
}

// Nur technische Angaben, keine Inhalte der Seite. Der Server entfernt
// zusätzlich Magic-Link-Tokens aus dem Pfad.
export function collectTechInfo(page: string) {
  return {
    page,
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}×${window.innerHeight}`,
    language: navigator.language,
    clientTime: new Date().toISOString(),
  };
}
