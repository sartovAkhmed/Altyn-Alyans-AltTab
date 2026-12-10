// Календарь занятости «кровати × даты» — перенос features/timeline из Altyn-Alyans-Our-Era-soft
// на данные этой системы: кровати лагеря, проживания сотрудников и гостей, нехватка мест по дням.
// Строки виртуализированы, полосы проживаний позиционируются абсолютно (без DOM на каждую клетку).
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { qs, ru, addDays, CAMPS, plural } from '../api.js';
import { useApi, Loading, ErrorBox, Icon } from '../ui.jsx';
import { AdminPage, Btn, Pill, Segments } from '../admin.jsx';
import '../calendar.css';

const ROW_H = 28, MONTH_H = 20, DAY_H = 32, FREE_H = 24;
const HEAD_H = MONTH_H + DAY_H + FREE_H;
const LABEL_W = 150;
const ZOOMS = [16, 28, 44];
const PERIODS = [7, 14, 30, 90];
const VIEW_KEY = 'calendar.view';
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const KIND = { total: 'Всего', female: 'Женские кровати', guest: 'Гости' };

const utc = (iso) => new Date(iso + 'T00:00:00Z');
const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const isWeekend = (iso) => { const d = utc(iso).getUTCDay(); return d === 0 || d === 6; };
const range = (from, to) => { const out = []; for (let d = from; d < to; d = addDays(d, 1)) out.push(d); return out; };
const fmtRange = (a, b) => `${ru(a)} — ${ru(b)}`;
const shortName = (n) => { const p = (n || '').split(/\s+/).filter(Boolean); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : n; };

function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
    return { dayW: ZOOMS.includes(v.dayW) ? v.dayW : 28, period: PERIODS.includes(v.period) ? v.period : 30 };
  } catch { return { dayW: 28, period: 30 }; }
}

// Геометрия полосы [dateFrom, dateTo) внутри видимого [from, to)
function barGeometry(dateFrom, dateTo, from, to, dayW) {
  const start = Math.max(0, diffDays(from, dateFrom));
  const end = Math.min(diffDays(from, to), diffDays(from, dateTo));
  if (end <= start) return null;
  return { left: start * dayW, width: (end - start) * dayW, clippedStart: dateFrom < from, clippedEnd: dateTo > to };
}
function visibleRows(scrollTop, viewportH, bodyOffset, rowH, total, overscan = 10) {
  const top = Math.max(0, scrollTop - bodyOffset);
  const start = Math.min(total, Math.max(0, Math.floor(top / rowH) - overscan));
  const end = Math.min(total, Math.ceil((top + viewportH) / rowH) + overscan);
  return { start, end: Math.max(start, end) };
}
function monthSpans(days) {
  const spans = [];
  days.forEach((d, i) => { const m = d.slice(0, 7); const last = spans.at(-1); if (last && last.month === m) last.length++; else spans.push({ month: m, start: i, length: 1 }); });
  return spans;
}
function shortageRuns(items) {
  const byKind = new Map();
  for (const s of items) if (s.missing > 0) byKind.set(s.kind, [...(byKind.get(s.kind) || []), s]);
  const runs = [];
  for (const [kind, list] of byKind) {
    let cur = null;
    for (const s of [...list].sort((a, b) => a.date.localeCompare(b.date))) {
      if (cur && cur.to === s.date) { cur.to = addDays(s.date, 1); cur.needed = Math.max(cur.needed, s.needed); cur.missing = Math.max(cur.missing, s.missing); cur.free = Math.min(cur.free, s.free); }
      else { cur = { kind, from: s.date, to: addDays(s.date, 1), needed: s.needed, free: s.free, missing: s.missing }; runs.push(cur); }
    }
  }
  return runs.sort((a, b) => a.from.localeCompare(b.from) || a.kind.localeCompare(b.kind));
}

