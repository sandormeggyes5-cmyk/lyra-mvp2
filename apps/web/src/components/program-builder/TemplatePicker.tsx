import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api/client.ts';
import type { ProgramTemplate } from '../../types.ts';
import { Modal } from '../ui/Modal.tsx';
import { Button } from '../ui/Button.tsx';
import { Spinner } from '../ui/Spinner.tsx';
import type { ApplyMode } from '../../lib/applyTemplate.ts';

interface Props {
  hasItems: boolean;
  onClose: () => void;
  onApply: (template: ProgramTemplate, mode: ApplyMode) => void;
}

interface TemplateGroup {
  groupKey: string;
  titleDe: string;
  bodyRegion: string;
  isSystem: boolean;
  phases: ProgramTemplate[];
}

function groupTemplates(templates: ProgramTemplate[]): TemplateGroup[] {
  const groups = new Map<string, TemplateGroup>();
  for (const t of templates) {
    const group = groups.get(t.groupKey) ?? {
      groupKey: t.groupKey,
      titleDe: t.titleDe,
      bodyRegion: t.bodyRegion,
      isSystem: t.isSystem,
      phases: [],
    };
    group.phases.push(t);
    groups.set(t.groupKey, group);
  }
  for (const g of groups.values()) g.phases.sort((a, b) => a.phaseOrder - b.phaseOrder);
  return [...groups.values()];
}

