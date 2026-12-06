import { HOURS, SLOT_MINUTES, TIME_ZONE } from './catalog';

const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' -> dia da semana (0 = domingo), sem depender do fuso de quem executa. */
export function weekday(date: string): number {
  return new Date(date + 'T12:00:00Z').getUTCDay();
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
}

export function isDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
}

export const hm = (m: number) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);

/** Data e minutos atuais no fuso do salão (São Paulo). */
export function salonNow(now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: +get('hour') * 60 + +get('minute') };
}

export const openHours = (date: string) => HOURS[weekday(date)] ?? null;

/** Inícios de horário válidos num dia: blocos fixos a partir da abertura. */
export function slotStarts(date: string): number[] {
  const h = openHours(date);
  if (!h) return [];
  const out: number[] = [];
  for (let t = h[0]; t + SLOT_MINUTES <= h[1]; t += SLOT_MINUTES) out.push(t);
  return out;
}
