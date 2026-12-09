import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ru } from '../api.js';
import { useApi, useToast, PageTitle, Kpis, Icon } from '../ui.jsx';
import { Badge, Button, SectionTitle, Tag } from '../ds/index.js';

export default function Import() {
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState(null);
  const input = useRef();
  const toast = useToast();
  const history = useApi('/imports', [result]);

  const send = async (file) => {
    if (!file) return;
    setBusy(true); setError(null); setResult(null); setPreview(null);
    const form = new FormData();
    form.append('file', file);
    try { setPreview(await api('/vahta/preview', { method: 'POST', form })); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const apply = async () => {
    setBusy(true);
    try {
      const r = await api('/vahta/apply/' + preview.id, { method: 'POST' });
      setResult(r); setPreview(null);
      toast(`Расселено ${r.placed.length} чел.`);
    } catch (e) { setError(e.data?.errors?.join('\n') || e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="stack xl">
      <PageTitle no="02" label="Задание 1 · Расселение" title="Загрузка списка на вахту"
        lead="Excel-файл отдела кадров с листами «Заезд» и «Выезд». Система проверит файл, освободит койки уезжающих и расселит приезжающих по правилам." />

      {!preview && !result && (
        <label className={'aa-upload' + (over ? ' aa-upload--filled' : '')} style={{ minHeight: 200, justifyContent: 'center', borderRadius: 'var(--radius-card)' }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
          <input ref={input} type="file" accept=".xlsx" className="aa-upload__input" onChange={(e) => send(e.target.files[0])} />
          <span className="aa-upload__icon"><Icon name="upload" size={22} /></span>
          <span className="aa-upload__text">
            <span className="aa-upload__title" style={{ fontSize: 'var(--fs-h4)' }}>{busy ? 'Читаем файл…' : 'Перетащите файл Вахта_ГГГГ-ММ-ДД.xlsx'}</span>
            <span className="aa-upload__hint">или нажмите, чтобы выбрать · XLSX</span>
          </span>
        </label>
      )}
      {error && <div className="note avariya" style={{ whiteSpace: 'pre-line' }}>{error}</div>}

      {preview && (
        <section className="panel stack l">
          <div className="row between wrap">
            <div className="stack s">
              <span className="label-accent">Проверка файла</span>
              <h2 style={{ fontSize: 'var(--fs-h3)' }}>{preview.file} · вахта {ru(preview.date)}</h2>
            </div>
            <div className="row">
              <Button variant="outline" onClick={() => setPreview(null)}>Отмена</Button>
              <Button disabled={busy || preview.errors.length > 0} onClick={apply}>{busy ? 'Расселяем…' : `Расселить ${preview.arrivals} чел.`}</Button>
            </div>
          </div>
          <Kpis items={[[preview.arrivals, 'заезжают'], [preview.departures, 'выезжают'], [preview.newcomers.length, 'новых сотрудников'], [preview.errors.length, 'ошибок в файле']]} />
          {preview.errors.map((e) => <div key={e} className="note avariya">{e}</div>)}
          {preview.warnings.map((e) => <div key={e} className="note">{e}</div>)}
          {preview.errors.length === 0 && <div><Badge status="norma">Файл прошёл проверку</Badge></div>}
          {preview.newcomers.length > 0 && (
            <div className="stack s">
              <span className="label-caps">Новые сотрудники: добавятся в справочник, им будет подобрана и закреплена койка</span>
              <div className="row wrap" style={{ gap: 8 }}>{preview.newcomers.map((n) => <Tag key={n.tab} variant="yellow">{n.tab} {n.name} · {n.position}</Tag>)}</div>
            </div>
          )}
        </section>
      )}

      {result && <Result r={result} onMore={() => setResult(null)} />}

      <div className="stack l">
        <SectionTitle>История загрузок</SectionTitle>
        <div className="card line scroll">
          <table className="table">
            <thead><tr><th>Файл</th><th>Вахта</th><th>Загружен</th><th>Заезд</th><th>Своя койка</th><th>Подобрано</th><th>Вручную</th></tr></thead>
            <tbody>
              {(history.data || []).map((i) => (
                <tr key={i.id}><td>{i.file}</td><td className="num">{ru(i.vahta_date)}</td><td className="muted num">{i.created.slice(0, 16).replace('T', ' ')}</td>
                  <td className="num">{i.summary.arrivals}</td><td className="num">{i.summary.own}</td><td className="num">{i.summary.placed - i.summary.own}</td>
                  <td>{i.summary.pending ? <Badge status="avariya">{i.summary.pending}</Badge> : <span className="num">0</span>}</td></tr>
              ))}
              {history.data?.length === 0 && <tr><td colSpan="7" className="muted">Пока пусто</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Result({ r, onMore }) {
  const own = r.placed.filter((p) => p.own);
  const picked = r.placed.filter((p) => !p.own);
  return (
    <div className="stack l">
      <section className="summary stack l">
        <div className="row between wrap start">
          <div className="stack s">
            <span className="label-caps">Готово · вахта {ru(r.date)}</span>
            <h2 style={{ fontSize: 'var(--fs-panel)', lineHeight: 'var(--lh-panel)' }}>Расселено {r.placed.length} из {r.placed.length + r.pending.length + r.skipped.length}</h2>
          </div>
          <div className="row">
            <Link to="/map" className="aa-btn aa-btn--inverted">Открыть шахматку</Link>
            <Button variant="outline" onClick={onMore}>Загрузить ещё</Button>
          </div>
        </div>
        <Kpis items={[[r.departed, 'койки освобождены'], [own.length, 'на свою закреплённую койку'], [picked.length, 'подобрано по правилам'], [r.pending.length, 'требуют решения коменданта']]} />
        {r.guestsPlaced > 0 && <div className="body-sm">Заодно расселены гости с бронями до {ru(r.date)}: {r.guestsPlaced}</div>}
      </section>
      {r.pending.length > 0 && (
        <div className="card line stack">
          <div className="row between"><h3 className="card-title">Не удалось расселить автоматически</h3><Link to="/pending" className="aa-btn aa-btn--inverted aa-btn--small">В очередь</Link></div>
          {r.pending.map((p) => <div key={p.tab} className="note avariya"><b>{p.name}</b> — {p.problem}</div>)}
        </div>
      )}
      {picked.length > 0 && (
        <div className="card line">
          <h3 className="card-title" style={{ marginBottom: 'var(--sp-4)' }}>Подобрано системой: почему именно эта койка</h3>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Таб. №</th><th>ФИО</th><th>Койка</th><th>Обоснование</th></tr></thead>
              <tbody>{picked.map((p) => <tr key={p.tab}><td className="num">{p.tab}</td><td>{p.name} {p.isNew && <Tag variant="yellow">новый</Tag>}</td><td className="num nowrap">{p.bed}</td><td>{p.reason}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
      {r.departNotFound.length > 0 && (
        <div className="note">В листе «Выезд» есть люди, которые не числились проживающими: {r.departNotFound.map((x) => x.name).join(', ')}</div>
      )}
    </div>
  );
}
