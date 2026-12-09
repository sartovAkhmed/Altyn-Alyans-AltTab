import { useState } from 'react';
import { qs, ru, wd, short, addDays, CAMPS } from '../api.js';
import { useApi, Loading, ErrorBox, Bar, PageTitle, Icon } from '../ui.jsx';
import { Badge, Button, SectionTitle, Tabs } from '../ds/index.js';

export default function SportAdmin() {
  const [camp, setCamp] = useState(CAMPS[0]);
  const t = useApi('/today').data?.today;
  const [from, setFrom] = useState(null);
  const start = from || t;
  const { data, error } = useApi(start ? '/sport/sessions' + qs({ camp, from: start, to: addDays(start, 6) }) : null);
  const stats = useApi('/sport/stats').data;
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const days = [...Array(7)].map((_, i) => addDays(start, i));
  const objects = [...new Set(data.sessions.map((s) => s.object))];
  return (
    <div className="stack xl">
      <PageTitle no="06" label="Задание 2 · Спортзал и секции" title="Загрузка занятий"
        lead="Вахтовики записываются с телефона, инструктор отмечает посещение. Лимит мест проверяется на сервере в одной транзакции, поэтому превысить вместимость нельзя."
        side={
          <div className="row">
            <Button variant="outline" size="small" aria-label="Предыдущая неделя" onClick={() => setFrom(addDays(start, -7))}><Icon name="left" size={18} /></Button>
            <span className="nowrap num">{short(start)} — {short(addDays(start, 6))}</span>
            <Button variant="outline" size="small" aria-label="Следующая неделя" onClick={() => setFrom(addDays(start, 7))}><Icon name="right" size={18} /></Button>
          </div>
        } />
      <Tabs items={CAMPS} value={camp} onChange={setCamp} />
      <div className="card line scroll">
        <table className="table">
          <thead><tr><th>Объект</th>{days.map((d) => <th key={d}>{wd(d)}, {short(d)}</th>)}</tr></thead>
          <tbody>
            {objects.map((o) => (
              <tr key={o}>
                <td style={{ fontWeight: 500 }}>{o}</td>
                {days.map((d) => (
                  <td key={d} style={{ minWidth: 120 }}>
                    {data.sessions.filter((s) => s.object === o && s.date === d).map((s) => (
                      <div key={s.id} style={{ marginBottom: 12 }}>
                        <div className="num body-sm">{s.start}–{s.end}</div>
                        <Bar value={s.booked} max={s.capacity} kind={s.booked >= s.capacity ? 'full' : ''} />
                        <div className="caption"><span className="num">{s.booked}/{s.capacity}</span></div>
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {stats && (
        <div className="stack l">
          <SectionTitle>Посещаемость за ±2 недели</SectionTitle>
          <div className="grid g4">
            {stats.map((s, i) => (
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
      )}
      <p className="caption">Данные на {ru(t)}.</p>
    </div>
  );
}
