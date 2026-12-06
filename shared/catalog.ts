// Catálogo do salão. Estes são os valores iniciais: a administradora pode mudar serviços, preços
// e horário no painel (ficam na tabela settings) e setCatalog() substitui-os aqui em todo o lado.
export type Lang = 'pt' | 'es';
export type Text = Record<Lang, string>;
export type CategoryId = 'nails' | 'brows' | 'lashes' | 'combos';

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
  /** Nota curta para a cliente (ex.: "a cada 21 dias"). */
  info?: Text;
  /** false = já não aparece para agendar (as marcações antigas continuam a funcionar). */
  active?: boolean;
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
/** Horas que a cliente tem para pagar o sinal (confirmado pelo Alex). */
export const PAY_HOURS = 1;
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
  combos: { pt: 'Combos com desconto', es: 'Combos con descuento' },
};

// Serviços e preços (R$) passados pelo Alex em 2026-12-06. A Yinalvis pode mudá-los no painel.
export const SERVICES: Service[] = [
  { id: 'mani', cat: 'nails', name: { pt: 'Manicure tradicional', es: 'Manicura tradicional' }, by: ['yi'], price: 30 },
  { id: 'gel', cat: 'nails', name: { pt: 'Esmaltação em gel', es: 'Esmaltado en gel' }, by: ['yi'], price: 60 },
  { id: 'blind', cat: 'nails', name: { pt: 'Blindagem', es: 'Blindaje' }, by: ['yi'], price: 70 },
  { id: 'f1', cat: 'nails', name: { pt: 'Alongamento com molde F1', es: 'Alargamiento con molde F1' }, by: ['yi'], price: 130 },
  { id: 'f1man', cat: 'nails', name: { pt: 'Manutenção do molde F1', es: 'Mantenimiento del molde F1' }, by: ['yi'], price: 90, info: { pt: 'A cada 21 dias', es: 'Cada 21 días' } },
  { id: 'fibra', cat: 'nails', name: { pt: 'Alongamento em fibra', es: 'Alargamiento en fibra' }, by: ['yi'], price: 140 },
  { id: 'fibraman', cat: 'nails', name: { pt: 'Manutenção da fibra', es: 'Mantenimiento de la fibra' }, by: ['yi'], price: 100, info: { pt: 'A cada 21 dias', es: 'Cada 21 días' } },
  { id: 'pedi', cat: 'nails', name: { pt: 'Pedicure tradicional', es: 'Pedicura tradicional' }, by: ['yi'], price: 35 },
  { id: 'pedispa', cat: 'nails', name: { pt: 'Pedicure spa', es: 'Pedicura spa' }, by: ['yi'], price: 70 },
  { id: 'pedigel', cat: 'nails', name: { pt: 'Pedicure em gel', es: 'Pedicura en gel' }, by: ['yi'], price: 60 },
  { id: 'sobr', cat: 'brows', name: { pt: 'Design de sobrancelhas', es: 'Diseño de cejas' }, by: ['yi'], price: 35, info: { pt: 'Design + depilação + pigmentação', es: 'Diseño + depilación + pigmentación' } },
  { id: 'lamin', cat: 'brows', name: { pt: 'Laminação de sobrancelhas', es: 'Laminado de cejas' }, by: ['yi'], price: 70, info: { pt: 'Laminação + design + depilação + pigmentação', es: 'Laminado + diseño + depilación + pigmentación' } },
  { id: 'cilext', cat: 'lashes', name: { pt: 'Extensão de cílios', es: 'Extensión de pestañas' }, by: ['yi'], price: 150 },
  { id: 'cilman', cat: 'lashes', name: { pt: 'Manutenção de cílios', es: 'Mantenimiento de pestañas' }, by: ['yi'], price: 90 },
  { id: 'cillift', cat: 'lashes', name: { pt: 'Lifting de cílios', es: 'Lifting de pestañas' }, by: ['yi'], price: 70 },
  { id: 'manipedi', cat: 'combos', name: { pt: 'Pé e mão tradicional', es: 'Pies y manos tradicional' }, by: ['yi'], price: 60 },
  { id: 'c-f1-pgel', cat: 'combos', name: { pt: 'Alongamento molde F1 + pé em gel', es: 'Alargamiento molde F1 + pies en gel' }, by: ['yi'], price: 180 },
  { id: 'c-f1-pe', cat: 'combos', name: { pt: 'Alongamento molde F1 + pedicure tradicional', es: 'Alargamiento molde F1 + pedicura tradicional' }, by: ['yi'], price: 160 },
  { id: 'c-fib-pgel', cat: 'combos', name: { pt: 'Alongamento em fibra + pé em gel', es: 'Alargamiento en fibra + pies en gel' }, by: ['yi'], price: 190 },
  { id: 'c-fib-pe', cat: 'combos', name: { pt: 'Alongamento em fibra + pedicure tradicional', es: 'Alargamiento en fibra + pedicura tradicional' }, by: ['yi'], price: 170 },
  { id: 'c-pm-sobr', cat: 'combos', name: { pt: 'Pé e mão tradicional + sobrancelhas', es: 'Pies y manos tradicional + cejas' }, by: ['yi'], price: 90 },
  { id: 'c-cil-sobr', cat: 'combos', name: { pt: 'Extensão de cílios + sobrancelhas', es: 'Extensión de pestañas + cejas' }, by: ['yi'], price: 170 },
  { id: 'c-lift-sobr', cat: 'combos', name: { pt: 'Lifting + sobrancelhas', es: 'Lifting + cejas' }, by: ['yi'], price: 100 },
];

export const staffById = (id: string) => STAFF.find((s) => s.id === id);
export const serviceById = (id: string) => SERVICES.find((s) => s.id === id);

/** Horário por dia da semana, como guardado: chaves '0'..'6', null = fechado. */
export type HoursMap = Partial<Record<number, [number, number]>>;

export const DEFAULT_SERVICES: Service[] = SERVICES.map((s) => ({ ...s }));
export const DEFAULT_HOURS: HoursMap = { ...HOURS };

/** Serviços que se podem agendar agora. */
export const activeServices = () => SERVICES.filter((s) => s.active !== false);

/** Troca o catálogo em uso (no navegador e no Worker) pelo que está guardado na base de dados. */
export function setCatalog(c: { services?: Service[] | null; hours?: HoursMap | null }) {
  const services = c.services?.length ? c.services : DEFAULT_SERVICES;
  SERVICES.splice(0, SERVICES.length, ...services.map((s) => ({ ...s, by: s.by?.length ? s.by : STAFF.map((x) => x.id) })));
  const hours = c.hours ?? DEFAULT_HOURS;
  for (const k of Object.keys(HOURS)) delete HOURS[+k];
  for (const [k, v] of Object.entries(hours)) if (v) HOURS[+k] = v;
}
