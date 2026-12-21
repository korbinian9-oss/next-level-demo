/** Whole hours, H:MM, or a decimal number of hours when it maps to whole minutes. */
export function parseHours(value: string) {
  const text = value.trim();
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(text);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (!/^\d{1,4}([,.]\d{1,2})?$/.test(text)) return NaN;
  const hundredths = Math.round(Number(text.replace(',', '.')) * 100);
  return (hundredths * 3) / 5;
}

export function hourInput(minutes: number) {
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0');
}

export function hours(minutes: number) {
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!rest) return `${whole} Std.`;
  return whole ? `${whole} Std. ${rest} Min.` : `${rest} Min.`;
}
