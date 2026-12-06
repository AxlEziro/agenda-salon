import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { CATEGORIES, HOURS, SERVICES, STAFF, serviceById, setCatalog, staffById, type CategoryId, type Service } from '../shared/catalog';
import { whatsappLink, type MessageKind } from '../shared/messages';
import { addDays, hm, openHours, salonNow, slotStarts, weekday } from '../shared/time';
import { api, ApiError, designUrl, manageUrl, session, type Appointment, type Block, type Design, type Notices } from './api';
import { catalogChanged } from './App';
import { shrinkPhoto } from './photo';
import { money, payOverdue } from '../shared/deposit';
import { cap, longDate, useT, type Dict } from './i18n';

export default function Panel() {
  const [me, setMe] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!session.token) return setMe(null);
    api.me().then(setMe, () => { session.set(null); setMe(null); });
  }, []);

  if (me === undefined) return null;
  if (!me) return <Login onIn={setMe} />;
  return <Day me={me} onOut={() => { api.logout().catch(() => {}); session.set(null); setMe(null); }} />;
}

function Login({ onIn }: { onIn: (s: string) => void }) {
  const { t } = useT();
  const [who, setWho] = useState(STAFF[0].id);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api.login(who, pin);
      session.set(r.token);
      onIn(r.staff);
    } catch (x) {
      setErr(x instanceof ApiError && x.code === 'locked' ? t.errLocked : t.errPin);
      setPin('');
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420 }}>
      <h3>{t.login}</h3>
      <p className="note">{t.loginText}</p>
      {STAFF.length > 1 && <div className="chips">
        {STAFF.map((s) => (
          <button key={s.id} className="chip" aria-pressed={s.id === who} onClick={() => { setWho(s.id); setErr(''); }}>
            <i className="dot" style={{ background: s.color }} />{s.name}
          </button>
        ))}
      </div>}
      <form onSubmit={submit}>
        <label htmlFor="pin">{t.pin}</label>
        <input id="pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus />
        <button className="btn wide" disabled={pin.length < 4}>{t.enter}</button>
        <p className="err" role="alert">{err}</p>
      </form>
    </div>
  );
}

const errText = (t: Dict, x: unknown) => {
  const code = x instanceof ApiError ? x.code : 'server';
  return ({ taken: t.errSlotTaken, not_offered: t.errNotOffered, closed: t.errClosed } as Record<string, string>)[code] ?? t.errServer;
};

type Dialog = { kind: 'new'; staff: string; start: number; date?: string } | { kind: 'appt'; a: Appointment } | { kind: 'designs' } | { kind: 'settings' } | null;

const isBlocked = (blocks: Block[], date: string, start: number) => blocks.some((b) => b.date === date && (b.start === -1 || b.start === start));
/** Segunda-feira da semana de uma data. */
const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));
const withLink = <T extends Appointment>(a: T) => ({ ...a, link: manageUrl(a.id, a.manage_token) });

