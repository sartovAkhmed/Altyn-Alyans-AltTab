import { useApi, Loading, ErrorBox } from '../ui.jsx';
import { AdminPage, Panel, Rule } from '../admin.jsx';

// Правила расселения — как экран «Правила» десктопной версии
export default function Rules() {
  const { data, error } = useApi('/rules');
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const hard = data.hard.map((r) => {
    const m = r.match(/^(\d+)\.\s*(.*)$/);
    return m ? [m[1], m[2]] : ['+', r];
  });
  const fb = data.fallback?.match(/^(\d+)\.\s*(.*)$/);
  return (
    <AdminPage title="Правила расселения" subtitle="Жёсткие правила нарушить можно только вручную, с записью в журнал">
      <div className="ad-cols">
        <div>
          <Rule>Жёсткие правила</Rule>
          {hard.map(([n, t]) => (
            <div key={t} className="ad-rulecard"><span className="n">{n}</span><b>{t}</b></div>
          ))}
          {fb && <div className="ad-rulecard"><span className="n">{fb[1]}</span><b>{fb[2]}</b></div>}
        </div>
        <div>
          <Rule>Мягкие цели</Rule>
          <Panel dark>
            {data.soft.map((t, i) => (
              <div key={t} className="ad-soft"><span className="n">{i + 1}</span><span>{t}</span></div>
            ))}
            <p style={{ fontSize: 14, lineHeight: 1.4, color: 'var(--corp-light-gray)', margin: '12px 0 0' }}>
              Из подходящих кроватей система выбирает ту, что лучше всего выполняет мягкие цели. Обоснование видно в результате загрузки и на шахматке.
            </p>
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
