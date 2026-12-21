import { useEffect, useState, type RefObject } from 'react';
import { Icon } from './Icon.tsx';

export function TimelineScroll({
  grid,
  dayView,
}: {
  grid: RefObject<HTMLDivElement | null>;
  dayView: boolean;
}) {
  const [edges, setEdges] = useState<'both' | 'start' | 'end' | 'neither'>('both');
  useEffect(() => {
    const region = grid.current;
    if (!region) return;
    const update = () => {
      const remaining = region.scrollWidth - region.clientWidth;
      setEdges(
        remaining <= 1
          ? 'both'
          : region.scrollLeft <= 1
            ? 'start'
            : region.scrollLeft >= remaining - 1
              ? 'end'
              : 'neither',
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(region);
    region.addEventListener('scroll', update);
    update();
    return () => {
      observer.disconnect();
      region.removeEventListener('scroll', update);
    };
  }, [grid, dayView]);
  if (edges === 'both') return null;

  function move(direction: 1 | -1) {
    const region = grid.current;
    const header = region?.querySelector<HTMLElement>('.team-timeline__day-header');
    const corner = region?.querySelector<HTMLElement>('.team-timeline__corner');
    if (!region || !header || !corner) return;
    const unit = header.getBoundingClientRect().width / (dayView ? 24 : 1);
    const space = region.clientWidth - corner.offsetWidth;
    // Keep an hour of context in the day view. In a week, advance by whole days.
    const step = Math.max(1, Math.floor((space + 1) / unit) - (dayView ? 1 : 0));
    const offset =
      direction === 1
        ? Math.floor((region.scrollLeft + 1) / unit)
        : Math.ceil((region.scrollLeft - 1) / unit);
    region.scrollLeft = (offset + direction * step) * unit;
  }

  return (
    <div
      className="team-timeline__scroll"
      role="group"
      aria-label={dayView ? 'Stunden im Tag' : 'Tage in der Woche'}
    >
      <span aria-hidden="true">{dayView ? 'Std.' : 'Tage'}</span>
      {([-1, 1] as const).map((direction) => {
        const earlier = direction === -1;
        const label =
          (earlier ? 'Frühere ' : 'Spätere ') + (dayView ? 'Stunden' : 'Tage') + ' anzeigen';
        const disabled = edges === (earlier ? 'start' : 'end');
        return (
          <button
            type="button"
            key={direction}
            aria-disabled={disabled}
            aria-label={label}
            title={label}
            onClick={() => {
              if (!disabled) move(direction);
            }}
          >
            <Icon name={earlier ? 'prev' : 'next'} />
          </button>
        );
      })}
    </div>
  );
}
