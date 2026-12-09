import { useEffect, useMemo, useState } from 'react';
import { api, auth, qs, ru, wd, short, addDays, plural } from '../api.js';
import { useApi, Loading, ErrorBox, Bar, useToast, Logo, Icon } from '../ui.jsx';
import { Badge, Button, Tabs, Tag } from '../ds/index.js';

export function MobileHead({ title, sub, children }) {
  return (
    <header className="m-head">
      <div className="row between">
        <Logo />
        <Button variant="icon" onDark aria-label="Выйти" onClick={() => { auth.clear(); location.href = '/'; }}><Icon name="logout" size={18} /></Button>
      </div>
      <div className="stack s" style={{ marginTop: 'var(--sp-8)' }}>
        <span className="label-caps" style={{ color: 'var(--corp-yellow)' }}>{sub}</span>
        <h1 style={{ fontSize: 'var(--fs-h2)', lineHeight: 1.1 }}>{title}</h1>
        {children}
      </div>
    </header>
  );
}

export default function Worker() {
  const [tab, setTab] = useState('schedule');
  const me = useApi('/my');
  const mine = useApi('/sport/my', [tab]);
  if (me.error) return <ErrorBox error={me.error} />;
  if (!me.data) return <Loading />;
  const { employee: e, current } = me.data;
  return (
    <div className="mobile">
      <MobileHead title={e.name} sub={`${e.position} · ${e.shift.toLowerCase()} смена`}>
        {current && <div className="body-sm tertiary">{current.camp} · комната {current.room}</div>}
      </MobileHead>
      <div className="m-body">
        {tab === 'schedule' && <Schedule me={me.data} onChange={mine.reload} />}
        {tab === 'my' && <MyBookings list={mine.data} reload={mine.reload} today={me.data.today} />}
        {tab === 'home' && <Home me={me.data} />}
      </div>
      <nav className="tabbar">
        <button className={tab === 'schedule' ? 'on' : ''} onClick={() => setTab('schedule')}><Icon name="calendar" />Расписание</button>
        <button className={tab === 'my' ? 'on' : ''} onClick={() => setTab('my')}><Icon name="list" />Мои записи{mine.data?.length ? ` (${mine.data.length})` : ''}</button>
        <button className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}><Icon name="home" />Жильё</button>
      </nav>
    </div>
  );
}

