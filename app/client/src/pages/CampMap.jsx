import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs, ru, CAMPS } from '../api.js';
import { useApi, Loading, ErrorBox, Drawer, useToast, Icon } from '../ui.jsx';
import { AdminPage, Btn, Callout, Panel, Pill, Segments } from '../admin.jsx';
import { DateNav } from './Overview.jsx';
import { Badge, Button, Input, Tabs, Tag } from '../ds/index.js';

const bedClass = (b, room) => {
  if (room.status !== 'работает') return 'repair';
  if (!b.kind) return '';
  if (b.kind === 'guest') return 'guest';
  return b.shift === 'Ночная' ? 'night' : 'day';
};

const shortName = (n) => { const p = (n || '').split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : n; };
const roomShift = (r) => r.beds.find((b) => b.kind === 'employee')?.shift;

export default function CampMap() {
  // Переход из календаря: /map?camp=…&date=…&bed=… открывает кровать на нужную дату
  const [params, setParams] = useSearchParams();
  const [camp, setCamp] = useState(CAMPS.includes(params.get('camp')) ? params.get('camp') : CAMPS[0]);
  const [date, setDate] = useState(params.get('date'));
  const wantBed = useRef(params.get('bed'));
  const [building, setBuilding] = useState(null);
  const [filter, setFilter] = useState('все');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null); // выбранная кровать
  const [move, setMove] = useState(null); // режим «переселить на…»
  const { data, error, loading, reload } = useApi('/map' + qs({ camp, date }), []);
  const today = useApi('/today').data?.today;

  const buildings = useMemo(() => [...new Set((data?.rooms || []).map((r) => r.building))], [data]);
  const firstCamp = useRef(true);
  useEffect(() => { if (firstCamp.current) { firstCamp.current = false; return; } setBuilding(null); setFilter('все'); }, [camp]);
  useEffect(() => {
    if (!data || !wantBed.current) return;
    const room = data.rooms.find((r) => r.beds.some((b) => b.id === wantBed.current));
    const bed = room?.beds.find((b) => b.id === wantBed.current);
    wantBed.current = null;
    if (!room) return;
    setBuilding(room.building);
    setSel({ ...bed, roomInfo: room });
    setParams({}, { replace: true });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const ql = q.trim().toLowerCase();
  const match = (b) => ql.length > 1 && ((b.name || '').toLowerCase().includes(ql) || (b.person || '').includes(ql) || b.id.toLowerCase().includes(ql));

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const cur = buildings.includes(building) ? building : buildings[0];
  const all = data.rooms.flatMap((r) => r.beds.map((b) => ({ ...b, room: r })));
  const found = ql.length > 1 ? all.filter(match) : [];
  const inB = data.rooms.filter((r) => r.building === cur);
  const ok = (r) => r.status === 'работает';
  const pass = (r) => filter === 'все' || (filter === 'ремонт' ? !ok(r) : ok(r) && (
    filter === 'места' ? r.beds.some((b) => !b.kind) : filter === 'день' ? roomShift(r) === 'Дневная' : roomShift(r) === 'Ночная'));
  const rooms = inB.filter(pass);
  const cnt = (list) => {
    const beds = list.flatMap((r) => r.beds.map((b) => ({ b, r })));
    const work = beds.filter((x) => ok(x.r));
    return { total: beds.length, busy: beds.filter((x) => x.b.kind).length, free: work.filter((x) => !x.b.kind).length, repair: beds.length - work.length };
  };
  const c = cnt(inB);
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((x, y) => x - y);

  const onBed = (b, room) => {
    if (room.status !== 'работает' && !b.kind) return;
    setSel({ ...b, roomInfo: room });
  };

  return (
    <AdminPage title="Номерной фонд"
      subtitle={`${camp} · корпус ${cur} · мест ${c.total}, занято ${c.busy}, свободно ${c.free}${c.repair ? `, на ремонте ${c.repair}` : ''} · ${ru(data.date)}`}
      actions={<DateNav date={data.date} setDate={setDate} />}>
      <div className="ad-bar">
        <Segments items={CAMPS} value={camp} onChange={setCamp} />
        <Segments items={buildings} value={cur} onChange={(v) => { setBuilding(v); setFilter('все'); }} />
        <Segments items={[['все', 'Все'], ['места', 'Есть места'], ['день', 'Дневная'], ['ночь', 'Ночная'], ['ремонт', 'Ремонт']]} value={filter} onChange={setFilter} />
        <input className="ad-input" style={{ width: 300, marginLeft: 'auto' }} placeholder="Поиск: ФИО, таб. №, кровать" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {found.length > 0 && (
        <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
          <span className="ad-label gray">Найдено</span>
          {found.slice(0, 12).map((b) => <Pill key={b.id} tone="dark" filled style={{ cursor: 'pointer' }} onClick={() => { setBuilding(b.room.building); onBed(b, b.room); }}>{b.name || 'свободно'} · {b.id}</Pill>)}
        </div>
      )}
      {move && (
        <div className="ad-callouts">
          <Callout tone="orange" icon="user" title={`Переселение: ${move.name}`} action={<Btn kind="dark" onClick={() => setMove(null)}>Отменить</Btn>}>
            Нажмите на свободную кровать в плане корпуса или выберите из подсказок справа.
          </Callout>
        </div>
      )}
      <div className="ad-legend">
        <span><Icon name="sun" size={18} />дневная</span>
        <span><Icon name="moon" size={18} />ночная</span>
        <span><Icon name="luggage" size={18} />гость</span>
        <span className="free"><Icon name="circle" size={18} />свободно</span>
        <span><span className="ad-cross sm" />заезд сегодня</span>
      </div>
      <div style={{ opacity: loading ? 0.6 : 1 }}>
        {rooms.length === 0 && <Panel className="ad-muted">В этом корпусе нет комнат по выбранному фильтру.</Panel>}
        {floors.map((f) => {
          const list = rooms.filter((r) => r.floor === f);
          const female = list.every((r) => r.female);
          const fc = cnt(list);
          const grid = (
            <div className="ad-rooms">
              {list.map((r) => {
                const shift = roomShift(r);
                return (
                  <div key={r.id} className={'ad-room' + (ok(r) ? '' : ' repair') + (r.beds.some(match) ? ' hl' : '')}>
                    <div className="ad-room__head">
                      <b className="num">{r.id.split('-').slice(1).join('-') || r.id}</b>
                      {shift && <Icon name={shift === 'Ночная' ? 'moon' : 'sun'} size={18} />}
                      <span className="sp" />
                      {ok(r) ? <small>{r.places} м.</small> : <Pill tone="avariya">Ремонт</Pill>}
                    </div>
                    {r.beds.map((b, i) => (
                      <button key={b.id} className={'ad-bedline' + (!b.kind ? (ok(r) ? ' free' : ' closed') : '') + (sel?.id === b.id ? ' sel' : '')}
                        title={`${b.id}${b.name ? ' — ' + b.name : ''}`} onClick={() => onBed(b, r)}>
                        <span className="n num">{i + 1}</span>
                        <Icon name={b.kind === 'guest' ? 'luggage' : b.kind ? (b.shift === 'Ночная' ? 'moon' : 'sun') : ok(r) ? 'circle' : 'x'} size={16} />
                        <span className="t">{b.kind ? shortName(b.name) : ok(r) ? 'свободно' : 'закрыта'}</span>
                        {b.check_in === data.date && b.kind && <span className="ad-cross sm orange" title="Заезд сегодня" />}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          );
          const head = (
            <div className={'ad-floor' + (female ? ' female' : '')}>
              <span className="ad-label gray">{f} этаж{female ? ' · женский' : ''}</span>
              <span className="ad-muted num" style={{ fontSize: 14, marginLeft: 14, whiteSpace: 'nowrap' }}>{list.length} комнат · занято {fc.busy} из {fc.total}</span>
              <span className="ad-rule__line" /><span className="ad-cross" />
            </div>
          );
          return female ? (
            <div key={f} className="ad-female">
              {head}
              <p>Правило 4: сюда селятся все женщины лагеря — сотрудницы любых служб и гостьи. Мужчин на этаж не селим.</p>
              {grid}
            </div>
          ) : <div key={f} style={{ marginBottom: 36 }}>{head}{grid}</div>;
        })}
      </div>
      {sel && <BedPanel bed={sel} date={data.date} today={today} move={move} setMove={setMove} onClose={() => setSel(null)} onChanged={() => { setSel(null); setMove(null); reload(); }} />}
    </AdminPage>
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
