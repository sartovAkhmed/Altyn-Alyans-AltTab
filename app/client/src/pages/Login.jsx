import { useEffect, useState } from 'react';
import { api, auth } from '../api.js';
import { Logo } from '../ui.jsx';
import { Button, Input, SectionTitle, Tabs } from '../ds/index.js';

// Демо-учётные записи прототипа (условные данные)
const DEMO = [
  { login: 'komendant', pin: '1234', title: 'Комендант', sub: 'Расселение, шахматка' },
  { login: '1002', pin: '0000', title: 'Вахтовик', sub: 'Пионерский лагерь' },
  { login: 'kasymov', pin: '1234', title: 'Инструктор', sub: 'Футбол, волейбол' },
  { login: '1569', pin: '0000', title: 'Вахтовик', sub: 'Лагерь 2700' },
];

export default function Login() {
  const [mode, setMode] = useState('tab');
  const [login, setLogin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (l = login, p = pin) => {
    setBusy(true); setError('');
    try {
      const r = await api('/login', { method: 'POST', body: { login: l, pin: p } });
      auth.set(r.token, r.user);
      location.href = '/';
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <section className="login-hero">
        <Logo />
        <div className="stack l">
          <span className="label-caps" style={{ color: 'var(--corp-yellow)' }}>Месторождение Джеруй</span>
          <h1 className="hero-title">Вахтовые<br />лагеря</h1>
          <div className="kpis on-dark" style={{ '--n': 3, maxWidth: 560 }}>
            <div className="kpi"><div className="v">2</div><div className="l">лагеря</div></div>
            <div className="kpi"><div className="v">600</div><div className="l">койко-мест</div></div>
            <div className="kpi"><div className="v">24/7</div><div className="l">в локальной сети без интернета</div></div>
          </div>
        </div>
      </section>
      <section className="login-form">
        <SectionTitle>Вход</SectionTitle>
        <h2 style={{ fontSize: 'var(--fs-panel)', lineHeight: 'var(--lh-panel)' }}>{{ tab: 'Войдите по табельному номеру', email: 'Войдите по корпоративной почте', reg: 'Зарегистрируйтесь по почте' }[mode]}</h2>
        <Tabs variant="underline" items={[{ value: 'tab', label: 'Табельный номер' }, { value: 'email', label: 'Почта' }, { value: 'reg', label: 'Регистрация' }]} value={mode} onChange={setMode} />
        {mode === 'reg' ? <Register onLogin={() => setMode('email')} /> : mode === 'email' ? <EmailLogin onRegister={() => setMode('reg')} /> : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Input label="Табельный номер или логин" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required />
          <Input label="PIN-код" type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" inputMode="numeric" required />
          {error && <div className="note avariya">{error}</div>}
          <Button type="submit" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</Button>
        </form>)}
        <span className="label-caps">Демо-доступ для защиты кейса</span>
        <div className="demo">
          {DEMO.map((d) => (
            <button key={d.login} onClick={() => submit(d.login, d.pin)}><b>{d.title}</b><span>{d.sub}</span></button>
          ))}
        </div>
      </section>
    </div>
  );
}

// Вход по почте: адрес → одноразовый код из письма → вход. Код действует 10 минут, 5 попыток.
function EmailLogin({ onRegister }) {
  const [cfg, setCfg] = useState(null);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(null); // { demo, code }
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/login/email/config').then(setCfg).catch(() => {}); }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const full = email.includes('@') ? email.trim() : email.trim() + '@' + (cfg?.domain || '');
  const request = async () => {
    setBusy(true); setError('');
    try { const r = await api('/login/email/request', { method: 'POST', body: { email: full } }); setSent(r); setCode(''); setWait(60); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setError('');
    try { const r = await api('/login/email/verify', { method: 'POST', body: { email: full, code } }); auth.set(r.token, r.user); location.href = '/'; }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (!sent) return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); request(); }}>
      <Input label="Рабочая почта" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required
        placeholder={'z.orozbekov@' + (cfg?.domain || '')} helper={cfg && !email.includes('@') && email ? 'Адрес: ' + full : 'Пришлём одноразовый код для входа'} />
      {error && <div className="note avariya">{error}</div>}
      <Button type="submit" disabled={busy || !email.trim()}>{busy ? 'Отправляем…' : 'Получить код'}</Button>
      <div className="row wrap" style={{ gap: 4 }}><span className="caption">Адрес ещё не подтверждён?</span><Button type="button" variant="text" onClick={onRegister}>Зарегистрироваться</Button></div>
    </form>
  );
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); verify(); }}>
      <div className="body-sm">Если адрес <b style={{ fontWeight: 500 }}>{full}</b> зарегистрирован, на него отправлен код из 6 цифр. Код действует 10 минут.</div>
      {sent.demo && (
        <div className="note gray stack s" style={{ alignItems: 'flex-start' }}>
          <span className="label-caps">Демо-режим: почтовый сервер не подключён</span>
          <span>{sent.code ? <>Текст письма: код для входа <b className="num" style={{ fontWeight: 500 }}>{sent.code}</b></> : 'Адрес не найден, письмо не отправлено'}</span>
        </div>
      )}
      <Input label="Код из письма" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus required />
      {error && <div className="note avariya">{error}</div>}
      <Button type="submit" disabled={busy || code.length !== 6}>{busy ? 'Проверяем…' : 'Войти'}</Button>
      <div className="row between wrap">
        <Button type="button" variant="text" onClick={() => { setSent(null); setError(''); }}>Изменить адрес</Button>
        {wait > 0 ? <span className="caption">Повторно через <span className="num">{wait}</span> с</span>
          : <Button type="button" variant="text" disabled={busy} onClick={request}>Отправить код снова</Button>}
      </div>
    </form>
  );
}

