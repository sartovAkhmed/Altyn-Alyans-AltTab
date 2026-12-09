import { useEffect, useMemo, useState } from 'react';
import { api, qs, ru, CAMPS } from '../api.js';
import { useApi, Loading, ErrorBox, Drawer, useToast, PageTitle, Icon } from '../ui.jsx';
import { DateNav } from './Overview.jsx';
import { Badge, Button, Input, Tabs, Tag } from '../ds/index.js';

const bedClass = (b, room) => {
  if (room.status !== 'работает') return 'repair';
  if (!b.kind) return '';
  if (b.kind === 'guest') return 'guest';
  return b.shift === 'Ночная' ? 'night' : 'day';
};

export default function CampMap() {
  const [camp, setCamp] = useState(CAMPS[0]);
  const [date, setDate] = useState(null);
  const [building, setBuilding] = useState('все');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null); // выбранная койка
  const [move, setMove] = useState(null); // режим «переселить на…»
  const { data, error, loading, reload } = useApi('/map' + qs({ camp, date }), []);
  const today = useApi('/today').data?.today;

  const buildings = useMemo(() => [...new Set((data?.rooms || []).map((r) => r.building))], [data]);
  useEffect(() => setBuilding('все'), [camp]);
  const ql = q.trim().toLowerCase();
  const match = (b) => ql.length > 1 && ((b.name || '').toLowerCase().includes(ql) || (b.person || '').includes(ql) || b.id.toLowerCase().includes(ql));

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const rooms = data.rooms.filter((r) => building === 'все' || r.building === building);
  const floors = {};
  for (const r of rooms) (floors[`${r.building} · ${r.floor} эт.`] ||= []).push(r);
  const all = data.rooms.flatMap((r) => r.beds.map((b) => ({ ...b, room: r })));
  const free = all.filter((b) => !b.kind && b.room.status === 'работает').length;
  const found = ql.length > 1 ? all.filter(match) : [];

  const onBed = (b, room) => {
    if (room.status !== 'работает' && !b.kind) return;
    setSel({ ...b, roomInfo: room });
  };

  return (
    <div className="stack l">
      <PageTitle no="03" label={`Шахматка · ${ru(data.date)}`} title={`${camp}: свободно ${free} из ${all.filter((b) => b.room.status === 'работает').length}`}
        lead="Кто живёт в какой комнате на выбранную дату. Нажмите на койку, чтобы увидеть жильца, переселить или оформить досрочный выезд."
        side={<DateNav date={data.date} setDate={setDate} />} />
      <div className="row wrap between">
        <div className="row wrap">
          <Tabs items={CAMPS} value={camp} onChange={setCamp} />
          <Tabs variant="underline" items={[{ value: 'все', label: 'Все корпуса' }, ...buildings.map((b) => ({ value: b, label: 'Корпус ' + b }))]} value={building} onChange={setBuilding} />
        </div>
        <div style={{ width: 300 }}><Input placeholder="Поиск: ФИО, таб. №, койка" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {found.length > 0 && (
        <div className="row wrap body-sm" style={{ gap: 8 }}>
          <span className="label-caps">Найдено</span> {found.slice(0, 12).map((b) => <Tag key={b.id} variant="dark" onClick={() => onBed(b, b.room)}>{b.name || 'свободно'} · {b.id}</Tag>)}
        </div>
      )}
      {move && (
        <div className="note row between wrap">
          <span>Режим переселения: <b>{move.name}</b>. Нажмите на свободную койку на шахматке или выберите из подсказок.</span>
          <Button variant="inverted" size="small" onClick={() => setMove(null)}>Отменить</Button>
        </div>
      )}
      <div className="legend">
        <span><i style={{ background: 'var(--corp-yellow)' }} />дневная смена</span>
        <span><i style={{ background: 'var(--corp-dark-gray)' }} />ночная смена</span>
        <span><i style={{ background: 'var(--corp-orange)' }} />гость</span>
        <span><i style={{ border: '1px dashed var(--corp-light-gray)' }} />свободно</span>
        <span><i style={{ background: 'var(--corp-yellow-soft)' }} />женский этаж</span>
        <span><i style={{ background: 'var(--corp-gray-300)' }} />ремонт</span>
        <span><i style={{ background: 'var(--corp-dark-gray)', boxShadow: 'inset 0 0 0 4px var(--corp-dark-gray), inset 0 0 0 7px var(--corp-white)' }} />метка: заезд сегодня</span>
      </div>
      <div className="panel" style={{ opacity: loading ? 0.6 : 1 }}>
        {Object.entries(floors).map(([label, list]) => (
          <div className="floor" key={label}>
            <div className="floor-label label-caps">{label}</div>
            <div className="rooms">
              {list.map((r) => (
                <div key={r.id} className={'room' + (r.female ? ' female' : '') + (r.status !== 'работает' ? ' repair' : '') + (r.beds.some(match) ? ' hl' : '')}>
                  <div className="room-head"><b>{r.id.split('-')[1]}</b><span>{r.places}-м{r.status !== 'работает' ? ' · ремонт' : ''}</span></div>
                  <div className="beds">
                    {r.beds.map((b) => (
                      <button key={b.id} className={'bed ' + bedClass(b, r) + (sel?.id === b.id ? ' sel' : '')}
                        title={`${b.id}${b.name ? ' — ' + b.name + (b.shift ? ', ' + b.shift.toLowerCase() : '') : ' — свободно'}`}
                        onClick={() => onBed(b, r)}>
                        {b.check_in === data.date && <span className="dot" />}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {sel && <BedPanel bed={sel} date={data.date} today={today} move={move} setMove={setMove} onClose={() => setSel(null)} onChanged={() => { setSel(null); setMove(null); reload(); }} />}
    </div>
  );
}

function BedPanel({ bed, date, today, move, setMove, onClose, onChanged }) {
  const toast = useToast();
  const [cands, setCands] = useState(null);
  const [check, setCheck] = useState(null);
  const room = bed.roomInfo;

  // Если идёт режим переселения и выбрана свободная койка — проверяем правила
  useEffect(() => {
    if (move && !bed.kind) {
      api('/check' + qs({ kind: move.kind, person: move.person, bed: bed.id, from: move.from, to: move.to, stay: move.stay }))
        .then(setCheck, (e) => setCheck({ violations: [e.message] }));
    } else setCheck(null);
  }, [bed.id, move]);

  const startMove = async () => {
    const from = bed.check_in > today ? bed.check_in : today;
    const m = { stay: bed.stay, kind: bed.kind, person: bed.person, name: bed.name, from, to: bed.check_out };
    setMove(m);
    setCands(await api('/candidates' + qs(m)));
  };
  const doMove = async (to, force = false) => {
    try {
      const r = await api(`/stays/${move.stay}/move`, { method: 'POST', body: { bed: to, force } });
      toast(r.violations?.length ? 'Переселено в обход правил (записано в журнал)' : `Переселено на ${to}`);
      onChanged();
    } catch (e) {
      if (e.status === 409 && e.data?.violations && !e.data.violations.some((v) => v.startsWith('Койка занята'))) {
        if (confirm(`Нарушение правил:\n• ${e.data.violations.join('\n• ')}\n\nПереселить всё равно?`)) doMove(to, true);
      } else toast(e.message, 'error');
    }
  };
  const checkout = async () => {
    if (!confirm(`Выселить ${bed.name} с ${bed.id} с ${ru(today)}?`)) return;
    try { await api(`/stays/${bed.stay}/checkout`, { method: 'POST' }); toast('Выселен'); onChanged(); } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <Drawer onClose={onClose}>
      <div>
        <span className="label-accent">Койка {bed.id} · комната {room.id}, {room.places}-местная{room.female ? ', женский этаж' : ''}</span>
        <h2 style={{ fontSize: 'var(--fs-h2)', lineHeight: 1.1, marginTop: 12 }}>{bed.name || (room.status !== 'работает' ? 'Комната на ремонте' : 'Свободно')}</h2>
      </div>
      {bed.kind && (
        <dl className="kv">
          {bed.kind === 'employee' ? (<>
            <dt>Таб. №</dt><dd>{bed.person}</dd>
            <dt>Подразделение</dt><dd>{bed.dept}</dd>
            <dt>Должность</dt><dd>{bed.position} <Tag>{bed.category}</Tag></dd>
            <dt>Смена / группа</dt><dd><Tag variant={bed.shift === 'Ночная' ? 'dark' : 'yellow'}>{bed.shift}</Tag> {bed.grp || 'новый сотрудник'}</dd>
          </>) : (<>
            <dt>ID брони</dt><dd>{bed.person}</dd>
            <dt>Организация</dt><dd>{bed.org}</dd>
          </>)}
          <dt>Проживание</dt><dd>{ru(bed.check_in)} — {ru(bed.check_out)}</dd>
          <dt>Почему здесь</dt><dd>{bed.reason}</dd>
        </dl>
      )}
      <dl className="kv">
        <dt>Закреплена за</dt><dd>{bed.owner ? `${bed.owner_name || ''} (${bed.owner})` : <span className="muted">не закреплена</span>}</dd>
        <dt>Сменщик</dt><dd>{bed.partner ? `${bed.partner_name} (${bed.partner})` : '—'}</dd>
      </dl>

      {move && !bed.kind && check && (
        <div className="card surface stack">
          <h3 className="card-title">Переселить {move.name} сюда?</h3>
          {check.violations.length === 0 ? <div><Badge status="norma">Правила расселения соблюдены</Badge></div>
            : check.violations.map((v) => <div key={v} className="note avariya">{v}</div>)}
          <Button variant={check.violations.length ? 'secondary' : 'primary'} onClick={() => doMove(bed.id, check.violations.length > 0)}>
            {check.violations.length ? 'Переселить в обход правил' : 'Переселить'}
          </Button>
        </div>
      )}

      {bed.kind && !move && (
        <div className="row wrap">
          <Button onClick={startMove}>Переселить</Button>
          <Button variant="outline" onClick={checkout}>Досрочный выезд</Button>
        </div>
      )}
      {move && move.stay === bed.stay && (
        <div className="stack">
          <span className="label-caps">Подходящие койки, лучшие сверху</span>
          <div className="caption">Можно также нажать на любую свободную койку на шахматке.</div>
          {!cands && <Loading />}
          {cands?.map((c) => (
            <div key={c.bed} className="card surface tight row between">
              <div className="stack s">
                <b className="num" style={{ fontWeight: 500 }}>{c.bed} <span className="muted body-sm" style={{ fontFamily: 'var(--font-sans)', fontWeight: 400 }}>{c.camp}</span></b>
                <span className="caption" style={c.violations.length ? { color: 'var(--corp-avariya)' } : null}>{c.violations.length ? c.violations.join('; ') : c.why.join('; ') || 'без нарушений'}</span>
              </div>
              <Button size="small" variant={c.violations.length ? 'outline' : 'primary'} disabled={c.bed === bed.id} onClick={() => doMove(c.bed, c.violations.length > 0)}>Сюда</Button>
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}
