import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './brand/colors_and_type.css';
import './styles.css';
import './admin.css';
import { auth, api, ru } from './api.js';
import { Logo, Icon, ToastProvider, useApi, ExitButton } from './ui.jsx';
import { Badge, Button, Checkbox, Cross, FileUploader, Input, Tabs, Tag, StatCard, SectionTitle } from './ds/index.js';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Import from './pages/Import.jsx';
import CampMap from './pages/CampMap.jsx';
import Pending from './pages/Pending.jsx';
import Guests from './pages/Guests.jsx';
import SportAdmin from './pages/SportAdmin.jsx';
import Journal from './pages/Journal.jsx';
import Rules from './pages/Rules.jsx';
import People from './pages/People.jsx';
import Calendar from './pages/Calendar.jsx';
import Worker from './pages/Worker.jsx';
import Instructor from './pages/Instructor.jsx';

// Компоненты ДС подключают свои стили при первом рендере. Рендерим их один раз скрыто,
// чтобы классы aa-* были доступны на всех экранах сразу.
function DsStyles() {
  return (
    <div hidden aria-hidden="true">
      <Button>.</Button><Tag>.</Tag><Badge /><Input /><Tabs items={['.']} /><StatCard value="." /><SectionTitle>.</SectionTitle><Cross /><Checkbox /><FileUploader />
    </div>
  );
}

export const SECTIONS = [
  ['/', 'Обзор', 'dashboard'], ['/import', 'Пересменка', 'file'], ['/map', 'Номерной фонд', 'door'], ['/calendar', 'Календарь', 'calendar'], ['/people', 'Сотрудники', 'badge'], ['/pending', 'Без места', 'queue'],
  ['/guests', 'Гости', 'luggage'], ['/sport', 'Спорт', 'sport'], ['/rules', 'Правила', 'rule'], ['/journal', 'Журнал', 'history'],
];

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

// Дата и время в карточке коменданта; по нажатию — смена демо-даты системы
function DemoDate() {
  const { data } = useApi('/me');
  const [edit, setEdit] = useState(false);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id); }, []);
  if (!data) return null;
  const [, mo, d] = data.today.split('-');
  const hm = now.toTimeString().slice(0, 5);
  return edit ? (
    <span className="ad-user__date">
      <input type="date" defaultValue={data.today} autoFocus onBlur={() => setEdit(false)}
        onChange={async (e) => { if (e.target.value) { await api('/today', { method: 'PUT', body: { today: e.target.value } }); location.reload(); } }} />
    </span>
  ) : (
    <button className="ad-user__date" title="Демо: сменить текущую дату системы" onClick={() => setEdit(true)}>{+d} {MONTHS_GEN[mo - 1]}, {hm}</button>
  );
}

// Боковое меню, как в десктопной Flutter-версии (admin_shell.dart)
function Shell({ children }) {
  const u = auth.user;
  const { pathname } = useLocation();
  const pending = useApi('/pending', [pathname]).data?.length || 0;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { document.body.classList.toggle('ad-lock', open); return () => document.body.classList.remove('ad-lock'); }, [open]);
  const current = SECTIONS.find(([to]) => (to === '/' ? pathname === '/' : pathname.startsWith(to)))?.[1] || 'Обзор';
  return (
    <div className={'ad-shell' + (open ? ' menu-open' : '')}>
      {/* Телефон: верхняя панель с кнопкой меню */}
      <header className="ad-top">
        <a href="/" aria-label="На главную" className="ad-top__logo"><Logo dark={false} /></a>
        <span className="ad-top__title">{current}</span>
        {pending > 0 && <span className="ad-top__badge" aria-label={'Без места: ' + pending}>{pending}</span>}
        <ExitButton className="ad-top__exit" />
        <button className="ad-top__menu" aria-label={open ? 'Закрыть меню' : 'Открыть меню'} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'x' : 'menu'} size={24} />
        </button>
      </header>
      <div className="ad-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className="ad-side">
        <div className="ad-side__brand">
          <a href="/" aria-label="На главную"><Logo dark={false} /></a>
          <span className="ad-label gray">Вахтовые лагеря · Джеруй</span>
        </div>
        <nav className="ad-nav">
          {SECTIONS.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon name={icon} size={22} />{label}
              {to === '/pending' && pending > 0 && <span className="count">{pending}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="ad-side__foot">
          <div className="ad-user">
            <span className="ad-user__av">К</span>
            <div className="ad-user__txt"><b>Комендант</b><DemoDate /></div>
          </div>
          <ExitButton className="ad-exit" />
          <span className="ad-online">Сервер лагеря · на связи</span>
        </div>
      </aside>
      <main className="ad-main">{children}</main>
    </div>
  );
}

function App() {
  const u = auth.user;
  if (!u) return <Login />;
  if (u.role === 'worker') return <Worker />;
  if (u.role === 'instructor') return <Instructor />;
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/import" element={<Import />} />
        <Route path="/map" element={<CampMap />} />
        <Route path="/pending" element={<Pending />} />
        <Route path="/guests" element={<Guests />} />
        <Route path="/sport" element={<SportAdmin />} />
        <Route path="/people" element={<People />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/rules" element={<Rules />} />
        <Route path="/journal" element={<Journal />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Shell>
  );
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <ToastProvider>
      <DsStyles />
      <App />
    </ToastProvider>
  </BrowserRouter>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
