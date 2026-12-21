import { Icon } from './Icon.tsx';

export function pageAt(ids: string[], anchor: string | undefined, size: number) {
  return pageForPosition(ids.length, ids.indexOf(anchor ?? ''), size);
}

export function pageForPosition(total: number, position: number, size: number) {
  const index = Math.floor(Math.max(0, Math.min(position, total - 1)) / size);
  return { index, start: index * size, size, total };
}

export function PagePicker({
  page: { index: page, size: pageSize, total },
  label,
  onPage,
}: {
  page: ReturnType<typeof pageAt>;
  label: 'Vorschlagsseite' | 'Aufgabenseite' | 'Gruppe';
  onPage: (start: number) => void;
}) {
  const count = Math.ceil(total / pageSize);
  const go = (index: number) => onPage(index * pageSize);
  return (
    <>
      <button
        type="button"
        disabled={!page}
        aria-label={'Vorherige ' + label}
        onClick={() => go(page - 1)}
      >
        <Icon name="prev" />
      </button>
      <select
        aria-label={label === 'Gruppe' ? 'Gruppe nicht zugewiesener Aufgaben' : 'Einträge anzeigen'}
        value={page}
        onChange={(event) => go(Number(event.target.value))}
      >
        {Array.from({ length: count }, (_, index) => (
          <option key={index} value={index}>
            {label === 'Gruppe'
              ? `${index + 1} / ${count}`
              : `${index * pageSize + 1}–${Math.min((index + 1) * pageSize, total)} von ${total}`}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={page === count - 1}
        aria-label={'Nächste ' + label}
        onClick={() => go(page + 1)}
      >
        <Icon name="next" />
      </button>
    </>
  );
}
