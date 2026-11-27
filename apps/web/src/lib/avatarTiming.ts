import generated from './avatarTiming.generated.json';
import { AVATAR_TIMING_OVERRIDES, type AvatarTimingOverride } from './avatarTiming.overrides.ts';

// Zeitangaben pro Übungs-Animation für den Workout-Modus: automatische
// Vermessung, überschrieben von geprüften Korrekturen.

export interface AvatarTiming {
  /** Clip-Länge in Sekunden */
  duration: number;
  /** Wiederholungen im Clip */
  reps: number;
  holdStart: number;
  holdEnd: number;
  /** Clip zeigt kaum Bewegung (z. B. Wandsitz, Planke): direkt halten */
  isStatic: boolean;
  checked: boolean;
}

interface Measured {
  duration?: number;
  reps?: number;
  holdAt?: number;
  holdStart?: number;
  holdEnd?: number;
  motion?: number;
  error?: string;
}

/** Unterhalb dieser Bewegung (relativ zur Körpergröße) gilt ein Clip als statische Haltung */
const STATIC_MOTION = 0.01;
/** Dauer einer „Wiederholung“ bei statischen Haltungen: kurzes Ein- und Ausnehmen */
const STATIC_REP_SECONDS = 1.5;

const MEASURED = generated as Record<string, Measured>;

/** Ersatzwert ohne Avatar bzw. ohne Messung: eine Wiederholung dauert 3 s */
export const FALLBACK_REP_SECONDS = 3;

export function avatarTiming(key: string, overrides: Record<string, AvatarTimingOverride> = AVATAR_TIMING_OVERRIDES): AvatarTiming | null {
  const m = MEASURED[key];
  if (!m || m.error || !m.duration) return null;
  const o = overrides[key] ?? {};
  const isStatic = (m.motion ?? 1) < STATIC_MOTION && o.holdStart == null;
  const reps = Math.max(1, Math.round(o.reps ?? m.reps ?? 1));
  const holdStart = isStatic ? 0 : clamp01(o.holdStart ?? m.holdStart ?? m.holdAt ?? 0.5);
  const holdEnd = isStatic ? 1 : Math.max(holdStart, clamp01(o.holdEnd ?? m.holdEnd ?? holdStart));
  return { duration: m.duration, reps, holdStart, holdEnd, isStatic, checked: o.checked ?? false };
}

export function repSeconds(t: AvatarTiming | null): number {
  if (!t) return FALLBACK_REP_SECONDS;
  return t.isStatic ? STATIC_REP_SECONDS : t.duration / t.reps;
}

/** Stelle im Clip (Sekunden) für Wiederholung `rep` (1-basiert) bei Fortschritt `fraction` */
export function clipTimeFor(t: AvatarTiming, rep: number, fraction: number): number {
  const per = t.duration / t.reps;
  const slot = (rep - 1) % t.reps;
  return Math.min(t.duration - 0.001, (slot + Math.min(1, Math.max(0, fraction))) * per);
}

export function allMeasuredKeys(): string[] {
  return Object.keys(MEASURED);
}

export function measuredLabel(key: string): string {
  return (MEASURED[key] as Measured & { label?: string }).label ?? key;
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}
