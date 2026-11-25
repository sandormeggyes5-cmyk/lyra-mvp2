import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client.ts';
import type { Exercise, ExerciseTaxonomy } from '../../types.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';

interface Props {
  // Vorbelegung, z. B. der Suchbegriff, unter dem nichts gefunden wurde.
  initialName?: string;
  // Gesetzt = bestehende eigene Übung bearbeiten (PUT statt POST).
  exercise?: Exercise;
  onClose: () => void;
  onCreated: (exercise: Exercise) => void;
}

const FIELD_CLASS =
  'w-full rounded-md border border-neutral-300 px-3 py-2 text-body text-neutral-900 bg-white placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent';

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-body-sm font-medium text-neutral-700">{label}</label>
      {children}
    </div>
  );
}

function toIntOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

// Praxiseigene Übung anlegen (TASK_VORLAGEN.md, Teil A). Die Übung ist nur in
// der eigenen Praxis sichtbar. Ohne Freigabe kann sie nicht verordnet werden;
// die Freigabe erteilt die Therapeut:in selbst mit Name und Qualifikation.
//
// Läuft per Portal außerhalb des Programm-Formulars: ein verschachteltes
// <form> ist ungültig, und Enter in einem Feld würde sonst das Programm
// speichern.
export function CustomExerciseDialog({ initialName = '', exercise: editing, onClose, onCreated }: Props) {
  const { user } = useAuth();
  const [taxonomy, setTaxonomy] = useState<ExerciseTaxonomy | null>(null);
  const [loadError, setLoadError] = useState('');

  const [nameDe, setNameDe] = useState(editing?.nameDe ?? initialName);
  const [descriptionDe, setDescriptionDe] = useState(editing?.descriptionDe ?? '');
  const [bodyRegion, setBodyRegion] = useState(editing?.bodyRegion ?? '');
  const [exerciseType, setExerciseType] = useState(editing?.exerciseType ?? '');
  const [position, setPosition] = useState(editing?.position ?? '');
  const [equipment, setEquipment] = useState<string[]>(editing?.equipment ?? []);
  const [difficulty, setDifficulty] = useState(String(editing?.difficulty ?? 1));
  const [defaultSets, setDefaultSets] = useState(String(editing?.defaultSets ?? 3));
  const [defaultReps, setDefaultReps] = useState(String(editing?.defaultReps ?? 10));
  const [defaultHoldSeconds, setDefaultHoldSeconds] = useState(editing?.defaultHoldSeconds ? String(editing.defaultHoldSeconds) : '');
  const [videoUrl, setVideoUrl] = useState(editing?.videoUrl ?? '');
  const [sourceNote, setSourceNote] = useState(editing?.sourceNote ?? '');
  const [approve, setApprove] = useState(false);
  const [validatedBy, setValidatedBy] = useState(user?.name ?? '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<ExerciseTaxonomy>('/api/v1/exercises/taxonomy')
      .then(setTaxonomy)
      .catch(() => setLoadError('Auswahlwerte konnten nicht geladen werden.'));
  }, []);

  function toggleEquipment(value: string) {
    setEquipment((prev) => (prev.includes(value) ? prev.filter((e) => e !== value) : [...prev, value]));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // React lässt Events durch Portale im Komponentenbaum weiterlaufen —
    // ohne stopPropagation würde das Programm-Formular mit absenden.
    e.stopPropagation();
    setError('');

    if (approve && !validatedBy.trim()) {
      setError('Für die Freigabe bitte Name und Qualifikation angeben.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nameDe,
        descriptionDe,
        bodyRegion,
        exerciseType,
        position,
        equipment,
        difficulty: Number(difficulty),
        defaultSets: Number(defaultSets),
        defaultReps: Number(defaultReps),
        defaultHoldSeconds: toIntOrNull(defaultHoldSeconds),
        videoUrl: videoUrl.trim() || undefined,
        sourceNote: sourceNote.trim() || undefined,
        validatedBy: approve ? validatedBy.trim() : undefined,
      };
      const { exercise } = editing
        ? await api.put<{ exercise: Exercise }>(`/api/v1/exercises/${editing.id}`, payload)
        : await api.post<{ exercise: Exercise }>('/api/v1/exercises', payload);
      onCreated(exercise);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Übung konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  }

  const difficulties = taxonomy
    ? Array.from({ length: taxonomy.difficulty.max - taxonomy.difficulty.min + 1 }, (_, i) => taxonomy.difficulty.min + i)
    : [];

  return createPortal(
    <Modal title={editing ? 'Eigene Übung bearbeiten' : 'Eigene Übung anlegen'} onClose={onClose}>
      {loadError && <p role="alert" className="text-body-sm text-danger">{loadError}</p>}
      {!taxonomy && !loadError && <p className="text-body-sm text-neutral-400">Wird geladen …</p>}
      {taxonomy && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-h-[65vh] overflow-y-auto -mx-1 px-1">
          <p className="text-xs text-neutral-500">
            Nur in deiner Praxis sichtbar. Eigene Übungen haben keinen 3D-Avatar und keine Live-Korrektur.
          </p>

          <Input id="ce-name" label="Name" value={nameDe} onChange={(e) => setNameDe(e.target.value)} maxLength={120} required autoFocus />

          <Field label="Anleitung für Patient:innen" htmlFor="ce-description">
            <textarea
              id="ce-description"
              rows={4}
              value={descriptionDe}
              onChange={(e) => setDescriptionDe(e.target.value)}
              maxLength={4000}
              required
              placeholder="Ausgangsposition, Ausführung, worauf achten"
              className={`${FIELD_CLASS} resize-y`}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Körperregion" htmlFor="ce-region">
              <select id="ce-region" value={bodyRegion} onChange={(e) => setBodyRegion(e.target.value)} required className={FIELD_CLASS}>
                <option value="">Bitte wählen</option>
                {taxonomy.bodyRegions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Art" htmlFor="ce-type">
              <select id="ce-type" value={exerciseType} onChange={(e) => setExerciseType(e.target.value)} required className={FIELD_CLASS}>
                <option value="">Bitte wählen</option>
                {taxonomy.exerciseTypes.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Position" htmlFor="ce-position">
              <select id="ce-position" value={position} onChange={(e) => setPosition(e.target.value)} required className={FIELD_CLASS}>
                <option value="">Bitte wählen</option>
                {taxonomy.positions.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="text-body-sm font-medium text-neutral-700 mb-1">Hilfsmittel</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {taxonomy.equipment.map((eq) => (
                <label key={eq} className="flex items-center gap-1.5 text-body-sm text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={equipment.includes(eq)}
                    onChange={() => toggleEquipment(eq)}
                    className="h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                  />
                  {eq}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Schwierigkeit" htmlFor="ce-difficulty">
              <select id="ce-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={FIELD_CLASS}>
                {difficulties.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Field>
            <Input id="ce-sets" label="Sätze" type="number" min={1} max={100} value={defaultSets} onChange={(e) => setDefaultSets(e.target.value)} required />
            <Input id="ce-reps" label="Wdh." type="number" min={1} max={100} value={defaultReps} onChange={(e) => setDefaultReps(e.target.value)} required />
            <Input id="ce-hold" label="Halten (s)" type="number" min={1} max={600} value={defaultHoldSeconds} onChange={(e) => setDefaultHoldSeconds(e.target.value)} placeholder="–" />
          </div>

          <Input id="ce-video" label="Video-Link (optional)" type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…" />
          <Input id="ce-source" label="Quelle (optional)" value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} maxLength={500} placeholder="z. B. Leitlinie, Fachbuch, eigene Praxis" />

          <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 flex flex-col gap-2">
            <label className="flex items-start gap-2 text-body-sm text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={approve}
                onChange={(e) => setApprove(e.target.checked)}
                className="h-4 w-4 mt-0.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
              />
              Ich habe die Übung fachlich geprüft und gebe sie für meine Praxis frei.
            </label>
            {approve ? (
              <Input
                id="ce-validated-by"
                label="Name + Qualifikation"
                value={validatedBy}
                onChange={(e) => setValidatedBy(e.target.value)}
                maxLength={200}
                placeholder="z. B. Anna Schmidt, Physiotherapeutin"
                required
              />
            ) : (
              <p className="text-xs text-neutral-500">
                {editing?.isValidated
                  ? 'Änderungen heben die bisherige Freigabe auf, wenn du sie hier nicht erneut bestätigst.'
                  : 'Ohne Freigabe kann die Übung nicht verordnet werden.'}
              </p>
            )}
          </div>

          {error && <p role="alert" aria-live="polite" className="text-body-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>Abbrechen</Button>
            <Button type="submit" loading={saving}>{editing ? 'Speichern' : 'Übung anlegen'}</Button>
          </div>
        </form>
      )}
    </Modal>,
    document.body,
  );
}
