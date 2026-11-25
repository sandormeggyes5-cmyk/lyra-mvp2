import nodemailer, { type Transporter } from 'nodemailer';

// E-Mail-Benachrichtigung bei neuen Problem-Meldungen (Hilfe & Kontakt).
//
// Konfiguration über .env (siehe .env.example). Fehlt SMTP_HOST oder
// SUPPORT_NOTIFY_EMAIL, wird nichts verschickt — die Meldung ist trotzdem in
// der Datenbank und in der Support-Übersicht sichtbar. Versandfehler werden
// geloggt, brechen die Meldung aber nie ab.

export type NotifyReport = {
  id: string;
  source: 'therapist' | 'patient';
  category: string;
  area: string | null;
  message: string;
  replyEmail: string | null;
  practiceName: string | null;
  techInfo: Record<string, string> | null;
};

const CATEGORY_LABEL: Record<string, string> = {
  bug: 'Etwas funktioniert nicht',
  question: 'Frage',
  idea: 'Idee / Wunsch',
};

let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST;
  if (!host || !process.env.SUPPORT_NOTIFY_EMAIL) {
    transporter = null;
    return null;
  }
  const port = Number(process.env.SMTP_PORT ?? 587);
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
  });
  return transporter;
}

// Nur für Tests.
export function resetTransporterForTests() {
  transporter = undefined;
}

export function buildNotifyMail(r: NotifyReport) {
  const herkunft = r.source === 'patient' ? 'Patientenportal' : 'Therapeut:in';
  const kategorie = CATEGORY_LABEL[r.category] ?? r.category;
  const subject = `[PhysioPilot-Support] ${kategorie}${r.area ? ` · ${r.area}` : ''}`;
  const appUrl = (process.env.APP_URL ?? '').replace(/\/$/, '');

  const lines = [
    `Neue Meldung (${herkunft})`,
    '',
    `Art:     ${kategorie}`,
    `Bereich: ${r.area ?? '–'}`,
    `Praxis:  ${r.practiceName ?? '–'}`,
    `Antwort: ${r.replyEmail ?? 'keine E-Mail angegeben'}`,
    '',
    'Beschreibung:',
    r.message,
  ];
  if (r.techInfo) {
    lines.push('', 'Technische Infos:', ...Object.entries(r.techInfo).map(([k, v]) => `  ${k}: ${v}`));
  }
  if (appUrl) lines.push('', `In der Übersicht ansehen: ${appUrl}/support`);
  lines.push('', `Meldungs-ID: ${r.id}`);

  return {
    subject,
    text: lines.join('\n'),
    // Direkt aus dem Postfach antworten können — nur bei Therapeut:innen,
    // deren Adresse aus dem Konto stammt.
    replyTo: r.replyEmail ?? undefined,
  };
}

export async function notifySupport(r: NotifyReport): Promise<void> {
  const t = getTransporter();
  if (!t) return;
  const mail = buildNotifyMail(r);
  try {
    await t.sendMail({
      from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? process.env.SUPPORT_NOTIFY_EMAIL,
      to: process.env.SUPPORT_NOTIFY_EMAIL,
      ...mail,
    });
  } catch (err) {
    console.error('Support-Benachrichtigung fehlgeschlagen:', (err as Error).message);
  }
}
