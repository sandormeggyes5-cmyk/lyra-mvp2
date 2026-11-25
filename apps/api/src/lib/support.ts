// Hilfe & Kontakt: Prüfung und Bereinigung von Problem-Meldungen.
//
// Datenschutz: Meldungen sollen keine Patientendaten enthalten. Die
// Beschreibung kann das nicht technisch erzwingen (Hinweis im Formular),
// aber alles, was automatisch mitgeschickt wird, ist hier auf eine feste
// Liste technischer Felder beschränkt. Magic-Link-Tokens in Seitenpfaden
// werden entfernt, Query-Strings und Hashes nie übernommen.

export const SUPPORT_CATEGORIES = ['bug', 'question', 'idea'] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_AREAS = [
  'Programm-Builder',
  'Patient:innen-Liste',
  'Patient:innen-Ansicht',
  'Übungs-Bibliothek',
  'Vorlagen',
  'Patientenportal (Link)',
  'Anderes',
] as const;

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 4000;
const TECH_VALUE_MAX = 300;
const TECH_KEYS = ['page', 'userAgent', 'viewport', 'language', 'clientTime'] as const;

export type TechInfo = Partial<Record<(typeof TECH_KEYS)[number], string>>;

export type SupportInput = {
  category: SupportCategory;
  area: string | null;
  message: string;
  techInfo: TechInfo | null;
};

// Entfernt den Magic-Link-Token aus /p/<token>…, Query und Hash.
export function sanitizePagePath(raw: string): string {
  const path = raw.split(/[?#]/)[0] ?? '';
  return path.replace(/^\/p\/[^/]+/, '/p/[link]').slice(0, TECH_VALUE_MAX);
}

export function sanitizeTechInfo(raw: unknown): TechInfo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;
  const out: TechInfo = {};
  for (const key of TECH_KEYS) {
    const v = src[key];
    if (typeof v !== 'string' || !v.trim()) continue;
    out[key] = key === 'page' ? sanitizePagePath(v.trim()) : v.trim().slice(0, TECH_VALUE_MAX);
  }
  return Object.keys(out).length ? out : null;
}

export function parseSupportBody(
  body: unknown,
  opts: { allowedAreas?: readonly string[] } = {},
): { data: SupportInput } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;

  if (typeof b.category !== 'string' || !SUPPORT_CATEGORIES.includes(b.category as SupportCategory)) {
    return { error: 'Bitte wählen Sie aus, worum es geht.' };
  }

  const message = typeof b.message === 'string' ? b.message.trim() : '';
  if (message.length < MESSAGE_MIN) {
    return { error: `Bitte beschreiben Sie das Problem in mindestens ${MESSAGE_MIN} Zeichen.` };
  }
  if (message.length > MESSAGE_MAX) {
    return { error: `Die Beschreibung darf höchstens ${MESSAGE_MAX} Zeichen haben.` };
  }

  let area: string | null = null;
  if (b.area !== undefined && b.area !== null && b.area !== '') {
    const allowed = opts.allowedAreas ?? SUPPORT_AREAS;
    if (typeof b.area !== 'string' || !allowed.includes(b.area)) {
      return { error: 'Unbekannter Bereich.' };
    }
    area = b.area;
  }

  return {
    data: {
      category: b.category as SupportCategory,
      area,
      message,
      // Nur mitsenden, wenn ausdrücklich angehakt.
      techInfo: b.includeTechInfo === true ? sanitizeTechInfo(b.techInfo) : null,
    },
  };
}
