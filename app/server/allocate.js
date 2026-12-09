import { isoToRu } from './db.js';

// Алгоритм расселения.
// Жёсткие правила (нарушать нельзя без подтверждения коменданта) и мягкие (влияют на выбор койки).
// Жёсткие правила — Приложение 2 кейса. Правило 6 («не селить наугад, показать, кому не хватило места»)
// реализовано очередью pending: если для человека нет койки без нарушений, он попадает туда с причиной.

export const RULES = {
  hard: [
    '1. Человек живёт в лагере, где работает',
    '2. Дневная и ночная смены живут в разных комнатах',
    '3. Два сменщика делят одну кровать: закреплённая койка занимается только своей парой',
    '4. Женщины живут на женском этаже П3, мужчины — вне его',
    '5. Комнату на ремонте не занимать',
    'Койка свободна на весь период проживания',
  ],
  soft: [
    'Сотрудник заселяется на свою закреплённую койку',
    'Соседи по комнате — из одного подразделения',
    'Комнаты заполняются плотно, чтобы оставались целиком свободные',
    'ИТР — в 1–2-местные комнаты, рабочие — в 3–4-местные',
    'Гости одной организации живут вместе и отдельно от сотрудников',
  ],
  fallback: '6. Если мест не хватает, система не селит наугад, а показывает, кому не хватило места (очередь коменданта)',
};

const ITR_RE = /инженер|начальник|мастер|механик|маркшейдер|геолог|технолог|руководител|главный|энергетик/i;
export const guessCategory = (position) => (ITR_RE.test(position || '') ? 'ИТР' : 'Рабочий');

