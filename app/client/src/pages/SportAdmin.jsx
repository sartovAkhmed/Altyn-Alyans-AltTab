import { useState } from 'react';
import { api, qs, ru, wd, short, addDays, CAMPS } from '../api.js';
import { useApi, Loading, ErrorBox, useToast } from '../ui.jsx';
import { AdminPage, Btn, Cell, Kpi, KpiRow, Pill, Rule, Segments, Table, Callout } from '../admin.jsx';

// Спортзал и секции — как sport_admin_page.dart: «Сегодня · отметка» и «Расписание недели»
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const dayMonth = (d) => `${+d.slice(8)} ${MONTHS[d.slice(5, 7) - 1]}`;
// Удобно для смены: занятие не пересекается с рабочими часами (дневная 08–20, ночная 20–08)
const forShift = (s) => (s.start >= '08:00' && s.end <= '20:00' ? 'ночная' : 'дневная');

export default function SportAdmin() {
  const [view, setView] = useState('today');
  const [camp, setCamp] = useState(CAMPS[0]);
  const t = useApi('/today').data?.today;
  return (
    <AdminPage title="Спортзал и секции" subtitle="Отметка посещений инструктором и вместимость занятий">
      <div className="ad-bar">
        <Segments items={[['today', 'Сегодня · отметка'], ['week', 'Расписание недели']]} value={view} onChange={setView} />
        <Segments items={CAMPS.map((c) => [c, c.replace(' лагерь', '')])} value={camp} onChange={setCamp} />
      </div>
      <div style={{ height: 8 }} />
      {!t ? <Loading /> : view === 'today' ? <Today camp={camp} today={t} /> : <Week camp={camp} today={t} />}
    </AdminPage>
  );
}

function Today({ camp, today }) {
  const toast = useToast();
  const [open, setOpen] = useState(null);
  const { data, error, reload } = useApi('/instructor/sessions' + qs({ date: today }));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const slots = data.sessions.filter((s) => s.camp === camp);
  const cur = slots.find((s) => s.id === open) || slots[0];
  if (!cur) return <div className="ad-muted" style={{ fontSize: 16 }}>Сегодня занятий нет</div>;
  const instructor = data.objects.find((o) => o.id === cur.object_id || o.name === cur.object && o.camp === cur.camp)?.instructor;
  const came = cur.people.filter((p) => p.attended === 1).length;
  const absent = cur.people.filter((p) => p.attended === 0).length;
  const mark = async (p, v) => {
    try { await api(`/instructor/bookings/${p.id}/attend`, { method: 'POST', body: { attended: p.attended === (v ? 1 : 0) ? null : v } }); reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  const close = async () => {
    const rest = cur.people.filter((p) => p.attended == null);
    for (const p of rest) await api(`/instructor/bookings/${p.id}/attend`, { method: 'POST', body: { attended: false } }).catch(() => {});
    toast('Неотмеченные записаны как «не пришёл»');
    reload();
  };
  return (
    <div className="ad-cols side">
      <div>
        <Rule>{`${wd(today)}, ${dayMonth(today)}`}</Rule>
        {slots.map((s) => (
          <button key={s.id} className={'ad-slot' + (s === cur ? ' on' : '')} onClick={() => setOpen(s.id)}>
            <span className="t">{s.start}–{s.end}</span>
            <span><b>{s.object}</b><small>{s.people.length} из {s.capacity} записаны</small></span>
          </button>
        ))}
      </div>
      <div>
        <Rule trailing={<Btn small kind="dark" disabled={!cur.people.some((p) => p.attended == null)} onClick={close}>Закрыть занятие</Btn>}>
          {`${cur.object} · ${cur.start}${instructor ? ' · ' + instructor : ''}`}
        </Rule>
        <KpiRow>
          <Kpi label="Записаны" value={cur.people.length} note={`мест ${cur.capacity}`} />
          <Kpi label="Пришли" value={came} tone="norma" note="отмечено инструктором" />
          <Kpi label="Не пришли" value={absent} tone={absent ? 'avariya' : ''} note="3 неявки — запись только за сутки" />
        </KpiRow>
        <div style={{ height: 20 }} />
        <Table columns={['Таб. №', 'ФИО', 'Отметка']} cols={[1, 3, 3]} empty="На занятие никто не записан"
          rows={cur.people.map((p) => ({
            key: p.id,
            cells: [
              <Cell num>{p.tab}</Cell>,
              <Cell strong sub={p.dept}>{p.name}</Cell>,
              <div className="row" style={{ gap: 8 }}>
                <button className={'ad-mark norma' + (p.attended === 1 ? ' on' : '')} onClick={() => mark(p, true)}>Пришёл</button>
                <button className={'ad-mark avariya' + (p.attended === 0 ? ' on' : '')} onClick={() => mark(p, false)}>Не пришёл</button>
              </div>,
            ],
          }))} />
      </div>
    </div>
  );
}

function Week({ camp, today }) {
  const [from, setFrom] = useState(today);
  const { data, error } = useApi('/sport/sessions' + qs({ camp, from, to: addDays(from, 6) }));
  const objs = useApi('/sport/objects').data || [];
  const stats = useApi('/sport/stats').data;
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const night17 = camp.includes('2700');
  return (
    <>
      {night17 && (
        <div className="ad-callouts">
          <Callout icon="moon" title="Слот 17:00 — единственный для ночной смены">
            В лагере 2700 ночники работают 20:00–08:00, им подходит только дневное занятие. Оно заполняется первым: стоит следить за вместимостью.
          </Callout>
        </div>
      )}
      <Rule trailing={<span className="row" style={{ gap: 8 }}>
        <Btn small kind="outline" icon="left" aria-label="Предыдущая неделя" onClick={() => setFrom(addDays(from, -7))} />
        <span className="num">{short(from)} — {short(addDays(from, 6))}</span>
        <Btn small kind="outline" icon="right" aria-label="Следующая неделя" onClick={() => setFrom(addDays(from, 7))} />
      </span>}>Расписание</Rule>
      <Table columns={['День', 'Время', 'Занятие', 'Инструктор', 'Для смены', 'Мест']} cols={[2, 2, 2, 3, 2, 3]} empty="На эту неделю занятий нет"
        rows={data.sessions.map((s) => {
          const full = s.booked >= s.capacity;
          return {
            key: s.id,
            cells: [
              <Cell strong sub={ru(s.date).slice(0, 5)}>{wd(s.date)}</Cell>,
              <Cell num>{s.start}–{s.end}</Cell>,
              <Cell>{s.object}</Cell>,
              <Cell>{s.instructor || objs.find((o) => o.name === s.object && o.camp === s.camp)?.instructor || '—'}</Cell>,
              <Cell tone="dark">{forShift(s)}</Cell>,
              <div className="row" style={{ gap: 10 }}>
                <span className="num" style={{ fontSize: 18, fontWeight: 500, color: full ? 'var(--corp-avariya)' : undefined }}>{s.booked} / {s.capacity}</span>
                {full ? <Pill tone="avariya">мест нет</Pill> : <Pill tone="norma">свободно {s.capacity - s.booked}</Pill>}
              </div>,
            ],
          };
        })} />
      {stats && (
        <>
          <div className="ad-gap" />
          <Rule trailing={`данные на ${ru(today)}`}>Посещаемость за ±2 недели</Rule>
          <KpiRow>
            {stats.filter((s) => s.camp === camp).map((s) => (
              <Kpi key={s.name} label={s.name} value={s.booked} note={`записей · пришли ${s.attended || 0}, не пришли ${s.missed || 0}`} />
            ))}
          </KpiRow>
        </>
      )}
    </>
  );
}
