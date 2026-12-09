import { useState } from 'react';
import { api, qs, ru } from '../api.js';
import { useApi, Loading, ErrorBox, useToast, PageTitle } from '../ui.jsx';
import { Badge, Button, SectionTitle, Tabs, Tag } from '../ds/index.js';

export default function Pending() {
  const { data, error, reload } = useApi('/pending');
  const rules = useApi('/rules').data;
  const [open, setOpen] = useState(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="stack xl">
      <PageTitle no="04" label="Ручное решение коменданта" title={`Очередь на расселение: ${data.length}`}
        lead="Сюда попадают люди, для которых нет койки без нарушения правил. Система предлагает лучшие варианты и показывает, какое правило будет нарушено." />
      {data.length === 0 && <div className="note norma">Все расселены автоматически, очередь пуста.</div>}
      {data.map((p) => (
        <div key={p.id} className="card line stack">
          <div className="row between wrap">
            <div className="stack s">
              <div className="row wrap" style={{ gap: 8 }}><h3 className="card-title">{p.name}</h3><Tag variant={p.kind === 'guest' ? 'orange' : 'default'}>{p.kind === 'guest' ? 'гость' : 'сотрудник'}</Tag> {p.shift && <Tag variant={p.shift === 'Ночная' ? 'dark' : 'yellow'}>{p.shift}</Tag>}</div>
              <div className="body-sm muted">{[p.person, p.dept, `${ru(p.check_in)} — ${ru(p.check_out)}`, p.camp || 'любой лагерь'].filter(Boolean).join(' · ')}</div>
            </div>
            <Button size="small" variant={open === p.id ? 'outline' : 'primary'} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Скрыть' : 'Подобрать койку'}</Button>
          </div>
          <div><Badge status="avariya">{p.problem}</Badge></div>
          {open === p.id && <Candidates p={p} onDone={reload} />}
        </div>
      ))}
      {rules && (
        <div className="stack l">
          <SectionTitle>Правила расселения</SectionTitle>
          <div className="grid g2">
            <div className="card line stack"><h3 className="card-title">Жёсткие правила · Приложение 2</h3><span className="caption">Нарушить можно только вручную, с записью в журнал</span><ul className="body-sm" style={{ paddingLeft: 18, margin: 0 }}>{rules.hard.map((r) => <li key={r} style={{ marginTop: 6 }}>{r}</li>)}</ul></div>
            <div className="card line stack"><h3 className="card-title">Мягкие правила</h3><span className="caption">Приоритеты при выборе лучшей койки</span><ul className="body-sm" style={{ paddingLeft: 18, margin: 0 }}>{rules.soft.map((r) => <li key={r} style={{ marginTop: 6 }}>{r}</li>)}</ul></div>
          </div>
          {rules.fallback && <div className="note gray">{rules.fallback}</div>}
        </div>
      )}
    </div>
  );
}

function Candidates({ p, onDone }) {
  const toast = useToast();
  const [camp, setCamp] = useState(p.camp || '');
  const { data } = useApi('/candidates' + qs({ kind: p.kind, person: p.person, from: p.check_in, to: p.check_out, camp }));
  const place = async (bed, force) => {
    if (force && !confirm('Эта койка нарушает правила расселения. Заселить всё равно? Действие попадёт в журнал.')) return;
    try { await api(`/pending/${p.id}/place`, { method: 'POST', body: { bed, force } }); toast(`Заселён на ${bed}`); onDone(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className="stack">
      <Tabs variant="underline" items={['', 'Пионерский лагерь', 'Лагерь 2700'].map((c) => ({ value: c, label: c || 'Оба лагеря' }))} value={camp} onChange={setCamp} />
      {!data && <Loading />}
      {data?.length === 0 && <div className="muted">Нет свободных коек на этот период.</div>}
      {data?.map((c, i) => (
        <div key={c.bed} className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <div>
            <b className="num" style={{ fontWeight: 500 }}>{c.bed}</b> <span className="muted body-sm">{c.camp}</span>
            <div className="caption" style={c.violations.length ? { color: 'var(--corp-avariya)' } : null}>{c.violations.length ? c.violations.join('; ') : c.why.join('; ') || 'без нарушений'}</div>
          </div>
          <Button size="small" variant={i === 0 && !c.violations.length ? 'primary' : 'outline'} onClick={() => place(c.bed, c.violations.length > 0)}>Заселить</Button>
        </div>
      ))}
    </div>
  );
}
