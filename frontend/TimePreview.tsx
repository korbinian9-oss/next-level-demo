import { formatTaskDuration, placementDate, type previewPlacement } from './placement.ts';
import './placement.css';

export function TimePreview({
  preview,
  error,
  startAt,
  person,
  duration,
}: {
  preview: ReturnType<typeof previewPlacement>;
  error: string;
  startAt: string;
  person?: string;
  duration?: number;
}) {
  const endAt = preview?.endAt;
  const crossesDate = endAt && startAt.slice(0, 10) !== endAt.slice(0, 10);
  return (
    <div
      role="status"
      id="placement-preview"
      className={error || preview?.warnings.length ? 'placement warning' : 'placement'}
    >
      {error}
      {preview && endAt && (
        <>
          <strong>
            {person && person + ' · '}
            {person || crossesDate ? (
              <>
                <time dateTime={startAt} className="placement-endpoint">
                  {placementDate(startAt)}, {startAt.slice(11)}
                </time>
                {crossesDate ? ' – ' : '–'}
              </>
            ) : (
              'Ende '
            )}
            <time dateTime={endAt} className="placement-endpoint">
              {crossesDate && placementDate(endAt) + ', '}
              {endAt.slice(11)} Uhr
            </time>
            {duration !== undefined && ' · ' + formatTaskDuration(duration)}
          </strong>
          {preview.warnings.map((message) => (
            <span key={message}>{message}</span>
          ))}
        </>
      )}
    </div>
  );
}
