// Импорт Excel-списков на вахту от отдела кадров и расселение
import ExcelJS from 'exceljs';
import { ruToIso, isoToRu, tx, audit, setSetting } from './db.js';
import { makeAllocator, guessCategory } from './allocate.js';

const COLS = {
  tab: /таб/i, name: /фио/i, sex: /^пол/i, dept: /подраздел/i, position: /должн/i, shift: /смен/i,
  camp: /лагер/i, in: /заезд/i, out: /выезд/i, note: /примеч/i,
};

const cellText = (c) => {
  const v = c?.value;
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return v.text ?? v.result ?? v.richText?.map((r) => r.text).join('') ?? '';
  return String(v).trim();
};

function parseSheet(ws) {
  if (!ws) return [];
  let header = null;
  const rows = [];
  ws.eachRow((row, n) => {
    const vals = row.values.slice(1).map((v, i) => cellText(row.getCell(i + 1)));
    if (!header) {
      if (vals.some((v) => COLS.tab.test(v)) && vals.some((v) => COLS.name.test(v))) {
        header = {};
        vals.forEach((v, i) => {
          for (const [k, re] of Object.entries(COLS)) if (header[k] === undefined && re.test(v)) header[k] = i;
        });
      }
      return;
    }
    const get = (k) => (header[k] === undefined ? '' : vals[header[k]] || '');
    if (!get('tab') && !get('name')) return;
    rows.push({
      line: n, tab: get('tab'), name: get('name'), sex: get('sex').toUpperCase().startsWith('Ж') ? 'Ж' : get('sex') ? 'М' : '',
      dept: get('dept'), position: get('position'), shift: get('shift'), camp: get('camp'),
      in: ruToIso(get('in')), out: ruToIso(get('out')), note: get('note'),
    });
  });
  return rows;
}

export async function parseWorkbook(buffer, filename = '') {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const byName = (re) => wb.worksheets.find((w) => re.test(w.name));
  const arrivals = parseSheet(byName(/заезд/i) || wb.worksheets[0]);
  const departures = parseSheet(byName(/выезд/i));
  const fromName = filename.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
  const date = fromName || arrivals[0]?.in || departures[0]?.out;
  return { date, arrivals, departures };
}

// Проверка списка до применения: ничего не меняет в БД
export function validate(db, parsed) {
  const emp = db.prepare('SELECT * FROM employees WHERE tab=?');
  const errors = [], warnings = [], newcomers = [];
  for (const r of parsed.arrivals) {
    const where = `Заезд, строка ${r.line}`;
    if (!r.in || !r.out) errors.push(`${where}: неверные даты у ${r.name}`);
    else if (r.out <= r.in) errors.push(`${where}: дата выезда раньше заезда у ${r.name}`);
    if (!r.camp) errors.push(`${where}: не указан лагерь у ${r.name}`);
    const e = emp.get(r.tab);
    if (!e) {
      if (!r.sex || !r.shift) errors.push(`${where}: новый сотрудник ${r.name} без пола или смены`);
      else newcomers.push(r);
    } else {
      if (e.camp !== r.camp) warnings.push(`${where}: ${r.name} по справочнику в «${e.camp}», в списке — «${r.camp}»`);
      if (r.sex && e.sex !== r.sex) warnings.push(`${where}: у ${r.name} не совпадает пол со справочником`);
    }
  }
  for (const r of parsed.departures) if (!emp.get(r.tab)) warnings.push(`Выезд, строка ${r.line}: таб. № ${r.tab} не найден в справочнике`);
  const dup = db.prepare('SELECT id, created FROM imports WHERE vahta_date=?').get(parsed.date);
  if (dup) warnings.push(`Список на ${isoToRu(parsed.date)} уже загружался (${dup.created.slice(0, 16).replace('T', ' ')}). Повторная загрузка не задвоит людей.`);
  return { errors, warnings, newcomers: newcomers.map((r) => ({ tab: r.tab, name: r.name, position: r.position, camp: r.camp })) };
}

