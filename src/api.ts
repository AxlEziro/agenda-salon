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
  deposit?: 'none' | 'pending' | 'paid' | 'refund' | 'refunded' | 'kept';
  created_at: string;
}
export interface FreeSlot {
  start: number;
  staff: string[];
}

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
  slots: (date: string, service: string, staff: string) => call<{ slots: FreeSlot[] }>('GET', '/slots' + q({ date, service, staff })).then((r) => r.slots),
  book: (b: { service: string; staff: string; date: string; start: number; name: string; phone: string; note: string; lang: string; photo?: string; design?: string }) =>
    call<{ id: string; date: string; start: number; staff: string; service: string; deposit_cents: number }>('POST', '/bookings', b),
  login: (staff: string, pin: string) => call<{ token: string; staff: string }>('POST', '/login', { staff, pin }),
  me: () => call<{ staff: string }>('GET', '/staff/me').then((r) => r.staff),
  logout: () => call('POST', '/staff/logout'),
  agenda: (date: string) => call<{ appointments: Appointment[] }>('GET', '/staff/agenda' + q({ date })).then((r) => r.appointments),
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
