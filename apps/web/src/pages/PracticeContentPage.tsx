import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client.ts';
import type { Exercise, ProgramTemplate } from '../types.ts';
import { AppLayout } from '../components/layout/AppLayout.tsx';
import { Button } from '../components/ui/Button.tsx';
import { Input } from '../components/ui/Input.tsx';
import { Spinner } from '../components/ui/Spinner.tsx';
import { CustomExerciseDialog } from '../components/program-builder/CustomExerciseDialog.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { PracticeInsightsSection } from '../components/insights/PracticeInsightsSection.tsx';

// Praxiseigene Inhalte (TASK_VORLAGEN.md, Teil A + B): eigene Vorlagen und
// eigene Übungen ansehen, freigeben, bearbeiten und löschen. Für alle
// Therapeut:innen der Praxis — die Freigabe eigener Inhalte liegt bei der
// Praxis selbst. System-Inhalte werden hier nicht verwaltet.

function Badge({ tone, children }: { tone: 'success' | 'warning' | 'neutral'; children: string }) {
  const cls = {
    success: 'bg-success-tint text-success',
    warning: 'bg-warning-tint text-warning',
    neutral: 'bg-neutral-100 text-neutral-600',
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full text-[10px] font-semibold px-1.5 py-0.5 uppercase tracking-wide ${cls}`}>
      {children}
    </span>
  );
}

function ValidationState({ isValidated, validatedBy }: { isValidated: boolean; validatedBy: string | null | undefined }) {
  return isValidated ? (
    <span className="flex items-center gap-1.5">
      <Badge tone="success">Freigegeben</Badge>
      {validatedBy && <span className="text-xs text-neutral-400">von {validatedBy}</span>}
    </span>
  ) : (
    <Badge tone="warning">Ungeprüft</Badge>
  );
}

// Freigeben mit Name + Qualifikation bzw. Freigabe zurückziehen.
function ValidationControl({
  isValidated,
  onSubmit,
}: {
  isValidated: boolean;
  onSubmit: (isValidated: boolean, validatedBy?: string) => Promise<void>;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [validatedBy, setValidatedBy] = useState(user?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(next: boolean, by?: string) {
    setBusy(true);
    setError('');
    try {
      await onSubmit(next, by);
      setOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }

  if (isValidated) {
    return (
      <Button variant="secondary" className="text-xs self-start" loading={busy} onClick={() => run(false)}>
        Freigabe zurückziehen
      </Button>
    );
  }
  if (!open) {
    return <Button className="text-xs self-start" onClick={() => setOpen(true)}>Freigeben</Button>;
  }
  return (
    <form
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (validatedBy.trim()) run(true, validatedBy.trim()); }}
      className="flex flex-col gap-2 bg-neutral-50 rounded-md border border-neutral-200 p-3 w-full"
    >
      <Input label="Name + Qualifikation der prüfenden Person" value={validatedBy}
        onChange={(e) => setValidatedBy(e.target.value)} required autoFocus maxLength={200} />
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2 justify-end">
        <Button type="button" variant="secondary" className="text-xs" onClick={() => setOpen(false)}>Abbrechen</Button>
        <Button type="submit" className="text-xs" loading={busy}>Freigeben</Button>
      </div>
    </form>
  );
}

export function PracticeContentPage() {
  const [templates, setTemplates] = useState<ProgramTemplate[] | null>(null);
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<Exercise | 'new' | null>(null);

  function load() {
    setError('');
    Promise.all([
      api.get<{ templates: ProgramTemplate[] }>('/api/v1/templates?includeUnvalidated=true'),
      api.get<{ exercises: Exercise[] }>('/api/v1/exercises?includeUnvalidated=true'),
    ])
      .then(([t, e]) => {
        setTemplates(t.templates.filter((x) => !x.isSystem));
        setExercises(e.exercises.filter((x) => !x.isSystem));
      })
      .catch(() => setError('Inhalte konnten nicht geladen werden.'));
  }

  useEffect(load, []);

  const groups = useMemo(() => {
    const map = new Map<string, ProgramTemplate[]>();
    for (const t of templates ?? []) map.set(t.groupKey, [...(map.get(t.groupKey) ?? []), t]);
    return [...map.values()].map((phases) => phases.sort((a, b) => a.phaseOrder - b.phaseOrder));
  }, [templates]);

  async function setTemplateValidation(id: string, isValidated: boolean, validatedBy?: string) {
    const { template } = await api.put<{ template: ProgramTemplate }>(`/api/v1/templates/${id}/validation`, { isValidated, validatedBy });
    setTemplates((prev) => (prev ?? []).map((t) => (t.id === id ? template : t)));
  }

  async function deleteTemplate(template: ProgramTemplate) {
    if (!window.confirm(`Vorlage „${template.titleDe}${template.phaseLabelDe ? ` – ${template.phaseLabelDe}` : ''}“ entfernen?`)) return;
    try {
      const { archived } = await api.delete<{ archived: boolean }>(`/api/v1/templates/${template.id}`);
      setTemplates((prev) => (prev ?? []).filter((t) => t.id !== template.id));
      setMessage(archived
        ? 'Vorlage archiviert. Sie wurde schon für Programme verwendet und bleibt für deren Herkunft gespeichert.'
        : 'Vorlage gelöscht.');
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Löschen fehlgeschlagen.');
    }
  }

  async function setExerciseValidation(id: string, isValidated: boolean, validatedBy?: string) {
    const { exercise } = await api.put<{ exercise: Exercise }>(`/api/v1/exercises/${id}/validation`, { isValidated, validatedBy });
    setExercises((prev) => (prev ?? []).map((e) => (e.id === id ? exercise : e)));
  }

  async function deleteExercise(exercise: Exercise) {
    if (!window.confirm(`Übung „${exercise.nameDe}“ löschen?`)) return;
    try {
      await api.delete(`/api/v1/exercises/${exercise.id}`);
      setExercises((prev) => (prev ?? []).filter((e) => e.id !== exercise.id));
      setMessage('Übung gelöscht.');
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Löschen fehlgeschlagen.');
    }
  }

  return (
    <AppLayout>
      <h1 className="font-display text-display-md text-neutral-900 mb-2">Vorlagen & eigene Übungen</h1>
      <p className="text-body-sm text-neutral-500 mb-6 max-w-2xl">
        Inhalte deiner Praxis. Nur hier sichtbar, nicht in anderen Praxen. Neue Vorlagen legst du im Programm-Builder
        über „Als Vorlage speichern“ an.
      </p>

      {error && <p role="alert" className="text-body-sm text-danger mb-4">{error}</p>}
      {message && <p role="status" className="text-body-sm text-neutral-600 mb-4">{message}</p>}

      <PracticeInsightsSection onTemplateSaved={load} />

      <section className="mb-10" aria-labelledby="sec-templates">
        <h2 id="sec-templates" className="text-headline font-display text-neutral-900 mb-3">Vorlagen</h2>
        {templates === null && !error && <Spinner />}
        {templates?.length === 0 && (
          <div className="text-body-sm text-neutral-400 bg-white rounded-xl shadow-sm px-5 py-8 text-center">
            Noch keine eigenen Vorlagen.
          </div>
        )}
        <div className="flex flex-col gap-3">
          {groups.map((phases) => (
            <div key={phases[0].groupKey} className="bg-white rounded-xl shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-neutral-100 flex items-center gap-2">
                <span className="font-medium text-neutral-900">{phases[0].titleDe}</span>
                <Badge tone="neutral">{phases[0].bodyRegion}</Badge>
              </div>
              <ul className="divide-y divide-neutral-100">
                {phases.map((t) => (
                  <li key={t.id} className="px-5 py-3 flex flex-col gap-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-body-sm font-medium text-neutral-800">{t.phaseLabelDe ?? 'Gesamtes Programm'}</span>
                        <span className="text-xs text-neutral-500">
                          {t.items.map((i) => i.exercise.nameDe).join(' · ')}
                        </span>
                        <ValidationState isValidated={t.isValidated} validatedBy={t.validatedBy} />
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <Button variant="ghost" className="text-xs" onClick={() => deleteTemplate(t)}>Entfernen</Button>
                      </div>
                    </div>
                    <ValidationControl isValidated={t.isValidated} onSubmit={(v, by) => setTemplateValidation(t.id, v, by)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="sec-exercises">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 id="sec-exercises" className="text-headline font-display text-neutral-900">Eigene Übungen</h2>
          <Button variant="secondary" className="text-xs" onClick={() => setEditing('new')}>Eigene Übung anlegen</Button>
        </div>
        {exercises === null && !error && <Spinner />}
        {exercises?.length === 0 && (
          <div className="text-body-sm text-neutral-400 bg-white rounded-xl shadow-sm px-5 py-8 text-center">
            Noch keine eigenen Übungen.
          </div>
        )}
        {exercises && exercises.length > 0 && (
          <ul className="bg-white rounded-xl shadow-sm divide-y divide-neutral-100">
            {exercises.map((ex) => (
              <li key={ex.id} className="px-5 py-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-body-sm font-medium text-neutral-800">{ex.nameDe}</span>
                    <span className="text-xs text-neutral-500">{ex.bodyRegion} · {ex.exerciseType} · {ex.position}</span>
                    <ValidationState isValidated={ex.isValidated} validatedBy={ex.validatedBy} />
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <Button variant="ghost" className="text-xs" onClick={() => setEditing(ex)}>Bearbeiten</Button>
                    <Button variant="ghost" className="text-xs" onClick={() => deleteExercise(ex)}>Löschen</Button>
                  </div>
                </div>
                <ValidationControl isValidated={ex.isValidated} onSubmit={(v, by) => setExerciseValidation(ex.id, v, by)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing && (
        <CustomExerciseDialog
          exercise={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={(saved) => {
            setEditing(null);
            setExercises((prev) => {
              const list = prev ?? [];
              return list.some((e) => e.id === saved.id) ? list.map((e) => (e.id === saved.id ? saved : e)) : [...list, saved];
            });
          }}
        />
      )}
    </AppLayout>
  );
}
