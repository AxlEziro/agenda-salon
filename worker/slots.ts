import { MAX_DAYS_AHEAD, MIN_NOTICE_MINUTES, serviceById } from '../shared/catalog';
import { addDays, salonNow, slotStarts } from '../shared/time';

export interface Taken {
  staff: string;
  start: number;
}
export interface FreeSlot {
  start: number;
  staff: string[];
}

/** Profissionais que fazem o serviço, filtradas pela preferência da cliente. */
export function candidates(serviceId: string, pref: string): string[] {
  const s = serviceById(serviceId);
  if (!s) return [];
  return pref === 'any' ? s.by : s.by.filter((x) => x === pref);
}

/** A data está dentro da janela em que se aceita reserva online? */
export function bookableDate(date: string, now: Date = new Date()): boolean {
  const today = salonNow(now).date;
  return date >= today && date <= addDays(today, MAX_DAYS_AHEAD);
}

/** Horários livres de um dia para um serviço, dadas as marcações já ocupadas nesse dia. */
export function freeSlots(date: string, serviceId: string, pref: string, taken: Taken[], now: Date = new Date()): FreeSlot[] {
  if (!bookableDate(date, now)) return [];
  const who = candidates(serviceId, pref);
  if (!who.length) return [];
  const n = salonNow(now);
  const busy = new Set(taken.map((t) => t.staff + '|' + t.start));
  const out: FreeSlot[] = [];
  for (const start of slotStarts(date)) {
    if (date === n.date && start < n.minutes + MIN_NOTICE_MINUTES) continue;
    const free = who.filter((s) => !busy.has(s + '|' + start));
    if (free.length) out.push({ start, staff: free });
  }
  return out;
}

/** "Sem preferência": escolhe a profissional livre com menos marcações no dia. */
export function pickStaff(free: string[], taken: Taken[]): string | null {
  if (!free.length) return null;
  const count = (s: string) => taken.filter((t) => t.staff === s).length;
  return [...free].sort((a, b) => count(a) - count(b))[0];
}
