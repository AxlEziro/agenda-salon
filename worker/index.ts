import { Hono, type Context, type Next } from 'hono';
import { z } from 'zod';
import { CATEGORIES, HOURS, MAX_DAYS_AHEAD, SERVICES, STAFF, setCatalog, serviceById, staffById, type CategoryId, type HoursMap, type Service } from '../shared/catalog';
import { addDays, isDate, salonNow, slotStarts } from '../shared/time';
import { depositAfterCancel, depositCents, minutesUntil, type DepositState } from '../shared/deposit';
import { newToken, verifyPin } from './pin';
import { onBooked, onChanged, runDaily, type Appt, type NotifyEnv } from './notify';
import { bookableDate, candidates, freeSlots, pickStaff, type Taken } from './slots';

type Env = { Bindings: NotifyEnv; Variables: { staff: string } };

const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

const app = new Hono<Env>().basePath('/api');

const bad = (c: Context, code: string, status: 400 | 401 | 403 | 404 | 409 | 429 = 400) => c.json({ error: code }, status);

/** Horários ocupados num dia: marcações ativas e horários bloqueados (contam como ocupados para todas). */
async function takenOn(db: D1Database, date: string): Promise<Taken[]> {
  const [r, b] = await db.batch<{ staff?: string; start: number }>([
    db.prepare(`SELECT staff, start FROM appointments WHERE date = ? AND status <> 'cancel'`).bind(date),
    db.prepare(`SELECT start FROM blocks WHERE date = ?`).bind(date),
  ]);
  const taken = r.results as Taken[];
  for (const { start } of b.results) {
    const starts = start === -1 ? slotStarts(date) : [start];
    for (const s of starts) for (const p of STAFF) taken.push({ staff: p.id, start: s });
  }
  return taken;
}

/** Lê o catálogo guardado (serviços, preços, horário) e aplica-o a este pedido. */
async function loadCatalog(db: D1Database) {
  const { results } = await db.prepare(`SELECT key, value FROM settings WHERE key IN ('services', 'hours')`).all<{ key: string; value: string }>();
  const get = (k: string) => {
    const v = results.find((r) => r.key === k)?.value;
    return v ? JSON.parse(v) : null;
  };
  setCatalog({ services: get('services'), hours: get('hours') });
}

const newManageToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};

const isConflict = (e: unknown) => String((e as Error)?.message ?? e).includes('UNIQUE');

app.use('*', async (c, next) => {
  await loadCatalog(c.env.DB);
  await next();
});

/* ---------- Público ---------- */

app.get('/catalog', (c) => c.json({ staff: STAFF, services: SERVICES, hours: HOURS, today: salonNow().date, maxDaysAhead: MAX_DAYS_AHEAD }));

const bookable = (id: string) => serviceById(id)?.active !== false;

app.get('/slots', async (c) => {
  const date = c.req.query('date') ?? '';
  const service = c.req.query('service') ?? '';
  const pref = c.req.query('staff') ?? 'any';
  if (!isDate(date) || !serviceById(service)) return bad(c, 'invalid');
  if (!bookable(service)) return c.json({ slots: [] });
  const slots = freeSlots(date, service, pref, await takenOn(c.env.DB, date));
  return c.json({ slots });
});

const phone = z.string().trim().refine((p) => p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 15, 'phone');

const BookingIn = z.object({
  service: z.string(),
  staff: z.string(),
  date: z.string().refine(isDate),
  start: z.number().int(),
  name: z.string().trim().min(2).max(80),
  phone,
  note: z.string().trim().max(300).default(''),
  lang: z.enum(['pt', 'es']).default('pt'),
  /** Foto opcional do design, como data URL JPEG/PNG/WebP já reduzida no navegador. */
  photo: z.string().max(1_400_000).optional(),
  /** Ou um design da galeria do salão. */
  design: z.string().uuid().optional(),
});

const MAX_PHOTO_BYTES = 1_000_000;

