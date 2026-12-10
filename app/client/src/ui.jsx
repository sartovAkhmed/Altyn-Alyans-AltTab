import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, auth } from './api.js';
import { Button, Cross } from './ds/index.js';

// Официальный логотип из дизайн-системы. Не перерисовываем и не перекрашиваем:
// на тёмном фоне — logo-color-white, на светлом — logo-color-black.
export function Logo({ dark = true, className = 'logo' }) {
  return <img className={className} src={dark ? '/brand/logo-color-white.svg' : '/brand/logo-color-black.svg'} alt="Альянс Алтын" />;
}

// Монолинейные иконки (stroke 1.8, скруглённые концы) вместо эмодзи — правило дизайн-системы
const P = {
  left: <path d="M15 18l-6-6 6-6" />,
  right: <path d="M9 18l6-6-6-6" />,
  arrow: <><path d="M7 17L17 7" /><path d="M8 7h9v9" /></>,
  x: <><path d="M18 6L6 18" /><path d="M6 6l12 12" /></>,
  menu: <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>,
  check: <path d="M20 6L9 17l-5-5" />,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  list: <><path d="M9 6h12M9 12h12M9 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>,
  home: <><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9v11h14V9" /><path d="M10 20v-6h4v6" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M12 18v-6" /><path d="M9.5 14.5L12 12l2.5 2.5" /></>,
  door: <><path d="M4 21h16" /><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17" /><path d="M14 12h.01" /></>,
  queue: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /><path d="M18.5 14.8c1.8.7 3 2.3 3 5.2" /></>,
  luggage: <><rect x="5" y="7" width="14" height="13" rx="2" /><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /><path d="M9 11v5M15 11v5" /></>,
  sport: <><path d="M6.5 6.5v11M17.5 6.5v11" /><path d="M3.5 9v6M20.5 9v6" /><path d="M6.5 12h11" /></>,
  rule: <><path d="M4 6l1.5 1.5L8 5" /><path d="M4 12l1.5 1.5L8 11" /><path d="M4 18l1.5 1.5L8 17" /><path d="M11 6h9M11 12h9M11 18h9" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 13.5A8 8 0 1 1 10.5 4a6.5 6.5 0 0 0 9.5 9.5z" />,
  badge: <><rect x="3" y="6" width="18" height="15" rx="2.5" /><path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6" /><circle cx="9" cy="12.5" r="2" /><path d="M5.8 17.5c.6-1.6 1.8-2.5 3.2-2.5s2.6.9 3.2 2.5" /><path d="M14.5 12h3.5M14.5 15.5h3.5" /></>,
  wifi: <><path d="M2 8.8a15 15 0 0 1 20 0" /><path d="M5 12.5a10.5 10.5 0 0 1 14 0" /><path d="M8.5 16.1a5.5 5.5 0 0 1 7 0" /><path d="M12 19.5h.01" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14.5c2.6 0 4.5 1.6 4.5 4.5" /></>,
  calcheck: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="M9 15.5l2 2 4-4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></>,
  sparkle: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5l4 2.9-1.5 4.7h-5L8 10.4z" /><path d="M12 3v4.5M16 10.4l4.5-1.4M14.5 15.1l2.8 3.8M9.5 15.1l-2.8 3.8M8 10.4L3.5 9" /></>,
  bus: <><rect x="4" y="3" width="16" height="15" rx="3" /><path d="M4 11h16M8 18v2.5M16 18v2.5" /><path d="M8 14.5h.01M16 14.5h.01" /></>,
  mountain: <><path d="M3 20l6.5-11 4 6.5 2.5-4L21 20z" /><path d="M8 11.5l1.5 1.5 1.5-1.5" /></>,
  help: <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /><path d="M19 20c0 1.1-2 2-5 2" /></>,
  checkc: <><circle cx="12" cy="12" r="9" /><path d="M8 12.2l2.7 2.7L16 9.6" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20v1M20 14h1" /></>,
  circle: <circle cx="12" cy="12" r="7" />,
  verified: <><path d="M12 2.5l2.3 1.7 2.8-.2.9 2.7 2.3 1.6-.9 2.7.9 2.7-2.3 1.6-.9 2.7-2.8-.2L12 21.5l-2.3-1.7-2.8.2-.9-2.7-2.3-1.6.9-2.7-.9-2.7 2.3-1.6.9-2.7 2.8.2z" /><path d="M8.5 12l2.4 2.4 4.6-4.8" /></>,
  warning:<><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
};
export function Icon({ name, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}

// Заголовок страницы в стиле разворотов гайдлайна: оранжевый номер раздела, заголовок панели, подводка
export function PageTitle({ no, label, title, lead, side }) {
  return (
    <div className="ptitle">
      <span className="no">{no}</span>
      <div className="stack s">
        {label && <span className="label-accent">{label}</span>}
        <h1>{title}</h1>
      </div>
      {side && <div className="side">{side}</div>}
      {lead && <p className="lead">{lead}</p>}
    </div>
  );
}

// Блок с плюс-метками в углах — элемент геосетки
export function XBox({ className = '', children, corners = ['tl', 'tr', 'bl', 'br'], ...rest }) {
  return (
    <div className={'xbox ' + className} {...rest}>
      {corners.map((c) => <Cross key={c} color="orange" bg="transparent" className={c} />)}
      {children}
    </div>
  );
}

export function Kpis({ items, n }) {
  return (
    <div className="kpis" style={{ '--n': n || items.length }}>
      {items.map(([v, l, unit]) => (
        <div className="kpi" key={l}><div className="v">{v}{unit && <small>{unit}</small>}</div><div className="l">{l}</div></div>
      ))}
    </div>
  );
}

const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const show = useCallback((text, kind = 'ok') => {
    setT({ text, kind, id: Math.random() });
  }, []);
  useEffect(() => { if (t) { const id = setTimeout(() => setT(null), 3500); return () => clearTimeout(id); } }, [t]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={'toast ' + (t.kind === 'error' ? 'error' : '')} role="status">{t.text}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// Загрузка данных с повторным запросом
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!path) return;
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    // Ответ на устаревший запрос не затирает свежие данные; при ошибке прежние данные остаются на экране
    api(path).then(
      (data) => { if (my === seq.current) setState({ data, error: null, loading: false }); },
      (error) => { if (my === seq.current) setState((s) => ({ data: s.data, error: s.data ? null : error, loading: false })); },
    );
  }, [path]);
  useEffect(load, [load, ...deps]);
  return { ...state, reload: load };
}

