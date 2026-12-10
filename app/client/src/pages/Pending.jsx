import { useState } from 'react';
import { api, qs, ru } from '../api.js';
import { useApi, Loading, ErrorBox, useToast } from '../ui.jsx';
import { AdminPage, Btn, Callout, Panel, Pill, Rule, Segments } from '../admin.jsx';

export default function Pending() {
  const { data, error, reload } = useApi('/pending');
  const [open, setOpen] = useState(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <AdminPage title="Без места"
      subtitle={data.length ? `${data.length} чел. ждут решения коменданта. Наугад система не селит: показывает лучшие варианты и какое правило будет нарушено.` : 'Все расселены автоматически по правилам'}>
      {data.length === 0 && <Callout tone="norma" icon="check" title="Очередь пуста">Каждый человек из загруженных списков получил кровать без нарушения правил.</Callout>}
      {data.map((p) => (
        <Panel key={p.id} style={{ marginBottom: 12 }}>
          <div className="row between wrap start">
            <div style={{ minWidth: 0 }}>
              <div className="row wrap" style={{ gap: 8 }}>
                <span style={{ fontSize: 22 }}>{p.name}</span>
                <Pill tone={p.kind === 'guest' ? 'orange' : 'gray'}>{p.kind === 'guest' ? 'гость' : 'сотрудник'}</Pill>
                {p.shift && <Pill tone="dark">{p.shift.toLowerCase()} смена</Pill>}
              </div>
              <div className="ad-muted" style={{ fontSize: 15, marginTop: 6 }}>{[p.person, p.dept, `${ru(p.check_in)} — ${ru(p.check_out)}`, p.camp || 'любой лагерь'].filter(Boolean).join(' · ')}</div>
              <div style={{ color: 'var(--corp-avariya)', fontSize: 15, marginTop: 8 }}>{p.problem}</div>
            </div>
            <Btn kind={open === p.id ? 'outline' : 'dark'} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Скрыть' : 'Подобрать кровать'}</Btn>
          </div>
          {open === p.id && <Candidates p={p} onDone={reload} />}
        </Panel>
      ))}
    </AdminPage>
  );
}

function Candidates({ p, onDone }) {
  const toast = useToast();
  const [camp, setCamp] = useState(p.camp || '');
  const { data } = useApi('/candidates' + qs({ kind: p.kind, person: p.person, from: p.check_in, to: p.check_out, camp }));
  const place = async (bed, force) => {
    if (force && !confirm('Эта кровать нарушает правила расселения. Заселить всё равно? Действие попадёт в журнал.')) return;
    try { await api(`/pending/${p.id}/place`, { method: 'POST', body: { bed, force } }); toast(`Заселён на ${bed}`); onDone(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div style={{ marginTop: 24 }}>
      <Rule>Куда можно</Rule>
      <div className="ad-bar">
        <Segments items={['', 'Пионерский лагерь', 'Лагерь 2700'].map((c) => [c, c || 'Оба лагеря'])} value={camp} onChange={setCamp} />
      </div>
      {!data && <Loading />}
      {data?.length === 0 && <div className="ad-muted">Нет свободных кроватей на этот период.</div>}
      <div className="ad-list">
        {data?.map((c, i) => (
          <div key={c.bed} className="ad-list__row" style={{ alignItems: 'center' }}>
            <div>
              <b className="num" style={{ fontWeight: 500, fontSize: 16 }}>{c.bed}</b> <span className="ad-muted">{c.camp}</span>
              <div style={{ fontSize: 13, color: c.violations.length ? 'var(--corp-avariya)' : 'var(--corp-gray)' }}>{c.violations.length ? c.violations.join('; ') : c.why.join('; ') || 'без нарушений'}</div>
            </div>
            <Btn small kind={i === 0 && !c.violations.length ? 'primary' : c.violations.length ? 'danger' : 'outline'} onClick={() => place(c.bed, c.violations.length > 0)}>
              {c.violations.length ? 'По исключению' : 'Заселить'}
            </Btn>
          </div>
        ))}
      </div>
    </div>
  );
}