/** data:image/jpeg;base64,... -> bytes, ou null se não for uma imagem aceitável. */
export function decodePhoto(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  let bin: string;
  try { bin = atob(m[2]); } catch { return null; }
  if (bin.length > MAX_PHOTO_BYTES) return null;
  return { mime: m[1], bytes: Uint8Array.from(bin, (ch) => ch.charCodeAt(0)) };
}

app.post('/bookings', async (c) => {
  const p = BookingIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  const b = p.data;
  if (!serviceById(b.service) || !bookableDate(b.date)) return bad(c, 'invalid');
  if (!bookable(b.service)) return bad(c, 'not_offered');
  const taken = await takenOn(c.env.DB, b.date);
  const slot = freeSlots(b.date, b.service, b.staff, taken).find((s) => s.start === b.start);
  if (!slot) return bad(c, 'taken', 409);
  const photo = b.photo ? decodePhoto(b.photo) : null;
  if (b.photo && !photo) return bad(c, 'photo');
  if (b.design) {
    const ok = await c.env.DB.prepare(`SELECT 1 FROM designs WHERE id = ? AND active = 1`).bind(b.design).first();
    if (!ok) return bad(c, 'design');
  }
  const staff = b.staff === 'any' ? pickStaff(slot.staff, taken)! : b.staff;
  const id = crypto.randomUUID();
  const token = newManageToken();
  const deposit = depositCents(b.service);
  try {
    const insert = c.env.DB.prepare(
      `INSERT INTO appointments (id, date, start, staff, service, name, phone, note, source, lang, design_id, deposit_cents, deposit, manage_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'web', ?, ?, ?, ?, ?)`,
    ).bind(id, b.date, b.start, staff, b.service, b.name, b.phone, b.note, b.lang, b.design ?? null, deposit, deposit ? 'pending' : 'none', token);
    if (photo) {
      // Na mesma transação: ou fica a marcação com a foto, ou nada.
      await c.env.DB.batch([
        insert,
        c.env.DB.prepare(`INSERT INTO photos (appointment_id, mime, data, created_at) VALUES (?, ?, ?, ?)`).bind(id, photo.mime, photo.bytes, Date.now()),
      ]);
    } else await insert.run();
  } catch (e) {
    if (isConflict(e)) return bad(c, 'taken', 409);
    throw e;
  }
  const appt: Appt = { id, date: b.date, start: b.start, staff, service: b.service, name: b.name, phone: b.phone, status: 'ok', lang: b.lang };
  c.executionCtx.waitUntil(onBooked(c.env, appt, true));
  return c.json({ id, date: b.date, start: b.start, staff, service: b.service, deposit_cents: deposit, token }, 201);
});

/* ---------- Link da cliente: ver, cancelar ou mudar a marcação ---------- */

/** A cliente só pode mudar a data pelo link até 24 h antes (depois, fala com o salão). */
const CLIENT_MOVE_MINUTES = 24 * 60;

type Mine = Appt & { deposit: DepositState; deposit_cents: number; manage_token: string | null };

async function mine(c: Context<Env>, token: string | undefined): Promise<Mine | null> {
  if (!token) return null;
  const a = await c.env.DB.prepare(`SELECT * FROM appointments WHERE id = ?`).bind(c.req.param('id')).first<Mine>();
  return a && a.manage_token && a.manage_token === token ? a : null;
}

const view = (a: Mine) => {
  const left = minutesUntil(a.date, a.start);
  return {
    id: a.id, date: a.date, start: a.start, service: a.service, staff: a.staff, name: a.name, status: a.status, lang: a.lang,
    deposit: a.deposit, deposit_cents: a.deposit_cents,
    canCancel: a.status === 'ok' && left > 0,
    canMove: a.status === 'ok' && left >= CLIENT_MOVE_MINUTES,
  };
};

app.get('/my/:id', async (c) => {
  const a = await mine(c, c.req.query('t'));
  return a ? c.json(view(a)) : bad(c, 'not_found', 404);
});

