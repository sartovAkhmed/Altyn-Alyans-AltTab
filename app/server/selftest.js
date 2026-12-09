// Самопроверка: загрузить все списки вахт по порядку, расселить гостей и проверить инварианты
import fs from 'node:fs';
import path from 'node:path';
import { seed, MATERIALS, fixName } from './seed.js';
import { parseWorkbook, validate, applyVahta, placeGuests } from './vahta.js';

const db = seed();
const dir = fs.readdirSync(MATERIALS).map((f) => path.join(MATERIALS, f)).find((p) => fixName(path.basename(p)).startsWith('Списки'));
const files = fs.readdirSync(dir).sort((a, b) => fixName(a).localeCompare(fixName(b)));
const t0 = Date.now();
if (process.env.GUESTS_FIRST) { const g0 = placeGuests(db, {}); console.log('Гости заранее: расселено', g0.placed.length, 'в очередь', g0.pending.length); }
for (const f of files) {
  const name = fixName(f);
  const parsed = await parseWorkbook(fs.readFileSync(path.join(dir, f)), name);
  const v = validate(db, parsed);
  if (v.errors.length) { console.log(name, 'ОШИБКИ', v.errors); continue; }
  placeGuests(db, { until: parsed.date });
  const r = applyVahta(db, parsed, { file: name });
  console.log(`${name}: заезд ${parsed.arrivals.length}, выезд ${r.departed}/${parsed.departures.length}, своя койка ${r.placed.filter((x) => x.own).length}, подобрано ${r.placed.filter((x) => !x.own).length}, вручную ${r.pending.length}, пропущено ${r.skipped.length}`);
  for (const x of r.placed.filter((x) => !x.own)) console.log('   ', x.tab, x.name, '→', x.bed, '|', x.reason);
  for (const x of r.pending) console.log('   !', x.name, x.problem);
}
const g = placeGuests(db, {});
console.log('Гости (остаток): расселено', g.placed.length, 'вручную', g.pending.length, g.pending.slice(0, 5));
console.log('Время', Date.now() - t0, 'мс');

// --- Инварианты по каждому дню ---
const stays = db.prepare(`SELECT s.*, b.room, r.female, r.places, r.status, b.camp bcamp, b.owner, b.partner,
   COALESCE(e.sex,gg.sex) sex, e.shift, substr(e.grp,-1) letter, e.category, e.camp ecamp
   FROM stays s JOIN beds b ON b.id=s.bed JOIN rooms r ON r.id=b.room
   LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person LEFT JOIN guests gg ON s.kind='guest' AND gg.id=s.person
   WHERE s.cancelled=0`).all();
const pinnedFrom = Object.fromEntries(db.prepare(`SELECT b.id, MIN(s.check_in) d FROM beds b JOIN employees e ON e.tab=b.owner AND e.is_new=1
   JOIN stays s ON s.bed=b.id AND s.person=b.owner AND s.cancelled=0 GROUP BY b.id`).all().map((r) => [r.id, r.d]));
const bad = [];
for (let d = new Date('2026-12-10'); d <= new Date('2027-02-20'); d.setDate(d.getDate() + 1)) {
  const iso = d.toISOString().slice(0, 10);
  const now = stays.filter((s) => s.check_in <= iso && s.check_out > iso);
  const byBed = {}, byRoom = {}, byPerson = {};
  for (const s of now) {
    (byBed[s.bed] ||= []).push(s); (byRoom[s.room] ||= []).push(s); (byPerson[s.person] ||= []).push(s);
    if (s.status !== 'работает') bad.push([iso, 'ремонт', s.bed]);
    if ((s.sex === 'Ж') !== !!s.female) bad.push([iso, 'женский этаж', s.bed, s.person]);
    if (s.kind === 'employee' && s.ecamp !== s.bcamp) bad.push([iso, 'лагерь', s.bed, s.person]);
    // Правило 3: на закреплённой койке живёт только её пара сменщиков
    // (койку нового сотрудника закрепляют в день его заселения — до этого она была свободной)
    if ((s.owner || s.partner) && s.person !== s.owner && s.person !== s.partner && s.check_out > (pinnedFrom[s.bed] || '')) bad.push([iso, 'чужая пара', s.bed, s.person]);
  }
  for (const [b, l] of Object.entries(byBed)) if (l.length > 1) bad.push([iso, 'двое на койке', b, l.map((x) => x.person)]);
  for (const [p, l] of Object.entries(byPerson)) if (l.length > 1) bad.push([iso, 'дважды заселён', p]);
  for (const [r, l] of Object.entries(byRoom)) {
    if (new Set(l.map((x) => x.sex)).size > 1) bad.push([iso, 'пол', r]);
    if (new Set(l.filter((x) => x.shift).map((x) => x.shift)).size > 1) bad.push([iso, 'смена', r, l.map((x) => x.person + ':' + x.shift)]);
  }
}
console.log('Нарушений правил:', bad.length, bad.slice(0, 15));
const left = db.prepare('SELECT COUNT(*) n FROM pending WHERE resolved=0').get().n;
console.log('Ожидают ручного решения:', left);
