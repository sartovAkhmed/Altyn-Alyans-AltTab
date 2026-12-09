// Первичная загрузка условных данных из папки materials в SQLite
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, DB_PATH, ruToIso, setSetting, tx } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MATERIALS = process.env.MATERIALS_DIR || path.join(__dirname, '..', '..', 'materials');

// Имена файлов в архиве распакованы в кодировке cp866 («╤Б╨┐╨╛╤А╤В…»). Восстанавливаем их.
const cp866 = (() => {
  const dec = new TextDecoder('ibm866');
  const map = new Map();
  for (let b = 0; b < 256; b++) map.set(dec.decode(new Uint8Array([b])), b);
  return map;
})();
export function fixName(name) {
  const bytes = [];
  for (const ch of name) {
    const b = cp866.get(ch);
    if (b === undefined) return name;
    bytes.push(b);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return name;
  }
}
export function findFile(dir, wanted) {
  for (const f of fs.readdirSync(dir)) if (f === wanted || fixName(f) === wanted) return path.join(dir, f);
  throw new Error(`Не найден файл «${wanted}» в ${dir}`);
}

function readCsv(name) {
  const text = fs.readFileSync(findFile(MATERIALS, name), 'utf8').replace(/^﻿/, '');
  const [head, ...lines] = text.split(/\r?\n/).filter((l) => l.trim());
  const cols = head.split(';');
  return lines.map((l) => Object.fromEntries(l.split(';').map((v, i) => [cols[i], v.trim()])));
}

const DAYS = { Пн: 1, Вт: 2, Ср: 3, Чт: 4, Пт: 5, Сб: 6, Вс: 0 };

export function seed({ reset = true } = {}) {
  if (reset && fs.existsSync(DB_PATH)) {
    for (const f of [DB_PATH, DB_PATH + '-wal', DB_PATH + '-shm']) if (fs.existsSync(f)) fs.rmSync(f);
  }
  const db = openDb();
  tx(db, () => {
    const emp = db.prepare('INSERT INTO employees(tab,name,sex,dept,position,category,camp,shift,grp,partner) VALUES(?,?,?,?,?,?,?,?,?,?)');
    for (const r of readCsv('сотрудники.csv'))
      emp.run(r['Таб. №'], r['ФИО'], r['Пол'], r['Подразделение'], r['Должность'], r['Категория'], r['Лагерь'], r['Смена'], r['Вахтовая группа'], r['Сменщик (таб. №)'] || null);

    const room = db.prepare('INSERT INTO rooms(id,building,camp,floor,places,female,status) VALUES(?,?,?,?,?,?,?)');
    for (const r of readCsv('комнаты.csv'))
      room.run(r['Комната'], r['Корпус'], r['Лагерь'], +r['Этаж'], +r['Мест'], r['Женский этаж'] === 'да' ? 1 : 0, r['Статус']);

    const bed = db.prepare('INSERT INTO beds(id,room,building,camp,owner,partner) VALUES(?,?,?,?,?,?)');
    for (const r of readCsv('койко_места.csv'))
      bed.run(r['Койко-место'], r['Комната'], r['Корпус'], r['Лагерь'], r['Закреплено за (таб. №)'] || null, r['Сменщик (таб. №)'] || null);

    const guest = db.prepare('INSERT INTO guests(id,name,sex,org,purpose,date_in,date_out) VALUES(?,?,?,?,?,?,?)');
    for (const r of readCsv('гости_брони.csv'))
      guest.run(r['ID'], r['ФИО'], r['Пол'], r['Организация'], r['Цель'], ruToIso(r['Дата заезда']), ruToIso(r['Дата выезда']));

    const stay = db.prepare("INSERT INTO stays(bed,kind,person,check_in,check_out,source,reason) VALUES(?,?,?,?,?,'initial','Заселение на 10.12.2026')");
    for (const r of readCsv('заселение_на_10.12.2026.csv'))
      stay.run(r['Койко-место'], r['Кто'] === 'Гость' ? 'guest' : 'employee', r['Таб. № / ID'], ruToIso(r['Заехал']), ruToIso(r['Плановый выезд']));
    // Гости, уже живущие в лагере: отметим лагерь брони
    db.exec(`UPDATE guests SET camp = (SELECT b.camp FROM stays s JOIN beds b ON b.id=s.bed WHERE s.person=guests.id LIMIT 1)
             WHERE id IN (SELECT person FROM stays WHERE kind='guest')`);

    const obj = db.prepare('INSERT INTO sport_objects(name,camp,capacity,instructor) VALUES(?,?,?,?)');
    const objId = {};
    for (const r of readCsv('спорт_объекты.csv')) {
      const { lastInsertRowid } = obj.run(r['Объект'], r['Лагерь'], +r['Мест на одно занятие'], r['Инструктор']);
      objId[r['Объект'] + '|' + r['Лагерь']] = Number(lastInsertRowid);
    }
    // Расписание — недельный шаблон; разворачиваем его в конкретные занятия на период вахт
    const schedule = readCsv('спорт_расписание.csv');
    const ses = db.prepare('INSERT INTO sport_sessions(object,date,start,end,type) VALUES(?,?,?,?,?)');
    for (let d = new Date(Date.UTC(2026, 11, 1)); d <= new Date(Date.UTC(2027, 2, 31)); d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      for (const s of schedule)
        if (DAYS[s['День']] === d.getUTCDay()) ses.run(objId[s['Объект'] + '|' + s['Лагерь']], iso, s['Начало'], s['Конец'], s['Тип']);
    }

    // Демо-учётные записи (условные, только для прототипа)
    const user = db.prepare('INSERT INTO users(login,pin,role,name,tab) VALUES(?,?,?,?,?)');
    user.run('komendant', '1234', 'commandant', 'Комендант', null);
    user.run('hr', '1234', 'commandant', 'Отдел кадров', null);
    const instructors = db.prepare('SELECT DISTINCT instructor FROM sport_objects').all();
    const translit = { Осмонов: 'osmonov', Касымов: 'kasymov', Исаев: 'isaev' };
    for (const { instructor } of instructors)
      user.run(translit[instructor.split(' ')[0]] || instructor, '1234', 'instructor', instructor, null);

    setSetting(db, 'today', '2026-12-10');
  });
  return db;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = seed();
  const c = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  console.log(`БД: ${DB_PATH}`);
  console.log({ employees: c('employees'), rooms: c('rooms'), beds: c('beds'), stays: c('stays'), guests: c('guests'), sessions: c('sport_sessions'), users: c('users') });
}
