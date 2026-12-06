// Envio de mensagens de modelo (templates) pela WhatsApp Cloud API da Meta.
// Sem WHATSAPP_TOKEN configurado, nada é enviado: só fica registado como "skipped".

export interface WhatsAppEnv {
  /** Segredo: token de utilizador de sistema da Meta (wrangler secret put WHATSAPP_TOKEN). */
  WHATSAPP_TOKEN?: string;
  /** ID do número de envio (não é segredo). */
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_API_VERSION?: string;
}

export type Template =
  | 'trendy_confirmacao'
  | 'trendy_lembrete'
  | 'trendy_alteracao'
  | 'trendy_cancelamento'
  | 'trendy_novo_agendamento'
  | 'trendy_resumo_amanha';

export interface Outgoing {
  to: string;
  template: Template;
  lang: 'pt' | 'es';
  params: string[];
}

export type SendResult = { status: 'sent' } | { status: 'skipped' } | { status: 'failed'; error: string };

const LANG_CODE = { pt: 'pt_BR', es: 'es' } as const;

/** Corpo do pedido à Cloud API (exportado para testes). */
export function requestBody(m: Outgoing) {
  return {
    messaging_product: 'whatsapp',
    to: m.to,
    type: 'template',
    template: {
      name: m.template,
      language: { code: LANG_CODE[m.lang] },
      components: [
        {
          type: 'body',
          // A Meta não aceita quebras de linha nem tabs nos parâmetros.
          parameters: m.params.map((text) => ({ type: 'text', text: text.replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').slice(0, 1000) })),
        },
      ],
    },
  };
}

export async function sendTemplate(env: WhatsAppEnv, m: Outgoing): Promise<SendResult> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    console.log('[whatsapp] não configurado, aviso não enviado:', m.template);
    return { status: 'skipped' };
  }
  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v26.0'}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody(m)),
    });
    if (r.ok) return { status: 'sent' };
    const text = await r.text();
    return { status: 'failed', error: `${r.status} ${text.slice(0, 500)}` };
  } catch (e) {
    return { status: 'failed', error: String(e).slice(0, 500) };
  }
}
