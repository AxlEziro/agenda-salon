// Textos dos avisos para a cliente. Usados pelos botões "Enviar pelo WhatsApp" do painel
// (envio manual) e com o mesmo conteúdo dos modelos da Meta em docs/whatsapp.md.
import { PAY_HOURS, PIX_KEY, PIX_NAME, REFUND_HOURS, serviceById, type Lang } from './catalog';
import { money } from './deposit';
import { longDateText, toWhatsApp } from './format';
import { hm } from './time';

export type MessageKind = 'confirmation' | 'reminder' | 'moved' | 'cancelled' | 'payment';

export interface MsgAppt {
  date: string;
  start: number;
  service: string;
  name: string;
  phone: string;
  lang?: string;
  deposit_cents?: number;
  deposit?: string;
  /** Link para a cliente ver, mudar ou cancelar a marcação. */
  link?: string;
}

export function messageText(kind: MessageKind, a: MsgAppt): string {
  const lang: Lang = a.lang === 'es' ? 'es' : 'pt';
  const n = a.name.trim().split(/\s+/)[0];
  const s = serviceById(a.service)?.name[lang] ?? a.service;
  const d = longDateText(lang, a.date);
  const t = hm(a.start);
  const v = money(a.deposit_cents ?? 0, lang);
  const extra: Record<Lang, string> = {
    pt: a.deposit === 'refund' ? ` Vamos devolver seu sinal de ${v} pelo Pix.` : a.deposit === 'kept' ? ` Como o cancelamento foi com menos de ${REFUND_HOURS} h, o sinal de ${v} não é devolvido.` : '',
    es: a.deposit === 'refund' ? ` Te devolveremos la seña de ${v} por Pix.` : a.deposit === 'kept' ? ` Como se canceló con menos de ${REFUND_HOURS} h, la seña de ${v} no se devuelve.` : '',
  };
  const T: Record<Lang, Record<MessageKind, string>> = {
    pt: {
      confirmation: `Olá ${n}! Seu horário no Trendy Style está confirmado: ${s} em ${d} às ${t}. Para mudar ou cancelar, é só responder esta mensagem.`,
      reminder: `Olá ${n}! Lembrete: amanhã, ${d}, às ${t}, você tem ${s} no Trendy Style. Se não puder vir, avise por aqui.`,
      moved: `Olá ${n}, seu horário no Trendy Style mudou: agora é ${d} às ${t} (${s}). Qualquer dúvida, é só responder.`,
      cancelled: `Olá ${n}, seu horário de ${s} em ${d} às ${t} no Trendy Style foi cancelado.${extra.pt} Para remarcar, é só responder esta mensagem.`,
      payment: `Olá ${n}! Para garantir seu horário de ${s} em ${d} às ${t}, falta o sinal de ${v} (20%). Pix: ${PIX_KEY} (${PIX_NAME}). Mande o comprovante por aqui em até ${PAY_HOURS} h. O sinal é devolvido se cancelar com pelo menos ${REFUND_HOURS} h de antecedência.`,
    },
    es: {
      confirmation: `¡Hola ${n}! Tu cita en Trendy Style está confirmada: ${s} el ${d} a las ${t}. Para cambiarla o anularla, responde a este mensaje.`,
      reminder: `¡Hola ${n}! Te recordamos que mañana, ${d}, a las ${t}, tienes ${s} en Trendy Style. Si no puedes venir, avísanos por aquí.`,
      moved: `Hola ${n}, tu cita en Trendy Style ha cambiado: ahora es el ${d} a las ${t} (${s}). Cualquier duda, responde a este mensaje.`,
      cancelled: `Hola ${n}, tu cita de ${s} el ${d} a las ${t} en Trendy Style ha sido anulada.${extra.es} Para pedir otra, responde a este mensaje.`,
      payment: `¡Hola ${n}! Para asegurar tu cita de ${s} el ${d} a las ${t}, falta la seña de ${v} (20%). Pix: ${PIX_KEY} (${PIX_NAME}). Envía el comprobante por aquí en un máximo de ${PAY_HOURS} h. La seña se devuelve si cancelas con al menos ${REFUND_HOURS} h de antelación.`,
    },
  };
  const manage = a.link && kind !== 'cancelled'
    ? (lang === 'pt' ? `\n\nPara ver, mudar ou cancelar seu horário: ${a.link}` : `\n\nPara ver, cambiar o anular tu cita: ${a.link}`)
    : '';
  return T[lang][kind] + manage;
}

/** Link que abre o WhatsApp com a mensagem já escrita para a cliente. null se o telefone não servir. */
export function whatsappLink(kind: MessageKind, a: MsgAppt): string | null {
  const to = toWhatsApp(a.phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(messageText(kind, a))}` : null;
}
