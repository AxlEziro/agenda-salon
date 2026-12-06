// Página da cliente (link #/c/<id>.<token>): ver, mudar ou cancelar a própria marcação.
import { useEffect, useState } from 'react';
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD, REFUND_HOURS, SALON_WHATSAPP, serviceById } from '../shared/catalog';
import { money, refundable } from '../shared/deposit';
import { addDays, hm, openHours, salonNow } from '../shared/time';
import { api, ApiError, type FreeSlot, type MyAppt } from './api';
import { cap, longDate, useT } from './i18n';

function parseHash(): { id: string; t: string } | null {
  const m = /^#\/c\/([0-9a-f-]{36})\.([0-9a-f]{16,64})$/.exec(location.hash);
  return m ? { id: m[1], t: m[2] } : null;
}

export default function MyBooking() {
  const { t, lang } = useT();
  const key = parseHash();
  const [a, setA] = useState<MyAppt | null | undefined>(undefined);
  const [mode, setMode] = useState<'view' | 'cancel' | 'move'>('view');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!key) return setA(null);
    api.my(key.id, key.t).then(setA, () => setA(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash]);

  if (a === undefined) return <div className="empty">{t.loading}</div>;
  if (!a || !key) return <div className="empty">{t.myNotFound}</div>;

  const svc = serviceById(a.service);
  const v = money(a.deposit_cents, lang);
  const salon = `https://wa.me/${SALON_WHATSAPP}`;

  async function cancel() {
    setBusy(true);
    setErr('');
    try {
      const r = await api.myCancel(key!.id, key!.t);
      setA(r);
      setMode('view');
      setMsg(r.deposit === 'refund' ? t.myCancelledRefund(v) : r.deposit === 'kept' ? t.myCancelledKept(v) : t.myCancelled);
    } catch (x) {
      setErr(x instanceof ApiError && x.code === 'too_late' ? t.myTooLate : t.errServer);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mine">
      <div className="card">
        <h2>{t.myTitle}</h2>
        <dl>
          <dt>{t.name}</dt><dd>{a.name}</dd>
          <dt>{t.stepService}</dt><dd>{svc?.name[lang] ?? a.service}</dd>
          <dt>{t.when}</dt><dd>{cap(longDate(t, lang, a.date))}, {hm(a.start)}</dd>
          <dt>{t.status}</dt><dd>{t.statuses[a.status]}</dd>
          {a.deposit_cents > 0 && a.deposit !== 'none' && <><dt>{t.deposit}</dt><dd>{v} · {t.depStates[a.deposit]}</dd></>}
        </dl>
        {msg && <p className="okmsg" role="status">{msg}</p>}

        {mode === 'view' && a.status === 'ok' && (
          <>
            <div className="row">
              {a.canMove && <button className="btn" onClick={() => { setMode('move'); setMsg(''); }}>{t.myMove}</button>}
              {a.canCancel && <button className="btn ghost" onClick={() => { setMode('cancel'); setMsg(''); }}>{t.myCancel}</button>}
            </div>
            {!a.canMove && a.canCancel && <p className="hint">{t.myMoveLate(REFUND_HOURS)}</p>}
          </>
        )}

        {mode === 'cancel' && (
          <div className="confirm">
            <p>{t.myCancelAsk}</p>
            {a.deposit === 'paid' && <p className="hint">{refundable(a.date, a.start) ? t.myRefundYes(v) : t.myRefundNo(v, REFUND_HOURS)}</p>}
            <div className="row">
              <button className="btn" disabled={busy} onClick={cancel}>{t.myCancelYes}</button>
              <button className="btn ghost" onClick={() => setMode('view')}>{t.back}</button>
            </div>
          </div>
        )}

        {mode === 'move' && <Move a={a} k={key} onDone={(r) => { setA(r); setMode('view'); setMsg(t.myMoved); }} onBack={() => setMode('view')} />}

        <p className="err" role="alert">{err}</p>
        <a className="btn wa wide" href={salon} target="_blank" rel="noopener noreferrer">{t.myTalk}</a>
      </div>
    </div>
  );
}

function Move({ a, k, onDone, onBack }: { a: MyAppt; k: { id: string; t: string }; onDone: (r: MyAppt) => void; onBack: () => void }) {
  const { t, lang } = useT();
  const today = salonNow().date;
  const days = Array.from({ length: MAX_DAYS_AHEAD - MIN_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i + MIN_DAYS_AHEAD)).filter((d) => openHours(d));
  const [date, setDate] = useState(days[0]);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSlots(null);
    setStart(null);
    api.slots(date, a.service, 'any').then(setSlots, () => setSlots([]));
  }, [date, a.service]);

  async function save() {
    if (start == null) return;
    setBusy(true);
    setErr('');
    try {
      onDone(await api.myMove(k.id, k.t, date, start));
    } catch (x) {
      setErr(x instanceof ApiError && x.code === 'taken' ? t.errTaken : x instanceof ApiError && x.code === 'too_late' ? t.myTooLate : t.errServer);
      api.slots(date, a.service, 'any').then(setSlots, () => setSlots([]));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="confirm">
      <div className="cat">{t.stepDay}</div>
      <div className="days">
        {days.map((d) => {
          const dd = new Date(d + 'T12:00:00Z');
          return (
            <button key={d} className="day" aria-pressed={d === date} onClick={() => setDate(d)}>
              <small>{t.dow[dd.getUTCDay()]}</small>
              <strong>{dd.getUTCDate()}</strong>
              <small>{t.months[dd.getUTCMonth()].slice(0, 3)}</small>
            </button>
          );
        })}
      </div>
      <div className="cat">{t.stepTime}</div>
      {slots === null ? <div className="empty">{t.loading}</div> : !slots.length ? <div className="empty">{t.noSlots}</div> : (
        <div className="slots">
          {slots.map((s) => <button key={s.start} className="slot" aria-pressed={s.start === start} onClick={() => setStart(s.start)}>{hm(s.start)}</button>)}
        </div>
      )}
      {start != null && <p className="hint">{t.myMoveTo(cap(longDate(t, lang, date)), hm(start))}</p>}
      <div className="row">
        <button className="btn" disabled={start == null || busy} onClick={save}>{t.myMoveYes}</button>
        <button className="btn ghost" onClick={onBack}>{t.back}</button>
      </div>
      <p className="err" role="alert">{err}</p>
    </div>
  );
}
