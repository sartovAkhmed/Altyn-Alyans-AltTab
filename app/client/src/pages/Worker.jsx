import { useEffect, useMemo, useState } from 'react';
import { api, auth, qs, wd, addDays } from '../api.js';
import { useApi, Loading, ErrorBox, useToast, Logo, Icon, ExitButton } from '../ui.jsx';
import { Button } from '../ds/index.js';
import { QrCode } from '../qr.jsx';
import '../worker.css';

// Шапка для экранов инструктора (используется в Instructor.jsx)
export function MobileHead({ title, sub, children }) {
  return (
    <header className="m-head">
      <div className="row between">
        <Logo />
        <ExitButton dark />
      </div>
      <div className="stack s" style={{ marginTop: 'var(--sp-8)' }}>
        <span className="label-caps" style={{ color: 'var(--corp-yellow)' }}>{sub}</span>
        <h1 style={{ fontSize: 'var(--fs-h2)', lineHeight: 1.1 }}>{title}</h1>
        {children}
      </div>
    </header>
  );
}

// ---------- Мобильное приложение вахтовика: как worker_shell.dart во Flutter ----------
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const dayMonth = (d) => `${+d.slice(8)} ${MONTHS[d.slice(5, 7) - 1]}`;
const shortDate = (d) => `${d.slice(8)}.${d.slice(5, 7)}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// Время лагеря (Джеруй, UTC+6), как на сервере
const nowHM = () => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const kindIcon = (o) => (/футбол|волейбол|мяч/i.test(o) ? 'ball' : 'sport');
// Удобно для смены: занятие не пересекается с рабочими часами (дневная 08–20, ночная 20–08)
const fitsShift = (s, shift) => (shift === 'Ночная' ? s.start >= '08:00' && s.end <= '20:00' : s.end <= '08:00' || s.start >= '20:00');
const dayLabel = (d, today) => (d === today ? 'Сегодня' : d === addDays(today, 1) ? 'Завтра' : `${wd(d)}, ${dayMonth(d)}`);
const pref = (k, def) => localStorage.getItem('wk.' + k) || def;

export default function Worker() {
  const [tab, setTab] = useState('home');
  const [theme, setThemeS] = useState(pref('theme', 'auto'));
  const [scale, setScaleS] = useState(+pref('scale', '1'));
  // Состояние экрана «Спорт» живёт здесь, чтобы при переходах между вкладками не сбрасывались день и фильтры
  const [sportDay, setSportDay] = useState(null);
  const [onlyMine, setOnlyMine] = useState(true);
  const [kind, setKind] = useState(null);
  const me = useApi('/my');
  useEffect(() => { document.body.classList.add('wk-body'); return () => document.body.classList.remove('wk-body'); }, []);
  const mine = useApi('/sport/my', [tab]);
  if (me.error) return <ErrorBox error={me.error} />;
  if (!me.data) return <Loading />;
  const e = me.data.employee;
  const dark = theme === 'dark' || (theme === 'auto' && e.shift === 'Ночная');
  const ctx = {
    me: me.data, mine: mine.data || [], reloadMine: mine.reload, go: (t, day) => { if (day) { setSportDay(day); setKind(null); } setTab(t); scrollTo(0, 0); },
    sport: { day: sportDay, setDay: setSportDay, onlyMine, setOnlyMine, kind, setKind },
    theme, setTheme: (v) => { localStorage.setItem('wk.theme', v); setThemeS(v); },
    scale, setScale: (v) => { localStorage.setItem('wk.scale', String(v)); setScaleS(v); },
  };
  const NAV = [['home', 'Главная', 'home'], ['sport', 'Спорт', 'sport'], ['bookings', 'Записи', 'calcheck'], ['profile', 'Профиль', 'user']];
  return (
    <div className={'wk' + (dark ? ' dark' : '')}>
      <div className="wk-app" style={{ zoom: scale }}>
        {tab === 'home' && <Home {...ctx} />}
        {tab === 'sport' && <Sport {...ctx} />}
        {tab === 'bookings' && <Bookings {...ctx} />}
        {tab === 'profile' && <Profile {...ctx} />}
      </div>
      <nav className="wk-nav">
        {NAV.map(([k, l, ic]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); scrollTo(0, 0); }}>
            <span className="ind"><Icon name={ic} size={26} />{k === 'bookings' && ctx.mine.length > 0 && tab !== k && <span className="badge">{ctx.mine.length}</span>}</span>
            {l}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Panel({ className = '', children, ...rest }) { return <div className={'wk-panel ' + className} {...rest}>{children}</div>; }
function Big({ kind = 'primary', icon, children, ...rest }) {
  return <button className={'wk-btn ' + kind} {...rest}>{icon && <Icon name={icon} size={22} />}{children}</button>;
}
function Notice({ tone = '', icon, title, children }) {
  return <div className={'wk-notice ' + tone}><Icon name={icon} size={24} /><div>{title && <b>{title}</b>}<span>{children}</span></div></div>;
}
function Info({ icon, label, value }) {
  return (
    <div className="wk-info">
      <span className="wk-info__ic"><Icon name={icon} size={22} /></span>
      <div style={{ flex: 1, minWidth: 0 }}><small>{label}</small><b>{value}</b></div>
    </div>
  );
}
function Sheet({ onClose, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="wk-sheet-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="wk-sheet"><div className="wk-sheet__grip" />{children}</div>
    </div>
  );
}

// Состояние вахты: на объекте / скоро заезд / дома
function stayInfo(me) {
  const c = me.current;
  if (!c) return { status: 'home' };
  if (c.check_in > me.today) return { status: 'upcoming', c };
  const total = daysBetween(c.check_in, c.check_out);
  const day = Math.min(total, daysBetween(c.check_in, me.today) + 1);
  return { status: 'onSite', c, day, total };
}

// Электронный пропуск на ближайшую тренировку
// Содержимое QR — как во Flutter: метка системы, табельный номер, занятие
const qrValue = (tab, b) => `ALTYN|${tab}|${b.session}`;

function PassCard({ b, me, onCancel, onQr }) {
  const e = me.employee;
  return (
    <div className="wk-pass">
      <div className="wk-pass__head"><span className="wk-cap">Электронный пропуск</span><i /><span className="wk-cross" /></div>
      <h3>{b.object}</h3>
      <div className="when">{dayLabel(b.date, me.today)} · {b.start}–{b.end}</div>
      <div className="where">{b.object} · {b.camp}</div>
      <button className="wk-pass__qr" aria-label="Открыть QR-код крупно" onClick={onQr}><QrCode value={qrValue(e.tab, b)} size={196} /></button>
      <div className="wk-pass__tab">№ {e.tab}</div>
      <div className="wk-pass__name">{e.name}</div>
      <div className="hint">Покажите этот код инструктору на входе</div>
      <Big kind="ghost-light" icon="x" onClick={onCancel}>Отменить запись</Big>
      <div className="rule">Бесплатная отмена не позднее чем за 1 час до начала. После 3 неявок запись доступна только за сутки.</div>
    </div>
  );
}

function useCancel(reload) {
  const toast = useToast();
  const [ask, setAsk] = useState(null);
  const sheet = ask && (
    <Sheet onClose={() => setAsk(null)}>
      <h3>Отменить запись?</h3>
      <p style={{ fontSize: 18, fontWeight: 500, color: 'var(--tx)', marginBottom: 8 }}>{ask.object} · {ask.label}</p>
      <p>Место освободится для других.</p>
      <div className="wk-gap l" />
      <Big kind="danger" onClick={async () => {
        try { await api(`/sport/bookings/${ask.id}`, { method: 'DELETE' }); toast('Запись отменена'); } catch (e) { toast(e.message, 'error'); }
        setAsk(null); reload();
      }}>Да, отменить</Big>
      <div className="wk-gap s" />
      <Big kind="secondary" onClick={() => setAsk(null)}>Нет, оставить</Big>
    </Sheet>
  );
  return [setAsk, sheet];
}
function useQr(me) {
  const [b, setB] = useState(null);
  const e = me.employee;
  const sheet = b && (
    <Sheet onClose={() => setB(null)}>
      <h3 style={{ textAlign: 'center', marginBottom: 4 }}>{b.object}</h3>
      <p style={{ textAlign: 'center', fontSize: 18 }}>{dayLabel(b.date, me.today)} · {b.start}–{b.end}</p>
      <div className="wk-qrbig"><QrCode value={qrValue(e.tab, b)} size={240} /></div>
      <p style={{ textAlign: 'center', fontSize: 17, fontWeight: 500, color: 'var(--tx)' }}>{e.name} · Таб. № {e.tab}</p>
      <p style={{ textAlign: 'center', fontSize: 16, color: 'var(--muted)', marginTop: 4 }}>Покажите этот код инструктору на входе</p>
      <div className="wk-gap l" />
      <Big kind="dark" onClick={() => setB(null)}>OK</Big>
    </Sheet>
  );
  return [setB, sheet];
}
const bookingLabel = (b, today) => `${dayLabel(b.date, today)}, ${b.start}–${b.end}`;

// ---------- Главная ----------
function Home({ me, mine, reloadMine, go }) {
  const e = me.employee;
  const st = stayInfo(me);
  const next = mine.find((b) => b.date > me.today || (b.date === me.today && b.end > nowHM()));
  const [cancel, sheet] = useCancel(reloadMine);
  const [showQr, qrSheet] = useQr(me);
  const c = st.c;
  const p = me.partner;
  const wdFull = WEEKDAYS[new Date(me.today + 'T00:00:00Z').getUTCDay()];
  return (
    <div className="wk-page">
      <div className="wk-top"><Logo dark={false} /><div className="row" style={{ gap: 12 }}><Icon name="wifi" size={20} /><ExitButton /></div></div>
      <h1 className="wk-title">Здравствуйте, {e.name.split(' ')[1] || e.name}</h1>
      <p className="wk-sub">{wdFull[0].toUpperCase() + wdFull.slice(1)}, {dayMonth(me.today)}</p>

      {st.status === 'home' && <><Notice tone="ok" icon="home" title="Вы сейчас дома">Место появится после загрузки списка на вахту. Закреплённая кровать сохраняется за вами.</Notice><div className="wk-gap" /></>}
      {st.status === 'upcoming' && <><Notice icon="bus" title="Скоро заезд">Ваша вахта начинается {dayMonth(c.check_in)}. Место уже готово.</Notice><div className="wk-gap" /></>}
      {st.status === 'onSite' && c.camp.includes('2700') && st.day <= 3 && (
        <><Notice icon="mountain" title={`Высота 2700 м · день ${st.day} после заезда`}>Первые 3 дня лучше лёгкая нагрузка: растяжка, кардио без рывков. Пейте больше воды.</Notice><div className="wk-gap" /></>
      )}

      {c && (
        <>
          <div className="wk-pass">
            <div className="wk-pass__head"><span className="wk-cap">Моя комната</span><i /><span className="wk-cross" /></div>
            <div className="wk-pass__cells">
              <div className="wk-pass__cell"><small>Корпус</small><b>{c.building}</b></div>
              <span className="wk-pass__div" />
              <div className="wk-pass__cell"><small>Комната</small><b>{c.room.split('-').slice(1).join('-') || c.room}</b></div>
              <span className="wk-pass__div" />
              <div className="wk-pass__cell"><small>Кровать</small><b>{c.bed.split('-').pop()}</b></div>
            </div>
            <div className="wk-pass__line" />
            <div className="wk-pass__where">{c.camp} · {c.floor} этаж</div>
            {c.source?.startsWith('import') && <div className="wk-pass__algo"><Icon name="sparkle" size={18} />Место подобрано системой по правилам заселения</div>}
          </div>
          <div className="wk-gap" />
        </>
      )}

      <Panel style={{ padding: '10px 20px 14px' }}>
        <Info icon={e.shift === 'Ночная' ? 'moon' : 'sun'} label="Смена" value={e.shift === 'Ночная' ? 'Ночная · 20:00–08:00' : 'Дневная · 08:00–20:00'} />
        <Info icon="calendar" label="Вахта" value={c ? `${shortDate(c.check_in)} – ${shortDate(c.check_out)}${st.status === 'onSite' ? ` · День ${st.day} из ${st.total}` : ''}` : 'не назначена'} />
        {st.status === 'onSite' && <div style={{ paddingLeft: 58, paddingBottom: 6 }}><div className="wk-load"><span style={{ width: `${(st.day / st.total) * 100}%` }} /></div></div>}
        <Info icon="people" label="Сменщик" value={p ? `${p.name} — ${p.onSite ? `на вахте до ${shortDate(p.until)}` : p.next ? `дома, приедет ${shortDate(p.next)}` : 'дома'}` : 'пока не назначен'} />
      </Panel>
      <div className="wk-gap" />

      {next ? (
        <>
          <PassCard b={next} me={me} onQr={() => showQr(next)} onCancel={() => cancel({ ...next, label: bookingLabel(next, me.today) })} />
          <div className="wk-gap s" />
          <Big kind="secondary" icon="plus" onClick={() => go('sport')}>Записаться в спортзал</Big>
        </>
      ) : (
        <Panel>
          <div className="wk-cap">Ближайшая тренировка</div>
          <div className="wk-gap s" />
          <p style={{ fontSize: 17, color: 'var(--tx2)', margin: '0 0 16px' }}>Вы пока никуда не записаны</p>
          <Big icon="sport" onClick={() => go('sport')}>Записаться в спортзал</Big>
        </Panel>
      )}
      {sheet}{qrSheet}
    </div>
  );
}

// ---------- Спорт ----------
function Sport({ me, reloadMine, sport }) {
  const e = me.employee;
  const toast = useToast();
  const { onlyMine, setOnlyMine, kind, setKind } = sport;
  const [confirm, setConfirm] = useState(null);
  const { data, error, reload } = useApi('/sport/sessions' + qs({ from: me.today, to: addDays(me.today, 13) }));
  const [cancel, sheet] = useCancel(() => { reload(); reloadMine(); });
  const days = useMemo(() => (data ? [...new Set(data.sessions.filter((s) => s.onShift).map((s) => s.date))] : []), [data]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const st = stayInfo(me);
  const day = days.includes(sport.day) ? sport.day : days[0];
  const objects = [...new Set(data.sessions.map((s) => s.object))];
  const past = (s) => s.date === me.today && s.start <= nowHM();
  // Занятия, на которые вы записаны, видны всегда — даже если фильтр их бы скрыл
  const list = data.sessions.filter((s) => s.date === day && !past(s) && (s.my_booking || ((!kind || s.object === kind) && (!onlyMine || fitsShift(s, e.shift)))));
  const limit = data.weekLimit || 4;
  const weekOf = (d) => { const x = new Date(d + 'T00:00:00Z'); return addDays(d, -((x.getUTCDay() + 6) % 7)); };
  const usedInWeek = (d) => data.sessions.filter((s) => s.my_booking && weekOf(s.date) === weekOf(d)).length;
  const bookedDays = new Set(data.sessions.filter((s) => s.my_booking).map((s) => s.date));

  const book = async (s) => {
    setConfirm(null);
    try { const r = await api(`/sport/sessions/${s.id}/book`, { method: 'POST' }); toast(`Вы записаны. Осталось мест: ${r.left}`); }
    catch (err) { toast(err.message, 'error'); }
    reload(); reloadMine();
  };

  return (
    <div className="wk-page" style={{ paddingTop: 20 }}>
      <div className="wk-titlebar"><h1 className="wk-title">Спортзал и секции</h1><ExitButton /></div>
      <p className="wk-sub s">{data.camp} · {e.shift === 'Ночная' ? 'ночная смена' : 'дневная смена'}</p>
      {days.length === 0 ? (
        <Notice icon="clock" title="Запись откроется в первый день вахты">
          Записаться можно только на дни, когда вы в лагере{st.c ? `: с ${dayMonth(st.c.check_in)}` : ''}.
        </Notice>
      ) : (
        <>
          <div className="wk-days">
            {days.map((d, i) => (
              <button key={d} className={'wk-day' + (d === day ? ' on' : '')} style={{ '--i': i }} onClick={() => sport.setDay(d)}>
                <small className={d === me.today ? 'today' : ''}>{d === me.today ? 'Сегодня' : wd(d)}</small><b>{+d.slice(8)}</b>
                {bookedDays.has(d) && <i className="wk-day__dot" />}
              </button>
            ))}
          </div>
          <div className="wk-gap s" />
          <label className="wk-switch">
            <Icon name="clock" size={24} /><span>Только удобное для моей смены</span>
            <input type="checkbox" checked={onlyMine} onChange={(ev) => setOnlyMine(ev.target.checked)} /><i />
          </label>
          {objects.length > 1 && (
            <>
              <div className="wk-gap s" />
              <div className="wk-chips">
                {[null, ...objects].map((o) => <button key={o || 'all'} className={'wk-chip' + (kind === o ? ' on' : '')} onClick={() => setKind(o)}>{o || 'Все'}</button>)}
              </div>
            </>
          )}
          <div className="wk-gap s" />
          <div className="wk-rules"><Icon name="info" size={22} /><span>Лимит: до {limit} записей в неделю — на этой неделе {usedInWeek(day)} из {limit} · Вход в зал только в сменной обуви</span></div>
          <div className="wk-gap s" />
          {list.length === 0 && (
            <Panel>
              <p style={{ fontSize: 17, color: 'var(--tx2)', margin: '0 0 16px' }}>На этот день нет занятий, удобных для вашей смены</p>
              <Big kind="secondary" onClick={() => setOnlyMine(false)}>Показать все занятия</Big>
            </Panel>
          )}
          {list.map((s, idx) => {
            const free = s.capacity - s.booked;
            const full = free <= 0;
            const fits = fitsShift(s, e.shift);
            return (
              <Panel key={s.id} className={'wk-sess wk-rise' + (s.my_booking ? ' ok' : '')} style={{ marginBottom: 12, '--i': idx }}>
                <div className="wk-sess__top">
                  <div><div className="time">{s.start}–{s.end}</div><div className="kind">{s.object}</div><div className="instr">Инструктор: {s.instructor}</div></div>
                  <span className="wk-kind-ic"><Icon name={kindIcon(s.object)} size={28} /></span>
                </div>
                <div className={'places' + (full ? ' full' : '')}>{full ? 'Мест нет' : `Свободно ${free} из ${s.capacity}`}</div>
                <div className={'wk-load' + (full ? ' full' : '')}><span style={{ width: `${Math.min(100, (s.booked / s.capacity) * 100)}%` }} /></div>
                <div className={'wk-fit' + (fits ? '' : ' warn')}><Icon name={fits ? 'check' : 'clock'} size={20} />{fits ? 'Удобно для вашей смены' : 'Во время вашей смены'}</div>
                {s.my_booking ? (
                  <>
                    <div className="wk-booked"><Icon name="checkc" size={26} />Вы записаны</div>
                    <Big kind="danger" onClick={() => cancel({ id: s.my_booking, object: s.object, label: bookingLabel(s, me.today) })}>Отменить</Big>
                  </>
                ) : (
                  <Big icon="plus" disabled={full} onClick={() => setConfirm(s)}>{full ? 'Мест нет' : 'Записаться'}</Big>
                )}
              </Panel>
            );
          })}
        </>
      )}
      {confirm && (
        <Sheet onClose={() => setConfirm(null)}>
          <h3>Записаться: {confirm.object}?</h3>
          <p style={{ fontSize: 18, fontWeight: 500, color: usedInWeek(confirm.date) >= limit ? 'var(--err)' : 'var(--accent)', marginBottom: 8 }}>
            {usedInWeek(confirm.date) >= limit ? `На этой неделе уже ${limit} записи — это лимит` : `После этого останется записей на неделю: ${limit - usedInWeek(confirm.date) - 1}`}
          </p>
          <div className="row2"><span>Когда</span><b>{bookingLabel(confirm, me.today)}</b></div>
          <div className="row2"><span>Где</span><b>{confirm.object}</b></div>
          <div className="row2"><span>Мест</span><b>Свободно {confirm.capacity - confirm.booked} из {confirm.capacity}</b></div>
          {!fitsShift(confirm, e.shift) && <><div className="wk-gap s" /><Notice icon="clock">Занятие идёт во время вашей смены. Проверьте, что вас отпустят.</Notice></>}
          <div className="wk-gap l" />
          <Big onClick={() => book(confirm)}>Да, записаться</Big>
          <div className="wk-gap s" />
          <Big kind="secondary" onClick={() => setConfirm(null)}>Отмена</Big>
        </Sheet>
      )}
      {sheet}
    </div>
  );
}

// ---------- Мои записи ----------
function Bookings({ me, mine, reloadMine, go }) {
  const [cancel, sheet] = useCancel(reloadMine);
  const list = mine.filter((b) => b.date > me.today || (b.date === me.today && b.end > nowHM()));
  const [showQr, qrSheet] = useQr(me);
  const pass = list[0];
  return (
    <div className="wk-page" style={{ paddingTop: 20 }}>
      <div className="wk-titlebar"><h1 className="wk-title">Мои записи</h1><ExitButton /></div>
      <div className="wk-gap" />
      {list.length === 0 ? (
        <Panel className="wk-empty">
          <Icon name="calcheck" size={56} />
          <b>Записей пока нет</b>
          <p>Выберите тренировку — это займёт меньше минуты</p>
          <Big icon="sport" onClick={() => go('sport')}>Выбрать тренировку</Big>
        </Panel>
      ) : (
        <>
          <PassCard b={pass} me={me} onQr={() => showQr(pass)} onCancel={() => cancel({ ...pass, label: bookingLabel(pass, me.today) })} />
          <div className="wk-gap l" />
          <div className="wk-cap">Предстоящие</div>
          <div style={{ height: 10 }} />
          {list.map((b) => (
            <Panel key={b.id} className="wk-rise" style={{ padding: 16, marginBottom: 12, '--i': list.indexOf(b) }}>
              <div className="wk-tile__row">
                <span className="wk-kind-ic"><Icon name={kindIcon(b.object)} size={28} /></span>
                <div style={{ flex: 1 }}><b>{b.object}</b><span>{dayLabel(b.date, me.today)} · {b.start}–{b.end}</span><em>Вы записаны</em></div>
                <button className="wk-open" aria-label="Открыть в расписании" onClick={() => go('sport', b.date)}><Icon name="right" size={22} /></button>
              </div>
              <div className="wk-btns">
                <Big kind="secondary" icon="qr" onClick={() => showQr(b)}>QR</Big>
                <Big kind="danger" onClick={() => cancel({ ...b, label: bookingLabel(b, me.today) })}>Отменить</Big>
              </div>
            </Panel>
          ))}
        </>
      )}
      <p className="wk-note">Правила: до 4 записей в неделю · отмена не позже чем за 1 час · после 3 неявок запись только за сутки</p>
      {sheet}{qrSheet}
    </div>
  );
}

// ---------- Профиль ----------
function Choice({ title, hint, value, options, onChange }) {
  return (
    <div>
      <div className="wk-cap">{title}</div>
      <div className="wk-choice">{options.map(([v, l]) => <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
      {hint && <div className="wk-hint">{hint}</div>}
    </div>
  );
}

function Profile({ me, theme, setTheme, scale, setScale }) {
  const e = me.employee;
  const initials = e.name.split(' ').slice(0, 2).map((x) => x[0]).join('');
  return (
    <div className="wk-page" style={{ paddingTop: 20 }}>
      <div className="wk-titlebar"><h1 className="wk-title">Профиль</h1><ExitButton /></div>
      <div className="wk-gap" />
      <Panel className="wk-prof">
        <span className="wk-avatar">{initials}</span>
        <div><b>{e.name}</b><div className="tab">Таб. № {e.tab}</div><div className="pos">{e.position} · {e.dept}</div></div>
      </Panel>
      <div className="wk-gap l" />
      <Choice title="Размер текста" value={scale} onChange={setScale} options={[[1, 'Обычный'], [1.15, 'Крупный'], [1.3, 'Очень крупный']]} />
      <div className="wk-gap" />
      <Choice title="Оформление" value={theme} onChange={setTheme} hint="«По смене»: ночной смене — тёмное, чтобы не слепило перед работой"
        options={[['auto', 'По смене'], ['light', 'Светлое'], ['dark', 'Тёмное']]} />
      <div className="wk-gap l" />
      <Panel className="wk-help">
        <Icon name="help" size={28} />
        <div><b>Вопросы по заселению</b><span>Комендант лагеря · кабинет на 1 этаже П1 · внутр. 1-20</span></div>
      </Panel>
      <div className="wk-gap l" />
      <Big kind="danger" icon="logout" onClick={() => { auth.clear(); location.href = '/'; }}>Выйти</Big>
      <div className="wk-server"><Icon name="wifi" size={18} />Сервер лагеря: на связи</div>
    </div>
  );
}
