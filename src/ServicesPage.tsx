import { CATEGORIES, HOURS, SERVICES, STAFF, staffById } from '../shared/catalog';
import { hm } from '../shared/time';
import { cap, useT } from './i18n';

export default function ServicesPage() {
  const { t, lang } = useT();
  return (
    <div className="two">
      <div className="card">
        <h3>{t.services}</h3>
        <div className="scroll" style={{ border: 0 }}>
          <table>
            <thead><tr><th>{t.stepService}</th><th>{t.who}</th></tr></thead>
            <tbody>
              {SERVICES.map((s) => (
                <tr key={s.id}>
                  <td>{s.name[lang]}<br /><small className="note">{CATEGORIES[s.cat][lang]}</small></td>
                  <td>{s.by.map((x) => staffById(x)!.name).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <div className="card">
          <h3>{t.hours}</h3>
          <table>
            <tbody>
              {[1, 2, 3, 4, 5, 6, 0].map((w) => {
                const h = HOURS[w];
                return (
                  <tr key={w}>
                    <td>{cap(t.dowLong[w])}</td>
                    <td className="n">{h ? `${hm(h[0])}–${hm(h[1])}` : t.closedLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>{t.team}</h3>
          <ul className="list">
            {STAFF.map((s) => (
              <li key={s.id}>
                <i className="dot" style={{ background: s.color, marginTop: 6 }} />
                <span><b>{s.name}</b><br /><small>{s.role[lang]} · {s.admin ? t.roleAdmin : t.roleViewer}</small></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
