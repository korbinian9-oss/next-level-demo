import { useState } from 'react';
import { InputField } from './InputField.tsx';

export function CapacityFields({ capacity }: { capacity: number }) {
  const [hours, setHours] = useState(String(Math.floor(capacity / 60)));
  const [minutes, setMinutes] = useState(String(capacity % 60));
  const total = Number(hours) * 60 + Number(minutes);
  const problem =
    hours && minutes && total === 0 ? 'Die Tageskapazität muss größer als null sein.' : '';
  return (
    <div className="capacity-fields" role="group" aria-label="Tageskapazität">
      <span>Tageskapazität</span>
      <div className="form-columns">
        <InputField
          label="Stunden"
          type="number"
          name="capacityHours"
          min="0"
          max="24"
          required
          value={hours}
          onChange={(event) => setHours(event.target.value)}
        />
        <InputField
          label="Minuten"
          type="number"
          name="capacityMinutes"
          min="0"
          max={Number(hours) === 24 ? '0' : '59'}
          required
          value={minutes}
          problem={problem}
          aria-describedby={problem ? 'capacity-error' : undefined}
          onChange={(event) => setMinutes(event.target.value)}
        />
      </div>
      {problem && (
        <p className="error" id="capacity-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
