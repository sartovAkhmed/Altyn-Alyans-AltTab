import { useApi, Loading, ErrorBox } from '../ui.jsx';
import { auth } from '../api.js';
import { AdminPage, Btn, Cell, Pill, Table } from '../admin.jsx';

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
    <AdminPage title="Журнал" subtitle="Кто, что и когда изменил. Исключения из правил — с причиной."
      actions={<Btn kind="dark" icon="download" onClick={download}>Выгрузить проживающих в Excel</Btn>}>
      <Table columns={['Время', 'Кто', 'Действие', 'Подробности']} cols={[2, 2, 3, 6]}
        rows={data.map((a) => ({
          key: a.id,
          cells: [
            <Cell num sub={a.ts.slice(0, 10).split('-').reverse().join('.')}>{a.ts.slice(11, 16)}</Cell>,
            <Cell strong>{a.user}</Cell>,
            <Pill tone={a.details.includes('обход') ? 'avariya' : 'gray'}>{a.action}</Pill>,
            <Cell tone={a.details ? '' : 'light'}>{a.details || '—'}</Cell>,
          ],
        }))} />
    </AdminPage>
  );
}
