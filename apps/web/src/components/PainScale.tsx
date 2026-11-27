// Schmerzampel 0–10: grün-türkis (0–3), orange (4–6), rot (7–10).
// Als Radiogruppe umgesetzt, damit sie per Tastatur und Screenreader bedienbar ist.

interface Props {
  value: number | null;
  onChange: (value: number) => void;
  id?: string;
}

export function painZone(level: number): 'leicht' | 'mittel' | 'stark' {
  if (level <= 3) return 'leicht';
  if (level <= 6) return 'mittel';
  return 'stark';
}

const ZONE_CLASSES = {
  leicht: 'bg-primary-600 text-white',
  mittel: 'bg-accent-500 text-neutral-900',
  stark: 'bg-danger text-white',
} as const;

const ZONE_TEXT = { leicht: 'leicht', mittel: 'mittel', stark: 'stark' } as const;

export function PainScale({ value, onChange, id }: Props) {
  const levels = Array.from({ length: 11 }, (_, i) => i);

  function onKeyDown(e: React.KeyboardEvent) {
    const current = value ?? -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(Math.min(10, current + 1)); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(0, current - 1)); }
  }

  return (
    <div>
      <div
        id={id}
        role="radiogroup"
        aria-label="Schmerzstärke von 0 bis 10"
        className="grid grid-cols-6 min-[360px]:grid-cols-11 gap-1.5 min-[360px]:gap-1"
        onKeyDown={onKeyDown}
      >
        {levels.map((level) => {
          const selected = value === level;
          const zone = painZone(level);
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${level} – ${ZONE_TEXT[zone]}`}
              tabIndex={selected || (value === null && level === 0) ? 0 : -1}
              onClick={() => onChange(level)}
              className={`h-11 rounded-md text-body-sm font-semibold transition-transform duration-fast ${ZONE_CLASSES[zone]} ${
                selected ? 'ring-2 ring-offset-2 ring-neutral-900 scale-105' : value === null ? '' : 'opacity-60'
              }`}
            >
              {level}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-neutral-500 mt-1.5">
        <span>Kein Schmerz</span>
        <span>Sehr stark</span>
      </div>
    </div>
  );
}
