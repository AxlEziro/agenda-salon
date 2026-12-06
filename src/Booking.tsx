import { useEffect, useState, type FormEvent } from 'react';
import { CATEGORIES, PAY_HOURS, PIX_KEY, PIX_NAME, REFUND_HOURS, SALON_WHATSAPP, MAX_DAYS_AHEAD, MIN_DAYS_AHEAD, STAFF, activeServices, serviceById, staffById, type CategoryId } from '../shared/catalog';
import { addDays, hm, openHours, salonNow } from '../shared/time';
import { api, ApiError, designUrl, manageUrl, type Design, type FreeSlot } from './api';
import { cap, longDate, useT } from './i18n';
import { shrinkPhoto } from './photo';
import { depositCents, money } from '../shared/deposit';

const firstOpen = (from: string) => {
  for (let i = MIN_DAYS_AHEAD; i <= MAX_DAYS_AHEAD; i++) if (openHours(addDays(from, i))) return addDays(from, i);
  return from;
};

interface Done { id: string; token: string; date: string; start: number; staff: string; service: string; name: string; deposit_cents: number }

export default function Booking() {
  const { t, lang } = useT();
  const today = salonNow().date;
  const [service, setService] = useState<string | null>(null);
  const [staff, setStaff] = useState('any');
  const [date, setDate] = useState(() => firstOpen(today));
  const [start, setStart] = useState<number | null>(null);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [design, setDesign] = useState<string | null>(null);
  const [refMode, setRefMode] = useState<'salon' | 'own'>('salon');

  useEffect(() => { api.designs().then(setDesigns, () => setDesigns([])); }, []);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!service) return;
    let live = true;
    setSlots(null);
    api.slots(date, service, staff).then(
      (s) => live && setSlots(s),
      () => live && setSlots([]),
    );
    return () => { live = false; };
  }, [service, staff, date, reload]);

  const svc = service ? serviceById(service) : null;
  // Designs do salão para a categoria do serviço escolhido.
  const catDesigns = svc ? designs.filter((d) => svc.cat === 'combos' || d.category === svc.cat) : [];
  const mode = catDesigns.length ? refMode : 'own';
  const pros = STAFF.filter((p) => !svc || svc.by.includes(p.id));
  // Com uma só profissional, o passo "Profissional" desaparece.
  const multi = STAFF.length > 1;
  const days = Array.from({ length: MAX_DAYS_AHEAD - MIN_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i + MIN_DAYS_AHEAD));

  function pickService(id: string) {
    setService(id);
    if (serviceById(id)!.cat !== svc?.cat) setDesign(null);
    setStart(null);
    if (staff !== 'any' && !serviceById(id)!.by.includes(staff)) setStaff('any');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!service || start == null) return;
    if (name.trim().length < 2) return setErr(t.errName);
    const digits = phone.replace(/\D/g, '').length;
    if (digits < 10 || digits > 15) return setErr(t.errPhone);
    setErr('');
    setSending(true);
    try {
      const r = await api.book({ service, staff, date, start, name: name.trim(), phone: phone.trim(), note: note.trim(), lang, ...(mode === 'own' && photo ? { photo } : {}), ...(mode === 'salon' && design ? { design } : {}) });
      setDone({ ...r, name: name.trim() });
      setName(''); setPhone(''); setNote(''); setPhoto(null); setDesign(null); setStart(null);
      setReload((n) => n + 1);
    } catch (x) {
      if (x instanceof ApiError && x.code === 'photo') setErr(t.errPhoto);
      else if (x instanceof ApiError && x.code === 'design') { setErr(t.errDesign); setDesign(null); api.designs().then(setDesigns, () => {}); }
      else if (x instanceof ApiError && x.code === 'taken') {
        setErr(t.errTaken);
        setStart(null);
        setReload((n) => n + 1);
      } else setErr(t.errServer);
    } finally {
      setSending(false);
    }
  }

  const group = (from: number, to: number, label: string) => {
    const xs = (slots ?? []).filter((s) => s.start >= from && s.start < to);
    if (!xs.length) return null;
    return (
      <>
        <div className="cat">{label}</div>
        <div className="slots">
          {xs.map((s) => (
            <button key={s.start} className="slot" aria-pressed={s.start === start} onClick={() => setStart(s.start)}>{hm(s.start)}</button>
          ))}
        </div>
      </>
    );
  };

  return (
    <div className="book">
      <div>
        <section className="step">
          <h2><span>1</span> {t.stepService}</h2>
          {(Object.keys(CATEGORIES) as CategoryId[]).filter((c) => activeServices().some((s) => s.cat === c)).map((c) => (
            <div key={c}>
              <div className="cat">{CATEGORIES[c][lang]}</div>
              <div className="svcs">
                {activeServices().filter((s) => s.cat === c).map((s) => (
                  <button key={s.id} className="svc" aria-pressed={s.id === service} onClick={() => pickService(s.id)}>
                    <span>{s.name[lang]}</span>
                    {s.info && <small className="svc-info">{s.info[lang]}</small>}
                    {s.price != null && <b className="price">{money(s.price * 100, lang)}</b>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
        {multi && <section className="step">
          <h2><span>2</span> {t.stepStaff}</h2>
          <div className="chips">
            <button className="chip" aria-pressed={staff === 'any'} onClick={() => { setStaff('any'); setStart(null); }}>{t.any}</button>
            {pros.map((p) => (
              <button key={p.id} className="chip" aria-pressed={staff === p.id} onClick={() => { setStaff(p.id); setStart(null); }}>
                <i className="dot" style={{ background: p.color }} />{p.name}
              </button>
            ))}
          </div>
        </section>}
        <section className="step">
          <h2><span>{multi ? 3 : 2}</span> {t.stepDay}</h2>
          <div className="days">
            {days.map((d) => {
              const dd = new Date(d + 'T12:00:00Z');
              const open = !!openHours(d);
              return (
                <button key={d} className="day" disabled={!open} aria-pressed={d === date} onClick={() => { setDate(d); setStart(null); }}>
                  <small>{t.dow[dd.getUTCDay()]}</small>
                  <strong>{dd.getUTCDate()}</strong>
                  <small>{open ? t.months[dd.getUTCMonth()].slice(0, 3) : t.closed}</small>
                </button>
              );
            })}
          </div>
        </section>
        <section className="step">
          <h2><span>{multi ? 4 : 3}</span> {t.stepTime}</h2>
          {!service ? (
            <div className="empty">{t.pickService}</div>
          ) : slots === null ? (
            <div className="empty">{t.loading}</div>
          ) : !slots.length ? (
            <div className="empty">{t.noSlots}</div>
          ) : (
            <>
              {group(0, 720, t.morning)}
              {group(720, 1440, t.afternoon)}
            </>
          )}
        </section>
      </div>

      <aside className="sum" aria-live="polite">
        {done ? (
          <div className="ok">
            <h2>{t.booked}</h2>
            <p>
              {t.bookedText(done.name, longDate(t, lang, done.date), hm(done.start), serviceById(done.service)!.name[lang], staffById(done.staff)!.name)}
            </p>
            {done.deposit_cents > 0 ? <PayBox done={done} /> : <p className="note">{t.bookedNote}</p>}
            <p className="hint">{t.myLinkHint}</p>
            <a className="btn ghost wide" href={manageUrl(done.id, done.token)}>{t.myLink}</a>
            <button className="btn wide" onClick={() => setDone(null)}>{t.again}</button>
          </div>
        ) : (
          <>
            <h2>{t.yourBooking}</h2>
            <dl>
              <dt>{t.stepService}</dt><dd>{svc ? svc.name[lang] : '—'}</dd>
              <dt>{t.with}</dt><dd>{!multi ? STAFF[0].name : staff === 'any' ? t.any : staffById(staff)!.name}</dd>
              <dt>{t.day}</dt><dd>{cap(longDate(t, lang, date))}</dd>
              <dt>{t.time}</dt><dd>{start != null ? hm(start) : '—'}</dd>
              {svc && depositCents(svc.id) > 0 && <><dt>{t.deposit}</dt><dd>{money(depositCents(svc.id), lang)}</dd></>}
            </dl>
            {svc && depositCents(svc.id) > 0 && <p className="hint">{t.depositNote(money(depositCents(svc.id), lang), PAY_HOURS, REFUND_HOURS)}</p>}
            <form onSubmit={submit} noValidate>
              <label htmlFor="bn">{t.name}</label>
              <input id="bn" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              <label htmlFor="bp">{t.whatsapp}</label>
              <input id="bp" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 9 9999-9999" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <label htmlFor="bo">{t.comment}</label>
              <textarea id="bo" placeholder={t.commentPh} value={note} onChange={(e) => setNote(e.target.value)} />
              <label htmlFor="bf">{t.photo}</label>
              {catDesigns.length > 0 && (
                <div className="seg" role="tablist">
                  <button type="button" role="tab" aria-selected={mode === 'salon'} onClick={() => setRefMode('salon')}>{t.refSalon}</button>
                  <button type="button" role="tab" aria-selected={mode === 'own'} onClick={() => setRefMode('own')}>{t.refOwn}</button>
                </div>
              )}
              {mode === 'salon' ? (
                <>
                  <p className="hint">{t.refSalonHint}</p>
                  <div className="gallery">
                    {catDesigns.map((d) => (
                      <button type="button" key={d.id} className="gpick" aria-pressed={design === d.id} onClick={() => setDesign(design === d.id ? null : d.id)}>
                        <img src={designUrl(d.id)} alt={d.title || t.design} loading="lazy" />
                        {d.title && <span>{d.title}</span>}
                      </button>
                    ))}
                  </div>
                </>
              ) : (<>
              <p className="hint">{t.photoHint}</p>
              {photo ? (
                <div className="photo-prev">
                  <img src={photo} alt={t.photo} />
                  <button type="button" className="btn ghost" onClick={() => setPhoto(null)}>{t.photoRemove}</button>
                </div>
              ) : (
                <input id="bf" type="file" accept="image/*" disabled={photoBusy} onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setPhotoBusy(true);
                  try { setPhoto(await shrinkPhoto(f)); setErr(''); } catch { setErr(t.errPhoto); } finally { setPhotoBusy(false); }
                }} />
              )}
              </>)}
              <button className="btn wide" disabled={!svc || start == null || sending || photoBusy}>{sending ? t.sending : t.confirm}</button>
              <p className="err" role="alert">{err}</p>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}

/** Depois de reservar: instruções para pagar o sinal por Pix e mandar o comprovante. */
function PayBox({ done }: { done: Done }) {
  const { t, lang } = useT();
  const [copied, setCopied] = useState(false);
  const v = money(done.deposit_cents, lang);
  const proof = t.proofMsg(done.name, serviceById(done.service)!.name[lang], longDate(t, lang, done.date), hm(done.start), v);
  return (
    <div className="pay">
      <h3>{t.payTitle(v)}</h3>
      <p className="note">{t.payText(PAY_HOURS)}</p>
      <div className="pixkey">
        <span><small>{t.pixKey} · {PIX_NAME}</small><b>{PIX_KEY}</b></span>
        <button type="button" className="btn ghost small" onClick={() => navigator.clipboard?.writeText(PIX_KEY).then(() => setCopied(true), () => {})}>
          {copied ? t.copied : t.copy}
        </button>
      </div>
      <a className="btn wa wide" href={`https://wa.me/${SALON_WHATSAPP}?text=${encodeURIComponent(proof)}`} target="_blank" rel="noopener noreferrer">{t.sendProof}</a>
    </div>
  );
}
