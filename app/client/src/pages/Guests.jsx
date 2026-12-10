import { useState } from 'react';
import { api, ru } from '../api.js';
import { useApi, Loading, ErrorBox, useToast } from '../ui.jsx';
import { AdminPage, Btn, Cell, Pill, Segments, Table } from '../admin.jsx';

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
    try { const r = await api('/guests/place', { method: 'POST', body: {} }); toast(`Расселено гостей: ${r.placed.length}${r.pending.length ? `, без места: ${r.pending.length}` : ''}`); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <AdminPage title="Гости и подрядчики"
      subtitle={`Броней ${data.length} · без кровати ${unplaced.length}. Мужчины — корпус П4, женщины — женский этаж П3.`}
      actions={<Btn kind="primary" icon="luggage" disabled={busy || unplaced.length === 0} onClick={place}>{busy ? 'Расселяем…' : `Расселить брони (${unplaced.length})`}</Btn>}>
      <div className="ad-bar">
        <Segments items={[['все', `Все · ${data.length}`], ['нерасселённые', `Без кровати · ${unplaced.length}`], ['расселённые', `Расселены · ${data.length - unplaced.length}`]]} value={filter} onChange={setFilter} />
      </div>
      <Table columns={['ID', 'ФИО', 'Организация', 'Цель', 'Даты', 'Лагерь', 'Кровать']} cols={[2, 5, 4, 4, 4, 3, 3]}
        empty="Нет броней"
        rows={shown.map((g) => ({
          key: g.id,
          cells: [
            <Cell num>{g.id}</Cell>,
            <Cell strong sub={g.sex === 'Ж' ? 'Ж' : null}>{g.name}</Cell>,
            <Cell>{g.org}</Cell>,
            <Cell tone="gray">{g.purpose}</Cell>,
            <Cell num>{ru(g.date_in)} — {ru(g.date_out)}</Cell>,
            <Cell>{g.camp ? g.camp.replace(' лагерь', '') : '—'}</Cell>,
            g.bed ? <Cell num strong>{g.bed}</Cell> : g.problem ? <Pill tone="avariya" title={g.problem}>без места</Pill> : <Pill>не расселён</Pill>,
          ],
        }))} />
    </AdminPage>
  );
}
