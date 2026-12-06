import { describe, expect, it } from 'vitest';
import { depositAfterCancel, depositCents, minutesUntil, money, payOverdue, refundable } from '../shared/deposit';
import { SERVICES } from '../shared/catalog';

// 2026-12-08 10:00 em São Paulo = 13:00 UTC
const at = (iso: string) => new Date(iso);

describe('sinal', () => {
  it('20% do preço, só com chave Pix e preço', () => {
    const s = SERVICES[0];
    const old = s.price;
    s.price = 60;
    expect(depositCents(s.id, 'chave')).toBe(1200);
    expect(depositCents(s.id, '')).toBe(0);
    s.price = undefined;
    expect(depositCents(s.id, 'chave')).toBe(0);
    s.price = old;
  });
  it('formata em reais', () => {
    expect(money(1250)).toBe('R$ 12,50');
  });
  it('devolve só com 24 h ou mais', () => {
    const now = at('2026-12-08T13:00:00Z'); // ter 10:00 no salão
    expect(minutesUntil('2026-12-09', 600, now)).toBe(1440);
    expect(refundable('2026-12-09', 600, now)).toBe(true);
    expect(refundable('2026-12-09', 599, now)).toBe(false);
    expect(depositAfterCancel('paid', '2026-12-10', 420, now)).toBe('refund');
    expect(depositAfterCancel('paid', '2026-12-08', 900, now)).toBe('kept');
    expect(depositAfterCancel('pending', '2026-12-08', 900, now)).toBe('none');
    expect(depositAfterCancel('none', '2026-12-08', 900, now)).toBe('none');
  });
  it('prazo para pagar', () => {
    const now = at('2026-12-08T13:00:00Z');
    expect(payOverdue('2026-12-08 10:59:00', now)).toBe(true);
    expect(payOverdue('2026-12-08 11:30:00', now)).toBe(false);
  });
});
