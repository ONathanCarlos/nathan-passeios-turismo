export const TOUR_CAPACITIES = { escuna: 50, catamara: 70, jardineira: 20, arraial: 30, cabofrio: 30 } as const;
export function isTravelDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value && value >= '2020-01-01' && value <= '2100-12-31';
}
export function isCountedTour(value: unknown): value is keyof typeof TOUR_CAPACITIES {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TOUR_CAPACITIES, value);
}
