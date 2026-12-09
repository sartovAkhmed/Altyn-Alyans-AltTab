import { useEffect, useState } from 'react';
import { api, auth, qs, wd, short, ru, addDays } from '../api.js';
import { useApi, Loading, ErrorBox, useToast, Icon, Logo, PageTitle, Bar, DateNav } from '../ui.jsx';
import { MobileHead } from './Worker.jsx';
import { Badge, Button, Input, SectionTitle, Tabs } from '../ds/index.js';

// Экран инструктора адаптивный: на телефоне — одна колонка для работы в зале,
// на компьютере (от 1024 px) — день, неделя и посещаемость.
function useWide(q = '(min-width: 1024px)') {
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => setWide(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return wide;
}

export default function Instructor() {
  return useWide() ? <InstructorDesktop /> : <InstructorMobile />;
}

/* ---------------- Телефон ---------------- */
function InstructorMobile() {
  const t = useApi('/today').data?.today;
  const [date, setDate] = useState(null);
  const day = date || t;
  const { data, error, reload } = useApi(day ? '/instructor/sessions' + qs({ date: day }) : null);
  const days = t ? [...Array(10)].map((_, i) => addDays(t, i - 3)) : [];
  return (
    <div className="mobile" style={{ paddingBottom: 24 }}>
      <MobileHead title={auth.user?.name} sub="Инструктор">
        {data && <div className="body-sm tertiary">{data.objects.map((o) => `${o.name} (${o.camp})`).join(' · ')}</div>}
      </MobileHead>
      <div className="m-body">
        <div className="card tight">
          <div className="days">
            {days.map((d) => (
              <button key={d} className={d === day ? 'on' : ''} onClick={() => setDate(d)}><small>{wd(d)}</small><b>{d.slice(8)}</b></button>
            ))}
          </div>
        </div>
        {error && <ErrorBox error={error} />}
        {!data && !error && <Loading />}
        {data?.sessions.length === 0 && <div className="card muted">{short(day)} у вас нет занятий</div>}
        {data?.sessions.map((s) => <Session key={s.id} s={s} reload={reload} />)}
      </div>
    </div>
  );
}

/* ---------------- Компьютер ---------------- */
function InstructorDesktop() {
  const t = useApi('/today').data?.today;
  const [tab, setTab] = useState('day');
  const [date, setDate] = useState(null);
  const [pick, setPick] = useState(null);
  const day = date || t;
  const objects = useApi('/instructor/sessions' + qs({ date: t })).data?.objects;
  const openDay = (d, id) => { setDate(d); setPick(id); setTab('day'); };
  return (
    <>
      <header className="header no-print">
        <div className="header-in">
          <Logo />
          <nav className="nav">
            {[['day', 'День'], ['week', 'Неделя'], ['stats', 'Посещаемость']].map(([k, l]) => (
              <a key={k} href="#" className={tab === k ? 'active' : ''} onClick={(e) => { e.preventDefault(); setTab(k); }}>{l}</a>
            ))}
          </nav>
          <div className="spacer" />
          <div className="header-user">
            <span className="nowrap">{auth.user?.name}</span>
            <Button variant="icon" onDark aria-label="Выйти" title="Выйти" onClick={() => { auth.clear(); location.href = '/'; }}><Icon name="logout" size={18} /></Button>
          </div>
        </div>
      </header>
      <main className="page">
        <div className="no-print">
          <PageTitle no="06" label={'Инструктор · ' + (objects ? objects.map((o) => `${o.name} (${o.camp})`).join(' · ') : '')}
            title={tab === 'day' ? 'Занятия дня' : tab === 'week' ? 'Неделя' : 'Посещаемость'}
            lead={tab === 'day' ? 'Выберите занятие слева: справа список записанных, отметки и добавление без записи. Лимит мест проверяет сервер.'
              : tab === 'week' ? 'Заполненность ваших занятий на 7 дней. Нажмите на занятие, чтобы открыть список.'
              : 'Записи, приходы и неявки по вашим объектам за две недели до и после сегодняшнего дня.'}
            side={tab === 'day' && day ? <DateNav date={day} setDate={(d) => { setDate(d); setPick(null); }} addDays={addDays} /> : null} />
        </div>
        {!t && <Loading />}
        {t && tab === 'day' && <DayView day={day} pick={pick} setPick={setPick} />}
        {t && tab === 'week' && <WeekView today={t} onOpen={openDay} />}
        {t && tab === 'stats' && <StatsView />}
      </main>
    </>
  );
}

function DayView({ day, pick, setPick }) {
  const { data, error, reload } = useApi('/instructor/sessions' + qs({ date: day }));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const sel = data.sessions.find((s) => s.id === pick) || data.sessions[0];
  return (
    <div className="instr-day">
      <div className="stack no-print">
        <span className="label-caps">{wd(day)}, {ru(day)} · занятий {data.sessions.length}</span>
        {data.sessions.length === 0 && <div className="card surface muted">В этот день у вас нет занятий</div>}
        {data.sessions.map((s) => {
          const came = s.people.filter((p) => p.attended === 1).length;
          return (
            <button key={s.id} className={'slot' + (sel?.id === s.id ? ' on' : '')} onClick={() => setPick(s.id)}>
              <div className="row between">
                <span className="num" style={{ fontSize: 'var(--fs-number-3)', fontWeight: 500 }}>{s.start}–{s.end}</span>
                <span className="num body-sm">{s.people.length}/{s.capacity}</span>
              </div>
              <div className="row between body-sm"><span>{s.object}</span><span className="caption">{s.camp}</span></div>
              <Bar value={s.people.length} max={s.capacity} kind={s.people.length >= s.capacity ? 'full' : ''} />
              <span className="caption">пришли {came} · не пришли {s.people.filter((p) => p.attended === 0).length}</span>
            </button>
          );
        })}
      </div>
      <div>{sel && <Session key={sel.id} s={sel} reload={reload} wide />}</div>
    </div>
  );
}

function WeekView({ today, onOpen }) {
  const [from, setFrom] = useState(today);
  const { data, error } = useApi('/instructor/week' + qs({ from }));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const days = [...Array(7)].map((_, i) => addDays(from, i));
  const total = data.sessions.reduce((a, s) => ({ booked: a.booked + s.booked, cap: a.cap + s.capacity }), { booked: 0, cap: 0 });
  return (
    <div className="stack l">
      <div className="row between wrap">
        <div className="row">
          <Button variant="outline" size="small" aria-label="Предыдущая неделя" onClick={() => setFrom(addDays(from, -7))}><Icon name="left" size={18} /></Button>
          <span className="nowrap num">{short(from)} — {short(addDays(from, 6))}</span>
          <Button variant="outline" size="small" aria-label="Следующая неделя" onClick={() => setFrom(addDays(from, 7))}><Icon name="right" size={18} /></Button>
        </div>
        <span className="body-sm muted">Занятий <span className="num">{data.sessions.length}</span> · записей <span className="num">{total.booked}</span> из <span className="num">{total.cap}</span> мест</span>
      </div>
      <div className="card line scroll">
        <table className="table">
          <thead><tr><th>Объект</th>{days.map((d) => <th key={d} style={d === today ? { color: 'var(--corp-orange)' } : null}>{wd(d)}, {short(d)}</th>)}</tr></thead>
          <tbody>
            {data.objects.map((o) => (
              <tr key={o.id}>
                <td style={{ fontWeight: 500 }}>{o.name}<div className="caption">{o.camp} · {o.capacity} мест</div></td>
                {days.map((d) => (
                  <td key={d} style={{ minWidth: 130 }}>
                    {data.sessions.filter((s) => s.object === o.name && s.camp === o.camp && s.date === d).map((s) => (
                      <button key={s.id} className="slot mini" onClick={() => onOpen(d, s.id)}>
                        <span className="num body-sm">{s.start}–{s.end}</span>
                        <Bar value={s.booked} max={s.capacity} kind={s.booked >= s.capacity ? 'full' : ''} />
                        <span className="caption"><span className="num">{s.booked}/{s.capacity}</span>{s.attended + s.missed > 0 ? ` · пришли ${s.attended}` : ''}</span>
                      </button>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatsView() {
  const { data, error } = useApi('/sport/stats');
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const sum = data.reduce((a, s) => ({ booked: a.booked + s.booked, att: a.att + (s.attended || 0), miss: a.miss + (s.missed || 0) }), { booked: 0, att: 0, miss: 0 });
  const rate = sum.att + sum.miss ? Math.round((sum.att / (sum.att + sum.miss)) * 100) : null;
  return (
    <div className="stack l">
      <section className="summary">
        <span className="label-caps">Ваши объекты · ±2 недели</span>
        <div className="kpis" style={{ '--n': 4, marginTop: 'var(--sp-10)' }}>
          <div className="kpi"><div className="v">{sum.booked}</div><div className="l">записей</div></div>
          <div className="kpi"><div className="v">{sum.att}</div><div className="l">пришли</div></div>
          <div className="kpi"><div className="v">{sum.miss}</div><div className="l">не пришли</div></div>
          <div className="kpi"><div className="v">{rate == null ? '—' : rate + '%'}</div><div className="l">явка среди отмеченных</div></div>
        </div>
      </section>
      <SectionTitle>По объектам</SectionTitle>
      <div className="grid g3">
        {data.map((s, i) => (
          <div key={s.name + s.camp} className="aa-stat">
            <div className="aa-stat__label">{s.camp}</div>
            <h3 className="card-title">{s.name}</h3>
            <div className="aa-stat__value">{s.booked}<span className="aa-stat__unit">записей</span></div>
            <div className="aa-stat__caption">{s.sessions} занятий по {s.capacity} мест</div>
            <div className="row wrap" style={{ gap: 6 }}><Badge status="norma">пришли {s.attended || 0}</Badge><Badge status="avariya">не пришли {s.missed || 0}</Badge></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Карточка занятия (общая для телефона и компьютера) ---------------- */
function Session({ s, reload, wide = false }) {
  const toast = useToast();
  const [tab, setTab] = useState('');
  const came = s.people.filter((p) => p.attended === 1).length;
  const mark = async (p, v) => {
    try { await api(`/instructor/bookings/${p.id}/attend`, { method: 'POST', body: { attended: p.attended === v ? null : v } }); reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const walkin = async (e) => {
    e.preventDefault();
    try { await api(`/instructor/sessions/${s.id}/walkin`, { method: 'POST', body: { tab } }); setTab(''); toast('Добавлен и отмечен'); reload(); }
    catch (err) { toast(err.message, 'error'); }
  };
  const allCame = async () => {
    for (const p of s.people.filter((p) => p.attended == null)) await api(`/instructor/bookings/${p.id}/attend`, { method: 'POST', body: { attended: true } });
    reload();
  };
  return (
    <div className={'card session stack' + (wide ? ' line print-area' : '')}>
      <div className="row between start">
        <div className="stack s">
          {wide && <span className="label-accent">{wd(s.date)}, {ru(s.date)}</span>}
          <div className="time" style={wide ? { fontSize: 'var(--fs-number-2)', lineHeight: 1 } : null}>{s.start}–{s.end}</div>
          <span><span style={{ fontWeight: 500 }}>{s.object}</span> <span className="caption">{s.camp}</span></span>
        </div>
        <div className="row start">
          <div style={{ textAlign: 'right' }}>
            <div className="num" style={{ fontSize: 'var(--fs-number-3)', color: 'var(--corp-orange)', fontWeight: 500 }}>{came}/{s.people.length}</div>
            <div className="caption">пришли / записаны · мест {s.capacity}</div>
          </div>
          {wide && <Button variant="outline" size="small" className="no-print" onClick={() => print()}>Печать списка</Button>}
        </div>
      </div>
      {wide && <Bar value={s.people.length} max={s.capacity} kind={s.people.length >= s.capacity ? 'full' : ''} />}
      {s.people.length === 0 && <div className="caption">Пока никто не записался</div>}

      {/* Экранный список с отметками */}
      <div className={wide ? 'people-grid no-print' : 'stack no-print'}>
        {s.people.map((p, i) => (
          <div key={p.id} className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <div className="row" style={{ gap: 12 }}>
              {wide && <span className="num caption" style={{ width: 20 }}>{i + 1}</span>}
              <div>
                <div>{p.name}</div>
                <div className="caption">{p.tab} · {p.dept} · {p.shift.toLowerCase()}</div>
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className={'mark ' + (p.attended === 1 ? 'yes' : '')} aria-label="Пришёл" title="Пришёл" onClick={() => mark(p, true)}><Icon name="check" /></button>
              <button className={'mark ' + (p.attended === 0 ? 'no' : '')} aria-label="Не пришёл" title="Не пришёл" onClick={() => mark(p, false)}><Icon name="x" /></button>
            </div>
          </div>
        ))}
      </div>

      {/* Печатный список: появляется только при печати */}
      {wide && (
        <table className="table print-only">
          <thead><tr><th>№</th><th>ФИО</th><th>Таб. №</th><th>Подразделение</th><th>Смена</th><th>Отметка</th></tr></thead>
          <tbody>
            {s.people.map((p, i) => <tr key={p.id}><td>{i + 1}</td><td>{p.name}</td><td>{p.tab}</td><td>{p.dept}</td><td>{p.shift}</td><td>{p.attended === 1 ? 'пришёл' : p.attended === 0 ? 'не пришёл' : ''}</td></tr>)}
            {[...Array(Math.max(0, Math.min(5, s.capacity - s.people.length)))].map((_, i) => <tr key={'e' + i}><td>{s.people.length + i + 1}</td><td /><td /><td /><td /><td /></tr>)}
          </tbody>
        </table>
      )}

      <div className={'no-print ' + (wide ? 'row between wrap' : 'stack')}>
        {s.people.some((p) => p.attended == null) && <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={allCame}>Отметить всех оставшихся</Button>}
        <form className="row start" onSubmit={walkin} style={wide ? { width: 420 } : null}>
          <div style={{ flex: 1 }}><Input placeholder="Таб. № без записи" value={tab} onChange={(e) => setTab(e.target.value)} inputMode="numeric" /></div>
          <Button type="submit" variant="inverted" disabled={!tab || s.people.length >= s.capacity}>Добавить</Button>
        </form>
      </div>
    </div>
  );
}
