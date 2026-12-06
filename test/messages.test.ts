import { describe, expect, it } from 'vitest';
import { messageText, whatsappLink } from '../shared/messages';

const A = { date: '2026-12-08', start: 600, service: 'mani', name: 'Maria Souza', phone: '(18) 99123-4567', lang: 'pt' };

describe('mensagens manuais pelo WhatsApp', () => {
  it('lembrete em português', () => {
    expect(messageText('reminder', A)).toBe(
      'Olá Maria! Lembrete: amanhã, terça-feira, 8 de dezembro, às 10:00, você tem Manicure tradicional no Trendy Style. Se não puder vir, avise por aqui.',
    );
  });

  it('confirmação em espanhol para quem reservou em espanhol', () => {
    expect(messageText('confirmation', { ...A, lang: 'es' })).toContain('el martes 8 de diciembre a las 10:00');
  });

  it('link wa.me com o número internacional e o texto codificado', () => {
    const link = whatsappLink('cancelled', A)!;
    expect(link.startsWith('https://wa.me/5518991234567?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toBe(messageText('cancelled', A));
  });

  it('sem telefone não há link', () => {
    expect(whatsappLink('reminder', { ...A, phone: '' })).toBeNull();
  });
});
