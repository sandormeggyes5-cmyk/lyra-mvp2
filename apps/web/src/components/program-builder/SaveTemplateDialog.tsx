import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '../../api/client.ts';
import type { ExerciseTaxonomy, ProgramTemplate } from '../../types.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Input } from '../ui/Input.tsx';
import type { BuilderItem } from './ProgramItemEditor.tsx';
import { itemsForTemplate } from '../../lib/applyTemplate.ts';

interface Props {
  items: BuilderItem[];
  initialTitle: string;
  // Vorschlag für die Dauer aus Start-/Enddatum des Programms.
  initialDurationDays: number | null;
  onClose: () => void;
  onSaved: (template: ProgramTemplate) => void;
  // 'insights' = aus einer Auswertung (keine Patientennotizen im Spiel).
  source?: 'program' | 'insights';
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

const NEW_GROUP = '';

// "Als Vorlage speichern" (TASK_VORLAGEN.md, Teil B3): legt aus der aktuellen
// Übungsliste eine praxiseigene Vorlage an. Übernommen werden nur Übungen und
// Mengen — Notizen und Anpassungen sind patientenbezogen und bleiben draußen.
// Per Portal außerhalb des Programm-Formulars (siehe CustomExerciseDialog).
export function SaveTemplateDialog({ items, initialTitle, initialDurationDays, onClose, onSaved, source = 'program' }: Props) {
  const { user } = useAuth();
  const [regions, setRegions] = useState<string[]>([]);
  const [ownTemplates, setOwnTemplates] = useState<ProgramTemplate[]>([]);
  const [loadError, setLoadError] = useState('');

  const [groupKey, setGroupKey] = useState(NEW_GROUP);
  const [titleDe, setTitleDe] = useState(initialTitle);
  const [phaseLabelDe, setPhaseLabelDe] = useState('');
  const [bodyRegion, setBodyRegion] = useState(items[0]?.exercise.bodyRegion ?? '');
  const [descriptionDe, setDescriptionDe] = useState('');
  const [progressionNoteDe, setProgressionNoteDe] = useState('');
  const [durationDays, setDurationDays] = useState(initialDurationDays ? String(initialDurationDays) : '');
  const [approve, setApprove] = useState(false);
  const [validatedBy, setValidatedBy] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get<ExerciseTaxonomy>('/api/v1/exercises/taxonomy'),
      api.get<{ templates: ProgramTemplate[] }>('/api/v1/templates?includeUnvalidated=true'),
    ])
      .then(([taxonomy, data]) => {
        setRegions(taxonomy.bodyRegions);
        setOwnTemplates(data.templates.filter((t) => !t.isSystem));
      })
      .catch(() => setLoadError('Daten konnten nicht geladen werden.'));
  }, []);

  // Eigene Gruppen, an die sich eine weitere Phase anhängen lässt.
  const ownGroups = useMemo(() => {
    const map = new Map<string, { titleDe: string; bodyRegion: string; maxPhase: number }>();
    for (const t of ownTemplates) {
      const g = map.get(t.groupKey);
      map.set(t.groupKey, {
        titleDe: t.titleDe,
        bodyRegion: t.bodyRegion,
        maxPhase: Math.max(g?.maxPhase ?? 0, t.phaseOrder),
      });
    }
    return [...map.entries()].map(([key, g]) => ({ key, ...g }));
  }, [ownTemplates]);

  function handleGroupChange(key: string) {
    setGroupKey(key);
    const group = ownGroups.find((g) => g.key === key);
    if (group) {
      setTitleDe(group.titleDe);
      setBodyRegion(group.bodyRegion);
      setPhaseLabelDe(`Phase ${group.maxPhase + 1}`);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setError('');
    if (approve && !validatedBy.trim()) {
      setError('Für die Freigabe bitte Name und Qualifikation angeben.');
      return;
    }
    const group = ownGroups.find((g) => g.key === groupKey);
    setSaving(true);
    try {
      const { template } = await api.post<{ template: ProgramTemplate }>('/api/v1/templates', {
        titleDe,
        phaseLabelDe: phaseLabelDe.trim() || undefined,
        groupKey: group ? group.key : undefined,
        phaseOrder: group ? group.maxPhase + 1 : 0,
        bodyRegion,
        descriptionDe,
        progressionNoteDe: progressionNoteDe.trim() || undefined,
        durationDays: durationDays.trim() ? Number(durationDays) : null,
        validatedBy: approve ? validatedBy.trim() : undefined,
        items: itemsForTemplate(items),
      });
      onSaved(template);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Vorlage konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <Modal title="Als Vorlage speichern" onClose={onClose}>
      {loadError && <p role="alert" className="text-body-sm text-danger">{loadError}</p>}
      {!loadError && regions.length === 0 && <p className="text-body-sm text-neutral-400">Wird geladen …</p>}
      {regions.length > 0 && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-h-[65vh] overflow-y-auto -mx-1 px-1">
          <p className="text-xs text-neutral-500">
            Übernimmt {items.length} Übung{items.length !== 1 ? 'en' : ''} mit Sätzen, Wiederholungen, Haltezeit und
            Häufigkeit{source === 'insights' ? ' (typische Werte aus deinen Programmen)' : ''}.
            {source === 'program' && <> Notizen und Anpassungen für diese Patientin/diesen Patienten werden <strong>nicht</strong> übernommen.</>}
            {' '}Die Vorlage ist nur in deiner Praxis sichtbar.
          </p>

          {ownGroups.length > 0 && (
            <Field label="Speichern als" htmlFor="st-group">
              <select id="st-group" value={groupKey} onChange={(e) => handleGroupChange(e.target.value)} className={FIELD_CLASS}>
                <option value={NEW_GROUP}>Neue Vorlage</option>
                {ownGroups.map((g) => (
                  <option key={g.key} value={g.key}>Weitere Phase zu „{g.titleDe}“</option>
                ))}
              </select>
            </Field>
          )}

          <Input id="st-title" label="Titel" value={titleDe} onChange={(e) => setTitleDe(e.target.value)}
            maxLength={120} required disabled={groupKey !== NEW_GROUP} placeholder="z. B. Schulter nach Impingement" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input id="st-phase" label="Phase (optional)" value={phaseLabelDe} onChange={(e) => setPhaseLabelDe(e.target.value)}
              maxLength={80} placeholder="z. B. Phase 1 · Woche 0–2" />
            <Field label="Körperregion" htmlFor="st-region">
              <select id="st-region" value={bodyRegion} onChange={(e) => setBodyRegion(e.target.value)} required
                disabled={groupKey !== NEW_GROUP} className={FIELD_CLASS}>
                <option value="">Bitte wählen</option>
                {regions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Ziel der Vorlage" htmlFor="st-description">
            <textarea id="st-description" rows={3} value={descriptionDe} onChange={(e) => setDescriptionDe(e.target.value)}
              maxLength={2000} required placeholder="Wofür ist diese Zusammenstellung gedacht?" className={`${FIELD_CLASS} resize-y`} />
          </Field>

          <Field label="Hinweis zum Phasenwechsel (optional)" htmlFor="st-progression">
            <textarea id="st-progression" rows={2} value={progressionNoteDe} onChange={(e) => setProgressionNoteDe(e.target.value)}
              maxLength={2000} placeholder="Woran erkennst du, dass es weitergehen kann?" className={`${FIELD_CLASS} resize-y`} />
          </Field>

          <Input id="st-duration" label="Dauer in Tagen (optional)" type="number" min={1} max={365}
            value={durationDays} onChange={(e) => setDurationDays(e.target.value)} />

          <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3 flex flex-col gap-2">
            <label className="flex items-start gap-2 text-body-sm text-neutral-800 cursor-pointer">
              <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)}
                className="h-4 w-4 mt-0.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500" />
              Ich habe die Vorlage fachlich geprüft und gebe sie für meine Praxis frei.
            </label>
            {approve ? (
              <Input id="st-validated-by" label="Name + Qualifikation" value={validatedBy}
                onChange={(e) => setValidatedBy(e.target.value)} maxLength={200} required />
            ) : (
              <p className="text-xs text-neutral-500">Ohne Freigabe lässt sich die Vorlage nicht für Programme verwenden.</p>
            )}
          </div>

          {error && <p role="alert" aria-live="polite" className="text-body-sm text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>Abbrechen</Button>
            <Button type="submit" loading={saving}>Vorlage speichern</Button>
          </div>
        </form>
      )}
    </Modal>,
    document.body,
  );
}