function Day({ me, onOut }: { me: string; onOut: () => void }) {
  const { t, lang } = useT();
  const admin = !!staffById(me)?.admin;
  const today = salonNow().date;
  const [date, setDate] = useState(today);
  const [appts, setAppts] = useState<Appointment[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [notices, setNotices] = useState<Notices | null>(null);
  const weekStart = mondayOf(date);
  const [recent, setRecent] = useState<Appointment[]>([]);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void; link?: string | null } | null>(null);
  const [tomorrowAppts, setTomorrowAppts] = useState<Appointment[]>([]);
  const tomorrow = addDays(today, 1);

  const load = useCallback(() => {
    (view === 'day' ? api.agendaRange(date, 1) : api.agendaRange(weekStart, 7)).then(
      (r) => { setAppts(r.appointments); setBlocks(r.blocks); },
      () => { setAppts([]); setBlocks([]); },
    );
    if (admin) api.notices().then(setNotices, () => setNotices(null));
    api.recent().then(setRecent, () => setRecent([]));
    if (admin) api.agenda(tomorrow).then(setTomorrowAppts, () => setTomorrowAppts([]));
  }, [date, admin, tomorrow, view, weekStart]);
  useEffect(load, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 12000);
    return () => clearTimeout(id);
  }, [toast]);

  const visible = admin ? STAFF : STAFF.filter((s) => s.id === me);
  const starts = slotStarts(date);
  const capacity = starts.length * visible.length;
  const dayBlocked = blocks.some((b) => b.date === date && b.start === -1);

  async function setStatus(a: Appointment, status: Appointment['status']) {
    const prev = a.status;
    const r = await api.update(a.id, { status });
    setDialog(null);
    load();
    const v = money(a.deposit_cents ?? 0, lang);
    const dep = r.deposit === 'refund' ? ' · ' + t.toastRefund(v) : r.deposit === 'kept' ? ' · ' + t.toastKept(v) : '';
    setToast({
      msg: `${a.name}: ${t.statuses[status]}${status === 'cancel' ? dep : ''}`,
      link: status === 'cancel' ? whatsappLink('cancelled', { ...a, deposit: r.deposit }) : null,
      undo: () => api.update(a.id, { status: prev }).then(load, () => setToast({ msg: t.errSlotTaken })),
    });
  }

  return (
    <>
      <div className="bar">
        <div className="nav2">
          <button className="sq" aria-label={t.prevDay} onClick={() => setDate(addDays(date, view === 'day' ? -1 : -7))}>‹</button>
          <button className="sq" aria-label={t.nextDay} onClick={() => setDate(addDays(date, view === 'day' ? 1 : 7))}>›</button>
          <h2>{view === 'day' ? cap(longDate(t, lang, date)) : t.weekOf(longDate(t, lang, weekStart))}</h2>
          {date !== today && <button className="btn ghost" onClick={() => setDate(today)}>{t.today}</button>}
          <div className="seg small" role="tablist">
            <button role="tab" aria-selected={view === 'day'} onClick={() => setView('day')}>{t.viewDay}</button>
            <button role="tab" aria-selected={view === 'week'} onClick={() => setView('week')}>{t.viewWeek}</button>
          </div>
        </div>
        {view === 'day' && <div className="stats">
          <div><b>{appts.length}</b>{t.appts}</div>
          <div><b>{capacity ? Math.round((appts.length / capacity) * 100) : 0} %</b>{t.occupied}</div>
        </div>}
        <div className="nav2">
          <span className="note" style={{ margin: 0 }}>{t.hello}, {staffById(me)!.name}</span>
          <button className="btn ghost" onClick={onOut}>{t.logout}</button>
          {admin && view === 'day' && starts.length > 0 && !dayBlocked && <button className="btn" onClick={() => setDialog({ kind: 'new', staff: me, start: starts[0] })}>{t.newAppt}</button>}
          {admin && view === 'day' && starts.length > 0 && (
            <button className="btn ghost" onClick={() => (dayBlocked ? api.unblock(date, -1) : api.block(date, -1)).then(load)}>{dayBlocked ? t.unblockDay : t.blockDay}</button>
          )}
        </div>
      </div>

      <div className="panel">
        <div>
          {view === 'week' ? (
            <Week start={weekStart} appts={appts} blocks={blocks} admin={admin} me={me} onOpen={setDialog} onDay={(d) => { setDate(d); setView('day'); }} onUnblock={(d, s) => api.unblock(d, s).then(load)} />
          ) : !openHours(date) ? (
            <div className="empty">{t.closedDay}</div>
          ) : (<>
            {dayBlocked && <div className="banner">{t.dayBlocked}</div>}
            <div className="scroll">
              <div className="grid" style={{ gridTemplateColumns: `56px repeat(${visible.length}, minmax(140px, 1fr))` }}>
                <div className="gh" />
                {visible.map((s) => (
                  <div key={s.id} className="gh">
                    <i className="dot" style={{ background: s.color }} />
                    <span>{s.name}<small>{s.role[lang]}</small></span>
                  </div>
                ))}
                {starts.map((start) => (
                  <Row key={start} date={date} start={start} staff={visible.map((s) => s.id)} appts={appts} blocks={blocks} admin={admin} onOpen={setDialog} onUnblock={(s) => api.unblock(date, s).then(load)} />
                ))}
              </div>
            </div>
          </>)}
        </div>
        <div>
          <div className="card">
            <h3>{t.recentWeb}</h3>
            {recent.length ? (
              <ul className="list">
                {recent.map((a) => {
                  const d = new Date(a.date + 'T12:00:00Z');
                  return (
                    <li key={a.id}>
                      <time>{d.getUTCDate()} {t.months[d.getUTCMonth()].slice(0, 3)} · {hm(a.start)}</time>
                      <span>{a.name}<br /><small>{serviceById(a.service)?.name[lang]} · {staffById(a.staff)?.name}</small></span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="note">{t.noRecent}</p>
            )}
          </div>
          {admin && notices && <NoticesCard n={notices} onChanged={load} />}
          {admin && <Reminders appts={tomorrowAppts} />}
          {admin && (
            <div className="card">
              <h3>{t.settingsTitle}</h3>
              <p className="note">{t.settingsHint}</p>
              <button className="btn ghost" onClick={() => setDialog({ kind: 'settings' })}>{t.settingsTitle}</button>
            </div>
          )}
          {admin && (
            <div className="card">
              <h3>{t.designsTitle}</h3>
              <p className="note">{t.designsHint}</p>
              <button className="btn ghost" onClick={() => setDialog({ kind: 'designs' })}>{t.designsManage}</button>
            </div>
          )}
          <div className="card">
            <h3>{t.howTo}</h3>
            <p className="note" style={{ margin: 0 }}>{admin ? t.howAdmin : t.howViewer}</p>
          </div>
        </div>
      </div>

      {dialog?.kind === 'new' && (
        <NewDialog date={dialog.date ?? date} staff={dialog.staff} start={dialog.start} onClose={() => setDialog(null)} onSaved={(d) => { setDialog(null); setDate(d); load(); }} />
      )}
      {dialog?.kind === 'designs' && <DesignsDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'appt' && (
        <ApptDialog a={dialog.a} admin={admin} onChanged={load} onClose={() => setDialog(null)} onStatus={setStatus} onMoved={(m) => { setDialog(null); load(); setToast({ msg: `${m.name}: ${hm(m.start)}`, link: whatsappLink('moved', withLink(m)) }); }} />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.link && <a className="tlink" href={toast.link} target="_blank" rel="noopener noreferrer" onClick={() => setToast(null)}>{t.waNotify}</a>}
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}>{t.undo}</button>}
        </div>
      )}
    </>
  );
}