app.post('/my/:id/cancel', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const a = await mine(c, body?.t);
  if (!a) return bad(c, 'not_found', 404);
  if (!view(a).canCancel) return bad(c, 'too_late');
  const deposit = depositAfterCancel(a.deposit, a.date, a.start);
  await c.env.DB.prepare(
    `UPDATE appointments SET status = 'cancel', deposit = ?, client_action = 'cancel', client_action_at = datetime('now') WHERE id = ? AND status = 'ok'`,
  ).bind(deposit, a.id).run();
  c.executionCtx.waitUntil(onChanged(c.env, { ...a, status: 'cancel' }, 'cancelled'));
  return c.json(view({ ...a, status: 'cancel', deposit }));
});

const MoveIn = z.object({ t: z.string(), date: z.string().refine(isDate), start: z.number().int() });

app.post('/my/:id/move', async (c) => {
  const p = MoveIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  const a = await mine(c, p.data.t);
  if (!a) return bad(c, 'not_found', 404);
  if (!view(a).canMove) return bad(c, 'too_late');
  const taken = (await takenOn(c.env.DB, p.data.date)).filter((x) => !(p.data.date === a.date && x.start === a.start && x.staff === a.staff));
  const slot = freeSlots(p.data.date, a.service, 'any', taken).find((s) => s.start === p.data.start);
  if (!slot) return bad(c, 'taken', 409);
  const staff = slot.staff.includes(a.staff) ? a.staff : pickStaff(slot.staff, taken)!;
  try {
    await c.env.DB.prepare(
      `UPDATE appointments SET date = ?, start = ?, staff = ?, client_action = 'move', client_action_at = datetime('now') WHERE id = ?`,
    ).bind(p.data.date, p.data.start, staff, a.id).run();
  } catch (e) {
    if (isConflict(e)) return bad(c, 'taken', 409);
    throw e;
  }
  const next = { ...a, date: p.data.date, start: p.data.start, staff };
  c.executionCtx.waitUntil(onChanged(c.env, next, 'moved'));
  return c.json(view(next));
});

/* ---------- Acesso do pessoal ---------- */

// ---------- Galeria de designs (pública para ver) ----------

app.get('/designs', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, category, title FROM designs WHERE active = 1 ORDER BY created_at DESC`,
  ).all<{ id: string; category: string; title: string }>();
  return c.json({ designs: results });
});

app.get('/designs/:id', async (c) => {
  const row = await c.env.DB.prepare(`SELECT mime, data FROM designs WHERE id = ?`)
    .bind(c.req.param('id'))
    .first<{ mime: string; data: ArrayBuffer | number[] }>();
  if (!row) return bad(c, 'not_found', 404);
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  // O id muda a cada foto nova, por isso o navegador pode guardar a imagem muito tempo.
  return new Response(bytes, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable' } });
});

app.post('/login', async (c) => {
  const p = z.object({ staff: z.string(), pin: z.string().regex(/^\d{4,6}$/) }).safeParse(await c.req.json().catch(() => null));
  if (!p.success || !staffById(p.data.staff)) return bad(c, 'pin', 401);
  const { staff, pin } = p.data;
  const db = c.env.DB;
  const since = Date.now() - LOCK_MINUTES * 60_000;
  const fails = await db.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE staff = ? AND at > ?`).bind(staff, since).first<{ n: number }>();
  if ((fails?.n ?? 0) >= MAX_FAILURES) return bad(c, 'locked', 429);
  const row = await db.prepare(`SELECT hash FROM staff_pins WHERE staff = ?`).bind(staff).first<{ hash: string }>();
  if (!row || !(await verifyPin(pin, row.hash))) {
    await db.prepare(`INSERT INTO login_failures (staff, at) VALUES (?, ?)`).bind(staff, Date.now()).run();
    return bad(c, 'pin', 401);
  }
  const token = newToken();
  await db.batch([
    db.prepare(`DELETE FROM login_failures WHERE staff = ?`).bind(staff),
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(Date.now()),
    db.prepare(`INSERT INTO sessions (token, staff, expires_at) VALUES (?, ?, ?)`).bind(token, staff, Date.now() + SESSION_DAYS * 86_400_000),
  ]);
  return c.json({ token, staff });
});

