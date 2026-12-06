import type { HoursMap, Service } from '../shared/catalog';
export interface Appointment {
  id: string;
  date: string;
  start: number;
  staff: string;
  service: string;
  name: string;
  phone: string;
  note: string;
  source: 'web' | 'salon';
  status: 'ok' | 'done' | 'miss' | 'cancel';
  lang?: string;
  has_photo?: number;
  design_id?: string | null;
  deposit_cents?: number;
  manage_token?: string | null;
  client_action?: 'cancel' | 'move' | null;
  deposit?: 'none' | 'pending' | 'paid' | 'refund' | 'refunded' | 'kept';
  created_at: string;
}
export interface FreeSlot {
  start: number;
  staff: string[];
}

export interface Block { date: string; start: number }
export interface Notices {
  refunds: (Pick<Appointment, 'id' | 'date' | 'start' | 'service' | 'name' | 'phone' | 'lang' | 'deposit_cents' | 'deposit'>)[];
  actions: (Pick<Appointment, 'id' | 'date' | 'start' | 'service' | 'name' | 'phone' | 'lang' | 'status' | 'client_action'> & { client_action_at: string })[];
}
export interface MyAppt {
  id: string; date: string; start: number; service: string; staff: string; name: string; status: Appointment['status']; lang: string;
  deposit: NonNullable<Appointment['deposit']>; deposit_cents: number; canCancel: boolean; canMove: boolean;
}

/** Link que a cliente usa para ver, mudar ou cancelar a marcação. */
export const manageUrl = (id: string, token?: string | null) => (token ? `${location.origin}/#/c/${id}.${token}` : undefined);

export interface Design { id: string; category: string; title: string }

/** Endereço da imagem de um design (pública). */
export const designUrl = (id: string) => '/api/designs/' + id;

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

const TOKEN_KEY = 'agenda-token';
export const session = {
  get token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token: string | null) {
    try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* sem armazenamento */ }
  },
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = 'Bearer ' + session.token;
  const r = await fetch('/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((data as { error?: string }).error ?? 'server', r.status);
  return data as T;
}

const q = (o: Record<string, string>) => '?' + new URLSearchParams(o).toString();

export const api = {
  today: () => call<{ today: string }>('GET', '/catalog').then((r) => r.today),
  catalog: () => call<{ services: Service[]; hours: HoursMap }>('GET', '/catalog'),
  saveSettings: (s: { services: Service[]; hours: Record<string, [number, number] | null> }) =>
    call<{ services: Service[]; hours: HoursMap }>('PUT', '/staff/settings', s),
  my: (id: string, t: string) => call<MyAppt>('GET', '/my/' + id + q({ t })),
  myCancel: (id: string, t: string) => call<MyAppt>('POST', '/my/' + id + '/cancel', { t }),
  myMove: (id: string, t: string, date: string, start: number) => call<MyAppt>('POST', '/my/' + id + '/move', { t, date, start }),
  notices: () => call<Notices>('GET', '/staff/notices'),
  block: (date: string, start: number) => call('POST', '/staff/blocks', { date, start }),
  unblock: (date: string, start: number) => call('DELETE', '/staff/blocks' + q({ date, start: String(start) })),
  slots: (date: string, service: string, staff: string) => call<{ slots: FreeSlot[] }>('GET', '/slots' + q({ date, service, staff })).then((r) => r.slots),
  book: (b: { service: string; staff: string; date: string; start: number; name: string; phone: string; note: string; lang: string; photo?: string; design?: string }) =>
    call<{ id: string; date: string; start: number; staff: string; service: string; deposit_cents: number; token: string }>('POST', '/bookings', b),
  login: (staff: string, pin: string) => call<{ token: string; staff: string }>('POST', '/login', { staff, pin }),
  me: () => call<{ staff: string }>('GET', '/staff/me').then((r) => r.staff),
  logout: () => call('POST', '/staff/logout'),
  agenda: (date: string) => call<{ appointments: Appointment[] }>('GET', '/staff/agenda' + q({ date })).then((r) => r.appointments),
  agendaRange: (date: string, days: number) => call<{ appointments: Appointment[]; blocks: Block[] }>('GET', '/staff/agenda' + q({ date, days: String(days) })),
  recent: () => call<{ appointments: Appointment[] }>('GET', '/staff/recent').then((r) => r.appointments),
  create: (a: { service: string; staff: string; date: string; start: number; name: string; phone: string; note: string }) =>
    call<{ id: string }>('POST', '/staff/appointments', a),
  photo: async (id: string) => {
    const r = await fetch('/api/staff/photo/' + id, { headers: { Authorization: 'Bearer ' + session.token } });
    if (!r.ok) throw new ApiError('photo', r.status);
    return URL.createObjectURL(await r.blob());
  },
  designs: () => call<{ designs: Design[] }>('GET', '/designs').then((r) => r.designs),
  addDesign: (d: { category: string; title: string; photo: string }) => call<Design>('POST', '/staff/designs', d),
  removeDesign: (id: string) => call('DELETE', '/staff/designs/' + id),
  update: (id: string, p: Partial<Pick<Appointment, 'status' | 'date' | 'start' | 'staff'>> & { deposit?: 'pending' | 'paid' | 'refunded' }) => call<{ ok: true; deposit: Appointment['deposit'] }>('PATCH', '/staff/appointments/' + id, p),
};
