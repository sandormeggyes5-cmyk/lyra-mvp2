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

export const AVATAR_TIMING_OVERRIDES: Record<string, AvatarTimingOverride> = {};