export default function Calendar() {
  const navigate = useNavigate();
  const today = useApi('/today').data?.today;
  const [camp, setCamp] = useState(CAMPS[0]);
  const [building, setBuilding] = useState(null);
  const [from, setFrom] = useState(null);
  const [view, setView] = useState(loadView);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const start0 = from || today;
  const { dayW: zoom, period } = view;
  const to = start0 && addDays(start0, period);
  const tl = useApi(start0 ? '/timeline' + qs({ camp, building, from: start0, to }) : null);
  useEffect(() => localStorage.setItem(VIEW_KEY, JSON.stringify(view)), [view]);
  useEffect(() => setBuilding(null), [camp]);

  // Пока грузится новый период, на экране остаются прежние данные
  const data = tl.data;
  const dFrom = data?.from || start0, dTo = data?.to || to;
  const days = useMemo(() => (dFrom ? range(dFrom, dTo) : []), [dFrom, dTo]);
  const n = days.length;
  const months = useMemo(() => monthSpans(days), [days]);
  const itemsByBed = useMemo(() => {
    const m = new Map();
    data?.items.forEach((i) => m.set(i.bed, [...(m.get(i.bed) || []), i]));
    return m;
  }, [data]);
  const workBeds = useMemo(() => new Set((data?.beds || []).filter((b) => b.status === 'работает').map((b) => b.id)), [data]);
  const grid = useMemo(() => {
    const g = new Map((data?.beds || []).map((b) => [b.id, new Uint8Array(n)]));
    for (const it of data?.items || []) {
      const row = g.get(it.bed); if (!row) continue;
      const s = Math.max(0, diffDays(dFrom, it.check_in)), e = Math.min(n, diffDays(dFrom, it.check_out));
      for (let d = s; d < e; d++) row[d] = 1;
    }
    return g;
  }, [data, dFrom, n]);
  const freeDays = (id) => { if (!workBeds.has(id)) return 0; const r = grid.get(id); let c = 0; for (let d = 0; d < n; d++) if (!r?.[d]) c++; return c; };
  const freeByDay = useMemo(() => {
    const f = new Array(n).fill(0);
    for (const [id, row] of grid) if (workBeds.has(id)) for (let d = 0; d < n; d++) if (!row[d]) f[d]++;
    return f;
  }, [grid, n, workBeds]);

  const beds = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.beds || []).filter((b) => {
      if (filter !== 'all') { const f = freeDays(b.id); if (filter === 'free' && f === 0) return false; if (filter === 'full' && f > 0) return false; }
      if (!s) return true;
      return b.id.toLowerCase().includes(s) || b.room.toLowerCase().includes(s)
        || !!itemsByBed.get(b.id)?.some((i) => (i.name || '').toLowerCase().includes(s) || (i.person || '').includes(s));
    });
  }, [data, q, filter, grid, n, itemsByBed]); // eslint-disable-line react-hooks/exhaustive-deps

  const shortages = data?.shortages || [];
  const shortageKinds = [...new Set(shortages.filter((s) => s.missing > 0).map((s) => s.kind))];
  const runs = useMemo(() => shortageRuns(shortages), [shortages]);

  // Виртуализация
  const [scroller, setScroller] = useState(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [vpH, setVpH] = useState(600);
  const [vpW, setVpW] = useState(0);
  useLayoutEffect(() => {
    if (!scroller) return;
    const measure = () => { setVpH(scroller.clientHeight || 600); setVpW(scroller.clientWidth); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  if (tl.error) return <ErrorBox error={tl.error} />;
  if (!today || !data) return <Loading />;

  const bodyOffset = HEAD_H + shortageKinds.length * ROW_H;
  const { start, end } = visibleRows(scrollTop, vpH, bodyOffset, ROW_H, beds.length);
  // Короткие периоды растягиваются на всю ширину; масштаб — минимальная ширина дня
  const dayW = Math.max(zoom, Math.floor((vpW - LABEL_W) / Math.max(1, n)));
  const width = LABEL_W + n * dayW;
  const todayOff = diffDays(dFrom, today);
  const shift = (k) => setFrom(addDays(start0, k * Math.max(7, Math.round(period / 2))));
  const openBed = (bed, date) => navigate('/map' + qs({ camp, date, bed }));

  const onRowClick = (bed, e) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - LABEL_W;
    const d = x < 0 ? 0 : Math.min(n - 1, Math.floor(x / dayW));
    openBed(bed.id, addDays(dFrom, d));
  };

  const renderRow = (bed, idx) => {
    const prev = beds[idx - 1];
    const newRoom = !prev || prev.room !== bed.room;
    const closed = bed.status !== 'работает';
    const free = freeDays(bed.id);
    return (
      <div key={bed.id} className={'tl-row' + (newRoom ? ' tl-room-start' : '') + (closed ? ' tl-closed' : '')}
        style={{ top: idx * ROW_H, height: ROW_H, width }} onClick={(e) => onRowClick(bed, e)}>
        <div className="tl-label" style={{ width: LABEL_W }} title={`Корпус ${bed.building} · комната ${bed.room} · ${bed.floor} этаж${closed ? ' · ' + bed.status : ''}`}>
          <span className="tl-code">{bed.id}</span>
          {!!bed.female && <span className="tl-female" title="Женский этаж">Ж</span>}
          <span className={'tl-free-days' + (free === 0 ? ' none' : '')} title={closed ? 'Комната закрыта' : `Свободна ${free} ${plural(free, 'день', 'дня', 'дней')} за период`}>{closed ? '—' : free}</span>
        </div>
        {itemsByBed.get(bed.id)?.map((i) => {
          const g = barGeometry(i.check_in, i.check_out, dFrom, dTo, dayW);
          if (!g) return null;
          const future = i.check_in > today;
          const cls = ['tl-bar', i.kind === 'guest' ? 'tl-guest' : i.shift === 'Ночная' ? 'tl-employee tl-night' : 'tl-employee',
            future && 'tl-future', g.clippedStart && 'tl-clip-start', g.clippedEnd && 'tl-clip-end'];
          return (
            <button key={i.id} type="button" className={cls.filter(Boolean).join(' ')} style={{ left: LABEL_W + g.left + 1, width: g.width - 2 }}
              title={`${i.name}${i.kind === 'guest' ? ` · гость${i.org ? ', ' + i.org : ''}` : ` · таб. ${i.person}${i.shift ? ', ' + i.shift.toLowerCase() + ' смена' : ''}`}\n${fmtRange(i.check_in, i.check_out)}${future ? ' · будущий заезд' : ''}`}
              onClick={(e) => { e.stopPropagation(); openBed(bed.id, i.check_in > dFrom ? i.check_in : dFrom); }}>
              {g.width > 40 ? (g.width > 110 ? i.name : shortName(i.name)) : ''}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <AdminPage title="Календарь занятости" subtitle="Кровати × даты: проживания, будущие заезды, гости и нехватка мест">
      <div className="ad-bar">
        <Segments items={CAMPS.map((c) => [c, c.replace(' лагерь', '')])} value={camp} onChange={setCamp} />
        <Segments items={[[null, 'Все корпуса'], ...(data.buildings || []).map((b) => [b, b])]} value={building} onChange={setBuilding} />
        <label className="ad-search">
          <Icon name="search" size={20} />
          <input placeholder="Кровать, комната, ФИО или таб. №" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button aria-label="Очистить" onClick={() => setQ('')}><Icon name="x" size={18} /></button>}
        </label>
      </div>

      <div className="ad-bar tl-controls">
        <div className="row" style={{ gap: 8 }}>
          <Btn small kind="outline" icon="left" aria-label="Назад" title="Назад" onClick={() => shift(-1)} />
          <Btn small kind={start0 === today ? 'dark' : 'outline'} onClick={() => setFrom(today)}>Сегодня</Btn>
          <Btn small kind="outline" icon="right" aria-label="Вперёд" title="Вперёд" onClick={() => shift(1)} />
          <input type="date" className="tl-date" value={start0} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="С даты" />
          <span className="tl-range num">{fmtRange(dFrom, addDays(dTo, -1))}</span>
        </div>
        <Segments items={[[7, 'Неделя'], [14, '2 недели'], [30, 'Месяц'], [90, '3 месяца']]} value={period} onChange={(p) => setView((v) => ({ ...v, period: p }))} />
        <Segments items={[[16, 'Мелко'], [28, 'Обычно'], [44, 'Крупно']]} value={zoom} onChange={(z) => setView((v) => ({ ...v, dayW: z }))} />
        <Segments items={[['all', 'Все'], ['free', 'Есть свободные дни'], ['full', 'Заняты весь период']]} value={filter} onChange={setFilter} />
      </div>

      <div className="tl-legend">
        <span><i className="tl-swatch tl-employee" /> Сотрудник · дневная</span>
        <span><i className="tl-swatch tl-employee tl-night" /> Сотрудник · ночная</span>
        <span><i className="tl-swatch tl-guest" /> Гость</span>
        <span><i className="tl-swatch tl-employee tl-future" /> Будущий заезд</span>
        <span><i className="tl-swatch tl-shortage-swatch" /> Не хватает мест</span>
        <span><i className="tl-today-swatch" /> Сегодня</span>
        <span className="tl-hint">Пустая клетка — открыть кровать на эту дату</span>
        <span className="tl-count">{beds.length} {plural(beds.length, 'кровать', 'кровати', 'кроватей')}</span>
      </div>

      {runs.length > 0 && (
        <div className="ad-callout avariya tl-alert">
          <div className="ad-label" style={{ color: 'var(--corp-avariya)' }}>Не хватает мест</div>
          {runs.map((r) => (
            <div key={r.kind + r.from}>
              <button type="button" className="tl-run-link" onClick={() => setFrom(r.from)}><b>{KIND[r.kind] || r.kind}</b> {fmtRange(r.from, addDays(r.to, -1))}</button>
              : нужно {r.needed}, свободно {r.free}, не хватает {r.missing}
            </div>
          ))}
        </div>
      )}

      <div className={'tl-scroll' + (tl.loading ? ' tl-fetching' : '')} ref={setScroller} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        <div style={{ width, position: 'relative' }}>
          <div className="tl-head" style={{ height: HEAD_H, width }}>
            <div className="tl-head-line" style={{ height: MONTH_H + DAY_H, width }}>
              <div className="tl-corner" style={{ width: LABEL_W, height: MONTH_H + DAY_H }}>
                Кровать<span className="tl-corner-sub" title="Свободных дней у кровати за период">своб.</span>
              </div>
              {months.map((m) => (
                <div key={m.month} className="tl-month" style={{ left: LABEL_W + m.start * dayW, width: m.length * dayW, height: MONTH_H }}>
                  <span>{m.length * dayW >= 60 ? `${MONTHS[+m.month.slice(5) - 1]} ${m.month.slice(0, 4)}` : ''}</span>
                </div>
              ))}
              {days.map((d, i) => (
                <div key={d} className={'tl-day' + (isWeekend(d) ? ' weekend' : '') + (d === today ? ' today' : '') + (d.endsWith('-01') ? ' month-start' : '')}
                  style={{ left: LABEL_W + i * dayW, width: dayW, top: MONTH_H, height: DAY_H }} title={ru(d)}>
                  {dayW >= 28 || i % 2 === 0 ? <span>{+d.slice(8)}</span> : null}
                  {dayW >= 28 && <span className="tl-wd">{WD[utc(d).getUTCDay()]}</span>}
                </div>
              ))}
            </div>
            <div className="tl-head-line tl-free-line" style={{ height: FREE_H, width }}>
              <div className="tl-label tl-free-label" style={{ width: LABEL_W }} title="Сколько кроватей свободно в этот день">Свободно</div>
              {freeByDay.map((f, i) => (
                <div key={days[i]} className={'tl-free' + (f === 0 ? ' none' : '')} style={{ left: LABEL_W + i * dayW, width: dayW }}
                  title={`${ru(days[i])}: свободно ${f} ${plural(f, 'кровать', 'кровати', 'кроватей')}`}>
                  {dayW >= 28 || f === 0 ? f : ''}
                </div>
              ))}
            </div>
          </div>

          {shortageKinds.map((kind) => (
            <div key={kind} className="tl-row tl-shortage-row" style={{ position: 'relative', height: ROW_H, width }}>
              <div className="tl-label" style={{ width: LABEL_W }}><Pill tone="avariya" filled>{KIND[kind] || kind}</Pill></div>
              {shortages.filter((s) => s.kind === kind && s.missing > 0).map((s) => {
                const g = barGeometry(s.date, addDays(s.date, 1), dFrom, dTo, dayW);
                return g && (
                  <div key={s.date} className="tl-shortage" style={{ left: LABEL_W + g.left, width: g.width }}
                    title={`${ru(s.date)}: нужно ${s.needed}, свободно ${s.free}, не хватает ${s.missing}`}>
                    {dayW >= 28 ? `−${s.missing}` : ''}
                  </div>
                );
              })}
            </div>
          ))}

          <div className="tl-body" style={{ height: beds.length * ROW_H, width, backgroundSize: `${dayW}px ${ROW_H}px`, backgroundPosition: `${LABEL_W}px 0` }}>
            {days.map((d, i) => (isWeekend(d) ? <div key={d} className="tl-weekend" style={{ left: LABEL_W + i * dayW, width: dayW }} /> : null))}
            {todayOff >= 0 && todayOff < n && <div className="tl-today" style={{ left: LABEL_W + todayOff * dayW + dayW / 2 }} />}
            {beds.slice(start, end).map((b, k) => renderRow(b, start + k))}
          </div>
        </div>
      </div>
      {!beds.length && <div className="ad-muted" style={{ padding: 24, textAlign: 'center', fontSize: 16 }}>Нет кроватей по условиям</div>}
    </AdminPage>
  );
}
