import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.ts';
import type { Exercise } from '../../types.ts';
import { Button } from '../ui/Button.tsx';
import { Spinner } from '../ui/Spinner.tsx';
import { ExerciseAvatar3D } from '../ExerciseAvatar3D.tsx';
import { MuscleMap } from '../MuscleMap.tsx';
import { muscleGroupsMatchRegion, type RegionId } from '../../lib/muscleRegions.ts';
import { CustomExerciseDialog } from './CustomExerciseDialog.tsx';

interface Props {
  addedExerciseIds: string[];
  onAdd: (exercise: Exercise) => void;
}

const DIFFICULTIES = [1, 2, 3, 4, 5];

// appearance-none + eigenes Chevron statt des nativen Browser-Pfeils — sonst
// bricht der native Select-Look aus dem sonst konsistenten Formular-Stil aus.
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative min-w-0">
      <select
        {...props}
        className="w-full truncate appearance-none rounded-md border border-neutral-300 pl-3 pr-8 py-2 text-body-sm text-neutral-900 outline-none focus:ring-2 focus:ring-primary-500 bg-white"
      />
      <svg aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );
}

export function ExercisePicker({ addedExerciseIds, onAdd }: Props) {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [bodyRegions, setBodyRegions] = useState<string[]>([]);
  const [bodyRegion, setBodyRegion] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [includeUnvalidated, setIncludeUnvalidated] = useState(false);
  const [activeRegion, setActiveRegion] = useState<RegionId | null>(null);
  const [search, setSearch] = useState('');
  const [mapOpen, setMapOpen] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (bodyRegion) params.set('bodyRegion', bodyRegion);
    if (difficulty) params.set('difficulty', difficulty);
    if (includeUnvalidated) params.set('includeUnvalidated', 'true');
    const qs = params.toString();

    api
      .get<{ exercises: Exercise[]; meta: { bodyRegions: string[] } }>(`/api/v1/exercises${qs ? `?${qs}` : ''}`)
      .then((data) => {
        setExercises(data.exercises);
        setBodyRegions(data.meta.bodyRegions);
      })
      .catch(() => setError('Übungen konnten nicht geladen werden.'))
      .finally(() => setLoading(false));
  }, [bodyRegion, difficulty, includeUnvalidated, reloadKey]);

  // Clientseitige Filter nach Muskelregion und Name — kombinierbar mit den
  // serverseitigen Filtern oben. Praxiseigene Übungen haben keine
  // muscleGroups und fallen beim Muskelfilter deshalb heraus; über Suche,
  // Körperregion und Schwierigkeit sind sie normal auffindbar.
  const searchLower = search.trim().toLowerCase();
  const visibleExercises = useMemo(() => {
    return exercises
      .filter((ex) => !activeRegion || muscleGroupsMatchRegion(ex.muscleGroups, activeRegion))
      .filter((ex) => !searchLower || ex.nameDe.toLowerCase().includes(searchLower));
  }, [exercises, activeRegion, searchLower]);

  // Nach der Muskelauswahl die Liste nach oben setzen – die Treffer sollen
  // sofort sichtbar sein, nicht irgendwo unterhalb.
  function selectRegion(region: RegionId | null) {
    setActiveRegion(region);
    listRef.current?.scrollTo({ top: 0 });
  }

  // Neue praxiseigene Übung: Liste neu laden und — wenn schon freigegeben —
  // direkt ins Programm übernehmen. Ungeprüfte wären ohnehin nicht
  // verordenbar; sie erscheinen über "Ungeprüfte anzeigen".
  function handleCreated(exercise: Exercise) {
    setShowCreate(false);
    setSearch('');
    if (exercise.isValidated) onAdd(exercise);
    else setIncludeUnvalidated(true);
    setReloadKey((k) => k + 1);
  }

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0 lg:grid lg:grid-cols-[196px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4">
      {/* Kompakte, einklappbare Karte – auf breiten Bildschirmen links neben
          der Liste. Die Übungsliste hat einen eigenen Scrollbereich, damit
          immer mehrere Übungen gleichzeitig sichtbar sind. */}
      <div className="flex-shrink-0 border-b border-neutral-100 pb-3 lg:border-b-0 lg:border-r lg:pr-3 lg:pb-0 lg:overflow-y-auto">
        <button
          type="button"
          onClick={() => setMapOpen((v) => !v)}
          aria-expanded={mapOpen}
          className="w-full flex flex-wrap items-center justify-between gap-x-2 text-xs font-medium text-neutral-600 hover:text-neutral-800 mb-2"
        >
          <span>Muskelkarte</span>
          <span className="text-primary-700">{mapOpen ? 'Ausblenden' : 'Einblenden'}</span>
        </button>
        {mapOpen ? (
          <MuscleMap mode="interactive" compact activeRegion={activeRegion} onRegionSelect={selectRegion} />
        ) : activeRegion ? (
          <button type="button" onClick={() => selectRegion(null)} className="text-xs font-medium text-primary-700 underline">
            Muskelauswahl zurücksetzen
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 lg:flex-1 lg:min-h-0">
      <div className="flex items-center gap-2">
        <input
          type="search"
          aria-label="Übung suchen"
          placeholder="Übung suchen …"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-0 rounded-md border border-neutral-300 px-3 py-2 text-body-sm text-neutral-900 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-primary-500"
        />
        <Button type="button" variant="secondary" onClick={() => setShowCreate(true)} className="text-xs flex-shrink-0">
          <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
          </svg>
          Eigene Übung
        </Button>
      </div>

      <div className="grid grid-cols-2 items-center gap-2">
        <Select aria-label="Körperregion filtern" value={bodyRegion} onChange={(e) => setBodyRegion(e.target.value)}>
          <option value="">Region: alle</option>
          {bodyRegions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </Select>
        <Select aria-label="Schwierigkeit filtern" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">Stufe: alle</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </Select>
        <label className="col-span-2 flex items-center gap-1.5 text-xs text-neutral-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeUnvalidated}
            onChange={(e) => setIncludeUnvalidated(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-neutral-300 text-warning focus:ring-warning"
          />
          Ungeprüfte anzeigen
        </label>
      </div>

      {loading && <Spinner className="py-6" />}
      {error && <p role="alert" aria-live="polite" className="text-body-sm text-danger">{error}</p>}

      {!loading && !error && (
        <div ref={listRef} className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:-mr-2 lg:pr-2 overscroll-contain">
        <p className="sticky top-0 z-[1] bg-white pb-2 text-xs font-medium text-neutral-500">
          {visibleExercises.length} Übung{visibleExercises.length !== 1 ? 'en' : ''}
          {activeRegion || searchLower || bodyRegion || difficulty ? ' gefunden' : ''}
        </p>
        <ul className="flex flex-col gap-1.5">
          {visibleExercises.map((ex) => {
            const added = addedExerciseIds.includes(ex.id);
            return (
              <li
                key={ex.id}
                className={`rounded-lg border border-neutral-200 px-3 py-2 ${!ex.isValidated ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-body-sm font-medium text-neutral-800 flex items-center gap-1.5">
                      {ex.nameDe}
                      {!ex.isSystem && (
                        <span className="inline-flex items-center rounded-full bg-primary-50 text-primary-700 text-[10px] font-semibold px-1.5 py-0.5 uppercase tracking-wide">
                          Praxis
                        </span>
                      )}
                      {!ex.isValidated && (
                        <span className="inline-flex items-center rounded-full bg-warning-tint text-warning text-[10px] font-semibold px-1.5 py-0.5 uppercase tracking-wide">
                          Ungeprüft
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-neutral-400">{ex.bodyRegion} · Schwierigkeit {ex.difficulty}</p>
                    {!ex.isValidated && (
                      <p className="text-xs text-warning mt-0.5">
                        Fachlich noch nicht freigegeben — nicht als Anleitung verwenden.
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant={added ? 'secondary' : 'primary'}
                    disabled={added}
                    onClick={() => onAdd(ex)}
                    className="text-xs flex-shrink-0"
                  >
                    {added ? 'Hinzugefügt' : 'Hinzufügen'}
                  </Button>
                </div>
                {ex.isSystem && <ExerciseAvatar3D exerciseName={ex.nameDe} />}
              </li>
            );
          })}
          {exercises.length === 0 && !includeUnvalidated && (
            <li className="text-body-sm text-neutral-400 text-center py-6 flex flex-col items-center gap-2">
              <span>Noch keine Übungen fachlich freigegeben.</span>
              <button
                type="button"
                onClick={() => setIncludeUnvalidated(true)}
                className="text-xs font-medium text-primary-700 underline"
              >
                Ungeprüfte Übungen anzeigen
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="text-xs font-medium text-primary-700 underline"
              >
                Eigene Übung anlegen
              </button>
            </li>
          )}
          {exercises.length === 0 && includeUnvalidated && (
            <li className="text-body-sm text-neutral-400 text-center py-6 flex flex-col items-center gap-2">
              <span>Keine Übungen gefunden.</span>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="text-xs font-medium text-primary-700 underline"
              >
                Eigene Übung anlegen
              </button>
            </li>
          )}
          {exercises.length > 0 && visibleExercises.length === 0 && (
            <li className="text-body-sm text-neutral-400 text-center py-6 flex flex-col items-center gap-2">
              <span>{searchLower ? `Keine Übung „${search.trim()}“ gefunden.` : 'Keine Übungen für diese Muskelregion.'}</span>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="text-xs font-medium text-primary-700 underline"
              >
                Nicht dabei? Eigene Übung anlegen
              </button>
            </li>
          )}
        </ul>
        </div>
      )}
      </div>

      {showCreate && (
        <CustomExerciseDialog
          initialName={search.trim()}
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}