async function auth(c: Context<Env>, next: Next) {
  const token = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? '';
  const row = token
    ? await c.env.DB.prepare(`SELECT staff FROM sessions WHERE token = ? AND expires_at > ?`).bind(token, Date.now()).first<{ staff: string }>()
    : null;
  if (!row || !staffById(row.staff)) return bad(c, 'auth', 401);
  c.set('staff', row.staff);
  await next();
}

async function adminOnly(c: Context<Env>, next: Next) {
  if (!staffById(c.get('staff'))?.admin) return bad(c, 'forbidden', 403);
  await next();
}

app.use('/staff/*', auth);

app.post('/staff/logout', async (c) => {
  const token = c.req.header('Authorization')!.replace(/^Bearer /, '');
  await c.env.DB.prepare(`DELETE FROM sessions WHERE token = ?`).bind(token).run();
  return c.json({ ok: true });
});

app.get('/staff/me', (c) => c.json({ staff: c.get('staff') }));

/** Agenda de um dia. A administradora vê todas; as outras profissionais, se houver, só a própria. */
/** Agenda de um dia, ou de vários (days=7 para a semana), com os horários bloqueados. */
app.get('/staff/agenda', async (c) => {
  const date = c.req.query('date') ?? '';
  const days = Math.min(Math.max(+(c.req.query('days') ?? 1) || 1, 1), 7);
  if (!isDate(date)) return bad(c, 'invalid');
  const to = addDays(date, days - 1);
  const me = c.get('staff');
  const admin = staffById(me)!.admin;
  const sql = `SELECT id, date, start, staff, service, name, phone, note, source, status, lang, created_at, design_id, deposit_cents, deposit,
                      ${admin ? 'manage_token,' : ''} client_action,
                      EXISTS (SELECT 1 FROM photos p WHERE p.appointment_id = appointments.id) AS has_photo
               FROM appointments
               WHERE date BETWEEN ? AND ? AND status <> 'cancel' ${admin ? '' : 'AND staff = ?'} ORDER BY date, start`;
  const st = c.env.DB.prepare(sql);
  const [r, b] = await c.env.DB.batch([
    admin ? st.bind(date, to) : st.bind(date, to, me),
    c.env.DB.prepare(`SELECT date, start FROM blocks WHERE date BETWEEN ? AND ? ORDER BY date, start`).bind(date, to),
  ]);
  return c.json({ appointments: r.results, blocks: b.results });
});

