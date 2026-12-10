// Строительные блоки десктопной админки — повтор виджетов Flutter-версии
// (hack/lib/features/admin/presentation/admin_ui.dart): страница с крупным заголовком,
// белые панели с радиусом 24, KPI, таблица с серой шапкой, сегменты, плашка-предупреждение.
import { Icon } from './ui.jsx';

export function AdminPage({ title, subtitle, actions, children }) {
  return (
    <div className="ad-page">
      <div className="ad-head">
        <div className="ad-head__text">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className="ad-head__actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Panel({ className = '', dark, children, ...rest }) {
  return <div className={'ad-panel ' + (dark ? 'dark ' : '') + className} {...rest}>{children}</div>;
}

// Подпись капсом · линия · «+» · короткая линия
export function Rule({ children, trailing }) {
  return (
    <div className="ad-rule">
      <span className="ad-label">{children}</span>
      <span className="ad-rule__line" />
      <span className="ad-cross" />
      <span className="ad-rule__line short" />
      {trailing && <span className="ad-rule__trail">{trailing}</span>}
    </div>
  );
}

export function KpiRow({ children }) {
  return <div className="ad-kpis" style={{ '--n': Array.isArray(children) ? children.filter(Boolean).length : 1 }}>{children}</div>;
}

export function Kpi({ label, value, note, tone, dark }) {
  return (
    <div className={'ad-panel ad-kpi' + (dark ? ' dark' : '')}>
      <div className={'ad-label' + (dark ? ' yellow' : '')}>{label}</div>
      <div className={'ad-kpi__v ' + (tone || '')}>{value}</div>
      {note && <div className="ad-kpi__note">{note}</div>}
    </div>
  );
}

// Кнопки: primary — жёлтая (одна на экран), dark, outline, danger, ghost
export function Btn({ kind = 'outline', small, icon, children, as: As = 'button', ...rest }) {
  return (
    <As className={`ad-btn ${kind}${small ? ' small' : ''}`} {...rest}>
      {icon && <Icon name={icon} size={small ? 18 : 20} />}
      {children}
    </As>
  );
}

export function Pill({ tone = 'gray', filled, children, ...rest }) {
  return <span className={`ad-pill ${tone}${filled ? ' filled' : ''}`} {...rest}>{children}</span>;
}

export function Segments({ items, value, onChange }) {
  return (
    <div className="ad-seg" role="tablist">
      {items.map((it) => {
        const [v, l] = Array.isArray(it) ? it : typeof it === 'object' ? [it.value, it.label] : [it, it];
        return <button key={String(v)} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>;
      })}
    </div>
  );
}

export function Callout({ tone = 'orange', icon = 'warning', title, children, action }) {
  return (
    <div className={'ad-callout ' + tone}>
      <span className="ad-callout__icon"><Icon name={icon} size={24} /></span>
      <div className="ad-callout__body">
        <div className="ad-callout__title">{title}</div>
        {children && <div className="ad-callout__text">{children}</div>}
      </div>
      {action}
    </div>
  );
}

// Таблица: шапка капсом на сером, строки через тонкие линии. cols — доли ширины.
export function Table({ columns, cols, rows, empty = 'Пока пусто', onRow }) {
  const tpl = { gridTemplateColumns: (cols || columns.map(() => 1)).map((f) => `minmax(0, ${f}fr)`).join(' ') };
  return (
    <div className="ad-table">
      <div className="ad-table__head" style={tpl}>{columns.map((c, i) => <div key={i} className="ad-label gray">{c}</div>)}</div>
      {rows.length === 0 && <div className="ad-table__empty">{empty}</div>}
      {rows.map((r, i) => (
        <div key={r.key ?? i} className={'ad-table__row' + (onRow ? ' link' : '')} style={tpl} onClick={onRow ? () => onRow(i) : undefined}>
          {(r.cells || r).map((c, k) => <div key={k} className="ad-td" data-l={typeof columns[k] === 'string' ? columns[k] : undefined}>{c}</div>)}
        </div>
      ))}
    </div>
  );
}

export function Cell({ children, sub, strong, num, tone }) {
  return (
    <div className="ad-cell">
      <div className={'ad-cell__t' + (strong ? ' strong' : '') + (num ? ' num' : '') + (tone ? ' ' + tone : '')}>{children}</div>
      {sub && <div className="ad-cell__s">{sub}</div>}
    </div>
  );
}

export function Kv({ k, v }) {
  return <div className="ad-kv"><span>{k}</span><b className="num">{v}</b></div>;
}

export function Meter({ value, max }) {
  return <div className="ad-meter"><span style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}
