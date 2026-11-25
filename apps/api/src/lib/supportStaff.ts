// Wer die Support-Übersicht (alle Meldungen aller Praxen) sehen darf.
//
// Bewusst NICHT die Rolle „admin“: die ist praxisbezogen (wer eine Praxis
// registriert, wird deren Admin). Die Übersicht ist praxisübergreifend und
// gehört nur dem PhysioPilot-Team — daher eine feste Liste in der .env.

export function supportStaffEmails(): string[] {
  return (process.env.SUPPORT_STAFF_EMAILS ?? '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSupportStaff(email: string | null | undefined): boolean {
  if (!email) return false;
  return supportStaffEmails().includes(email.trim().toLowerCase());
}
