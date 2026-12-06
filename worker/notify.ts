// Quando e a quem se envia cada aviso de WhatsApp.
import { STAFF, serviceById, type Lang } from '../shared/catalog';
import { longDateText, toWhatsApp } from '../shared/format';
import { addDays, hm, salonNow } from '../shared/time';
import { sendTemplate, type Outgoing, type WhatsAppEnv } from './whatsapp';

export interface NotifyEnv extends WhatsAppEnv {
  DB: D1Database;
  /** Número que recebe os avisos internos do salão (a Yinalvis). */
  STAFF_NOTIFY_TO?: string;
}

export interface Appt {
  id: string;
  date: string;
  start: number;
  staff: string;
  service: string;
  name: string;
  phone: string;
  status: string;
  lang?: string;
}

const langOf = (a: Appt): Lang => (a.lang === 'es' ? 'es' : 'pt');
const svc = (a: Appt, lang: Lang) => serviceById(a.service)?.name[lang] ?? a.service;
const firstName = (n: string) => n.trim().split(/\s+/)[0];

/* ---------- Mensagens (funções puras, testáveis) ---------- */

export function confirmation(a: Appt): Outgoing | null {
  const to = toWhatsApp(a.phone);
  const lang = langOf(a);
  return to ? { to, template: 'trendy_confirmacao', lang, params: [firstName(a.name), svc(a, lang), longDateText(lang, a.date), hm(a.start)] } : null;
}

export function reminder(a: Appt): Outgoing | null {
  const to = toWhatsApp(a.phone);
  const lang = langOf(a);
  return to ? { to, template: 'trendy_lembrete', lang, params: [firstName(a.name), longDateText(lang, a.date), hm(a.start), svc(a, lang)] } : null;
}

export function moved(a: Appt): Outgoing | null {
  const to = toWhatsApp(a.phone);
  const lang = langOf(a);
  return to ? { to, template: 'trendy_alteracao', lang, params: [firstName(a.name), longDateText(lang, a.date), hm(a.start), svc(a, lang)] } : null;
}

export function cancelled(a: Appt): Outgoing | null {
  const to = toWhatsApp(a.phone);
  const lang = langOf(a);
  return to ? { to, template: 'trendy_cancelamento', lang, params: [firstName(a.name), svc(a, lang), longDateText(lang, a.date), hm(a.start)] } : null;
}

export function newBookingForStaff(a: Appt, staffTo: string | undefined): Outgoing | null {
  const to = staffTo ? toWhatsApp(staffTo) : null;
  return to
    ? { to, template: 'trendy_novo_agendamento', lang: 'pt', params: [a.name, svc(a, 'pt'), longDateText('pt', a.date), hm(a.start), a.phone || '—'] }
    : null;
}

export function summaryForStaff(date: string, appts: Appt[], staffTo: string | undefined): Outgoing | null {
  const to = staffTo ? toWhatsApp(staffTo) : null;
  if (!to || !appts.length) return null;
  const list = appts.map((a) => `${hm(a.start)} ${firstName(a.name)} (${svc(a, 'pt')})`).join('; ');
  return { to, template: 'trendy_resumo_amanha', lang: 'pt', params: [longDateText('pt', date), String(appts.length), list] };
}

/* ---------- Envio com registo (nunca duas vezes o mesmo aviso) ---------- */

async function deliver(env: NotifyEnv, appointmentId: string, kind: string, m: Outgoing | null) {
  if (!m) return;
  const claim = await env.DB.prepare(
    `INSERT OR IGNORE INTO notifications (appointment_id, kind, target, status, created_at) VALUES (?, ?, ?, 'sending', ?)`,
  )
    .bind(appointmentId, kind, m.to, Date.now())
    .run();
  if (!claim.meta.changes) return; // já enviado (ou a ser enviado) antes
  const r = await sendTemplate(env, m);
  await env.DB.prepare(`UPDATE notifications SET status = ?, error = ? WHERE appointment_id = ? AND kind = ?`)
    .bind(r.status, r.status === 'failed' ? r.error : '', appointmentId, kind)
    .run();
  if (r.status === 'failed') console.error('[whatsapp] falhou', kind, appointmentId, r.error);
}

/** Nova marcação: confirmação à cliente e, se veio da web, aviso à Yinalvis. */
export async function onBooked(env: NotifyEnv, a: Appt, fromWeb: boolean) {
  await deliver(env, a.id, 'confirmation', confirmation(a));
  if (fromWeb) await deliver(env, a.id, 'staff_new', newBookingForStaff(a, env.STAFF_NOTIFY_TO));
}

/** Marcação movida ou cancelada pelo salão. */
export async function onChanged(env: NotifyEnv, a: Appt, change: 'moved' | 'cancelled') {
  if (change === 'cancelled') return deliver(env, a.id, 'cancelled', cancelled(a));
  // Cada mudança tem a sua chave, para avisar de novo se mudar outra vez.
  await deliver(env, a.id, `moved:${a.date}:${a.start}:${a.staff}`, moved(a));
}

/** Tarefa diária: lembretes de amanhã às clientes e resumo à Yinalvis. */
export async function runDaily(env: NotifyEnv, now: Date = new Date()) {
  const tomorrow = addDays(salonNow(now).date, 1);
  const r = await env.DB.prepare(
    `SELECT id, date, start, staff, service, name, phone, status, lang FROM appointments WHERE date = ? AND status = 'ok' ORDER BY start`,
  )
    .bind(tomorrow)
    .all<Appt>();
  for (const a of r.results) await deliver(env, a.id, `reminder:${a.date}:${a.start}`, reminder(a));
  const staffIds = new Set(STAFF.map((s) => s.id));
  await deliver(env, `summary:${tomorrow}`, 'staff_summary', summaryForStaff(tomorrow, r.results.filter((a) => staffIds.has(a.staff)), env.STAFF_NOTIFY_TO));
}
