import { Prefs } from './api';

// Everything is stored metric; these turn it into the units picked in Settings.
type U = Pick<Prefs, 'temp_unit' | 'speed_unit' | 'time_format' | 'length_unit'> | undefined;

const toF = (c: number) => (c * 9) / 5 + 32;
export const temp = (c: number, u: U) => (u?.temp_unit === 'F' ? `${Math.round(toF(c))}°F` : `${Math.round(c)}°C`);
export const tempRange = (lo: number, hi: number, u: U) =>
  u?.temp_unit === 'F' ? `${Math.round(toF(lo))}–${Math.round(toF(hi))}°F` : `${Math.round(lo)}–${Math.round(hi)}°C`;
export const speed = (kmh: number, u: U) => (u?.speed_unit === 'mph' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`);

const pad = (n: number) => String(n).padStart(2, '0');
export function clock(d: Date, u: U): string {
  if (u?.time_format === '12h') {
    const h = d.getHours() % 12 || 12;
    return `${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  }
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Reads "18:30", "6:30 pm", "6pm" or "6:30PM" into [hours, minutes], or null. */
export function parseClock(text: string): [number, number] | null {
  const m = text.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3] === 'pm' ? 12 : 0);
  }
  return h <= 23 && min <= 59 ? [h, min] : null;
}

export const cmToIn = (cm: number) => Math.round(cm / 2.54);
export const inToCm = (inches: number) => Math.round(inches * 2.54 * 10) / 10;

/** 178 cm → [5, 10] */
export function cmToFtIn(cm: number): [number, number] {
  const total = Math.round(cm / 2.54);
  return [Math.floor(total / 12), total % 12];
}
export const ftInToCm = (ft: number, inches: number) => Math.round((ft * 12 + inches) * 2.54 * 10) / 10;

/** True when the phone or browser is set to the United States (feet, °F, US shoe sizes). */
export function prefersImperial(): boolean {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    return /[-_](US|LR|MM)\b/i.test(loc) || loc === 'en';
  } catch {
    return false;
  }
}
