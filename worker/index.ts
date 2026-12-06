import { Hono, type Context, type Next } from 'hono';
import { z } from 'zod';
import { CATEGORIES, MAX_DAYS_AHEAD, SERVICES, STAFF, serviceById, staffById, type CategoryId } from '../shared/catalog';
import { isDate, salonNow, slotStarts } from '../shared/time';
import { depositAfterCancel, depositCents, type DepositState } from '../shared/deposit';
import { newToken, verifyPin } from './pin';
import { onBooked, onChanged, runDaily, type Appt, type NotifyEnv } from './notify';
import { bookableDate, candidates, freeSlots, pickStaff, type Taken } from './slots';

type Env = { Bindings: NotifyEnv; Variables: { staff: string } };

const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

const app = new Hono<Env>().basePath('/api');

const bad = (c: Context, code: string, status: 400 | 401 | 403 | 404 | 409 | 429 = 400) => c.json({ error: code }, status);

async function takenOn(db: D1Database, date: string): Promise<Taken[]> {
  const r = await db.prepare(`SELECT staff, start FROM appointments WHERE date = ? AND status <> 'cancel'`).bind(date).all<Taken>();
  return r.results;
}

const isConflict = (e: unknown) => String((e as Error)?.message ?? e).includes('UNIQUE');

/* ---------- Público ---------- */

app.get('/catalog', (c) => c.json({ staff: STAFF, services: SERVICES, today: salonNow().date, maxDaysAhead: MAX_DAYS_AHEAD }));

app.get('/slots', async (c) => {
  const date = c.req.query('date') ?? '';
  const service = c.req.query('service') ?? '';
  const pref = c.req.query('staff') ?? 'any';
  if (!isDate(date) || !serviceById(service)) return bad(c, 'invalid');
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
  const deposit = depositCents(b.service);
  try {
    const insert = c.env.DB.prepare(
      `INSERT INTO appointments (id, date, start, staff, service, name, phone, note, source, lang, design_id, deposit_cents, deposit)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'web', ?, ?, ?, ?)`,
    ).bind(id, b.date, b.start, staff, b.service, b.name, b.phone, b.note, b.lang, b.design ?? null, deposit, deposit ? 'pending' : 'none');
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
  return c.json({ id, date: b.date, start: b.start, staff, service: b.service, deposit_cents: deposit }, 201);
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
app.get('/staff/agenda', async (c) => {
  const date = c.req.query('date') ?? '';
  if (!isDate(date)) return bad(c, 'invalid');
  const me = c.get('staff');
  const admin = staffById(me)!.admin;
  const sql = `SELECT id, date, start, staff, service, name, phone, note, source, status, lang, created_at, design_id, deposit_cents, deposit,
                      EXISTS (SELECT 1 FROM photos p WHERE p.appointment_id = appointments.id) AS has_photo
               FROM appointments
               WHERE date = ? AND status <> 'cancel' ${admin ? '' : 'AND staff = ?'} ORDER BY start`;
  const st = c.env.DB.prepare(sql);
  const r = await (admin ? st.bind(date) : st.bind(date, me)).all();
  return c.json({ appointments: r.results });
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
      `INSERT INTO appointments (id, date, start, staff, service, name, phone, note, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'salon')`,
    )
      .bind(id, a.date, a.start, a.staff, a.service, a.name, a.phone, a.note)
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
