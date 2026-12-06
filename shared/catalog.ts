// Catálogo do salão. Na fase 3 isto passa para a base de dados e fica editável no painel.
export type Lang = 'pt' | 'es';
export type Text = Record<Lang, string>;
export type CategoryId = 'nails' | 'brows' | 'lashes';

export interface Staff {
  id: string;
  name: string;
  role: Text;
  color: string;
  admin: boolean;
}

export interface Service {
  id: string;
  cat: CategoryId;
  name: Text;
  by: string[];
  /** Preço em reais. Sem preço = sem sinal para esse serviço. */
  price?: number;
}

export const SALON_NAME = 'Trendy Style';
export const TIME_ZONE = 'America/Sao_Paulo';

/** Cada horário ocupa um bloco fixo de 60 minutos (suposição até termos durações reais). */
export const SLOT_MINUTES = 60;
/** Online só se reserva até à meia-noite da véspera: o primeiro dia possível é amanhã. */
export const MIN_DAYS_AHEAD = 1;
/** Até quantos dias à frente se pode reservar online. */
export const MAX_DAYS_AHEAD = 30;

/** Horário por dia da semana (0 = domingo), em minutos desde a meia-noite: [abertura, fecho]. */
export const HOURS: Partial<Record<number, [number, number]>> = {
  2: [420, 960],
  3: [420, 960],
  4: [420, 960],
  5: [420, 960],
  6: [420, 960],
};

/* ---------- Sinal (20% por Pix) ---------- */
/** Percentagem do preço que se paga para garantir o horário. */
export const DEPOSIT_PERCENT = 20;
/** Horas que a cliente tem para pagar o sinal (proposta do Claude, por confirmar). */
export const PAY_HOURS = 2;
/** O sinal é devolvido se a cliente cancelar com pelo menos estas horas de antecedência. */
export const REFUND_HOURS = 24;
/** Chave Pix do salão. É o telefone do salão (dado pelo Alex). Vazia = sinal desligado. */
export const PIX_KEY = '+5518920019745';
/** Nome que aparece no Pix, para a cliente conferir. */
export const PIX_NAME = 'Trendy Style';
/** WhatsApp do salão, para a cliente mandar o comprovante. */
export const SALON_WHATSAPP = '5518920019745';

export const STAFF: Staff[] = [
  { id: 'yi', name: 'Yinalvis', role: { pt: 'Unhas, sobrancelhas e cílios · dona', es: 'Uñas, cejas y pestañas · dueña' }, color: '#b02e56', admin: true },
];

export const CATEGORIES: Record<CategoryId, Text> = {
  nails: { pt: 'Unhas', es: 'Uñas' },
  brows: { pt: 'Sobrancelhas', es: 'Cejas' },
  lashes: { pt: 'Cílios', es: 'Pestañas' },
};

// Serviços confirmados pelo Alex (2026-12-06). Preços: pendentes (o Alex vai passar).
export const SERVICES: Service[] = [
  { id: 'mani', cat: 'nails', name: { pt: 'Manicure', es: 'Manicura' }, by: ['yi'] },
  { id: 'pedi', cat: 'nails', name: { pt: 'Pedicure', es: 'Pedicura' }, by: ['yi'] },
  { id: 'manipedi', cat: 'nails', name: { pt: 'Manicure e pedicure', es: 'Manicura y pedicura' }, by: ['yi'] },
  { id: 'sobr', cat: 'brows', name: { pt: 'Design de sobrancelhas', es: 'Diseño de cejas' }, by: ['yi'] },
  { id: 'cilext', cat: 'lashes', name: { pt: 'Extensão de cílios', es: 'Extensión de pestañas' }, by: ['yi'] },
  { id: 'cilman', cat: 'lashes', name: { pt: 'Manutenção de cílios', es: 'Mantenimiento de pestañas' }, by: ['yi'] },
  { id: 'cillift', cat: 'lashes', name: { pt: 'Lifting de cílios', es: 'Lifting de pestañas' }, by: ['yi'] },
];

export const staffById = (id: string) => STAFF.find((s) => s.id === id);
export const serviceById = (id: string) => SERVICES.find((s) => s.id === id);
