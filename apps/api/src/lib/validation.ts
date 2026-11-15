// Fachliche Freigabe (isValidated/validatedBy/validatedAt) — gemeinsam für
// Übungen, Anpassungen und Programmvorlagen.

export type ValidationFields = {
  isValidated: boolean;
  validatedBy: string | null;
  validatedAt: Date | null;
};

export type ValidationBody = { isValidated?: boolean; validatedBy?: string };

export const VALIDATED_BY_MAX = 200;

// Für die Freigabe-Routen (PUT .../validation): liefert die Update-Daten oder
// eine Fehlermeldung für den Client.
export function parseValidationBody(body: ValidationBody): { data: ValidationFields } | { error: string } {
  if (typeof body.isValidated !== 'boolean') {
    return { error: 'isValidated (boolean) ist erforderlich' };
  }
  if (body.isValidated) {
    if (!body.validatedBy?.trim()) {
      return { error: 'validatedBy ist beim Freigeben erforderlich (Name + Qualifikation der prüfenden Person)' };
    }
    return { data: { isValidated: true, validatedBy: body.validatedBy.trim(), validatedAt: new Date() } };
  }
  return { data: { isValidated: false, validatedBy: null, validatedAt: null } };
}

// Freigabe beim Anlegen/Bearbeiten praxiseigener Inhalte: Therapeut:innen
// geben sie selbst frei (TASK_VORLAGEN.md, Entscheidung 1) — mit Name und
// Qualifikation. Ohne validatedBy bleibt (bzw. wird) der Inhalt ungeprüft.
export function validationFromBody(validatedBy: unknown): { data: ValidationFields } | { error: string } {
  const by = typeof validatedBy === 'string' ? validatedBy.trim() : '';
  if (by.length > VALIDATED_BY_MAX) {
    return { error: `validatedBy darf höchstens ${VALIDATED_BY_MAX} Zeichen haben` };
  }
  return by
    ? { data: { isValidated: true, validatedBy: by, validatedAt: new Date() } }
    : { data: { isValidated: false, validatedBy: null, validatedAt: null } };
}