export function makeAllocator(db) {
  const q = {
    room: db.prepare('SELECT * FROM rooms WHERE id=?'),
    bed: db.prepare('SELECT * FROM beds WHERE id=?'),
    emp: db.prepare('SELECT * FROM employees WHERE tab=?'),
    guest: db.prepare('SELECT * FROM guests WHERE id=?'),
    bedBusy: db.prepare(`SELECT s.*, COALESCE(e.name,g.name) name FROM stays s
        LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person
        LEFT JOIN guests g ON s.kind='guest' AND g.id=s.person
        WHERE s.bed=? AND s.cancelled=0 AND s.check_in < ? AND s.check_out > ? AND s.id <> ?`),
    roomStays: db.prepare(`SELECT s.* FROM stays s JOIN beds b ON b.id=s.bed
        WHERE b.room=? AND s.cancelled=0 AND s.check_in < ? AND s.check_out > ? AND s.id <> ?`),
    ownBeds: db.prepare('SELECT * FROM beds WHERE owner=? OR partner=?'),
    candidates: db.prepare(`SELECT b.* FROM beds b JOIN rooms r ON r.id=b.room
        WHERE b.camp=? AND r.status='работает' AND r.female=?
        AND NOT EXISTS (SELECT 1 FROM stays s WHERE s.bed=b.id AND s.cancelled=0 AND s.check_in < ? AND s.check_out > ?)
        ORDER BY b.id`),
    personStays: db.prepare(`SELECT * FROM stays WHERE kind=? AND person=? AND cancelled=0 AND check_in < ? AND check_out > ?`),
  };

  // Кэш профилей — алгоритм вызывается сотни раз за импорт
  const cache = new Map();
  function profile(kind, id) {
    const key = kind + ':' + id;
    if (cache.has(key)) return cache.get(key);
    let p = null;
    if (kind === 'employee') {
      const e = q.emp.get(id);
      if (e) p = { kind, id, name: e.name, sex: e.sex, shift: e.shift, letter: (e.grp || '').slice(-1), category: e.category, dept: e.dept, camp: e.camp, org: null };
    } else {
      const g = q.guest.get(id);
      if (g) p = { kind, id, name: g.name, sex: g.sex, shift: null, letter: null, category: 'Гость', dept: null, camp: g.camp, org: g.org };
    }
    cache.set(key, p);
    return p;
  }
  const forget = (kind, id) => cache.delete(kind + ':' + id);

  // Проверка жёстких правил для конкретной койки
  function check(p, bedId, checkIn, checkOut, ignoreStay = -1) {
    const v = [];
    const bed = q.bed.get(bedId);
    if (!bed) return { violations: ['Койка не найдена'], roommates: [] };
    const room = q.room.get(bed.room);
    if (room.status !== 'работает') v.push(`Комната ${room.id} — ${room.status}`);
    const busy = q.bedBusy.all(bedId, checkOut, checkIn, ignoreStay);
    if (busy.length) v.push(`Койка занята: ${busy.map((b) => b.name).join(', ')}`);
    if (p.kind === 'employee' && p.camp && bed.camp !== p.camp) v.push(`Сотрудник работает в лагере «${p.camp}»`);
    if ((bed.owner || bed.partner) && bed.owner !== p.id && bed.partner !== p.id) {
      const names = [bed.owner, bed.partner].filter(Boolean).map((t) => profile('employee', t)?.name || t).join(' / ');
      v.push(`Койка закреплена за парой сменщиков: ${names}`);
    }
    if (p.sex === 'Ж' && !room.female) v.push('Женщину нельзя селить вне женского этажа П3');
    if (p.sex === 'М' && room.female) v.push('Мужчину нельзя селить на женский этаж П3');
    const roommates = q.roomStays.all(room.id, checkOut, checkIn, ignoreStay)
      .filter((s) => !(s.kind === p.kind && s.person === p.id))
      .map((s) => profile(s.kind, s.person))
      .filter(Boolean);
    for (const r of roommates) {
      if (r.sex !== p.sex) { v.push(`В комнате живёт ${r.sex === 'Ж' ? 'женщина' : 'мужчина'} (${r.name})`); break; }
    }
    if (p.shift) {
      const other = roommates.find((r) => r.shift && r.shift !== p.shift);
      if (other) v.push(`Сосед из другой смены: ${other.name} (${other.shift.toLowerCase()})`);
    }
    return { violations: [...new Set(v)], roommates, room, bed };
  }

  // Мягкие правила: чем больше балл, тем лучше койка
  function score(p, bed, room, roommates) {
    let s = 0;
    const why = [];
    const own = bed.owner === p.id || bed.partner === p.id;
    if (own) { s += 100; why.push('своя закреплённая койка'); }
    if (p.kind === 'guest') {
      const sameOrg = roommates.filter((r) => r.org && r.org === p.org).length;
      const employees = roommates.filter((r) => r.kind === 'employee').length;
      s += sameOrg * 8 - employees * 6;
      if (sameOrg) why.push(`с коллегами из ${p.org}`);
      if (!roommates.length) s += 3;
      if (room.places <= 2) s += 1;
    } else {
      const sameDept = roommates.filter((r) => r.dept === p.dept).length;
      s += sameDept * 4;
      if (sameDept) why.push(`соседи из подразделения «${p.dept}»`);
      if (roommates.length) { s += 2; why.push('доукомплектование комнаты'); }
      if (p.category === 'ИТР' && room.places <= 2) { s += 3; why.push('ИТР — малая комната'); }
      if (p.category === 'Рабочий' && room.places >= 3) s += 2;
      if (p.category === 'Рабочий' && room.places <= 2) s -= 2;
      if (p.category === 'Рабочий' && room.places === 1) s -= 3;
    }
    return { score: s, why };
  }

  // Ранжированный список коек для человека (для авто-расселения и для подсказок коменданту)
  function rank(p, checkIn, checkOut, { camps, limit = 30, ignoreStay = -1 } = {}) {
    const out = [];
    const campList = camps || (p.camp ? [p.camp] : ['Пионерский лагерь', 'Лагерь 2700']);
    // Сначала собственная койка, даже если формально в другом лагере
    for (const b of q.ownBeds.all(p.id, p.id)) {
      const c = check(p, b.id, checkIn, checkOut, ignoreStay);
      const sc = score(p, b, c.room, c.roommates);
      out.push({ bed: b.id, room: b.room, camp: b.camp, violations: c.violations, score: sc.score - c.violations.length * 1000, why: sc.why });
    }
    campList.forEach((camp, ci) => {
      for (const b of q.candidates.all(camp, p.sex === 'Ж' ? 1 : 0, checkOut, checkIn)) {
        if (out.some((o) => o.bed === b.id)) continue;
        const c = check(p, b.id, checkIn, checkOut, ignoreStay);
        if (c.violations.length) continue;
        const sc = score(p, b, c.room, c.roommates);
        out.push({ bed: b.id, room: b.room, camp: b.camp, violations: [], score: sc.score - ci * 5, why: sc.why });
      }
    });
    out.sort((a, b) => b.score - a.score || a.bed.localeCompare(b.bed));
    return out.slice(0, limit);
  }

  // Подобрать одну лучшую койку без нарушений
  function pick(p, checkIn, checkOut, opts) {
    const best = rank(p, checkIn, checkOut, { ...opts, limit: 1 })[0];
    if (best && !best.violations.length) return best;
    return null;
  }

  function explainFailure(p, checkIn, checkOut) {
    const period = `${isoToRu(checkIn)} – ${isoToRu(checkOut)}`;
    if (p.sex === 'Ж') return `Нет свободных мест на женском этаже П3 на ${period}`;
    if (p.kind === 'guest') return `Нет свободной незакреплённой койки ни в одном лагере на ${period}`;
    return `Нет койки без нарушения правил в лагере «${p.camp}» на ${period}`;
  }

  return { profile, forget, check, score, rank, pick, explainFailure, personStays: q.personStays };
}
