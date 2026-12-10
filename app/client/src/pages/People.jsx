import { useMemo, useState } from 'react';
import { ru } from '../api.js';
import { useApi, Loading, ErrorBox, Icon } from '../ui.jsx';
import { AdminPage, Btn, Cell, Pill, Segments, Table } from '../admin.jsx';

// Справочник сотрудников — как экран «Сотрудники» десктопной версии (people_page.dart)
const PAGE = 200;
const campShort = (c) => (c || '').replace(' лагерь', '');

export default function People() {
  const { data, error } = useApi('/employees');
  const [q, setQ] = useState('');
  const [camp, setCamp] = useState(null);
  const [where, setWhere] = useState('all');
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo(() => {
    if (!data) return [];
    const ql = q.trim().toLowerCase();
    return data.filter((p) => (!camp || p.camp === camp)
      && (where === 'all' || (where === 'on' ? !!p.bed : where === 'away' ? !p.bed : p.is_new))
      && (!ql || [p.tab, p.name, p.dept, p.position, p.category, p.shift, p.bed, p.partner, p.partner_name]
        .some((v) => (v || '').toLowerCase().includes(ql))));
  }, [data, q, camp, where]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const onSite = data.filter((p) => p.bed).length;
  const camps = [...new Set(data.map((p) => p.camp).filter(Boolean))].sort().reverse();

  return (
    <AdminPage title="Сотрудники" subtitle={`${data.length} человек в справочнике · на объекте ${onSite} · найдено ${rows.length}`}>
      <div className="ad-bar">
        <label className="ad-search">
          <Icon name="search" size={20} />
          <input placeholder="Таб. №, ФИО, отдел, должность или кровать" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
          {q && <button aria-label="Очистить" onClick={() => setQ('')}><Icon name="x" size={18} /></button>}
        </label>
        <Segments items={[[null, 'Все лагеря'], ...camps.map((c) => [c, campShort(c)])]} value={camp} onChange={(v) => { setCamp(v); setLimit(PAGE); }} />
        <Segments items={[['all', 'Все'], ['on', 'На объекте'], ['away', 'Дома'], ['new', 'Новые']]} value={where} onChange={(v) => { setWhere(v); setLimit(PAGE); }} />
      </div>
      <Table columns={['Таб. №', 'ФИО', 'Подразделение', 'Смена', 'Лагерь', 'Кровать', 'Сменщик']} cols={[2, 6, 6, 3, 3, 4, 5]}
        empty="Ничего не найдено"
        rows={rows.slice(0, limit).map((p) => ({
          key: p.tab,
          cells: [
            <Cell num>{p.tab}</Cell>,
            <Cell strong sub={p.is_new ? 'новый сотрудник' : p.sex === 'Ж' ? 'Ж' : null}>{p.name}</Cell>,
            <Cell sub={[p.position, p.category].filter(Boolean).join(' · ')}>{p.dept}</Cell>,
            <div className="row" style={{ gap: 6 }}><Icon name={p.shift === 'Ночная' ? 'moon' : 'sun'} size={18} /><Cell>{p.shift}</Cell></div>,
            <Cell>{campShort(p.camp)}</Cell>,
            p.bed ? <Cell num strong sub={`до ${ru(p.check_out).slice(0, 5)}`}>{p.bed}</Cell> : <div><Pill>дома</Pill></div>,
            <Cell tone={p.partner ? 'dark' : 'light'}>{p.partner ? `${p.partner_name || ''} · ${p.partner}` : '—'}</Cell>,
          ],
        }))} />
      {rows.length > limit && (
        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <Btn kind="outline" onClick={() => setLimit(limit + PAGE)}>Показать ещё · осталось {rows.length - limit}</Btn>
        </div>
      )}
    </AdminPage>
  );
}
