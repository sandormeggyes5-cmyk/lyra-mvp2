import { useEffect, useMemo, useState } from 'react';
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
    <div className="relative">
      <select
        {...props}
        className="appearance-none rounded-md border border-neutral-300 pl-3 pr-8 py-2 text-body-sm text-neutral-900 outline-none focus:ring-2 focus:ring-primary-500 bg-white"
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
    <div className="flex flex-col gap-3">
      {/* Karte bleibt beim Scrollen oben stehen, die Liste läuft darunter weg. */}
      <div className="sticky top-16 z-10 bg-white pt-3 pb-3 border-b border-neutral-100">
        <MuscleMap mode="interactive" activeRegion={activeRegion} onRegionSelect={setActiveRegion} />
      </div>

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

      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Körperregion filtern" value={bodyRegion} onChange={(e) => setBodyRegion(e.target.value)}>
          <option value="">Alle Körperregionen</option>
          {bodyRegions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </Select>
        <Select aria-label="Schwierigkeit filtern" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">Alle Schwierigkeiten</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-neutral-600 ml-auto cursor-pointer">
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
      )}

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
