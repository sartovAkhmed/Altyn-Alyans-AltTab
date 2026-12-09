import { useApi, Loading, ErrorBox, PageTitle, Icon } from '../ui.jsx';
import { Button, Tag } from '../ds/index.js';
import { auth } from '../api.js';

export default function Journal() {
  const { data, error } = useApi('/audit');
  const today = useApi('/today').data?.today;
  const download = async () => {
    const r = await fetch('/api/export?date=' + (today || ''), { headers: { authorization: 'Bearer ' + auth.token } });
    const blob = await r.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Проживающие_${today}.xlsx`;
    a.click();
  };
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <div className="stack l">
      <PageTitle no="07" label="Прозрачность" title="Журнал действий"
        lead="Каждая загрузка, ручное переселение и действие в обход правил записывается."
        side={<Button variant="inverted" icon={<Icon name="download" size={18} />} onClick={download}>Выгрузить проживающих в Excel</Button>} />
      <div className="card line scroll">
        <table className="table">
          <thead><tr><th>Время</th><th>Кто</th><th>Действие</th><th>Подробности</th></tr></thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}><td className="nowrap muted num">{a.ts.slice(0, 19).replace('T', ' ')}</td><td>{a.user}</td><td className="nowrap"><Tag variant={a.details.includes('обход') ? 'orange' : 'soft'}>{a.action}</Tag></td><td>{a.details}</td></tr>
            ))}
            {data.length === 0 && <tr><td colSpan="4" className="muted">Пока пусто</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