function Badge({ tone, children }: { tone: 'warning' | 'primary' | 'neutral'; children: string }) {
  const cls = {
    warning: 'bg-warning-tint text-warning',
    primary: 'bg-primary-50 text-primary-700',
    neutral: 'bg-neutral-100 text-neutral-600',
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full text-[10px] font-semibold px-1.5 py-0.5 uppercase tracking-wide ${cls}`}>
      {children}
    </span>
  );
}

function formatDose(item: ProgramTemplate['items'][number]): string {
  const dose = item.holdSeconds ? `${item.sets} × ${item.holdSeconds} s` : `${item.sets} × ${item.reps}`;
  return `${dose} · ${item.frequencyPerWeek}×/Woche`;
}

// Vorlagen-Auswahl im Programm-Builder (TASK_VORLAGEN.md, Teil B3).
// Leitplanke: Die Liste ist nur nach Körperregion filterbar — nie nach
// Patientenmerkmalen sortiert oder vorausgewählt. Die Therapeut:in wählt
// selbst; danach ist alles im Programm frei änderbar.
export function TemplatePicker({ hasItems, onClose, onApply }: Props) {
  const [templates, setTemplates] = useState<ProgramTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bodyRegion, setBodyRegion] = useState('');
  const [includeUnvalidated, setIncludeUnvalidated] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    api
      .get<{ templates: ProgramTemplate[] }>(`/api/v1/templates${includeUnvalidated ? '?includeUnvalidated=true' : ''}`)
      .then((data) => setTemplates(data.templates))
      .catch(() => setError('Vorlagen konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, [includeUnvalidated]);

  const regions = useMemo(() => [...new Set(templates.map((t) => t.bodyRegion))].sort(), [templates]);
  const groups = useMemo(
    () => groupTemplates(templates.filter((t) => !bodyRegion || t.bodyRegion === bodyRegion)),
    [templates, bodyRegion],
  );
  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const unvalidatedExercises = selected?.items.filter((i) => !i.exercise.isValidated).length ?? 0;

  return createPortal(
    <Modal title="Vorlage übernehmen" onClose={onClose} size="lg">
      <div className="flex flex-col gap-4">
        <p className="text-xs text-neutral-500">
          Vorlagen sind ein Ausgangspunkt. Prüfe und passe jede Übung für deine Patientin oder deinen Patienten an.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Körperregion filtern"
            value={bodyRegion}
            onChange={(e) => setBodyRegion(e.target.value)}
            className="rounded-md border border-neutral-300 px-3 py-2 text-body-sm text-neutral-900 bg-white outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="">Alle Körperregionen</option>
            {regions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-neutral-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeUnvalidated}
              onChange={(e) => { setIncludeUnvalidated(e.target.checked); setSelectedId(null); }}
              className="h-3.5 w-3.5 rounded border-neutral-300 text-warning focus:ring-warning"
            />
            Ungeprüfte anzeigen
          </label>
        </div>

        {loading && <Spinner className="py-6" />}
        {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}

        {!loading && !error && groups.length === 0 && (
          <div className="text-body-sm text-neutral-400 text-center py-8 flex flex-col items-center gap-2">
            <span>{includeUnvalidated ? 'Keine Vorlagen vorhanden.' : 'Noch keine Vorlagen fachlich freigegeben.'}</span>
            {!includeUnvalidated && (
              <button type="button" onClick={() => setIncludeUnvalidated(true)} className="text-xs font-medium text-primary-700 underline">
                Ungeprüfte Vorlagen anzeigen
              </button>
            )}
          </div>
        )}

        {!loading && !error && groups.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 h-[60vh] grid-rows-[minmax(0,1fr)_minmax(0,1fr)] md:grid-rows-1">
            {/* Liste: Gruppen mit ihren Phasen */}
            <ul className="flex flex-col gap-3 overflow-y-auto pr-1 min-h-0">
              {groups.map((group) => (
                <li key={group.groupKey} className="rounded-lg border border-neutral-200">
                  <div className="px-3 py-2 border-b border-neutral-100 flex flex-wrap items-center gap-1.5">
                    <span className="text-body-sm font-semibold text-neutral-800">{group.titleDe}</span>
                    <Badge tone="neutral">{group.bodyRegion}</Badge>
                    {!group.isSystem && <Badge tone="primary">Praxis</Badge>}
                  </div>
                  <ul>
                    {group.phases.map((phase) => {
                      const active = phase.id === selectedId;
                      return (
                        <li key={phase.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedId(phase.id)}
                            aria-pressed={active}
                            className={`w-full text-left px-3 py-2 text-body-sm flex items-center justify-between gap-2 transition-colors duration-base ${
                              active ? 'bg-primary-50 text-primary-800' : 'hover:bg-neutral-50 text-neutral-700'
                            }`}
                          >
                            <span>{phase.phaseLabelDe ?? 'Gesamtes Programm'}</span>
                            <span className="flex items-center gap-1.5 flex-shrink-0">
                              {!phase.isValidated && <Badge tone="warning">Ungeprüft</Badge>}
                              <span className="text-xs text-neutral-400">{phase.items.length} {phase.items.length === 1 ? 'Übung' : 'Übungen'}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>

            {/* Detail der gewählten Phase */}
            <div className="rounded-lg border border-neutral-200 p-4 overflow-y-auto flex flex-col gap-3 min-h-0">
              {!selected && <p className="text-body-sm text-neutral-400 m-auto">Vorlage links auswählen.</p>}
              {selected && (
                <>
                  <div>
                    <h3 className="text-body font-semibold text-neutral-900">{selected.titleDe}</h3>
                    {selected.phaseLabelDe && <p className="text-body-sm text-neutral-500">{selected.phaseLabelDe}</p>}
                  </div>
                  <p className="text-body-sm text-neutral-700">{selected.descriptionDe}</p>
                  {selected.progressionNoteDe && (
                    <div className="rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2">
                      <p className="text-xs font-semibold text-neutral-600 mb-0.5">Hinweis zum Phasenwechsel</p>
                      <p className="text-xs text-neutral-600">{selected.progressionNoteDe}</p>
                    </div>
                  )}
                  <ol className="flex flex-col divide-y divide-neutral-100 border-y border-neutral-100">
                    {selected.items.map((item) => (
                      <li key={item.id} className="py-2 flex items-start justify-between gap-3">
                        <div>
                          <p className="text-body-sm text-neutral-800 flex items-center gap-1.5">
                            {item.exercise.nameDe}
                            {!item.exercise.isSystem && <Badge tone="primary">Praxis</Badge>}
                            {!item.exercise.isValidated && <Badge tone="warning">Ungeprüft</Badge>}
                          </p>
                          {item.noteDe && <p className="text-xs text-neutral-500 mt-0.5">{item.noteDe}</p>}
                        </div>
                        <span className="text-xs text-neutral-500 flex-shrink-0">{formatDose(item)}</span>
                      </li>
                    ))}
                  </ol>
                  {selected.durationDays && (
                    <p className="text-xs text-neutral-500">Vorgeschlagene Dauer: {selected.durationDays} Tage</p>
                  )}
                  {selected.sourceNote && <p className="text-xs text-neutral-400">Quelle: {selected.sourceNote}</p>}
                  {selected.isValidated && selected.validatedBy && (
                    <p className="text-xs text-neutral-400">Freigegeben von {selected.validatedBy}</p>
                  )}
                  {(!selected.isValidated || unvalidatedExercises > 0) && (
                    <p className="text-xs text-warning">
                      {!selected.isValidated ? 'Diese Vorlage ist fachlich noch nicht freigegeben. ' : ''}
                      {unvalidatedExercises > 0
                        ? `${unvalidatedExercises} Übung${unvalidatedExercises > 1 ? 'en sind' : ' ist'} noch nicht freigegeben. `
                        : ''}
                      Das Programm lässt sich erst nach der Freigabe speichern.
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    {hasItems ? (
                      <>
                        <Button type="button" variant="secondary" onClick={() => onApply(selected, 'append')}>
                          Anhängen
                        </Button>
                        <Button type="button" onClick={() => onApply(selected, 'replace')}>
                          Übungen ersetzen
                        </Button>
                      </>
                    ) : (
                      <Button type="button" onClick={() => onApply(selected, 'replace')}>Übernehmen</Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>,
    document.body,
  );
}
