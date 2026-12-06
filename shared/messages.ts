// Textos dos avisos para a cliente. Usados pelos botões "Enviar pelo WhatsApp" do painel
// (envio manual) e com o mesmo conteúdo dos modelos da Meta em docs/whatsapp.md.
import { serviceById, type Lang } from './catalog';
import { longDateText, toWhatsApp } from './format';
import { hm } from './time';

export type MessageKind = 'confirmation' | 'reminder' | 'moved' | 'cancelled';

export interface MsgAppt {
  date: string;
  start: number;
  service: string;
  name: string;
  phone: string;
  lang?: string;
}

export function messageText(kind: MessageKind, a: MsgAppt): string {
  const lang: Lang = a.lang === 'es' ? 'es' : 'pt';
  const n = a.name.trim().split(/\s+/)[0];
  const s = serviceById(a.service)?.name[lang] ?? a.service;
  const d = longDateText(lang, a.date);
  const t = hm(a.start);
  const T: Record<Lang, Record<MessageKind, string>> = {
    pt: {
      confirmation: `Olá ${n}! Seu horário no Trendy Style está confirmado: ${s} em ${d} às ${t}. Para mudar ou cancelar, é só responder esta mensagem.`,
      reminder: `Olá ${n}! Lembrete: amanhã, ${d}, às ${t}, você tem ${s} no Trendy Style. Se não puder vir, avise por aqui.`,
      moved: `Olá ${n}, seu horário no Trendy Style mudou: agora é ${d} às ${t} (${s}). Qualquer dúvida, é só responder.`,
      cancelled: `Olá ${n}, seu horário de ${s} em ${d} às ${t} no Trendy Style foi cancelado. Para remarcar, é só responder esta mensagem.`,
    },
    es: {
      confirmation: `¡Hola ${n}! Tu cita en Trendy Style está confirmada: ${s} el ${d} a las ${t}. Para cambiarla o anularla, responde a este mensaje.`,
      reminder: `¡Hola ${n}! Te recordamos que mañana, ${d}, a las ${t}, tienes ${s} en Trendy Style. Si no puedes venir, avísanos por aquí.`,
      moved: `Hola ${n}, tu cita en Trendy Style ha cambiado: ahora es el ${d} a las ${t} (${s}). Cualquier duda, responde a este mensaje.`,
      cancelled: `Hola ${n}, tu cita de ${s} el ${d} a las ${t} en Trendy Style ha sido anulada. Para pedir otra, responde a este mensaje.`,
    },
  };
  return T[lang][kind];
}

/** Link que abre o WhatsApp com a mensagem já escrita para a cliente. null se o telefone não servir. */
export function whatsappLink(kind: MessageKind, a: MsgAppt): string | null {
  const to = toWhatsApp(a.phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(messageText(kind, a))}` : null;
}