/** Avisos para a administradora: sinais a devolver e o que as clientes mudaram pelo link. */
app.get('/staff/notices', adminOnly, async (c) => {
  const [refunds, actions] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT id, date, start, service, name, phone, lang, deposit_cents, deposit FROM appointments WHERE deposit = 'refund' ORDER BY date, start`),
    c.env.DB.prepare(
      `SELECT id, date, start, service, name, phone, lang, status, client_action, client_action_at FROM appointments
       WHERE client_action IS NOT NULL AND client_action_at >= datetime('now', '-7 days') ORDER BY client_action_at DESC LIMIT 20`,
    ),
  ]);
  return c.json({ refunds: refunds.results, actions: actions.results });
});

/* ---------- Bloquear horários ---------- */

const BlockIn = z.object({ date: z.string().refine(isDate), start: z.number().int().min(-1).max(1439) });

app.post('/staff/blocks', adminOnly, async (c) => {
  const p = BlockIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  await c.env.DB.prepare(`INSERT OR IGNORE INTO blocks (date, start) VALUES (?, ?)`).bind(p.data.date, p.data.start).run();
  return c.json({ ok: true }, 201);
});

app.delete('/staff/blocks', adminOnly, async (c) => {
  const p = BlockIn.safeParse({ date: c.req.query('date'), start: +(c.req.query('start') ?? NaN) });
  if (!p.success) return bad(c, 'invalid');
  await c.env.DB.prepare(`DELETE FROM blocks WHERE date = ? AND start = ?`).bind(p.data.date, p.data.start).run();
  return c.json({ ok: true });
});

/* ---------- Catálogo editável ---------- */

const ServiceIn = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  cat: z.enum(Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]]),
  name: z.object({ pt: z.string().trim().min(1).max(60), es: z.string().trim().min(1).max(60) }),
  price: z.number().min(0).max(100_000).nullable().optional(),
  active: z.boolean().default(true),
  info: z.object({ pt: z.string().trim().max(80), es: z.string().trim().max(80) }).optional(),
});
const Minute = z.number().int().min(0).max(1440).multipleOf(30);
const SettingsIn = z.object({
  services: z.array(ServiceIn).min(1).max(60),
  hours: z.record(z.string().regex(/^[0-6]$/), z.tuple([Minute, Minute]).refine(([a, b]) => a < b).nullable()),
});

app.put('/staff/settings', adminOnly, async (c) => {
  const p = SettingsIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  const ids = new Set(p.data.services.map((s) => s.id));
  if (ids.size !== p.data.services.length) return bad(c, 'invalid');
  const all = STAFF.map((s) => s.id);
  const services: Service[] = p.data.services.map((s) => ({ ...s, price: s.price ?? undefined, by: all }));
  // Um serviço que já existia nunca desaparece (há marcações com ele): fica só desativado.
  for (const old of SERVICES) if (!ids.has(old.id)) services.push({ ...old, active: false });
  const hours: HoursMap = {};
  for (const [k, v] of Object.entries(p.data.hours)) if (v) hours[+k] = v;
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('services', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(services)),
    c.env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('hours', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(hours)),
  ]);
  setCatalog({ services, hours });
  return c.json({ services: SERVICES, hours: HOURS });
});

/** Foto de referência de uma marcação (só para quem pode ver essa marcação). */
app.get('/staff/photo/:id', async (c) => {
  const me = c.get('staff');
  const row = await c.env.DB.prepare(
    `SELECT p.mime, p.data, a.staff FROM photos p JOIN appointments a ON a.id = p.appointment_id WHERE p.appointment_id = ?`,
  )
    .bind(c.req.param('id'))
    .first<{ mime: string; data: ArrayBuffer | number[]; staff: string }>();
  if (!row || (!staffById(me)!.admin && row.staff !== me)) return bad(c, 'not_found', 404);
  const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
  return new Response(bytes, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=3600' } });
});

/** Últimas reservas feitas pela web (as próximas, ainda por atender). */
app.get('/staff/recent', async (c) => {
  const me = c.get('staff');
  const admin = staffById(me)!.admin;
  const sql = `SELECT id, date, start, staff, service, name, created_at FROM appointments
               WHERE source = 'web' AND status = 'ok' AND date >= ? ${admin ? '' : 'AND staff = ?'} ORDER BY created_at DESC LIMIT 8`;
  const st = c.env.DB.prepare(sql);
  const today = salonNow().date;
  const r = await (admin ? st.bind(today) : st.bind(today, me)).all();
  return c.json({ appointments: r.results });
});

const DesignIn = z.object({
  category: z.enum(Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]]),
  title: z.string().trim().max(60).default(''),
  photo: z.string().max(1_400_000),
});

app.post('/staff/designs', adminOnly, async (c) => {
  const parsed = DesignIn.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return bad(c, 'invalid');
  const photo = decodePhoto(parsed.data.photo);
  if (!photo) return bad(c, 'photo');
  const id = crypto.randomUUID();
  await c.env.DB.prepare(`INSERT INTO designs (id, category, title, mime, data, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(id, parsed.data.category, parsed.data.title, photo.mime, photo.bytes, Date.now())
    .run();
  return c.json({ id, category: parsed.data.category, title: parsed.data.title }, 201);
});

app.delete('/staff/designs/:id', adminOnly, async (c) => {
  await c.env.DB.prepare(`UPDATE designs SET active = 0 WHERE id = ?`).bind(c.req.param('id')).run();
  return c.json({ ok: true });
});

const ApptIn = z.object({
  service: z.string(),
  staff: z.string(),
  date: z.string().refine(isDate),
  start: z.number().int(),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).default(''),
  note: z.string().trim().max(300).default(''),
});

