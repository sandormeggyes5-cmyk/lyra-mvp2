import { REST_SECONDS_DEFAULT, defaultPerSide } from '../../lib/workoutDefaults.ts';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.ts';
import type { Exercise, PracticeInsights } from '../../types.ts';
import { Button } from '../ui/Button.tsx';
import { Spinner } from '../ui/Spinner.tsx';
import { SaveTemplateDialog } from '../program-builder/SaveTemplateDialog.tsx';
import type { BuilderItem } from '../program-builder/ProgramItemEditor.tsx';

// "Aus deinen Programmen" (TASK_VORLAGEN.md, Teil C1): Was die eigene Praxis
// häufig verordnet und wie Vorlagen bei der Übernahme angepasst werden.
// Aus häufigen Kombinationen lässt sich mit einem Klick eine Vorlage machen.
// Leitplanke: reine Zählungen über Programme der eigenen Praxis — keine
// Patientenbezüge, keine Empfehlung für eine bestimmte Person.

interface Props {
  onTemplateSaved: () => void;
}

function formatDose(d: { sets: number; reps: number; holdSeconds: number | null; frequencyPerWeek: number }): string {
  const dose = d.holdSeconds ? `${d.sets} × ${d.holdSeconds} s` : `${d.sets} × ${d.reps}`;
  return `${dose} · ${d.frequencyPerWeek}×/Woche`;
}

function times(n: number): string {
  return n === 1 ? '1 Programm' : `${n} Programmen`;
}

export function PracticeInsightsSection({ onTemplateSaved }: Props) {
  const [data, setData] = useState<PracticeInsights | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<BuilderItem[] | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api
      .get<PracticeInsights>('/api/v1/insights/practice')
      .then(setData)
      .catch(() => setError('Auswertung konnte nicht geladen werden.'));
  }, []);

  const byId = useMemo(() => new Map((data?.exercises ?? []).map((e) => [e.id, e])), [data]);
  const name = (id: string) => byId.get(id)?.nameDe ?? 'Unbekannte Übung';

  function bundleItems(bundle: PracticeInsights['bundles'][number]): BuilderItem[] {
    return bundle.exerciseIds
      .map((id) => byId.get(id))
      .filter((e): e is Exercise => e != null)
      .map((exercise) => ({
        exerciseId: exercise.id,
        exercise,
        ...bundle.doses[exercise.id],
        restSeconds: REST_SECONDS_DEFAULT,
        perSide: defaultPerSide(exercise.nameDe),
        adaptationIds: [],
        therapistNote: '',
      }));
  }

  return (
    <section className="mb-10" aria-labelledby="sec-insights">
      <h2 id="sec-insights" className="text-headline font-display text-neutral-900 mb-1">Aus deinen Programmen</h2>
      <p className="text-body-sm text-neutral-500 mb-4 max-w-2xl">
        Was in deiner Praxis häufig verordnet wird. Gezählt werden Programme, keine Personen.
        {data ? ` Grundlage: ${times(data.programCount).replace('Programmen', 'Programme')}.` : ''}
      </p>

      {!data && !error && <Spinner />}
      {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
      {message && <p role="status" className="text-body-sm text-neutral-600 mb-3">{message}</p>}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-4 items-start">
          {/* Häufig zusammen verordnet */}
          <div className="bg-white rounded-xl shadow-sm p-5 flex flex-col gap-3">
            <h3 className="text-body font-semibold text-neutral-800">Häufig zusammen verordnet</h3>
            {data.bundles.length === 0 && (
              <p className="text-body-sm text-neutral-400">
                Noch keine Kombination, die in mindestens {data.minProgramsForBundle} Programmen vorkommt.
              </p>
            )}
            {data.bundles.map((bundle) => (
              <div key={bundle.exerciseIds.join('|')} className="rounded-lg border border-neutral-200 p-3 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-xs text-neutral-500">
                    {bundle.exerciseIds.length} Übungen · in {times(bundle.programCount)}
                  </span>
                  <Button variant="secondary" className="text-xs flex-shrink-0" onClick={() => setSaving(bundleItems(bundle))}>
                    Als Vorlage speichern
                  </Button>
                </div>
                <ul className="flex flex-col gap-1">
                  {bundle.exerciseIds.map((id) => (
                    <li key={id} className="flex items-center justify-between gap-3 text-body-sm">
                      <span className="text-neutral-800">{name(id)}</span>
                      <span className="text-xs text-neutral-500 flex-shrink-0">typisch {formatDose(bundle.doses[id])}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-4">
            {/* Meistverordnete Übungen */}
            <div className="bg-white rounded-xl shadow-sm p-5">
              <h3 className="text-body font-semibold text-neutral-800 mb-2">Meistverordnete Übungen</h3>
              {data.topExercises.length === 0 && <p className="text-body-sm text-neutral-400">Noch keine Programme.</p>}
              <ol className="flex flex-col gap-1">
                {data.topExercises.map((e) => (
                  <li key={e.exerciseId} className="flex items-center justify-between gap-3 text-body-sm">
                    <span className="text-neutral-800 flex items-center gap-1.5">
                      {name(e.exerciseId)}
                      {byId.get(e.exerciseId)?.isSystem === false && (
                        <span className="inline-flex items-center rounded-full bg-primary-50 text-primary-700 text-[10px] font-semibold px-1.5 py-0.5 uppercase tracking-wide">
                          Praxis
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-neutral-500 tabular-nums">{e.programCount}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Vorlagen-Nutzung */}
            <div className="bg-white rounded-xl shadow-sm p-5">
              <h3 className="text-body font-semibold text-neutral-800 mb-2">So werden Vorlagen angepasst</h3>
              {data.templateUsage.length === 0 && (
                <p className="text-body-sm text-neutral-400">Noch kein Programm aus einer Vorlage angelegt.</p>
              )}
              <ul className="flex flex-col gap-3">
                {data.templateUsage.map((u) => (
                  <li key={u.template.id} className="text-body-sm">
                    <p className="font-medium text-neutral-800">
                      {u.template.titleDe}{u.template.phaseLabelDe ? ` – ${u.template.phaseLabelDe}` : ''}
                      {u.template.archived && <span className="text-xs text-neutral-400 font-normal"> (archiviert)</span>}
                    </p>
                    <p className="text-xs text-neutral-500">{u.uses}× übernommen</p>
                    {[
                      ['Entfernt', u.removed],
                      ['Ergänzt', u.added],
                      ['Dosierung geändert', u.doseChanged],
                    ].map(([label, list]) =>
                      (list as typeof u.removed).length > 0 ? (
                        <p key={label as string} className="text-xs text-neutral-600 mt-0.5">
                          <span className="text-neutral-500">{label as string}:</span>{' '}
                          {(list as typeof u.removed).map((e) => `${name(e.exerciseId)} (${e.programCount}×)`).join(', ')}
                        </p>
                      ) : null,
                    )}
                    {u.removed.length + u.added.length + u.doseChanged.length === 0 && (
                      <p className="text-xs text-neutral-500 mt-0.5">Bisher unverändert übernommen.</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {saving && (
        <SaveTemplateDialog
          items={saving}
          initialTitle=""
          initialDurationDays={null}
          source="insights"
          onClose={() => setSaving(null)}
          onSaved={(template) => {
            setSaving(null);
            setMessage(`Vorlage „${template.titleDe}${template.phaseLabelDe ? ` – ${template.phaseLabelDe}` : ''}“ gespeichert.`);
            onTemplateSaved();
          }}
        />
      )}
    </section>
  );
}
