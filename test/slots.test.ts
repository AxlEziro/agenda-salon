import { describe, expect, it } from 'vitest';
import { SERVICES, STAFF } from '../shared/catalog';
import { addDays, salonNow, slotStarts, weekday } from '../shared/time';
import { DICTS } from '../src/i18n';
import { freeSlots, pickStaff } from '../worker/slots';

// Segunda-feira, 7 de dezembro de 2026, 10:00 em São Paulo (13:00 UTC).
const NOW = new Date('2026-12-07T13:00:00Z');
const TUE = '2026-12-08';

describe('horário do salão', () => {
  it('abre de terça a sábado, das 7h às 16h, em blocos de 1 hora', () => {
    expect(weekday(TUE)).toBe(2);
    expect(slotStarts(TUE)).toEqual([420, 480, 540, 600, 660, 720, 780, 840, 900]);
    expect(slotStarts('2026-12-07')).toEqual([]); // segunda
    expect(slotStarts('2026-12-13')).toEqual([]); // domingo
  });

  it('usa a hora de São Paulo e não a do servidor', () => {
    expect(salonNow(new Date('2026-12-08T02:30:00Z'))).toEqual({ date: '2026-12-07', minutes: 23 * 60 + 30 });
  });
});

describe('horários livres', () => {
  it('mostra todos os horários quando o dia está vazio', () => {
    const s = freeSlots(TUE, 'mani', 'any', [], NOW);
    expect(s).toHaveLength(9);
    expect(s[0].staff).toEqual(['yi']);
  });

  it('tira o horário já ocupado', () => {
    const s = freeSlots(TUE, 'cilext', 'any', [{ staff: 'yi', start: 420 }], NOW);
    expect(s.find((x) => x.start === 420)).toBeUndefined();
    expect(s).toHaveLength(8);
  });

  it('não oferece profissional que não existe ou não faz o serviço', () => {
    expect(freeSlots(TUE, 'mani', 'vi', [], NOW)).toEqual([]);
    expect(freeSlots(TUE, 'corte', 'any', [], NOW)).toEqual([]);
  });

  it('não aceita reserva online para o próprio dia, só a partir de amanhã', () => {
    const tueMorning = new Date('2026-12-08T09:30:00Z'); // terça 06:30 em São Paulo, antes de abrir
    expect(freeSlots(TUE, 'mani', 'any', [], tueMorning)).toEqual([]);
    const monLate = new Date('2026-12-08T02:59:00Z'); // segunda 23:59 em São Paulo
    expect(freeSlots(TUE, 'mani', 'any', [], monLate)).toHaveLength(9);
    const tueMidnight = new Date('2026-12-08T03:00:00Z'); // terça 00:00 em São Paulo
    expect(freeSlots(TUE, 'mani', 'any', [], tueMidnight)).toEqual([]);
  });

  it('não aceita datas passadas nem a mais de 30 dias', () => {
    expect(freeSlots('2026-12-05', 'mani', 'any', [], NOW)).toEqual([]);
    expect(freeSlots(addDays('2026-12-07', 32), 'mani', 'any', [], NOW)).toEqual([]);
  });

  it('"sem preferência" escolhe quem tem menos marcações no dia', () => {
    expect(pickStaff(['a', 'b'], [{ staff: 'a', start: 480 }])).toBe('b');
    expect(pickStaff([], [])).toBeNull();
  });
});

describe('catálogo e traduções', () => {
  it('unhas, sobrancelhas, cílios e combos, todos feitos pela Yinalvis e com preço', () => {
    expect(new Set(SERVICES.map((s) => s.cat))).toEqual(new Set(['nails', 'brows', 'lashes', 'combos']));
    for (const s of SERVICES) expect(s.price).toBeGreaterThan(0);
    for (const s of SERVICES) expect(s.by).toEqual(['yi']);
  });

  it('a Yinalvis é a única profissional e administra a agenda', () => {
    expect(STAFF.map((s) => [s.id, s.admin])).toEqual([['yi', true]]);
  });

  it('português e espanhol têm as mesmas chaves', () => {
    expect(Object.keys(DICTS.es).sort()).toEqual(Object.keys(DICTS.pt).sort());
  });
});
