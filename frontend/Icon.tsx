const paths = {
  check: 'm5 12 4 4 10-10',
  list: 'M9 6h12M9 12h12M9 18h12M2 5l1.5 1.5L6 4m-4 7 1.5 1.5L6 10m-4 7 1.5 1.5L6 16',
  timeline: 'M3 4v16M7 5h9v3H7zM11 11h10v3H11zM7 17h7v3H7z',
  warning:
    'M10.4 4.2a1.8 1.8 0 0 1 3.2 0L22 19a1.5 1.5 0 0 1-1.3 2H3.3A1.5 1.5 0 0 1 2 19zM12 9v5m0 3v.2',
  spark: 'm10 4 2.3 6.7L19 13l-6.7 2.3L10 22l-2.3-6.7L1 13l6.7-2.3zM19 2v6m-3-3h6',
  plus: 'M12 4v16M4 12h16',
  undo: 'M3 11h11a6 6 0 1 1 0 12M9 5l-6 6 6 6',
  prev: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  prevPeriod: 'm11 6-6 6 6 6m8-12-6 6 6 6',
  nextPeriod: 'm5 6 6 6-6 6m8-12 6 6-6 6',
  calendar:
    'M6 4h12a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM8 2v4m8-4v4M3 9h18m-14 4h2m3 0h2m-7 4h2',
  refresh: 'M20 6v5h-5m5-.5a8.3 8.3 0 1 0-.8 5.5',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
