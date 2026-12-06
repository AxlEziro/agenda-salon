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
    const s = freeSlots(TUE, 'corte', 'any', [], NOW);
    expect(s).toHaveLength(9);
    expect(s[0].staff).toEqual(['vi', 'my']);
  });

  it('tira a profissional ocupada e mantém a outra', () => {
    const s = freeSlots(TUE, 'corte', 'any', [{ staff: 'vi', start: 420 }], NOW);
    expect(s[0]).toEqual({ start: 420, staff: ['my'] });
  });

  it('com preferência, some o horário se ela estiver ocupada', () => {
    const s = freeSlots(TUE, 'corte', 'vi', [{ staff: 'vi', start: 420 }], NOW);
    expect(s.find((x) => x.start === 420)).toBeUndefined();
  });

  it('não oferece profissional que não faz o serviço', () => {
    expect(freeSlots(TUE, 'mani', 'vi', [], NOW)).toEqual([]);
    expect(freeSlots(TUE, 'mani', 'any', [], NOW)[0].staff).toEqual(['yi']);
  });

  it('hoje exige pelo menos 1 hora de antecedência', () => {
    const now = new Date('2026-12-08T13:10:00Z'); // terça 10:10 em São Paulo
    expect(freeSlots(TUE, 'corte', 'any', [], now)[0].start).toBe(12 * 60);
  });

  it('não aceita datas passadas nem a mais de 30 dias', () => {
    expect(freeSlots('2026-12-05', 'corte', 'any', [], NOW)).toEqual([]);
    expect(freeSlots(addDays('2026-12-07', 32), 'corte', 'any', [], NOW)).toEqual([]);
  });

  it('"sem preferência" escolhe quem tem menos marcações no dia', () => {
    expect(pickStaff(['vi', 'my'], [{ staff: 'vi', start: 480 }])).toBe('my');
    expect(pickStaff([], [])).toBeNull();
  });
});

describe('catálogo e traduções', () => {
  it('todos os serviços têm profissional', () => {
    for (const s of SERVICES) expect(s.by.every((id) => STAFF.some((x) => x.id === id)) && s.by.length > 0).toBe(true);
  });

  it('só a Viviana administra', () => {
    expect(STAFF.filter((s) => s.admin).map((s) => s.id)).toEqual(['vi']);
  });

  it('português e espanhol têm as mesmas chaves', () => {
    expect(Object.keys(DICTS.es).sort()).toEqual(Object.keys(DICTS.pt).sort());
  });
});
