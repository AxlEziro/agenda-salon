// Regras do sinal: quanto se paga, até quando, e se se devolve ao cancelar.
import { DEPOSIT_PERCENT, PAY_HOURS, PIX_KEY, REFUND_HOURS, serviceById, type Lang } from './catalog';
import { salonNow } from './time';

export type DepositState = 'none' | 'pending' | 'paid' | 'refund' | 'refunded' | 'kept';

/** Valor do sinal em centavos (0 se o serviço não tem preço ou se não há chave Pix). */
export function depositCents(serviceId: string, pixKey: string = PIX_KEY): number {
  const price = serviceById(serviceId)?.price;
  if (!pixKey || !price) return 0;
  return Math.round((price * 100 * DEPOSIT_PERCENT) / 100);
}

/** "R$ 12,00" */
export function money(cents: number, lang: Lang = 'pt'): string {
  return 'R$ ' + (cents / 100).toLocaleString(lang === 'es' ? 'es-ES' : 'pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const dayNumber = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;

/** Minutos que faltam até à marcação (hora do salão). Negativo se já passou. */
export function minutesUntil(date: string, start: number, now: Date = new Date()): number {
  const n = salonNow(now);
  return (dayNumber(date) - dayNumber(n.date)) * 1440 + start - n.minutes;
}

/** Cancelando agora, o sinal é devolvido? (pelo menos 24 h antes) */
export function refundable(date: string, start: number, now: Date = new Date()): boolean {
  return minutesUntil(date, start, now) >= REFUND_HOURS * 60;
}

/** Estado do sinal depois de cancelar a marcação. */
export function depositAfterCancel(state: DepositState, date: string, start: number, now: Date = new Date()): DepositState {
  if (state === 'paid') return refundable(date, start, now) ? 'refund' : 'kept';
  if (state === 'pending') return 'none';
  return state;
}

/** created_at da base de dados ("YYYY-MM-DD HH:MM:SS", UTC) -> já passou o prazo para pagar? */
export function payOverdue(createdAt: string, now: Date = new Date()): boolean {
  const t = Date.parse(createdAt.replace(' ', 'T') + (createdAt.endsWith('Z') ? '' : 'Z'));
  return Number.isFinite(t) && now.getTime() - t > PAY_HOURS * 3_600_000;
}
