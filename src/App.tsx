import { useEffect, useMemo, useState } from 'react';
import { SALON_NAME, type Lang } from '../shared/catalog';
import Booking from './Booking';
import { DICTS, LangContext } from './i18n';
import Panel from './Panel';
import ServicesPage from './ServicesPage';

const ROUTES = ['#/', '#/painel', '#/servicos'] as const;
type Route = (typeof ROUTES)[number];
const currentRoute = (): Route => (ROUTES as readonly string[]).includes(location.hash) ? (location.hash as Route) : '#/';

function initialLang(): Lang {
  try {
    const s = localStorage.getItem('agenda-lang');
    if (s === 'pt' || s === 'es') return s;
  } catch { /* sem armazenamento */ }
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'pt';
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [route, setRoute] = useState<Route>(currentRoute);

  useEffect(() => {
    const on = () => setRoute(currentRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'es';
  }, [lang]);

  const ctx = useMemo(
    () => ({
      lang,
      t: DICTS[lang],
      setLang: (l: Lang) => {
        setLangState(l);
        try { localStorage.setItem('agenda-lang', l); } catch { /* sem armazenamento */ }
      },
    }),
    [lang],
  );
  const t = ctx.t;
  const links: [Route, string][] = [['#/', t.navBook], ['#/painel', t.navPanel], ['#/servicos', t.navServices]];

  return (
    <LangContext.Provider value={ctx}>
      <header>
        <div className="wrap">
          <div className="top">
            <div>
              <h1>{SALON_NAME}</h1>
              <p>{t.tagline}</p>
            </div>
            <div className="lang" role="group" aria-label="Idioma">
              <button aria-pressed={lang === 'pt'} onClick={() => ctx.setLang('pt')}>Português</button>
              <button aria-pressed={lang === 'es'} onClick={() => ctx.setLang('es')}>Español</button>
            </div>
          </div>
          <nav>
            {links.map(([href, label]) => (
              <a key={href} href={href} aria-current={route === href ? 'page' : undefined}>{label}</a>
            ))}
          </nav>
        </div>
      </header>
      <main className="wrap">
        {route === '#/' && <Booking />}
        {route === '#/painel' && <Panel />}
        {route === '#/servicos' && <ServicesPage />}
      </main>
      <footer className="wrap">{t.footer}</footer>
    </LangContext.Provider>
  );
}
