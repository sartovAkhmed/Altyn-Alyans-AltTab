import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './brand/colors_and_type.css';
import './styles.css';
import { auth, api, ru } from './api.js';
import { Logo, Icon, ToastProvider, useApi } from './ui.jsx';
import { Badge, Button, Checkbox, Cross, FileUploader, Input, Tabs, Tag, StatCard, SectionTitle } from './ds/index.js';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Import from './pages/Import.jsx';
import CampMap from './pages/CampMap.jsx';
import Pending from './pages/Pending.jsx';
import Guests from './pages/Guests.jsx';
import SportAdmin from './pages/SportAdmin.jsx';
import Journal from './pages/Journal.jsx';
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
  ['/', 'Обзор'], ['/import', 'Загрузка вахты'], ['/map', 'Шахматка'], ['/pending', 'Очередь'],
  ['/guests', 'Гости'], ['/sport', 'Спорт'], ['/journal', 'Журнал'],
];

function DemoDate() {
  const { data } = useApi('/me');
  const [edit, setEdit] = useState(false);
  if (!data) return null;
  return edit ? (
    <span className="date-chip" style={{ display: 'inline-flex', alignItems: 'center' }}>
      <input type="date" defaultValue={data.today} autoFocus onBlur={() => setEdit(false)}
        onChange={async (e) => { if (e.target.value) { await api('/today', { method: 'PUT', body: { today: e.target.value } }); location.reload(); } }} />
    </span>
  ) : (
    <button className="date-chip" title="Демо: сменить текущую дату системы" onClick={() => setEdit(true)}>Сегодня <span className="num">{ru(data.today)}</span></button>
  );
}

// Строка-разметка под шапкой, как колонтитул страниц гайдлайна
function Strip() {
  const { pathname } = useLocation();
  const i = Math.max(0, SECTIONS.findIndex(([to]) => to === pathname));
  const items = [
    ['Вахтовые лагеря', ''], [`Раздел ${String(i + 1).padStart(2, '0')}`, ''], [SECTIONS[i][1], 'opt'], ['Месторождение Джеруй', 'opt'], ['Альянс Алтын', ''],
  ];
  return (
    <div className="strip" aria-hidden="true">
      {items.map(([t, c], k) => (
        <div className={'strip-item ' + c} key={k}>
          {k > 0 && <span className="strip-line" />}
          <Cross bg="transparent" color="black" size="sm" />
          <span className="strip-label">{t}</span>
        </div>
      ))}
    </div>
  );
}

function Shell({ children }) {
  const u = auth.user;
  return (
    <>
      <header className="header">
        <div className="header-in">
          <a href="/" aria-label="На главную"><Logo /></a>
          <nav className="nav">
            {SECTIONS.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
          </nav>
          <div className="spacer" />
          <div className="header-user">
            <DemoDate />
            <span className="nowrap">{u?.name}</span>
            <Button variant="icon" onDark aria-label="Выйти" title="Выйти" onClick={() => { auth.clear(); location.href = '/'; }}><Icon name="logout" size={18} /></Button>
          </div>
        </div>
      </header>
      <Strip />
      <main className="page">{children}</main>
    </>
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
