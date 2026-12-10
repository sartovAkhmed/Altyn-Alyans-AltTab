import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { qs, ru, wd, addDays } from '../api.js';
import { useApi, Loading, ErrorBox, Icon, DateNav as DN } from '../ui.jsx';
import { AdminPage, Btn, Callout, Cell, Kpi, KpiRow, Kv, Panel, Pill, Rule, Table } from '../admin.jsx';

export const DateNav = (p) => <DN {...p} addDays={addDays} />;

// Кто живёт в корпусе — подписи как в десктопной версии (kCorpusWho)
const WHO = {
  'П1': 'ИТР Пионерского · только дневная смена',
  'П2': 'Рабочие ЗИФ, энергетики, ремонта',
  'П3': 'Транспорт, хозслужба, СБ, медслужба',
  'П3·Ж': 'Все женщины лагеря (правило 4)',
  'П4': 'Гости и подрядчики',
  'Л1': 'Рудник · дневная смена',
  'Л2': 'Рудник · ночная смена',
};
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const dayMonth = (d) => { const [, m, dd] = d.split('-'); return `${+dd} ${MONTHS[m - 1]}`; };
const campShort = (c) => c.replace(' лагерь', '');
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);

export default function Overview() {
  const nav = useNavigate();
  const { data, error, loading } = useApi('/overview' + qs({}), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const sum = (k) => data.camps.reduce((a, c) => a + c[k], 0);
  const total = sum('total'), busy = sum('busy'), free = sum('free'), repair = sum('repair'), guests = sum('guests');
  const now = new Date().toTimeString().slice(0, 5);

  // Строки «Загрузка по корпусам и этажам»; женский этаж П3 — отдельной строкой
  const lines = [];
  for (const c of [...data.camps].sort((a, b) => b.camp.localeCompare(a.camp))) {
    for (const b of c.buildings) {
      const fem = b.building === 'П3' && c.femaleTotal > 0;
      const fBusy = fem ? c.femaleTotal - c.femaleFree : 0;
      lines.push({ key: c.camp + b.building, title: b.building, camp: c.camp, female: false,
        total: b.total - (fem ? c.femaleTotal : 0), busy: b.busy - fBusy, repair: b.total - b.working });
      if (fem) lines.push({ key: c.camp + 'Ж', title: 'П3 · женский этаж', camp: c.camp, female: true, total: c.femaleTotal, busy: fBusy, repair: 0 });
    }
  }
  const lowDay = data.forecast.find((f) => data.camps.some((c) => f[c.camp] <= 0));

  return (
    <AdminPage title="Обзор лагерей"
      subtitle={`Состояние на ${dayMonth(data.date)} ${data.date.slice(0, 4)}, ${now} · Пионерский лагерь и лагерь 2700`}
      actions={<Btn kind="primary" icon="file" onClick={() => nav('/import')}>Загрузить список Excel</Btn>}>

      <KpiRow>
        <Kpi label="Кроватей" value={total} note={`в ${data.camps.length} лагерях, рабочих ${total - repair}`} />
        <Kpi label="Занято" value={busy} note={`из них гостей: ${guests}`} />
        <Kpi label="Свободно" value={free} tone="norma" note="можно заселять сегодня" />
        <Kpi label="На ремонте" value={repair} note="кроватей в закрытых комнатах" />
        <Kpi dark label="Без места" value={data.pending} tone={data.pending ? 'yellow' : ''}
          note={data.pending ? 'ждут решения коменданта' : lowDay ? `мест не хватит ${ru(lowDay.date)}` : 'на все загруженные пересменки'} />
      </KpiRow>

      <div className={'ad-check' + (data.pending ? ' bad' : '')}>
        <Icon name={data.pending ? 'warning' : 'verified'} size={20} />
        {data.pending
          ? `Проверка правил: без места ${data.pending} ${plural(data.pending, 'человек', 'человека', 'человек')}, наугад система не селит`
          : `Проверка правил 1–6: проверено ${busy} занятых кроватей, нарушений 0`}
      </div>

      {(data.pending > 0 || data.guestsUnplaced > 0) && (
        <div className="ad-callouts">
          {data.pending > 0 && (
            <Callout tone="avariya" title={`Нехватка мест: ${data.pending} ${plural(data.pending, 'человек', 'человека', 'человек')}`}
              action={<Btn kind="dark" onClick={() => nav('/pending')}>Разобрать</Btn>}>
              Для них нет кровати без нарушения правил 1–6. Система подберёт лучшие варианты и покажет, какое правило будет нарушено.
            </Callout>
          )}
          {data.guestsUnplaced > 0 && (
            <Callout title={`Гостевые брони без кровати: ${data.guestsUnplaced}`} icon="luggage"
              action={<Btn kind="dark" onClick={() => nav('/guests')}>Расселить</Btn>}>
              Мужчины — корпус П4, женщины — женский этаж П3. Сотрудники одной организации — вместе.
            </Callout>
          )}
        </div>
      )}

      <div className="ad-cols">
        <div>
          <Rule>Загрузка по корпусам и этажам</Rule>
          <Table columns={['Корпус', 'Кто живёт', 'Мест', 'Занято', 'Своб.', 'Рем.']} cols={[4, 5, 2, 2, 2, 2]}
            onRow={() => nav('/map')}
            rows={lines.map((l) => {
              const f = l.total - l.busy - l.repair;
              return {
                key: l.key,
                cells: [
                  <Cell strong sub={campShort(l.camp)}>{l.title}</Cell>,
                  <Cell tone="dark">{WHO[l.female ? 'П3·Ж' : l.title] || ''}</Cell>,
                  <Cell num>{l.total}</Cell>,
                  <Cell num>{l.busy}</Cell>,
                  <Cell num strong tone={f <= 0 ? 'avariya' : 'norma'}>{f}</Cell>,
                  <Cell num tone={l.repair ? '' : 'light'}>{l.repair || '—'}</Cell>,
                ],
              };
            })} />
        </div>
        <div>
          <Rule>Сегодня</Rule>
          <Panel>
            <div className="ad-big">{dayMonth(data.date)}</div>
            <div style={{ fontSize: 15, color: 'var(--corp-gray)', margin: '6px 0 20px' }}>{wd(data.date)} · заезд и выезд по спискам ОК</div>
            <Kv k="Заезжают" v={data.arrivals.length} />
            <Kv k="Уезжают" v={data.departures.length} />
            <Kv k="Свободно в Пионерском" v={data.camps.find((c) => c.camp.startsWith('Пионер'))?.free ?? 0} />
            <Kv k="Свободно в лагере 2700" v={data.camps.find((c) => c.camp.includes('2700'))?.free ?? 0} />
            <div style={{ height: 20 }} />
            <Btn kind="dark" onClick={() => nav('/import')}>Открыть пересменку</Btn>
          </Panel>
          <div style={{ height: 24 }} />
          <Rule>Гости</Rule>
          <Panel>
            <Kv k="Живут сейчас" v={guests} />
            <Kv k="Броней без кровати" v={data.guestsUnplaced} />
            <p style={{ fontSize: 14, lineHeight: 1.4, color: 'var(--corp-gray)', margin: '8px 0 0' }}>Мужчины — корпус П4, женщины — женский этаж П3.</p>
          </Panel>
        </div>
      </div>

      <div className="ad-gap" />
      <Rule trailing={`${data.forecast.length} дней`}>Прогноз свободных мест</Rule>
      <p className="ad-text">Закреплённые кровати считаются занятыми сменщиками, брони гостей учтены. Красная строка — день, когда в лагере не останется мест.</p>
      <Table columns={['Дата', ...data.camps.map((c) => campShort(c.camp)), 'Заезд', 'Выезд', '']} cols={[2, 2, 2, 2, 2, 3]}
        rows={data.forecast.slice(0, 14).map((f, i) => {
          const min = Math.min(...data.camps.map((c) => f[c.camp]));
          return {
            key: f.date,
            cells: [
              <Cell num strong sub={wd(f.date)}>{ru(f.date)}</Cell>,
              ...data.camps.map((c) => <Cell num tone={f[c.camp] <= 0 ? 'avariya' : ''}>{f[c.camp]}</Cell>),
              <Cell num tone={i ? 'light' : ''}>{i ? '—' : data.arrivals.length}</Cell>,
              <Cell num tone={i ? 'light' : ''}>{i ? '—' : data.departures.length}</Cell>,
              <div>{min <= 0 ? <Pill tone="avariya" filled>Мест нет</Pill> : <Pill tone="norma">Всем хватает</Pill>}</div>,
            ],
          };
        })} />
    </AdminPage>
  );
}
