// Von Hand geprüfte Korrekturen der automatischen Vermessung
// (scripts/measure-avatars.cjs → avatarTiming.generated.json).
// Werte kommen von der Prüfseite /avatar-pruefung („Ergebnis kopieren“).
//   reps      – wie viele Wiederholungen der Clip enthält
//   holdStart – Stelle (0–1) einer Wiederholung, an der gehalten wird
//   holdEnd   – Stelle, an der es nach dem Halten weitergeht
//   checked   – von einem Menschen geprüft
export interface AvatarTimingOverride {
  reps?: number;
  holdStart?: number;
  holdEnd?: number;
  checked?: boolean;
  note?: string;
}

export const AVATAR_TIMING_OVERRIDES: Record<string, AvatarTimingOverride> = {
  // Clip zeigt einen abwechselnden Curl (rechts, dann links) – eine Wiederholung pro Arm.
  // Automatische Messung fand nur 1 Periode (confidence 0); Spitze bei ~0,44 jeder Hälfte.
  'bicep-curl': { reps: 2, holdStart: 0.4, holdEnd: 0.48, note: 'abwechselnd rechts/links, aus Bildfolge abgelesen' },
};