function Schedule({ me, onChange }) {
  const toast = useToast();
  const [day, setDay] = useState(me.today);
  const [obj, setObj] = useState('все');
  const { data, error, reload } = useApi('/sport/sessions' + qs({ from: me.today, to: addDays(me.today, 13) }));
  const days = useMemo(() => [...Array(14)].map((_, i) => addDays(me.today, i)), [me.today]);
  const onShift = (d) => data?.sessions.some((s) => s.date === d && s.onShift);
  useEffect(() => {
    // Если сегодня вахтовик дома — переключаемся на первый день вахты
    if (data && !onShift(day)) { const first = days.find(onShift); if (first) setDay(first); }
  }, [data]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const objects = [...new Set(data.sessions.map((s) => s.object))];
  const list = data.sessions.filter((s) => s.date === day && (obj === 'все' || s.object === obj));
  const book = async (s) => {
    try { const r = await api(`/sport/sessions/${s.id}/book`, { method: 'POST' }); toast(`Вы записаны: ${s.object}, ${short(s.date)} ${s.start}. Осталось мест: ${r.left}`); }
    catch (e) { toast(e.message, 'error'); }
    reload(); onChange();
  };
  const cancel = async (s) => {
    try { await api(`/sport/bookings/${s.my_booking}`, { method: 'DELETE' }); toast('Запись отменена'); } catch (e) { toast(e.message, 'error'); }
    reload(); onChange();
  };
  return (
    <>
      <div className="card tight stack">
        <span className="label-accent">{data.camp}</span>
        <div className="days">
          {days.map((d) => (
            <button key={d} className={(d === day ? 'on ' : '') + (onShift(d) ? '' : 'off')} onClick={() => setDay(d)}>
              <small>{wd(d)}</small><b>{d.slice(8)}</b>
            </button>
          ))}
        </div>
        {objects.length > 1 && (
          <div style={{ overflowX: 'auto' }}>
            <Tabs variant="underline" items={['все', ...objects].map((o) => ({ value: o, label: o === 'все' ? 'Все' : o }))} value={obj} onChange={setObj} />
          </div>
        )}
      </div>
      {!onShift(day) && <div className="note">{ru(day)} вы не на вахте, запись недоступна.</div>}
      {list.length === 0 && <div className="muted" style={{ padding: 8 }}>В этот день занятий нет</div>}
      {list.map((s) => {
        const left = s.capacity - s.booked;
        const full = left <= 0;
        return (
          <div key={s.id} className="card session stack">
            <div className="row between start">
              <div className="stack s">
                <div className="time">{s.start}–{s.end}</div>
                <div className="row wrap" style={{ gap: 8 }}><span style={{ fontWeight: 500 }}>{s.object}</span> <Tag>{s.type}</Tag></div>
                <div className="caption">Инструктор: {s.instructor}</div>
              </div>
              {s.my_booking ? <Badge status="norma">Вы записаны</Badge> : full ? <Badge status="avariya">Мест нет</Badge> : <Badge status="pending">{left} {plural(left, 'место', 'места', 'мест')}</Badge>}
            </div>
            <Bar value={s.booked} max={s.capacity} kind={full ? 'full' : ''} />
            <div className="caption">Записано <span className="num">{s.booked}</span> из <span className="num">{s.capacity}</span></div>
            {s.my_booking
              ? <Button variant="outline" onClick={() => cancel(s)}>Отменить запись</Button>
              : <Button disabled={full || !s.onShift} onClick={() => book(s)}>{full ? 'Мест нет' : 'Записаться'}</Button>}
          </div>
        );
      })}
    </>
  );
}

function MyBookings({ list, reload, today }) {
  const toast = useToast();
  if (!list) return <Loading />;
  if (!list.length) return <div className="card muted">Вы пока никуда не записаны. Откройте «Расписание».</div>;
  return list.map((b) => (
    <div key={b.id} className="card session stack">
      <div className="row between start">
        <div className="stack s">
          <span className="label-caps">{wd(b.date)}, {short(b.date)}</span>
          <div className="time">{b.start}–{b.end}</div>
          <span style={{ fontWeight: 500 }}>{b.object}</span>
        </div>
        {b.attended === 1 ? <Badge status="norma">Посетил</Badge> : b.attended === 0 ? <Badge status="avariya">Не пришёл</Badge> : <Badge status="pending">Записан</Badge>}
      </div>
      {b.date >= today && b.attended == null && (
        <Button variant="outline" onClick={async () => {
          try { await api(`/sport/bookings/${b.id}`, { method: 'DELETE' }); toast('Запись отменена'); } catch (e) { toast(e.message, 'error'); }
          reload();
        }}>Отменить</Button>
      )}
    </div>
  ));
}

function Home({ me }) {
  const c = me.current;
  if (!c) return <div className="card muted">Сейчас за вами не числится место в лагере. Оно появится после загрузки списка на вахту.</div>;
  return (
    <>
      <div className="card stack l">
        <span className="label-caps">{c.check_in > me.today ? 'Следующая вахта' : 'Текущая вахта'}</span>
        <div>
          <div className="num" style={{ fontSize: 'var(--fs-number-1)', lineHeight: 1, fontWeight: 500 }}>{c.room}</div>
          <div className="body-sm">комната · койка {c.bed}</div>
        </div>
        <div className="kpis" style={{ '--n': 2 }}>
          <div className="kpi"><div className="v" style={{ fontSize: 'var(--fs-number-3)' }}>{ru(c.check_in)}</div><div className="l">заезд</div></div>
          <div className="kpi"><div className="v" style={{ fontSize: 'var(--fs-number-3)' }}>{ru(c.check_out)}</div><div className="l">выезд</div></div>
        </div>
        <div className="body-sm">{c.camp}</div>
      </div>
      <div className="card stack">
        <h3 className="card-title">Соседи по комнате</h3>
        {me.roommates.length === 0 && <div className="muted body-sm">Никого</div>}
        {me.roommates.map((r) => <div key={r.bed} className="row between body-sm" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><span>{r.name}</span><Tag variant={r.shift === 'Ночная' ? 'dark' : 'yellow'}>{r.shift}</Tag></div>)}
      </div>
    </>
  );
}
