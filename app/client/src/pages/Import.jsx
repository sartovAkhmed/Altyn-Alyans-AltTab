import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ru } from '../api.js';
import { useApi, useToast, Icon } from '../ui.jsx';
import { AdminPage, Btn, Callout, Cell, Kpi, KpiRow, Panel, Pill, Rule, Table } from '../admin.jsx';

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

  const subtitle = preview ? `${preview.file} · вахта ${ru(preview.date)}` : result ? `Черновик применён · вахта ${ru(result.date)}`
    : 'Excel отдела кадров с листами «Заезд» и «Выезд»: проверим файл, освободим кровати уезжающих и расселим приезжающих по правилам';

  return (
    <AdminPage title="Пересменка" subtitle={subtitle}
      actions={preview && <>
        <Btn kind="ghost" onClick={() => setPreview(null)}>Отмена</Btn>
        <Btn kind="primary" icon="check" disabled={busy || preview.errors.length > 0} onClick={apply}>{busy ? 'Расселяем…' : `Расселить ${preview.arrivals} чел.`}</Btn>
      </>}>

      {!preview && !result && (
        <>
          <Rule>Загрузка файла</Rule>
          <label className={'ad-drop' + (over ? ' over' : '')}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
            <input ref={input} type="file" accept=".xlsx" onChange={(e) => send(e.target.files[0])} />
            <span className="ad-drop__icon"><Icon name="upload" size={26} /></span>
            <b>{busy ? 'Читаем файл…' : 'Перетащите файл Вахта_ГГГГ-ММ-ДД.xlsx'}</b>
            <span>или нажмите, чтобы выбрать · XLSX до 10 МБ</span>
          </label>
          <div className="ad-gap s" />
        </>
      )}
      {error && <div className="ad-callouts"><Callout tone="avariya" title="Ошибка файла"><span style={{ whiteSpace: 'pre-line' }}>{error}</span></Callout></div>}

      {preview && (
        <>
          <Rule>Проверка файла</Rule>
          <KpiRow>
            <Kpi label="Заезжают" value={preview.arrivals} note="строк в листе «Заезд»" />
            <Kpi label="Выезжают" value={preview.departures} note="кровати освободятся" />
            <Kpi label="Новые сотрудники" value={preview.newcomers.length} tone={preview.newcomers.length ? 'orange' : ''} note="добавятся в справочник" />
            <Kpi label="Ошибок в файле" value={preview.errors.length} tone={preview.errors.length ? 'avariya' : 'norma'} note={preview.errors.length ? 'исправьте и загрузите снова' : 'файл прошёл проверку'} />
          </KpiRow>
          <div className="ad-gap s" />
          <div className="ad-callouts">
            {preview.errors.map((e) => <Callout key={e} tone="avariya" title="Ошибка">{e}</Callout>)}
            {preview.warnings.map((e) => <Callout key={e} title="Замечание">{e}</Callout>)}
            {preview.newcomers.length > 0 && (
              <Callout tone="gray" icon="user" title={`Новые сотрудники: ${preview.newcomers.length}`}>
                Им будет подобрана и закреплена кровать по профилю: {preview.newcomers.map((n) => `${n.name} (${n.tab}, ${n.position})`).join(', ')}.
              </Callout>
            )}
          </div>
        </>
      )}

      {result && <Result r={result} onMore={() => setResult(null)} />}

      <div className="ad-gap" />
      <Rule trailing={history.data ? `${history.data.length} загрузок` : null}>История загрузок</Rule>
      <Table columns={['Файл', 'Вахта', 'Загружен', 'Заезд', 'Своя кровать', 'Подобрано', 'Без места']} cols={[5, 2, 3, 2, 2, 2, 2]}
        rows={(history.data || []).map((i) => ({
          key: i.id,
          cells: [
            <Cell strong>{i.file}</Cell>,
            <Cell num>{ru(i.vahta_date)}</Cell>,
            <Cell num tone="gray">{i.created.slice(0, 16).replace('T', ' ')}</Cell>,
            <Cell num>{i.summary.arrivals}</Cell>,
            <Cell num>{i.summary.own}</Cell>,
            <Cell num>{i.summary.placed - i.summary.own}</Cell>,
            i.summary.pending ? <Pill tone="avariya" filled>{i.summary.pending}</Pill> : <Pill tone="norma">Всем хватает</Pill>,
          ],
        }))} />
    </AdminPage>
  );
}

function Result({ r, onMore }) {
  const nav = useNavigate();
  const own = r.placed.filter((p) => p.own);
  const picked = r.placed.filter((p) => !p.own);
  return (
    <>
      <Rule trailing={<span className="row" style={{ gap: 8 }}>
        <Btn small kind="dark" onClick={() => nav('/map')}>Открыть номерной фонд</Btn>
        <Btn small kind="outline" onClick={onMore}>Загрузить ещё</Btn>
      </span>}>Расселено {r.placed.length} из {r.placed.length + r.pending.length + r.skipped.length}</Rule>
      <KpiRow>
        <Kpi label="Освобождают" value={r.departed} note="уезжают с этой вахты" />
        <Kpi label="На свою кровать" value={own.length} note="вернулись на прежнее место" />
        <Kpi label="Подобрали" value={picked.length} tone="norma" note="новые и переселяемые" />
        <Kpi label="Без места" value={r.pending.length} tone={r.pending.length ? 'avariya' : ''} note={r.pending.length ? 'нужно решение коменданта' : 'всем хватило'} />
      </KpiRow>
      <div className="ad-gap s" />
      <div className="ad-callouts">
        {r.guestsPlaced > 0 && <Callout tone="norma" icon="check" title={`Заодно расселены гости: ${r.guestsPlaced}`}>Брони с заездом до {ru(r.date)}.</Callout>}
        {r.pending.length > 0 && (
          <Callout tone="avariya" title={`Не хватило места: ${r.pending.length}`} action={<Btn kind="dark" onClick={() => nav('/pending')}>Разобрать</Btn>}>
            {r.pending.map((p) => `${p.name} — ${p.problem}`).join('; ')}
          </Callout>
        )}
        {r.departNotFound.length > 0 && <Callout title="В листе «Выезд» есть люди, которые не числились проживающими">{r.departNotFound.map((x) => x.name).join(', ')}</Callout>}
      </div>
      {picked.length > 0 && (
        <>
          <div className="ad-gap s" />
          <Rule>Подобрано системой: почему именно эта кровать</Rule>
          <Table columns={['Таб. №', 'ФИО', 'Кровать', 'Обоснование']} cols={[2, 4, 2, 8]}
            rows={picked.map((p) => ({
              key: p.tab,
              cells: [<Cell num>{p.tab}</Cell>, <Cell strong sub={p.isNew ? 'новый сотрудник' : null}>{p.name}</Cell>, <Cell num strong>{p.bed}</Cell>, <Cell tone="gray">{p.reason}</Cell>],
            }))} />
        </>
      )}
    </>
  );
}
