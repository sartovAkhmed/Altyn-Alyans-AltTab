import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';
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
  check: <path d="M20 6L9 17l-5-5" />,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  list: <><path d="M9 6h12M9 12h12M9 18h12" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>,
  home: <><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9v11h14V9" /><path d="M10 20v-6h4v6" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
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
  const load = useCallback(() => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true }));
    api(path).then((data) => setState({ data, error: null, loading: false }), (error) => setState({ data: null, error, loading: false }));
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