function validSlot(a: { service: string; staff: string; date: string; start: number }): string | null {
  if (!staffById(a.staff)) return 'invalid';
  if (!candidates(a.service, a.staff).length) return 'not_offered';
  if (!slotStarts(a.date).includes(a.start)) return 'closed';
  return null;
}

app.post('/staff/appointments', adminOnly, async (c) => {
  const p = ApptIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  const a = p.data;
  const err = validSlot(a);
  if (err) return bad(c, err);
  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(
      `INSERT INTO appointments (id, date, start, staff, service, name, phone, note, source, manage_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'salon', ?)`,
    )
      .bind(id, a.date, a.start, a.staff, a.service, a.name, a.phone, a.note, newManageToken())
      .run();
  } catch (e) {
    if (isConflict(e)) return bad(c, 'taken', 409);
    throw e;
  }
  // Marcação feita no salão: só a confirmação à cliente (se deixou telefone).
  c.executionCtx.waitUntil(onBooked(c.env, { ...a, id, status: 'ok', lang: 'pt' }, false));
  return c.json({ id }, 201);
});

const PatchIn = z.object({
  status: z.enum(['ok', 'done', 'miss', 'cancel']).optional(),
  date: z.string().refine(isDate).optional(),
  start: z.number().int().optional(),
  staff: z.string().optional(),
  /** A administradora marca o sinal como recebido ou devolvido. */
  deposit: z.enum(['pending', 'paid', 'refunded']).optional(),
});

/** Mudar o estado ou mover a marcação (outro dia, hora ou profissional). */
app.patch('/staff/appointments/:id', adminOnly, async (c) => {
  const p = PatchIn.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return bad(c, 'invalid');
  const cur = await c.env.DB.prepare(`SELECT * FROM appointments WHERE id = ?`).bind(c.req.param('id')).first<Appt & { deposit: DepositState; deposit_cents: number }>();
  if (!cur) return bad(c, 'not_found', 404);
  const next = { ...cur, ...p.data };
  // Ao cancelar: sinal pago -> devolver (24 h antes ou mais) ou fica com o salão.
  if (next.status === 'cancel' && cur.status !== 'cancel') next.deposit = depositAfterCancel(cur.deposit, cur.date, cur.start);
  // Desfazer o cancelamento: o sinal volta ao que era.
  if (cur.status === 'cancel' && next.status !== 'cancel' && !p.data.deposit) {
    next.deposit = cur.deposit === 'refund' || cur.deposit === 'kept' ? 'paid' : cur.deposit === 'none' && cur.deposit_cents ? 'pending' : cur.deposit;
  }
  const moved = next.date !== cur.date || next.start !== cur.start || next.staff !== cur.staff;
  if (moved) {
    const err = validSlot(next);
    if (err) return bad(c, err);
  }
  try {
    await c.env.DB.prepare(`UPDATE appointments SET status = ?, date = ?, start = ?, staff = ?, deposit = ? WHERE id = ?`)
      .bind(next.status, next.date, next.start, next.staff, next.deposit, cur.id)
      .run();
  } catch (e) {
    if (isConflict(e)) return bad(c, 'taken', 409);
    throw e;
  }
  if (next.status === 'cancel' && cur.status !== 'cancel') c.executionCtx.waitUntil(onChanged(c.env, next, 'cancelled'));
  else if (moved && next.status !== 'cancel') c.executionCtx.waitUntil(onChanged(c.env, next, 'moved'));
  return c.json({ ok: true, deposit: next.deposit });
});

app.notFound((c) => bad(c, 'not_found', 404));
app.onError((e, c) => {
  console.error(e);
  return c.json({ error: 'server' }, 500);
});

export default {
  fetch: app.fetch,
  // Tarefa diária (ver "triggers" em wrangler.jsonc): lembretes de amanhã e resumo para a Yinalvis.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runDaily(env));
  },
} satisfies ExportedHandler<Env['Bindings']>;

// Exportado para testes.
export { app };