function Row({ date, start, staff, appts, blocks, admin, onOpen, onUnblock }: {
  date: string; start: number; staff: string[]; appts: Appointment[]; blocks: Block[]; admin: boolean; onOpen: (d: Dialog) => void; onUnblock: (start: number) => void;
}) {
  const { t } = useT();
  return (
    <>
      <div className="tc">{hm(start)}</div>
      {staff.map((s) => {
        const a = appts.find((x) => x.staff === s && x.start === start && x.date === date);
        const blocked = isBlocked(blocks, date, start);
        const color = staffById(s)!.color;
        return (
          <div key={s} className="cell">
            {a ? (
              <ApptButton a={a} color={color} onOpen={onOpen} />
            ) : blocked ? (
              <button className="blk" disabled={!admin || blocks.some((b) => b.date === date && b.start === -1)} title={admin ? t.unblock : undefined} onClick={() => onUnblock(start)}>{t.blocked}</button>
            ) : admin ? (
              <button className="add" aria-label={`${t.newAppt} ${hm(start)} ${staffById(s)!.name}`} onClick={() => onOpen({ kind: 'new', staff: s, start })}>+</button>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function ApptButton({ a, color, onOpen }: { a: Appointment; color: string; onOpen: (d: Dialog) => void }) {
  const { t, lang } = useT();
  return (
    <button className={'ap ' + (a.status === 'done' ? 'done' : a.status === 'miss' ? 'miss' : '')} style={{ background: color }} onClick={() => onOpen({ kind: 'appt', a })}>
      {a.source === 'web' && <span className="tag">{t.web}</span>}
      {a.deposit === 'pending' && <span className="tag warn">{t.depTag}</span>}
      {a.client_action === 'move' && <span className="tag">↻</span>}
      <b>{a.has_photo || a.design_id ? '📷 ' : ''}{a.name}</b>
      {serviceById(a.service)?.name[lang]}
    </button>
  );
}

/** Vista semanal: uma coluna por dia aberto (segunda a domingo), uma linha por horário. */
function Week({ start, appts, blocks, admin, me, onOpen, onDay, onUnblock }: {
  start: string; appts: Appointment[]; blocks: Block[]; admin: boolean; me: string;
  onOpen: (d: Dialog) => void; onDay: (date: string) => void; onUnblock: (date: string, start: number) => void;
}) {
  const { t } = useT();
  const today = salonNow().date;
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => openHours(d) || appts.some((a) => a.date === d));
  const rows = [...new Set(days.flatMap((d) => slotStarts(d)))].sort((a, b) => a - b);
  if (!days.length) return <div className="empty">{t.closedDay}</div>;
  return (
    <div className="scroll">
      <div className="grid week" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(120px, 1fr))` }}>
        <div className="gh" />
        {days.map((d) => {
          const dd = new Date(d + 'T12:00:00Z');
          const whole = blocks.some((b) => b.date === d && b.start === -1);
          return (
            <button key={d} className={'gh dayh' + (d === today ? ' now' : '')} onClick={() => onDay(d)}>
              <span>{t.dow[dd.getUTCDay()]} {dd.getUTCDate()}<small>{whole ? t.blocked : `${appts.filter((a) => a.date === d).length} ${t.appts}`}</small></span>
            </button>
          );
        })}
        {rows.map((s) => (
          <Fragment key={s}>
            <div className="tc">{hm(s)}</div>
            {days.map((d) => {
              const here = appts.filter((a) => a.date === d && a.start === s);
              const valid = slotStarts(d).includes(s);
              return (
                <div key={d} className="cell">
                  {here.length ? here.map((a) => <ApptButton key={a.id} a={a} color={staffById(a.staff)?.color ?? '#888'} onOpen={onOpen} />)
                    : !valid ? null
                    : isBlocked(blocks, d, s) ? (
                      <button className="blk" disabled={!admin || blocks.some((b) => b.date === d && b.start === -1)} onClick={() => onUnblock(d, s)}>{t.blocked}</button>
                    ) : admin && d >= today ? (
                      <button className="add" aria-label={`${t.newAppt} ${d} ${hm(s)}`} onClick={() => onOpen({ kind: 'new', staff: me, start: s, date: d })}>+</button>
                    ) : null}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** Sinais a devolver e mudanças feitas pelas clientes pelo link. */
function NoticesCard({ n, onChanged }: { n: Notices; onChanged: () => void }) {
  const { t, lang } = useT();
  const short = (d: string, s: number) => {
    const dd = new Date(d + 'T12:00:00Z');
    return `${dd.getUTCDate()} ${t.months[dd.getUTCMonth()].slice(0, 3)} · ${hm(s)}`;
  };
  if (!n.refunds.length && !n.actions.length) return null;
  return (
    <div className="card">
      <h3>{t.noticesTitle}</h3>
      {n.refunds.length > 0 && <>
        <div className="cat">{t.refundsTitle}</div>
        <ul className="list">
          {n.refunds.map((a) => (
            <li key={a.id}>
              <span><b>{a.name}</b> · {money(a.deposit_cents ?? 0, lang)}<br /><small>{a.phone} · {short(a.date, a.start)}</small></span>
              <button className="btn ghost small" onClick={() => api.update(a.id, { deposit: 'refunded' }).then(onChanged)}>{t.depRefunded}</button>
            </li>
          ))}
        </ul>
      </>}
      {n.actions.length > 0 && <>
        <div className="cat">{t.actionsTitle}</div>
        <ul className="list">
          {n.actions.map((a) => (
            <li key={a.id}>
              <span><b>{a.name}</b> {a.client_action === 'cancel' ? t.actCancel : t.actMove} {short(a.date, a.start)}<br /><small>{serviceById(a.service)?.name[lang]}</small></span>
            </li>
          ))}
        </ul>
      </>}
    </div>
  );
}

const HOUR_OPTIONS = Array.from({ length: (22 - 5) * 2 + 1 }, (_, i) => 300 + i * 30);

/** Serviços, preços e horário do salão, editáveis pela administradora. */
function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT();
  const [tab, setTab] = useState<'services' | 'hours'>('services');
  const [services, setServices] = useState<Service[]>(() => SERVICES.map((s) => ({ ...s, active: s.active !== false })));
  const [hours, setHours] = useState<Record<number, [number, number] | null>>(() =>
    Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((w) => [w, HOURS[w] ?? null])),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cats = Object.keys(CATEGORIES) as CategoryId[];

  const upd = (i: number, p: Partial<Service>) => setServices((xs) => xs.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const add = () => setServices((xs) => [...xs, { id: 's' + Date.now().toString(36), cat: 'nails', name: { pt: '', es: '' }, by: ['yi'], active: true }]);

  async function save() {
    setBusy(true);
    setErr('');
    try {
      const r = await api.saveSettings({
        services: services.map((s) => ({ ...s, price: s.price ?? undefined })),
        hours: Object.fromEntries(Object.entries(hours).map(([k, v]) => [k, v])),
      });
      setCatalog(r);
      onClose();
      catalogChanged();
    } catch {
      setErr(t.errSettings);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <h3>{t.settingsTitle}</h3>
      <div className="seg" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'services'} onClick={() => setTab('services')}>{t.tabServices}</button>
        <button type="button" role="tab" aria-selected={tab === 'hours'} onClick={() => setTab('hours')}>{t.tabHours}</button>
      </div>
      {tab === 'services' ? (
        <div className="svc-edit">
          {cats.map((c) => (
            <Fragment key={c}>
              <div className="cat">{CATEGORIES[c][lang]}</div>
              {services.map((s, i) => s.cat !== c ? null : (
                <div key={s.id} className={'svc-row' + (s.active === false ? ' off' : '')}>
                  <input aria-label={t.svcNamePt} placeholder={t.svcNamePt} value={s.name.pt} onChange={(e) => upd(i, { name: { ...s.name, pt: e.target.value } })} />
                  <input aria-label={t.svcNameEs} placeholder={t.svcNameEs} value={s.name.es} onChange={(e) => upd(i, { name: { ...s.name, es: e.target.value } })} />
                  <select aria-label={t.svcCat} value={s.cat} onChange={(e) => upd(i, { cat: e.target.value as CategoryId })}>
                    {cats.map((x) => <option key={x} value={x}>{CATEGORIES[x][lang]}</option>)}
                  </select>
                  <input aria-label={t.svcPrice} className="price-in" type="number" min={0} step={1} placeholder="R$" value={s.price ?? ''}
                    onChange={(e) => upd(i, { price: e.target.value === '' ? undefined : +e.target.value })} />
                  <label className="chk"><input type="checkbox" checked={s.active !== false} onChange={(e) => upd(i, { active: e.target.checked })} /> {t.svcActive}</label>
                </div>
              ))}
            </Fragment>
          ))}
          <button type="button" className="btn ghost" onClick={add}>+ {t.svcAdd}</button>
        </div>
      ) : (
        <table className="hours-edit">
          <tbody>
            {[1, 2, 3, 4, 5, 6, 0].map((w) => {
              const h = hours[w];
              return (
                <tr key={w}>
                  <td><label className="chk"><input type="checkbox" checked={!!h} onChange={(e) => setHours((x) => ({ ...x, [w]: e.target.checked ? [420, 960] : null }))} /> {cap(t.dowLong[w])}</label></td>
                  <td>{h ? (
                    <span className="hrange">
                      <select value={h[0]} onChange={(e) => setHours((x) => ({ ...x, [w]: [+e.target.value, h[1]] }))}>{HOUR_OPTIONS.map((m) => <option key={m} value={m}>{hm(m)}</option>)}</select>
                      –
                      <select value={h[1]} onChange={(e) => setHours((x) => ({ ...x, [w]: [h[0], +e.target.value] }))}>{HOUR_OPTIONS.map((m) => <option key={m} value={m}>{hm(m)}</option>)}</select>
                    </span>
                  ) : <span className="note">{t.closedLabel}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="err" role="alert">{err}</p>
      <div className="row">
        <button className="btn" disabled={busy} onClick={save}>{busy ? t.saving : t.save}</button>
        <button className="btn ghost" onClick={onClose}>{t.close}</button>
      </div>
    </Modal>
  );
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="ov" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

function DesignsDialog({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT();
  const cats = Object.keys(CATEGORIES) as CategoryId[];
  const [cat, setCat] = useState<CategoryId>(cats[0]);
  const [list, setList] = useState<Design[] | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(() => api.designs().then(setList, () => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const shown = (list ?? []).filter((d) => d.category === cat);

  async function add(file: File) {
    setBusy(true);
    setErr('');
    try {
      await api.addDesign({ category: cat, title: title.trim(), photo: await shrinkPhoto(file) });
      setTitle('');
      await load();
    } catch {
      setErr(t.errPhoto);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await api.removeDesign(id).catch(() => {});
    load();
  }

  return (
    <Modal onClose={onClose}>
      <h3>{t.designsTitle}</h3>
      <div className="seg" role="tablist">
        {cats.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={c === cat} onClick={() => setCat(c)}>{CATEGORIES[c][lang]}</button>
        ))}
      </div>
      <div className="row">
        <input placeholder={t.designTitlePh} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        <label className={'btn' + (busy ? ' disabled' : '')}>
          {busy ? t.sending : t.designAdd}
          <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) add(f);
          }} />
        </label>
      </div>
      <p className="err" role="alert">{err}</p>
      {list && !shown.length && <p className="note">{t.designsEmpty}</p>}
      <div className="gallery">
        {shown.map((d) => (
          <div key={d.id} className="gpick">
            <img src={designUrl(d.id)} alt={d.title || t.design} loading="lazy" />
            {d.title && <span>{d.title}</span>}
            <button type="button" className="btn ghost small" onClick={() => remove(d.id)}>{t.designRemove}</button>
          </div>
        ))}
      </div>
      <button className="btn ghost wide" onClick={onClose}>{t.close}</button>
    </Modal>
  );
}

function NewDialog({ date: d0, staff: s0, start: t0, onClose, onSaved }: { date: string; staff: string; start: number; onClose: () => void; onSaved: (date: string) => void }) {
  const { t, lang } = useT();
  const [date, setDate] = useState(d0);
  const [staff, setStaff] = useState(s0);
  const offered = SERVICES.filter((s) => s.by.includes(staff) && s.active !== false);
  const [service, setService] = useState(offered[0]?.id ?? '');
  const [start, setStart] = useState(t0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const starts = slotStarts(date);

  useEffect(() => {
    if (!offered.some((s) => s.id === service)) setService(offered[0]?.id ?? '');
  }, [staff]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr(t.errName);
    try {
      await api.create({ date, staff, service, start, name: name.trim(), phone: phone.trim(), note: note.trim() });
      onSaved(date);
    } catch (x) {
      setErr(errText(t, x));
    }
  }

  return (
    <Modal onClose={onClose}>
      <h3>{t.newAppt}</h3>
      <form onSubmit={submit}>
        <div className="g2">
          <div><label htmlFor="nd">{t.day}</label><input id="nd" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div>
            <label htmlFor="nt">{t.time}</label>
            <select id="nt" value={start} onChange={(e) => setStart(+e.target.value)}>
              {starts.map((m) => <option key={m} value={m}>{hm(m)}</option>)}
            </select>
          </div>
        </div>
        {STAFF.length > 1 && <>
        <label htmlFor="ns">{t.stepStaff}</label>
        <select id="ns" value={staff} onChange={(e) => setStaff(e.target.value)}>
          {STAFF.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        </>}
        <label htmlFor="nv">{t.stepService}</label>
        <select id="nv" value={service} onChange={(e) => setService(e.target.value)}>
          {offered.map((s) => <option key={s.id} value={s.id}>{s.name[lang]}</option>)}
        </select>
        <div className="g2">
          <div><label htmlFor="nn">{t.client}</label><input id="nn" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label htmlFor="np">{t.whatsapp}</label><input id="np" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        </div>
        <label htmlFor="no">{t.note}</label>
        <input id="no" value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="err" role="alert">{err}</p>
        <div className="row">
          <button type="button" className="btn ghost" onClick={onClose}>{t.cancel}</button>
          <button className="btn">{t.save}</button>
        </div>
        <button type="button" className="btn ghost wide" style={{ marginTop: 8 }} onClick={() => api.block(date, start).then(() => onSaved(date), () => setErr(t.errServer))}>🚫 {t.blockSlot}</button>
      </form>
    </Modal>
  );
}

function ApptDialog({ a, admin, onClose, onStatus, onMoved, onChanged }: {
  a: Appointment; admin: boolean; onClose: () => void; onStatus: (a: Appointment, s: Appointment['status']) => void; onMoved: (a: Appointment) => void; onChanged: () => void;
}) {
  const { t, lang } = useT();
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(a.date);
  const [start, setStart] = useState(a.start);
  const [staff, setStaff] = useState(a.staff);
  const [err, setErr] = useState('');
  const svc = serviceById(a.service)!;
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [dep, setDepState] = useState(a.deposit ?? 'none');
  async function setDep(d: 'paid' | 'refunded') {
    try {
      await api.update(a.id, { deposit: d });
      setDepState(d);
      onChanged();
    } catch (x) {
      setErr(errText(t, x));
    }
  }

  useEffect(() => {
    if (!a.has_photo) return;
    let url: string | null = null;
    api.photo(a.id).then((u) => { url = u; setPhotoUrl(u); }).catch(() => {});
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [a.id, a.has_photo]);

  async function move(e: FormEvent) {
    e.preventDefault();
    try {
      await api.update(a.id, { date, start, staff });
      onMoved({ ...a, date, start, staff });
    } catch (x) {
      setErr(errText(t, x));
    }
  }

  return (
    <Modal onClose={onClose}>
      <h3>{a.name}</h3>
      <dl>
        <dt>{t.stepService}</dt><dd>{svc.name[lang]}</dd>
        <dt>{t.when}</dt><dd>{cap(longDate(t, lang, a.date))}, {hm(a.start)}</dd>
        <dt>{t.with}</dt><dd>{staffById(a.staff)?.name}</dd>
        <dt>{t.whatsapp}</dt><dd>{a.phone || '—'}</dd>
        <dt>{t.source}</dt><dd>{a.source === 'web' ? t.sourceWeb : t.sourceSalon}</dd>
        <dt>{t.status}</dt><dd>{t.statuses[a.status]}</dd>
        {a.client_action === 'move' && <><dt>↻</dt><dd>{t.fromClient}</dd></>}
        {a.note && <><dt>{t.note}</dt><dd>{a.note}</dd></>}
        {!!a.deposit_cents && a.deposit && a.deposit !== 'none' && (
          <><dt>{t.deposit}</dt><dd>
            {money(a.deposit_cents, lang)} · {t.depStates[dep]}
            {dep === 'pending' && payOverdue(a.created_at) && <b className="warn-text"> · {t.depOverdue}</b>}
          </dd></>
        )}
      </dl>
      {admin && dep === 'pending' && <button className="btn wide" onClick={() => setDep('paid')}>{t.depPaid}</button>}
      {admin && dep === 'refund' && <button className="btn wide" onClick={() => setDep('refunded')}>{t.depRefunded}</button>}
      {a.design_id && (
        <figure className="photo-prev">
          <figcaption className="hint">{t.chosenDesign}</figcaption>
          <a href={designUrl(a.design_id)} target="_blank" rel="noreferrer"><img src={designUrl(a.design_id)} alt={t.chosenDesign} /></a>
        </figure>
      )}
      {photoUrl && (
        <a className="photo-prev" href={photoUrl} target="_blank" rel="noreferrer">
          <img src={photoUrl} alt={t.photo} />
        </a>
      )}
      {admin && <WaButtons a={withLink({ ...a, deposit: dep })} />}
      {admin && !moving && (
        <>
          <div className="row">
            <button className="btn" onClick={() => onStatus(a, 'done')}>{t.markDone}</button>
            <button className="btn ghost" onClick={() => onStatus(a, 'miss')}>{t.markMiss}</button>
          </div>
          <div className="row">
            <button className="btn ghost" onClick={() => setMoving(true)}>{t.move}</button>
            <button className="btn ghost" onClick={() => onStatus(a, 'cancel')}>{t.cancelAppt}</button>
          </div>
        </>
      )}
      {admin && moving && (
        <form onSubmit={move}>
          <div className="g2">
            <div><label htmlFor="md">{t.day}</label><input id="md" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div>
              <label htmlFor="mt">{t.time}</label>
              <select id="mt" value={start} onChange={(e) => setStart(+e.target.value)}>
                {slotStarts(date).map((m) => <option key={m} value={m}>{hm(m)}</option>)}
              </select>
            </div>
          </div>
          {STAFF.length > 1 && <>
          <label htmlFor="ms">{t.stepStaff}</label>
          <select id="ms" value={staff} onChange={(e) => setStaff(e.target.value)}>
            {STAFF.filter((s) => svc.by.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          </>}
          <p className="err" role="alert">{err}</p>
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => setMoving(false)}>{t.cancel}</button>
            <button className="btn">{t.saveMove}</button>
          </div>
        </form>
      )}
      <div className="row"><button className="btn ghost" onClick={onClose}>{t.close}</button></div>
    </Modal>
  );
}

/** Botões que abrem o WhatsApp com a mensagem pronta para a cliente (envio manual). */
function WaButtons({ a }: { a: Appointment }) {
  const { t } = useT();
  const link = (k: MessageKind) => whatsappLink(k, a);
  if (!link('confirmation')) return <p className="note">{t.waNoPhone}</p>;
  return (
    <>
      <div className="cat">{t.waTitle}</div>
      <div className="row" style={{ marginTop: 0 }}>
        <a className="btn wa" href={link('confirmation')!} target="_blank" rel="noopener noreferrer">{t.waConfirm}</a>
        <a className="btn wa" href={link('reminder')!} target="_blank" rel="noopener noreferrer">{t.waReminder}</a>
        {a.deposit === 'pending' && <a className="btn wa" href={link('payment')!} target="_blank" rel="noopener noreferrer">{t.waPayment}</a>}
      </div>
    </>
  );
}

const SENT_KEY = 'agenda-reminders-sent';
const loadSent = (): string[] => {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]'); } catch { return []; }
};

/** Lista das clientes de amanhã, cada uma com o lembrete pronto a enviar. */
function Reminders({ appts }: { appts: Appointment[] }) {
  const { t, lang } = useT();
  const [sent, setSent] = useState<string[]>(loadSent);
  const mark = (id: string) => {
    const next = [...new Set([...sent, id])].slice(-200);
    setSent(next);
    try { localStorage.setItem(SENT_KEY, JSON.stringify(next)); } catch { /* sem armazenamento */ }
  };
  const list = appts.filter((a) => a.status === 'ok');
  return (
    <div className="card">
      <h3>{t.remindersTitle}</h3>
      {list.length ? (
        <>
          <p className="note">{t.remindersHint}</p>
          <ul className="list">
            {list.map((a) => {
              const href = whatsappLink('reminder', withLink(a));
              return (
                <li key={a.id}>
                  <time>{hm(a.start)}</time>
                  <span>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => mark(a.id)}>{a.name}</a>
                    ) : a.name}
                    {sent.includes(a.id) && <small> · ✓ {t.sent}</small>}
                    <br /><small>{serviceById(a.service)?.name[lang]}{href ? '' : ` · ${t.waNoPhone}`}</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="note" style={{ margin: 0 }}>{t.remindersNone}</p>
      )}
    </div>
  );
}
