import type { Lang } from './catalog';

const DOW: Record<Lang, string[]> = {
  pt: ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
};
const MONTHS: Record<Lang, string[]> = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};

/** "terça-feira, 8 de dezembro" / "martes 8 de diciembre" */
export function longDateText(lang: Lang, date: string): string {
  const d = new Date(date + 'T12:00:00Z');
  return `${DOW[lang][d.getUTCDay()]}${lang === 'pt' ? ',' : ''} ${d.getUTCDate()} de ${MONTHS[lang][d.getUTCMonth()]}`;
}

/**
 * Número para o WhatsApp em formato internacional, só dígitos (ex.: 5518920019745).
 * Números brasileiros com DDD (10 ou 11 dígitos) recebem o 55 à frente.
 * Devolve null se não parecer um número válido.
 */
export function toWhatsApp(phone: string): string | null {
  const plus = phone.trim().startsWith('+');
  let d = phone.replace(/\D/g, '');
  if (!plus && d.startsWith('00')) d = d.slice(2);
  else if (!plus && (d.length === 10 || d.length === 11)) d = '55' + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
