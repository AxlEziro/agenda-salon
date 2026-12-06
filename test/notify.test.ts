import { describe, expect, it } from 'vitest';
import { longDateText, toWhatsApp } from '../shared/format';
import { cancelled, confirmation, moved, newBookingForStaff, reminder, summaryForStaff, type Appt } from '../worker/notify';
import { requestBody } from '../worker/whatsapp';

const A: Appt = { id: 'a1', date: '2026-12-08', start: 600, staff: 'yi', service: 'cilext', name: 'Maria Souza', phone: '(18) 99123-4567', status: 'ok', lang: 'pt' };

describe('números de WhatsApp', () => {
  it('acrescenta o 55 aos números brasileiros com DDD', () => {
    expect(toWhatsApp('(18) 99123-4567')).toBe('5518991234567');
    expect(toWhatsApp('18 3623-4567')).toBe('551836234567');
  });
  it('mantém números internacionais', () => {
    expect(toWhatsApp('+34 612 345 678')).toBe('34612345678');
    expect(toWhatsApp('0034612345678')).toBe('34612345678');
    expect(toWhatsApp('+55 18 92001-9745')).toBe('5518920019745');
  });
  it('rejeita números curtos ou vazios', () => {
    expect(toWhatsApp('')).toBeNull();
    expect(toWhatsApp('12345')).toBeNull();
  });
});

describe('datas por extenso', () => {
  it('em português e espanhol', () => {
    expect(longDateText('pt', '2026-12-08')).toBe('terça-feira, 8 de dezembro');
    expect(longDateText('es', '2026-12-08')).toBe('martes 8 de diciembre');
  });
});

describe('mensagens', () => {
  it('confirmação à cliente no idioma em que reservou', () => {
    expect(confirmation(A)).toEqual({
      to: '5518991234567',
      template: 'trendy_confirmacao',
      lang: 'pt',
      params: ['Maria', 'Extensão de cílios', 'terça-feira, 8 de dezembro', '10:00'],
    });
    expect(confirmation({ ...A, lang: 'es' })!.params).toEqual(['Maria', 'Extensión de pestañas', 'martes 8 de diciembre', '10:00']);
  });

  it('lembrete, mudança e cancelamento', () => {
    expect(reminder(A)!.template).toBe('trendy_lembrete');
    expect(reminder(A)!.params).toEqual(['Maria', 'terça-feira, 8 de dezembro', '10:00', 'Extensão de cílios']);
    expect(moved(A)!.template).toBe('trendy_alteracao');
    expect(cancelled(A)!.template).toBe('trendy_cancelamento');
  });

  it('sem telefone válido não há mensagem para a cliente', () => {
    expect(confirmation({ ...A, phone: '' })).toBeNull();
  });

  it('aviso e resumo para a Yinalvis', () => {
    expect(newBookingForStaff(A, '5518920019745')!.params).toEqual(['Maria Souza', 'Extensão de cílios', 'terça-feira, 8 de dezembro', '10:00', '(18) 99123-4567']);
    expect(newBookingForStaff(A, undefined)).toBeNull();
    const s = summaryForStaff('2026-12-08', [A, { ...A, id: 'a2', start: 420, name: 'Ana Lima', service: 'mani' }], '5518920019745')!;
    expect(s.params).toEqual(['terça-feira, 8 de dezembro', '2', '10:00 Maria (Extensão de cílios); 07:00 Ana (Manicure tradicional)']);
    expect(summaryForStaff('2026-12-08', [], '5518920019745')).toBeNull();
  });

  it('pedido à Cloud API no formato de template', () => {
    const body = requestBody({ to: '5518991234567', template: 'trendy_lembrete', lang: 'es', params: ['Ana\nLima'] });
    expect(body.template.language.code).toBe('es');
    expect(body.template.components[0].parameters[0].text).toBe('Ana Lima');
  });
});

describe('envio à Cloud API', () => {
  it('sem token não envia nada', async () => {
    const { sendTemplate } = await import('../worker/whatsapp');
    expect(await sendTemplate({}, { to: '5518991234567', template: 'trendy_lembrete', lang: 'pt', params: [] })).toEqual({ status: 'skipped' });
  });

  it('com token chama o endpoint certo e reporta erros', async () => {
    const { sendTemplate } = await import('../worker/whatsapp');
    const calls: [string, RequestInit][] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(calls.length === 1 ? '{}' : '{"error":"x"}', { status: calls.length === 1 ? 200 : 400 });
    }) as typeof fetch;
    try {
      const env = { WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '123' };
      const m = { to: '5518991234567', template: 'trendy_lembrete' as const, lang: 'pt' as const, params: ['a'] };
      expect(await sendTemplate(env, m)).toEqual({ status: 'sent' });
      expect(calls[0][0]).toBe('https://graph.facebook.com/v26.0/123/messages');
      expect((calls[0][1].headers as Record<string, string>).Authorization).toBe('Bearer tok');
      expect((await sendTemplate(env, m)).status).toBe('failed');
    } finally {
      globalThis.fetch = real;
    }
  });
});
