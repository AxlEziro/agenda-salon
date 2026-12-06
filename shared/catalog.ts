// Catálogo do salão. Na fase 3 isto passa para a base de dados e fica editável no painel.
export type Lang = 'pt' | 'es';
export type Text = Record<Lang, string>;
export type CategoryId = 'hair' | 'color' | 'nails' | 'wax' | 'skin';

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
}

export const SALON_NAME = 'Viviana Crispin';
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

export const STAFF: Staff[] = [
  { id: 'vi', name: 'Viviana', role: { pt: 'Cabelo, depilação e pele · dona', es: 'Peluquería, depilación y piel · dueña' }, color: '#b02e56', admin: true },
  { id: 'my', name: 'Mayara', role: { pt: 'Cabelo e massoterapia', es: 'Peluquería y masoterapia' }, color: '#7a5c2e', admin: false },
  { id: 'yi', name: 'Yinalvis', role: { pt: 'Unhas e sobrancelhas', es: 'Uñas y cejas' }, color: '#2f6f6c', admin: false },
];

export const CATEGORIES: Record<CategoryId, Text> = {
  hair: { pt: 'Cabelo', es: 'Peluquería' },
  color: { pt: 'Coloração', es: 'Color' },
  nails: { pt: 'Mãos e pés', es: 'Manos y pies' },
  wax: { pt: 'Depilação', es: 'Depilación' },
  skin: { pt: 'Estética', es: 'Estética' },
};

export const SERVICES: Service[] = [
  { id: 'corte', cat: 'hair', name: { pt: 'Corte', es: 'Corte' }, by: ['vi', 'my'] },
  { id: 'sela', cat: 'hair', name: { pt: 'Selagem capilar', es: 'Sellante capilar' }, by: ['vi', 'my'] },
  { id: 'color', cat: 'color', name: { pt: 'Coloração', es: 'Coloración' }, by: ['vi'] },
  { id: 'luzes', cat: 'color', name: { pt: 'Luzes', es: 'Iluminaciones' }, by: ['vi'] },
  { id: 'bala', cat: 'color', name: { pt: 'Balayage', es: 'Balayage' }, by: ['vi'] },
  { id: 'mani', cat: 'nails', name: { pt: 'Manicure', es: 'Manicura' }, by: ['yi'] },
  { id: 'pedi', cat: 'nails', name: { pt: 'Pedicure', es: 'Pedicura' }, by: ['yi'] },
  { id: 'manipedi', cat: 'nails', name: { pt: 'Manicure e pedicure', es: 'Manicura y pedicura' }, by: ['yi'] },
  { id: 'deprosto', cat: 'wax', name: { pt: 'Depilação facial', es: 'Depilación de rostro' }, by: ['vi'] },
  { id: 'depcorpo', cat: 'wax', name: { pt: 'Depilação corporal', es: 'Depilación de cuerpo' }, by: ['vi'] },
  { id: 'sobr', cat: 'skin', name: { pt: 'Sobrancelhas', es: 'Cejas' }, by: ['yi'] },
  { id: 'limp', cat: 'skin', name: { pt: 'Limpeza de pele', es: 'Limpieza de piel' }, by: ['vi'] },
  { id: 'maso', cat: 'skin', name: { pt: 'Massoterapia', es: 'Masoterapia' }, by: ['my'] },
];

export const staffById = (id: string) => STAFF.find((s) => s.id === id);
export const serviceById = (id: string) => SERVICES.find((s) => s.id === id);