// Применение: выезд → освобождение коек, заезд → расселение
export function applyVahta(db, parsed, { file, user }) {
  return tx(db, () => {
    const A = makeAllocator(db);
    const { lastInsertRowid } = db.prepare('INSERT INTO imports(file,vahta_date,created,summary) VALUES(?,?,?,?)')
      .run(file, parsed.date, new Date().toISOString(), '{}');
    const importId = Number(lastInsertRowid);
    const result = { importId, date: parsed.date, departed: 0, departNotFound: [], placed: [], pending: [], skipped: [] };

    // 1. Выезд: закрываем проживание датой выезда
    const findStay = db.prepare(`SELECT * FROM stays WHERE kind='employee' AND person=? AND cancelled=0 AND check_in <= ? AND check_out >= ? ORDER BY check_in DESC LIMIT 1`);
    const closeStay = db.prepare('UPDATE stays SET check_out=? WHERE id=?');
    for (const r of parsed.departures) {
      const d = r.out || parsed.date;
      const s = findStay.get(r.tab, d, d);
      if (s) { if (s.check_out !== d) closeStay.run(d, s.id); result.departed++; }
      else result.departNotFound.push({ tab: r.tab, name: r.name });
    }

    // 2. Новые сотрудники — в справочник
    const insEmp = db.prepare('INSERT INTO employees(tab,name,sex,dept,position,category,camp,shift,grp,partner,is_new) VALUES(?,?,?,?,?,?,?,?,?,?,1)');
    const getEmp = db.prepare('SELECT * FROM employees WHERE tab=?');
    for (const r of parsed.arrivals) {
      if (!getEmp.get(r.tab)) insEmp.run(r.tab, r.name, r.sex, r.dept, r.position, guessCategory(r.position), r.camp, r.shift, null, null);
    }

    // 3. Заезд. Порядок: сначала владельцы закреплённых коек, затем «трудные» (женщины, ИТР), затем остальные
    const ownBed = db.prepare('SELECT id FROM beds WHERE owner=? OR partner=? LIMIT 1');
    const order = parsed.arrivals.map((r) => {
      const e = getEmp.get(r.tab);
      const rank = ownBed.get(r.tab, r.tab) ? 0 : e.sex === 'Ж' ? 1 : e.category === 'ИТР' ? 2 : 3;
      return { r, e, rank };
    }).sort((a, b) => a.rank - b.rank);

    const insStay = db.prepare('INSERT INTO stays(bed,kind,person,check_in,check_out,source,reason) VALUES(?,?,?,?,?,?,?)');
    const pinBed = db.prepare('UPDATE beds SET owner=? WHERE id=? AND owner IS NULL');
    const insPending = db.prepare('INSERT INTO pending(kind,person,check_in,check_out,camp,problem,import_id) VALUES(?,?,?,?,?,?,?)');
    for (const { r, e } of order) {
      const checkIn = r.in || parsed.date, checkOut = r.out;
      if (A.personStays.all('employee', r.tab, checkOut, checkIn).length) {
        result.skipped.push({ tab: r.tab, name: e.name, reason: 'уже заселён на эти даты' });
        continue;
      }
      const p = A.profile('employee', r.tab);
      const best = A.pick(p, checkIn, checkOut);
      if (best) {
        const reason = best.why.join('; ') || 'свободная койка без нарушений правил';
        insStay.run(best.bed, 'employee', r.tab, checkIn, checkOut, 'import:' + importId, reason);
        let pinned = false;
        if (e.is_new && pinBed.run(r.tab, best.bed).changes) pinned = true;
        result.placed.push({ tab: r.tab, name: e.name, bed: best.bed, camp: best.camp, reason: pinned ? reason + '; койка закреплена за новым сотрудником' : reason, own: best.why[0] === 'своя закреплённая койка', isNew: !!e.is_new });
      } else {
        const problem = A.explainFailure(p, checkIn, checkOut);
        insPending.run('employee', r.tab, checkIn, checkOut, r.camp, problem, importId);
        result.pending.push({ tab: r.tab, name: e.name, problem });
      }
    }
    db.prepare('UPDATE imports SET summary=? WHERE id=?').run(JSON.stringify({
      arrivals: parsed.arrivals.length, departures: parsed.departures.length, departed: result.departed,
      placed: result.placed.length, own: result.placed.filter((x) => x.own).length, pending: result.pending.length, skipped: result.skipped.length,
    }), importId);
    setSetting(db, 'today', parsed.date);
    audit(db, user, 'Импорт вахты', `${file}: заезд ${parsed.arrivals.length}, выезд ${parsed.departures.length}, расселено ${result.placed.length}, вручную ${result.pending.length}`);
    return result;
  });
}

// Расселение гостей по броням (в хронологическом порядке, организации вместе)
export function placeGuests(db, { until, user } = {}) {
  return tx(db, () => {
    const A = makeAllocator(db);
    const list = db.prepare(`SELECT * FROM guests g WHERE NOT EXISTS (SELECT 1 FROM stays s WHERE s.kind='guest' AND s.person=g.id AND s.cancelled=0)
       AND NOT EXISTS (SELECT 1 FROM pending p WHERE p.kind='guest' AND p.person=g.id AND p.resolved=0)
       ${until ? 'AND g.date_in <= ?' : ''} ORDER BY g.date_in, g.org, g.id`).all(...(until ? [until] : []));
    const insStay = db.prepare("INSERT INTO stays(bed,kind,person,check_in,check_out,source,reason) VALUES(?,?,?,?,?,'guest',?)");
    const setCamp = db.prepare('UPDATE guests SET camp=? WHERE id=?');
    const insPending = db.prepare("INSERT INTO pending(kind,person,check_in,check_out,camp,problem) VALUES('guest',?,?,?,?,?)");
    const res = { placed: [], pending: [] };
    for (const g of list) {
      const p = A.profile('guest', g.id);
      const best = A.pick(p, g.date_in, g.date_out, { camps: g.camp ? [g.camp] : ['Пионерский лагерь', 'Лагерь 2700'] });
      if (best) {
        insStay.run(best.bed, 'guest', g.id, g.date_in, g.date_out, best.why.join('; ') || 'свободная койка');
        setCamp.run(best.camp, g.id);
        A.forget('guest', g.id);
        res.placed.push({ id: g.id, name: g.name, bed: best.bed, camp: best.camp });
      } else {
        const problem = A.explainFailure(p, g.date_in, g.date_out);
        insPending.run(g.id, g.date_in, g.date_out, g.camp, problem);
        res.pending.push({ id: g.id, name: g.name, problem });
      }
    }
    audit(db, user, 'Расселение гостей', `расселено ${res.placed.length}, вручную ${res.pending.length}`);
    return res;
  });
}
