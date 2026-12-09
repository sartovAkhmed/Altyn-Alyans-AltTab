import { useState } from 'react';
import { api, ru } from '../api.js';
import { useApi, Loading, ErrorBox, useToast, PageTitle } from '../ui.jsx';
import { Badge, Button, Tabs, Tag } from '../ds/index.js';

export default function Guests() {
  const { data, error, reload } = useApi('/guests');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('все');
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const unplaced = data.filter((g) => !g.bed);
  const shown = data.filter((g) => filter === 'все' || (filter === 'нерасселённые' ? !g.bed : !!g.bed));
  const place = async () => {
    setBusy(true);
    try { const r = await api('/guests/place', { method: 'POST', body: {} }); toast(`Расселено гостей: ${r.placed.length}${r.pending.length ? `, в очередь: ${r.pending.length}` : ''}`); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="stack l">
      <PageTitle no="05" label="Командировки и подрядчики" title={`Гостевые брони: ${data.length}`}
        lead="Гостей селим на свободные незакреплённые койки. Сотрудников одной организации размещаем вместе и отдельно от вахтовиков."
        side={<Button disabled={busy || unplaced.length === 0} onClick={place}>{busy ? 'Расселяем…' : `Расселить брони (${unplaced.length})`}</Button>} />
      <Tabs items={[{ value: 'все', label: 'Все' }, { value: 'нерасселённые', label: 'Нерасселённые' }, { value: 'расселённые', label: 'Расселённые' }]} value={filter} onChange={setFilter} />
      <div className="card line scroll">
        <table className="table">
          <thead><tr><th>ID</th><th>ФИО</th><th>Организация</th><th>Цель</th><th>Даты</th><th>Лагерь</th><th>Койка</th></tr></thead>
          <tbody>
            {shown.map((g) => (
              <tr key={g.id}>
                <td className="num">{g.id}</td><td>{g.name} {g.sex === 'Ж' && <Tag variant="yellow">Ж</Tag>}</td><td>{g.org}</td><td>{g.purpose}</td>
                <td className="nowrap num">{ru(g.date_in)} — {ru(g.date_out)}</td><td>{g.camp || '—'}</td>
                <td className="nowrap">{g.bed ? <Badge status="norma">{g.bed}</Badge> : g.problem ? <Badge status="avariya" title={g.problem}>в очереди</Badge> : <Badge status="pending">не расселён</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
