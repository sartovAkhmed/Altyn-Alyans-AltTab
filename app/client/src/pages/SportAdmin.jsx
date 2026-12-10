import { useState } from 'react';
import { qs, ru, wd, short, addDays, CAMPS } from '../api.js';
import { useApi, Loading, ErrorBox } from '../ui.jsx';
import { AdminPage, Btn, Meter, Panel, Pill, Rule, Segments } from '../admin.jsx';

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
    <AdminPage title="Спортзал и секции" subtitle="Запись с телефона, отметка посещений инструктором. Вместимость проверяется на сервере, превысить её нельзя."
      actions={<>
        <Btn kind="outline" small icon="left" aria-label="Предыдущая неделя" onClick={() => setFrom(addDays(start, -7))} />
        <span className="num" style={{ fontSize: 16 }}>{short(start)} — {short(addDays(start, 6))}</span>
        <Btn kind="outline" small icon="right" aria-label="Следующая неделя" onClick={() => setFrom(addDays(start, 7))} />
      </>}>
      <div className="ad-bar"><Segments items={CAMPS} value={camp} onChange={setCamp} /></div>
      <Panel className="flat scroll">
        <table className="table ad-grid">
          <thead><tr><th>Объект</th>{days.map((d) => <th key={d}>{wd(d)}, {short(d)}</th>)}</tr></thead>
          <tbody>
            {objects.map((o) => (
              <tr key={o}>
                <td style={{ fontWeight: 500 }}>{o}</td>
                {days.map((d) => (
                  <td key={d} style={{ minWidth: 120 }}>
                    {data.sessions.filter((s) => s.object === o && s.date === d).map((s) => (
                      <div key={s.id} style={{ marginBottom: 12 }}>
                        <div className="num" style={{ fontSize: 14, marginBottom: 6 }}>{s.start}–{s.end}</div>
                        <Meter value={s.booked} max={s.capacity} />
                        <div className="num" style={{ fontSize: 12, marginTop: 4, color: s.booked >= s.capacity ? 'var(--corp-avariya)' : 'var(--corp-gray)' }}>{s.booked} / {s.capacity}</div>
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      {stats && (
        <>
          <div className="ad-gap" />
          <Rule trailing={`данные на ${ru(t)}`}>Посещаемость за ±2 недели</Rule>
          <div className="ad-kpis" style={{ '--n': 4 }}>
            {stats.map((s) => (
              <Panel key={s.name + s.camp} className="ad-kpi">
                <div className="ad-label">{s.camp}</div>
                <div style={{ fontSize: 18, fontWeight: 500, marginTop: 10 }}>{s.name}</div>
                <div className="ad-kpi__v" style={{ fontSize: 44, marginTop: 14 }}>{s.booked}</div>
                <div className="ad-kpi__note">записей · {s.sessions} занятий по {s.capacity} мест</div>
                <div className="row wrap" style={{ gap: 6, marginTop: 12 }}><Pill tone="norma">пришли {s.attended || 0}</Pill><Pill tone="avariya">не пришли {s.missed || 0}</Pill></div>
              </Panel>
            ))}
          </div>
        </>
      )}
    </AdminPage>
  );
}
