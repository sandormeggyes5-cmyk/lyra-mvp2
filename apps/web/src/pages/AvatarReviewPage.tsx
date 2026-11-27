import { useEffect, useMemo, useRef, useState } from 'react';
import { AppLayout } from '../components/layout/AppLayout.tsx';
import { WorkoutAvatar, avatarSourceForKey } from '../components/ExerciseAvatar3D.tsx';
import { allMeasuredKeys, avatarTiming, clipTimeFor, measuredLabel, type AvatarTiming } from '../lib/avatarTiming.ts';
import { AVATAR_TIMING_OVERRIDES, type AvatarTimingOverride } from '../lib/avatarTiming.overrides.ts';

// Prüfseite für die automatische Vermessung der Avatar-Animationen.
// Pro Übung: Spielt die Wiederholungen so ab, wie der Workout-Modus sie zählt.
// Korrekturen bleiben im Browser gespeichert; „Ergebnis kopieren“ liefert sie
// zum Einfügen in src/lib/avatarTiming.overrides.ts.

const STORAGE_KEY = 'physiopilot.avatarReview';
const HOLD_DEMO_SECONDS = 2;

function loadEdits(): Record<string, AvatarTimingOverride> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function AvatarReviewPage() {
  const keys = useMemo(() => allMeasuredKeys(), []);
  const [edits, setEdits] = useState<Record<string, AvatarTimingOverride>>(() => ({ ...AVATAR_TIMING_OVERRIDES, ...loadEdits() }));
  const [selected, setSelected] = useState(keys[0]);
  const [withHold, setWithHold] = useState(false);
  const [copied, setCopied] = useState(false);
  const clipTime = useRef(0);
  const [display, setDisplay] = useState({ rep: 1, holding: false });

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(edits)); }, [edits]);

  const timing = avatarTiming(selected, edits);
  const source = avatarSourceForKey(selected);
  const edit = edits[selected] ?? {};
  const checkedCount = keys.filter((k) => edits[k]?.checked).length;

  // Spielt den Clip Wiederholung für Wiederholung ab; optional mit kurzem Halten.
  useEffect(() => {
    if (!timing) return;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    let lastUi = 0;
    const per = timing.duration / timing.reps;
    const repLength = per + (withHold ? HOLD_DEMO_SECONDS : 0);
    const loop = (now: number) => {
      t += Math.min(0.1, (now - last) / 1000);
      last = now;
      const rep = Math.floor(t / repLength) % timing.reps + 1;
      const local = t % repLength;
      let fraction = local / per;
      let holding = false;
      if (withHold) {
        const tIn = per * timing.holdStart;
        if (local < tIn) fraction = local / per;
        else if (local < tIn + HOLD_DEMO_SECONDS) { fraction = timing.holdStart; holding = true; }
        else fraction = timing.holdEnd + ((local - tIn - HOLD_DEMO_SECONDS) / (per * (1 - timing.holdStart))) * (1 - timing.holdEnd);
      }
      clipTime.current = clipTimeFor(timing, rep, fraction);
      if (now - lastUi > 100) { lastUi = now; setDisplay({ rep, holding }); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [timing?.duration, timing?.reps, timing?.holdStart, timing?.holdEnd, withHold, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  function update(patch: AvatarTimingOverride) {
    setEdits((e) => ({ ...e, [selected]: { ...e[selected], ...patch } }));
  }

  function next() {
    const i = keys.indexOf(selected);
    setSelected(keys[Math.min(keys.length - 1, i + 1)]);
  }

  async function copyResult() {
    const cleaned = Object.fromEntries(Object.entries(edits).filter(([, v]) => Object.keys(v).length > 0));
    await navigator.clipboard.writeText(JSON.stringify(cleaned, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <AppLayout>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="font-display text-headline text-neutral-900">Avatar-Prüfung</h1>
          <p className="text-body-sm text-neutral-500">
            Stimmt der Zähler mit der Bewegung überein? {checkedCount} von {keys.length} geprüft.
          </p>
        </div>
        <button onClick={() => void copyResult()} className="min-h-[40px] px-4 rounded-lg bg-primary-600 text-white text-body-sm font-semibold">
          {copied ? 'Kopiert!' : 'Ergebnis kopieren'}
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <ul className="bg-white rounded-xl shadow-sm max-h-[70vh] overflow-y-auto divide-y divide-neutral-100">
          {keys.map((k) => (
            <li key={k}>
              <button
                onClick={() => setSelected(k)}
                aria-current={k === selected}
                className={`w-full text-left px-3 py-2 text-body-sm flex items-center justify-between gap-2 ${k === selected ? 'bg-primary-50 font-semibold' : ''}`}
              >
                <span className="truncate">{measuredLabel(k)}</span>
                {edits[k]?.checked && <span aria-label="geprüft" className="text-success">✓</span>}
              </button>
            </li>
          ))}
        </ul>

        <div className="bg-white rounded-xl shadow-sm p-4 flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display font-semibold text-neutral-900">{measuredLabel(selected)}</h2>
            <code className="text-xs text-neutral-400">{selected}</code>
          </div>

          {source && timing ? (
            <div className="relative rounded-lg overflow-hidden bg-neutral-25">
              <WorkoutAvatar key={source.path} source={source} clipTimeRef={clipTime} height={380} />
              <div className="absolute left-3 bottom-3 bg-white/95 rounded-lg px-3 py-2 shadow">
                <p className="text-[11px] uppercase font-semibold text-neutral-500">Zähler</p>
                <p className="font-display font-bold text-2xl tabular-nums">{display.rep} / {timing.reps}</p>
              </div>
              {display.holding && (
                <div className="absolute right-3 bottom-3 bg-accent-500 rounded-lg px-3 py-2 font-semibold">Halten</div>
              )}
            </div>
          ) : (
            <p className="text-body-sm text-danger">Keine Messung für diese Animation.</p>
          )}

          {timing && <Fields timing={timing} edit={edit} onChange={update} />}

          <label className="flex items-center gap-2 text-body-sm">
            <input type="checkbox" checked={withHold} onChange={(e) => setWithHold(e.target.checked)} className="h-[18px] w-[18px] accent-primary-600" />
            Halten vorführen (friert 2 s an der Halteposition ein)
          </label>
          <label className="flex flex-col gap-1 text-body-sm">
            Notiz (optional)
            <input value={edit.note ?? ''} onChange={(e) => update({ note: e.target.value })} className="rounded-md border border-neutral-300 px-3 py-2" placeholder="z. B. Clip zeigt links und rechts" />
          </label>
          <div className="flex gap-2">
            <button onClick={() => { update({ checked: true }); next(); }} className="min-h-[44px] px-4 rounded-lg bg-primary-600 text-white font-semibold">
              Passt – nächste Übung
            </button>
            <button onClick={next} className="min-h-[44px] px-4 rounded-lg border border-neutral-300 font-semibold">Überspringen</button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}

function Fields({ timing, edit, onChange }: { timing: AvatarTiming; edit: AvatarTimingOverride; onChange: (p: AvatarTimingOverride) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="flex flex-col gap-1 text-body-sm">
        Wiederholungen im Clip
        <input
          type="number" min={1} max={20} value={edit.reps ?? timing.reps}
          onChange={(e) => onChange({ reps: Math.max(1, Number(e.target.value) || 1) })}
          className="rounded-md border border-neutral-300 px-3 py-2"
        />
        <span className="text-xs text-neutral-400">Länge: {timing.duration.toFixed(1)} s{timing.isStatic ? ' · statische Haltung' : ''}</span>
      </label>
      <Slider label="Halten ab" value={edit.holdStart ?? timing.holdStart} onChange={(v) => onChange({ holdStart: v, holdEnd: Math.max(v, edit.holdEnd ?? timing.holdEnd) })} />
      <Slider label="Weiter ab" value={edit.holdEnd ?? timing.holdEnd} onChange={(v) => onChange({ holdEnd: Math.max(v, edit.holdStart ?? timing.holdStart) })} />
    </div>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-body-sm">
      {label}: {Math.round(value * 100)} %
      <input type="range" min={0} max={1} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-primary-600" />
      <span className="text-xs text-neutral-400">Anteil einer Wiederholung</span>
    </label>
  );
}