// Регистрация: табельный номер и фамилия сверяются с данными отдела кадров, адрес подтверждается кодом из письма.
// После регистрации сотрудник входит по этому адресу на вкладке «Почта».
function Register({ onLogin }) {
  const [cfg, setCfg] = useState(null);
  const [f, setF] = useState({ tab: '', surname: '', email: '' });
  const [sent, setSent] = useState(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/login/email/config').then(setCfg).catch(() => {}); }, []);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const email = f.email.trim();
  const request = async () => {
    setBusy(true); setError('');
    try { const r = await api('/login/register/request', { method: 'POST', body: { ...f, email } }); setSent(r); setCode(''); setWait(60); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setError('');
    try { const r = await api('/login/register/verify', { method: 'POST', body: { email, code } }); auth.set(r.token, r.user); location.href = '/'; }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  if (!sent) return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); request(); }}>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 140px' }}><Input label="Табельный номер" value={f.tab} onChange={set('tab')} inputMode="numeric" required /></div>
        <div style={{ flex: '2 1 200px' }}><Input label="Фамилия" value={f.surname} onChange={set('surname')} autoComplete="family-name" required /></div>
      </div>
      <Input label="Почта" value={f.email} onChange={set('email')} type="email" autoComplete="email" inputMode="email" required
        placeholder={'name@' + (cfg?.domain || '')} helper="Рабочая или личная. На неё придёт код подтверждения, затем по ней можно входить" />
      {error && <div className="note avariya">{error}</div>}
      <Button type="submit" disabled={busy || !f.tab.trim() || !f.surname.trim() || !email}>{busy ? 'Отправляем…' : 'Получить код'}</Button>
      <div className="row wrap" style={{ gap: 4 }}><span className="caption">Уже зарегистрированы?</span><Button type="button" variant="text" onClick={onLogin}>Войти по почте</Button></div>
    </form>
  );
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); verify(); }}>
      <div className="body-sm">Данные совпали с отделом кадров. На адрес <b style={{ fontWeight: 500 }}>{email}</b> отправлен код из 6 цифр. Код действует 10 минут.</div>
      {sent.demo && sent.code && (
        <div className="note gray stack s" style={{ alignItems: 'flex-start' }}>
          <span className="label-caps">Демо-режим: почтовый сервер не подключён</span>
          <span>Текст письма: код подтверждения <b className="num" style={{ fontWeight: 500 }}>{sent.code}</b></span>
        </div>
      )}
      <Input label="Код из письма" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus required />
      {error && <div className="note avariya">{error}</div>}
      <Button type="submit" disabled={busy || code.length !== 6}>{busy ? 'Проверяем…' : 'Подтвердить и войти'}</Button>
      <div className="row between wrap">
        <Button type="button" variant="text" onClick={() => { setSent(null); setError(''); }}>Изменить данные</Button>
        {wait > 0 ? <span className="caption">Повторно через <span className="num">{wait}</span> с</span>
          : <Button type="button" variant="text" disabled={busy} onClick={request}>Отправить код снова</Button>}
      </div>
    </form>
  );
}
