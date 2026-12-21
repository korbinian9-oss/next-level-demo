import { hours } from '../shared/hours.ts';
import type { MouseEventHandler } from 'react';
import {
  addMinutes,
  berlinNow,
  type evaluateConflictsAndWorkload,
} from '../backend/domain/planner.ts';
import { latestPlanningStart, planningStart } from '../shared/planning.ts';
import { formatPeriod } from './format.ts';
import { Icon } from './Icon.tsx';

type View = 'timeline' | 'tasks' | 'mine';

export function Toolbar({
  view,
  personal,
  setView,
  dates,
  setDate,
  setZoom,
  stats,
  open,
  showOpen,
  showConflicts,
  reload,
  restore,
  restoreBlocked,
}: {
  view: View;
  personal: boolean;
  setView: (view: View) => void;
  dates: string[];
  setDate: (date: string) => void;
  setZoom: (zoom: 'week' | 'day') => void;
  stats: ReturnType<typeof evaluateConflictsAndWorkload>;
  open: number;
  showOpen: MouseEventHandler<HTMLButtonElement>;
  showConflicts: MouseEventHandler<HTMLButtonElement>;
  reload: () => void;
  restore?: () => void;
  restoreBlocked: boolean;
}) {
  const restoreLabel = restoreBlocked ? 'Rücknahme prüfen' : 'Letzten Planstand wiederherstellen';
  const start = dates[0]!;
  const week = dates.length > 1;
  const period = formatPeriod(dates);
  const conflicts = Object.keys(stats.conflicts).length;
  const conflictLabel = conflicts + (conflicts === 1 ? ' Konflikt' : ' Konflikte');
  const load = stats.availableMinutes
    ? Math.round((stats.plannedMinutes * 100) / stats.availableMinutes) + ' %'
    : '–';
  const offset = (days: number) => addMinutes(start + 'T00:00', days * 1440).slice(0, 10);
  return (
    <div className="toolbar" data-view={view}>
      <div className="view-switch" role="group" aria-label="Ansicht">
        {personal && (
          <button aria-pressed={view === 'mine'} onClick={() => setView('mine')}>
            Meine Woche
          </button>
        )}
        <button aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}>
          <Icon name="list" />
          Aufgaben
        </button>
        <button aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}>
          <Icon name="timeline" />
          Team-Zeitachse
        </button>
      </div>
      {view !== 'tasks' && (
        <>
          <div className="period">
            <button
              aria-label="Vorheriger Zeitraum"
              title={week ? 'Eine Woche zurück' : 'Einen Tag zurück'}
              disabled={!planningStart.safeParse(offset(-dates.length)).success}
              onClick={() => setDate(offset(-dates.length))}
            >
              <Icon name="prevPeriod" />
            </button>
            <button onClick={() => setDate(berlinNow(new Date()).slice(0, 10))}>Heute</button>
            <button
              aria-label="Nächster Zeitraum"
              title={week ? 'Eine Woche weiter' : 'Einen Tag weiter'}
              disabled={!planningStart.safeParse(offset(dates.length)).success}
              onClick={() => setDate(offset(dates.length))}
            >
              <Icon name="nextPeriod" />
            </button>
            <label className="date-picker">
              <Icon name="calendar" />
              <span>{period}</span>
              <input
                aria-label="Zeitraum ab"
                type="date"
                min="0001-01-01"
                max={latestPlanningStart}
                value={start}
                onChange={(event) => {
                  if (planningStart.safeParse(event.target.value).success)
                    setDate(event.target.value);
                }}
              />
            </label>
          </div>
          {view === 'timeline' && (
            <>
              <div className="segmented" role="group" aria-label="Zeitraum">
                <button aria-pressed={!week} onClick={() => setZoom('day')}>
                  Tag
                </button>
                <button aria-pressed={week} onClick={() => setZoom('week')}>
                  Woche
                </button>
              </div>
              <div className="metrics">
                <span>
                  <button
                    type="button"
                    className="plain metric-link"
                    onClick={showOpen}
                    aria-label={`${open} offen · Offene Aufgaben anzeigen`}
                  >
                    {open} offen
                  </button>
                </span>
                <span title={hours(stats.plannedMinutes) + ' / ' + hours(stats.availableMinutes)}>
                  {load} Auslastung
                </span>
                {conflicts > 0 && (
                  <span className="warning">
                    <button
                      type="button"
                      className="plain metric-link"
                      aria-label={conflictLabel + ' anzeigen'}
                      onClick={showConflicts}
                    >
                      <Icon name="warning" />
                      {conflictLabel}
                    </button>
                  </span>
                )}
              </div>
            </>
          )}
        </>
      )}
      <div className="tools">
        {restore && (
          <button
            title={restoreLabel}
            aria-label={restoreLabel}
            aria-haspopup="dialog"
            onClick={restore}
          >
            <Icon name={restoreBlocked ? 'warning' : 'undo'} />
          </button>
        )}
        <button
          data-record="reload"
          aria-label="Plan neu laden"
          title="Plan neu laden"
          onClick={reload}
        >
          <Icon name="refresh" />
        </button>
      </div>
    </div>
  );
}
