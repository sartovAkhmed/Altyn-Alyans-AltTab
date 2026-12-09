import { useState } from 'react';
import { Link } from 'react-router-dom';
import { qs, short, wd, ru, addDays } from '../api.js';
import { useApi, Loading, ErrorBox, Bar, PageTitle, Kpis, Icon, DateNav as DN } from '../ui.jsx';
import { Badge, Button, SectionTitle, StatCard, Tag } from '../ds/index.js';

export const DateNav = (p) => <DN {...p} addDays={addDays} />;

function CampCard({ c, forecast }) {
  const max = Math.max(...forecast.map((f) => f[c.camp]), 1);
  return (
    <div className="card line stack l">
      <div className="row between start">
        <div className="stack s">
          <span className="label-accent">{c.camp === 'Лагерь 2700' ? 'Высота 2700 м' : 'Высота 1800 м'}</span>
          <h2 className="card-title" style={{ fontSize: 'var(--fs-h2)', lineHeight: 1.1 }}>{c.camp}</h2>
        </div>
        <Link to="/map" className="aa-btn aa-btn--icon" aria-label="Открыть шахматку"><Icon name="arrow" size={18} /></Link>
      </div>
      <div className="grid g3">
        <StatCard label="Свободно" value={c.free} caption="койко-мест сегодня" />
        <StatCard label="Проживает" value={c.busy} caption={`из них гостей ${c.guests}`} />
        <StatCard label="Рабочих мест" value={c.working} caption={c.repair ? `ещё ${c.repair} на ремонте` : 'без ремонта'} />
      </div>
      <Bar value={c.busy} max={c.working} />
      {c.femaleTotal > 0 && (
        <div className="row body-sm"><Tag variant="yellow">Женский этаж</Tag> свободно <b className="num">{c.femaleFree}</b> из <span className="num">{c.femaleTotal}</span></div>
      )}
      <div className="stack s">
        <span className="label-caps">Корпуса</span>
        {c.buildings.map((b) => (
          <div key={b.building} className="row body-sm">
            <b className="num" style={{ width: 36, fontWeight: 500 }}>{b.building}</b>
            <div style={{ flex: 1 }}><Bar value={b.busy} max={b.working} kind="dark" /></div>
            <span className="muted nowrap" style={{ width: 130, textAlign: 'right' }}><span className="num">{b.working - b.busy}</span> своб. из <span className="num">{b.working}</span></span>
          </div>
        ))}
      </div>
      <div className="stack s">
        <span className="label-caps">Прогноз свободных мест на 3 недели</span>
        <div className="caption">Закреплённые койки считаются занятыми сменщиками, брони гостей учтены</div>
        <div className="forecast">
          {forecast.map((f) => {
            const v = f[c.camp];
            return (
              <div key={f.date} className={'col ' + (v < 15 ? 'low' : '')} title={`${ru(f.date)}: свободно ${v}`}>
                <span style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />
                <small>{short(f.date).split(' ')[0]}</small>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function Overview() {
  const [date, setDate] = useState(null);
  const { data, error, loading } = useApi('/overview' + qs({ date }), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const total = data.camps.reduce((a, c) => ({ free: a.free + c.free, busy: a.busy + c.busy, working: a.working + c.working }), { free: 0, busy: 0, working: 0 });
  const li = data.lastImport;
  return (
    <div className="stack xl">
      <PageTitle no="01" label={`Расселение · ${wd(data.date)}, ${ru(data.date)}`} title="Обзор лагерей"
        lead="Сколько мест свободно в каждом лагере, кто заезжает и выезжает сегодня, и что требует решения коменданта."
        side={<DateNav date={data.date} setDate={setDate} />} />

      <section className="summary">
        <div className="row between start wrap" style={{ marginBottom: 'var(--sp-10)' }}>
          <span className="label-caps">Оба лагеря · {ru(data.date)}</span>
          <p style={{ fontSize: 'var(--fs-h3)', lineHeight: 1.2, maxWidth: 620, margin: 0 }}>
            Свободно {total.free} из {total.working} рабочих койко-мест. Списки вахты расселяются автоматически по правилам.
          </p>
        </div>
        <Kpis items={[[total.free, 'свободно мест'], [total.busy, 'проживает'], [data.arrivals.length, 'заезжают сегодня'], [data.departures.length, 'выезжают сегодня']]} />
      </section>

      {(data.pending > 0 || data.guestsUnplaced > 0) && (
        <div className="grid g2">
          {data.pending > 0 && <Link to="/pending" className="note avariya"><b className="num">{data.pending}</b> чел. ждут ручного расселения. Открыть очередь <Icon name="arrow" size={16} /></Link>}
          {data.guestsUnplaced > 0 && <Link to="/guests" className="note"><b className="num">{data.guestsUnplaced}</b> гостевых броней ещё не расселены <Icon name="arrow" size={16} /></Link>}
        </div>
      )}

      <div className="stack l">
        <SectionTitle>Лагеря</SectionTitle>
        <div className="grid g2">
          {data.camps.map((c) => <CampCard key={c.camp} c={c} forecast={data.forecast} />)}
        </div>
      </div>

      <div className="stack l">
        <SectionTitle>Движение за день</SectionTitle>
        <div className="grid g3">
          <div className="card line stack l">
            <span className="label-caps">Последняя загрузка</span>
            {li ? (
              <>
                <h3 className="card-title">{li.file}</h3>
                <div className="row wrap" style={{ gap: 8 }}>
                  <Tag variant="yellow">заезд {li.summary.arrivals}</Tag>
                  <Tag>выезд {li.summary.departures}</Tag>
                  <Badge status="norma">своя койка {li.summary.own}</Badge>
                  <Tag variant="orange">подобрано {li.summary.placed - li.summary.own}</Tag>
                  {li.summary.pending > 0 && <Badge status="avariya">вручную {li.summary.pending}</Badge>}
                </div>
              </>
            ) : <div className="muted">Списки ещё не загружались</div>}
            <Link to="/import" className="aa-btn aa-btn--primary" style={{ alignSelf: 'flex-start', marginTop: 'auto' }}>Загрузить список на вахту</Link>
          </div>
          <MoveList title="Заезжают" list={data.arrivals} />
          <MoveList title="Выезжают" list={data.departures} />
        </div>
      </div>
    </div>
  );
}

function MoveList({ title, list }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 8);
  return (
    <div className="card surface stack">
      <div className="row between"><h3 className="card-title">{title}</h3><span className="num" style={{ fontSize: 'var(--fs-number-3)', color: 'var(--corp-orange)' }}>{list.length}</span></div>
      {list.length === 0 && <div className="muted body-sm">Никого</div>}
      <div className="stack s body-sm">
        {shown.map((m) => (
          <div key={m.id} className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <span>{m.name} {m.kind === 'guest' && <Tag variant="orange">гость</Tag>}</span>
            <span className="muted num">{m.bed}</span>
          </div>
        ))}
      </div>
      {list.length > 8 && <Button variant="text" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать всех (${list.length})`}</Button>}
    </div>
  );
}
