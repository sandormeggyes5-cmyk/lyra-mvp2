// Erlaubt das Verordnen fachlich ungeprüfter Übungen/Anpassungen nur
// außerhalb von production — selbst ein versehentlich gesetztes
// ALLOW_UNVALIDATED_EXERCISES in der Produktions-.env hebelt die Regel
// dadurch nicht aus.
export function unvalidatedExercisesAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_UNVALIDATED_EXERCISES === 'true';
}

// Programmvorlagen (TASK_VORLAGEN.md, Teil B): außerhalb von production immer
// an, in production nur mit PROGRAM_TEMPLATES_ENABLED=true — bleibt aus, bis
// Regulatory/Datenschutz geklärt sind und es echte Praxen gibt.
export function programTemplatesEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.PROGRAM_TEMPLATES_ENABLED === 'true';
}