export function Drawer({ onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="drawer-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer">
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="text" onClick={onClose}>Закрыть</Button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export const Loading = () => <div className="muted" style={{ padding: 24 }}>Загрузка…</div>;
export const ErrorBox = ({ error }) => error ? <div className="note avariya">{error.message}</div> : null;
export const Bar = ({ value, max, kind = '' }) => (
  <div className={'meter ' + kind}><span style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
);

// Навигация по датам
export function DateNav({ date, setDate, addDays }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <Button variant="outline" size="small" aria-label="Предыдущий день" onClick={() => setDate(addDays(date, -1))}><Icon name="left" size={18} /></Button>
      <input type="date" className="aa-input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ width: 170, height: 44 }} />
      <Button variant="outline" size="small" aria-label="Следующий день" onClick={() => setDate(addDays(date, 1))}><Icon name="right" size={18} /></Button>
    </div>
  );
}

// Заметная кнопка выхода из демо-аккаунта: одна и та же во всех кабинетах
export function ExitButton({ dark = false, className = '' }) {
  return (
    <button type="button" className={'exit-btn' + (dark ? ' dark' : '') + (className ? ' ' + className : '')} title="Выйти и выбрать другой демо-аккаунт"
      onClick={() => { auth.clear(); location.href = '/'; }}>
      <Icon name="logout" size={18} /><span>Выйти</span>
    </button>
  );
}
