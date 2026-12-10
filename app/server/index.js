// API-сервер платформы. Работает в локальной сети лагеря без интернета.
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { openDb, DB_PATH, tx, audit, getSetting, setSetting, isoToRu } from './db.js';
import { seed, fixName } from './seed.js';
import { makeAllocator, RULES } from './allocate.js';
import { parseWorkbook, validate, applyVahta, placeGuests } from './vahta.js';
import { migrateMail, ensureEmails, normEmail, findByEmail, issueCode, checkCode, mailConfigured, MAIL } from './mail.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (!fs.existsSync(DB_PATH)) seed();
const db = openDb();
migrateMail(db);
const app = express();
app.use(express.json({ limit: '20mb' }));

// Демо на Vercel: у каждого экземпляра функции своя база в /tmp, созданная заново из одинаковых данных.
// Браузер ведёт журнал своих изменений (x-demo-seq — номер изменения, x-demo-total — сколько их всего)
// и досылает экземпляру те, которых он ещё не видел. Так записи, заселения и дата не пропадают.
// Счётчик хранится в той же базе, что и данные: перезапуск процесса без сброса базы не применит журнал повторно
db.exec('CREATE TABLE IF NOT EXISTS demo_applied (client TEXT PRIMARY KEY, n INTEGER NOT NULL)');
const demoApplied = {
  get: (c) => db.prepare('SELECT n FROM demo_applied WHERE client=?').get(c)?.n || 0,
  set: (c, n) => db.prepare('INSERT INTO demo_applied(client, n) VALUES(?, ?) ON CONFLICT(client) DO UPDATE SET n=excluded.n').run(c, n),
};
if (process.env.VERCEL || process.env.DEMO_SYNC) app.use('/api', (req, res, next) => {
  res.set('x-demo-log', 'on');
  res.set('access-control-expose-headers', 'x-demo-log');
  const client = req.get('x-demo-client');
  if (!client) return next();
  const have = demoApplied.get(client) || 0;
  const seq = req.get('x-demo-seq');
  if (seq != null) {
    const i = +seq;
    if (i < have) return res.json({ demoSkipped: true });
    if (i > have) return res.status(202).json({ error: 'demo-sync', from: have });
    demoApplied.set(client, i + 1);
    return next();
  }
  const total = +(req.get('x-demo-total') || 0);
  if (have < total) return res.status(202).json({ error: 'demo-sync', from: have });
  next();
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const today = () => getSetting(db, 'today', new Date().toISOString().slice(0, 10));
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const wrap = (fn) => async (req, res) => {
  try { const r = await fn(req, res); if (!res.headersSent) res.json(r ?? { ok: true }); }
  catch (e) { if (!(e instanceof HttpError)) console.error(e); res.status(e.status || 500).json({ error: e.message, ...(e.extra || {}) }); }
};

// ---------- Авторизация (упрощённая для прототипа) ----------
// Сессии хранятся в БД, чтобы перезапуск сервера не разлогинивал пользователей
db.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user TEXT, created TEXT)');
const sessions = {
  get: (t) => { const r = db.prepare('SELECT user FROM sessions WHERE token=?').get(t); return r && JSON.parse(r.user); },
  set: (t, u) => db.prepare('INSERT INTO sessions(token,user,created) VALUES(?,?,?)').run(t, JSON.stringify(u), new Date().toISOString()),
};
app.post('/api/login', wrap((req) => {
  const { login, pin } = req.body || {};
  let user = db.prepare('SELECT * FROM users WHERE login=? AND pin=?').get(String(login || '').trim().toLowerCase(), String(pin || ''));
  if (!user) {
    const e = db.prepare('SELECT * FROM employees WHERE tab=?').get(String(login || '').trim());
    if (e && String(pin) === '0000') user = { login: e.tab, role: 'worker', name: e.name, tab: e.tab };
  }
  if (!user) throw new HttpError(401, 'Неверный логин или PIN');
  return startSession(user);
}));
// На Vercel запросы обслуживают разные экземпляры функции со своей копией базы,
// поэтому там сессия — подписанный токен (данные пользователя + HMAC), а не запись в базе.
if (process.env.VERCEL || process.env.DEMO_SYNC) {
  const KEY = process.env.SESSION_SECRET || 'altyn-demo-vercel';
  const sign = (s) => crypto.createHmac('sha256', KEY).update(s).digest('base64url');
  sessions.set = () => {};
  sessions.get = (t) => {
    const [body, sig] = String(t || '').split('.');
    if (!body || !sig || sign(body) !== sig) return null;
    try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  };
  sessions.make = (u) => { const body = Buffer.from(JSON.stringify(u)).toString('base64url'); return body + '.' + sign(body); };
}
function startSession(user) {
  const u = { login: user.login, role: user.role, name: user.name, tab: user.tab };
  const token = sessions.make ? sessions.make(u) : crypto.randomBytes(24).toString('hex');
  sessions.set(token, u);
  return { token, user: u };
}

// Вход по корпоративной почте: шаг 1 — запрос кода, шаг 2 — ввод кода.
// Ответ на шаге 1 одинаковый для известных и неизвестных адресов, чтобы по нему нельзя было перебрать адреса.
app.get('/api/login/email/config', wrap(() => ({ domain: MAIL.domain, demo: !mailConfigured() })));
app.post('/api/login/email/request', wrap(async (req) => {
  const email = normEmail(req.body?.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Введите адрес почты полностью, например z.orozbekov@' + MAIL.domain);
  ensureEmails(db); // сотрудники из свежей загрузки вахты получают адрес
  const user = findByEmail(db, email);
  const res = { ok: true, demo: !mailConfigured() };
  if (!user) return res;
  try { const r = await issueCode(db, email); if (r.code) res.code = r.code; }
  catch (e) { throw new HttpError(e.status || 500, e.message); }
  return res;
}));
app.post('/api/login/email/verify', wrap((req) => {
  const email = normEmail(req.body?.email);
  try { checkCode(db, email, req.body?.code); } catch (e) { throw new HttpError(e.status || 400, e.message); }
  const user = findByEmail(db, email);
  if (!user) throw new HttpError(400, 'Учётная запись не найдена');
  audit(db, user.name, 'Вход по почте', email);
  return startSession(user);
}));

// Регистрация сотрудника по почте: табельный номер + фамилия (сверка с данными отдела кадров) + свой адрес.
// Адрес подтверждается кодом из письма; после этого сотрудник входит по нему вкладкой «Почта».
const surnameOf = (s) => String(s || '').trim().split(/\s+/)[0].toLowerCase().replace(/ё/g, 'е');
function regCheck(tab, surname, email) {
  const e = db.prepare('SELECT * FROM employees WHERE tab=?').get(String(tab || '').trim());
  if (!e || surnameOf(e.name) !== surnameOf(surname)) throw new HttpError(400, 'Табельный номер и фамилия не совпадают с данными отдела кадров');
  // адрес показываем частично: табельный номер и фамилию могут знать посторонние
  const masked = String(e.email).replace(/^(.)[^@]*(@.*)$/, '$1***$2');
  if (e.registered) throw new HttpError(400, `Сотрудник уже зарегистрирован. Войдите по почте ${masked}`);
  const other = db.prepare('SELECT tab FROM employees WHERE email=? AND tab<>?').get(email, e.tab) || db.prepare('SELECT login FROM users WHERE email=?').get(email);
  if (other) throw new HttpError(400, 'Этот адрес уже привязан к другой учётной записи');
  return e;
}
const checkEmailFormat = (email) => {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Введите адрес почты полностью, например name@' + MAIL.domain);
};
app.post('/api/login/register/request', wrap(async (req) => {
  const email = normEmail(req.body?.email);
  checkEmailFormat(email);
  const e = regCheck(req.body?.tab, req.body?.surname, email);
  try { const r = await issueCode(db, email, { purpose: 'reg', tab: e.tab }); return { ok: true, demo: !mailConfigured(), ...(r.code ? { code: r.code } : {}) }; }
  catch (err) { throw new HttpError(err.status || 500, err.message); }
}));
app.post('/api/login/register/verify', wrap((req) => {
  const email = normEmail(req.body?.email);
  let r;
  try { r = checkCode(db, email, req.body?.code, 'reg'); } catch (err) { throw new HttpError(err.status || 400, err.message); }
  const e = db.prepare('SELECT * FROM employees WHERE tab=?').get(r.tab);
  if (!e || e.registered) throw new HttpError(400, 'Регистрация уже завершена. Войдите по почте');
  if (db.prepare('SELECT 1 FROM employees WHERE email=? AND tab<>?').get(email, e.tab) || db.prepare('SELECT 1 FROM users WHERE email=?').get(email))
    throw new HttpError(400, 'Этот адрес уже привязан к другой учётной записи');
  db.prepare('UPDATE employees SET email=?, registered=? WHERE tab=?').run(email, new Date().toISOString(), e.tab);
  audit(db, e.name, 'Регистрация по почте', `${e.tab} · ${email}`);
  return startSession({ login: e.tab, role: 'worker', name: e.name, tab: e.tab });
}));
const auth = (...roles) => (req, res, next) => {
  const u = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  if (!u) return res.status(401).json({ error: 'Требуется вход' });
  if (roles.length && !roles.includes(u.role)) return res.status(403).json({ error: 'Недостаточно прав' });
  req.user = u; next();
};
app.get('/api/me', auth(), wrap((req) => ({ user: req.user, today: today() })));
app.get('/api/today', wrap(() => ({ today: today() })));
app.put('/api/today', auth('commandant'), wrap((req) => { setSetting(db, 'today', req.body.today); return { today: today() }; }));
app.get('/api/rules', wrap(() => RULES));

// ---------- Обзор ----------
const occupancyOn = db.prepare(`SELECT b.camp, COUNT(*) n, SUM(r.female) f FROM stays s JOIN beds b ON b.id=s.bed JOIN rooms r ON r.id=b.room
  WHERE s.cancelled=0 AND s.check_in <= ? AND s.check_out > ? GROUP BY b.camp`);
app.get('/api/overview', auth('commandant'), wrap((req) => {
  const date = req.query.date || today();
  const capacity = db.prepare(`SELECT b.camp, COUNT(*) total, SUM(r.status='работает') working, SUM(r.female AND r.status='работает') female
    FROM beds b JOIN rooms r ON r.id=b.room GROUP BY b.camp ORDER BY b.camp DESC`).all();
  const occ = Object.fromEntries(occupancyOn.all(date, date).map((o) => [o.camp, o]));
  const byKind = db.prepare(`SELECT b.camp, s.kind, COUNT(*) n FROM stays s JOIN beds b ON b.id=s.bed WHERE s.cancelled=0 AND s.check_in <= ? AND s.check_out > ? GROUP BY b.camp, s.kind`).all(date, date);
  const buildings = db.prepare(`SELECT b.camp, b.building, COUNT(*) total, SUM(r.status='работает') working,
    SUM(EXISTS (SELECT 1 FROM stays s WHERE s.bed=b.id AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?)) busy
    FROM beds b JOIN rooms r ON r.id=b.room GROUP BY b.camp, b.building ORDER BY b.building`).all(date, date);
  const camps = capacity.map((c) => {
    const o = occ[c.camp] || { n: 0, f: 0 };
    const kinds = Object.fromEntries(byKind.filter((k) => k.camp === c.camp).map((k) => [k.kind, k.n]));
    return { camp: c.camp, total: c.total, working: c.working, repair: c.total - c.working, busy: o.n, free: c.working - o.n,
      femaleTotal: c.female, femaleFree: c.female - (o.f || 0), employees: kinds.employee || 0, guests: kinds.guest || 0,
      buildings: buildings.filter((b) => b.camp === c.camp) };
  });
  // Прогноз свободных мест на 21 день. Закреплённая койка считается занятой:
  // при пересменке на неё приедет сменщик, даже если его список ещё не загружен.
  const expected = db.prepare(`SELECT b.camp, COUNT(*) n FROM beds b JOIN rooms r ON r.id=b.room WHERE r.status='работает'
    AND (b.owner IS NOT NULL OR EXISTS (SELECT 1 FROM stays s WHERE s.bed=b.id AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?))
    GROUP BY b.camp`);
  const forecast = [];
  for (let i = 0; i < 21; i++) {
    const d = addDays(date, i);
    const o = Object.fromEntries(expected.all(d, d).map((x) => [x.camp, x.n]));
    forecast.push({ date: d, ...Object.fromEntries(capacity.map((c) => [c.camp, c.working - (o[c.camp] || 0)])) });
  }
  const moves = (field) => db.prepare(`SELECT s.id, s.kind, s.person, s.bed, b.camp, COALESCE(e.name,g.name) name FROM stays s JOIN beds b ON b.id=s.bed
     LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person LEFT JOIN guests g ON s.kind='guest' AND g.id=s.person
     WHERE s.cancelled=0 AND s.${field}=? ORDER BY b.camp, s.bed`).all(date);
  const pending = db.prepare('SELECT COUNT(*) n FROM pending WHERE resolved=0').get().n;
  const guestsUnplaced = db.prepare(`SELECT COUNT(*) n FROM guests g WHERE g.date_in >= ? AND NOT EXISTS (SELECT 1 FROM stays s WHERE s.kind='guest' AND s.person=g.id AND s.cancelled=0)`).get(date).n;
  const lastImport = db.prepare('SELECT * FROM imports ORDER BY id DESC LIMIT 1').get();
  return { date, camps, forecast, arrivals: moves('check_in'), departures: moves('check_out'), pending, guestsUnplaced,
    lastImport: lastImport && { ...lastImport, summary: JSON.parse(lastImport.summary) } };
}));

// ---------- Шахматка ----------
app.get('/api/map', auth('commandant'), wrap((req) => {
  const date = req.query.date || today();
  const camp = req.query.camp || 'Пионерский лагерь';
  const rooms = db.prepare('SELECT * FROM rooms WHERE camp=? ORDER BY building, floor, id').all(camp);
  const beds = db.prepare(`SELECT b.*, s.id stay, s.kind, s.person, s.check_in, s.check_out, s.reason, s.source,
      COALESCE(e.name, g.name) name, e.shift, e.dept, e.position, e.category, e.grp, g.org, COALESCE(e.sex,g.sex) sex,
      ow.name owner_name, pa.name partner_name
    FROM beds b
    LEFT JOIN stays s ON s.bed=b.id AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?
    LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person
    LEFT JOIN guests g ON s.kind='guest' AND g.id=s.person
    LEFT JOIN employees ow ON ow.tab=b.owner LEFT JOIN employees pa ON pa.tab=b.partner
    WHERE b.camp=? ORDER BY b.id`).all(date, date, camp);
  return { date, camp, rooms: rooms.map((r) => ({ ...r, beds: beds.filter((b) => b.room === r.id) })) };
}));

// ---------- Календарь занятости: кровати × даты ----------
app.get('/api/timeline', auth('commandant'), wrap((req) => {
  const camp = req.query.camp || 'Пионерский лагерь';
  const from = req.query.from || today();
  const to = req.query.to || addDays(from, 30); // не включительно
  const building = req.query.building || null;
  const beds = db.prepare(`SELECT b.id, b.room, b.building, r.floor, r.female, r.status FROM beds b JOIN rooms r ON r.id=b.room
     WHERE b.camp=? AND (? IS NULL OR b.building=?) ORDER BY b.building, r.floor, b.room, b.id`).all(camp, building, building);
  const items = db.prepare(`SELECT s.id, s.bed, s.kind, s.person, s.check_in, s.check_out, s.source,
      COALESCE(e.name, g.name) name, g.org, e.shift, e.dept, e.position
    FROM stays s JOIN beds b ON b.id=s.bed
    LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person
    LEFT JOIN guests g ON s.kind='guest' AND g.id=s.person
    WHERE s.cancelled=0 AND b.camp=? AND (? IS NULL OR b.building=?) AND s.check_in < ? AND s.check_out > ?
    ORDER BY s.check_in`).all(camp, building, building, to, from);

  // Нехватка мест по дням (по всему лагерю): люди без кровати против свободных рабочих кроватей
  const waiting = [
    ...db.prepare(`SELECT p.kind, p.check_in, p.check_out, COALESCE(e.sex, g.sex) sex FROM pending p
       LEFT JOIN employees e ON p.kind='employee' AND e.tab=p.person LEFT JOIN guests g ON p.kind='guest' AND g.id=p.person
       WHERE p.resolved=0 AND p.camp=? AND p.check_in < ? AND p.check_out > ?`).all(camp, to, from),
    ...db.prepare(`SELECT 'guest' kind, g.date_in check_in, g.date_out check_out, g.sex FROM guests g
       WHERE g.camp=? AND g.date_in < ? AND g.date_out > ?
         AND NOT EXISTS (SELECT 1 FROM stays s WHERE s.kind='guest' AND s.person=g.id AND s.cancelled=0)
         AND NOT EXISTS (SELECT 1 FROM pending p WHERE p.kind='guest' AND p.person=g.id AND p.resolved=0)`).all(camp, to, from),
  ];
  const work = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(r.female),0) f FROM beds b JOIN rooms r ON r.id=b.room WHERE b.camp=? AND r.status='работает'`).get(camp);
  const busyQ = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(r.female),0) f FROM stays s JOIN beds b ON b.id=s.bed JOIN rooms r ON r.id=b.room
     WHERE s.cancelled=0 AND b.camp=? AND r.status='работает' AND s.check_in <= ? AND s.check_out > ?`);
  const shortages = [];
  for (let d = from; d < to; d = addDays(d, 1)) {
    const on = waiting.filter((w) => w.check_in <= d && w.check_out > d);
    if (!on.length) continue;
    const busy = busyQ.get(camp, d, d);
    const free = work.n - busy.n, freeF = work.f - busy.f;
    const add = (kind, needed, fr) => { if (needed) shortages.push({ date: d, kind, needed, free: fr, missing: Math.max(0, needed - fr) }); };
    add('total', on.length, free);
    add('female', on.filter((w) => w.sex === 'Ж').length, freeF);
    add('guest', on.filter((w) => w.kind === 'guest').length, free);
  }
  return { camp, from, to, today: today(), buildings: [...new Set(db.prepare('SELECT building FROM rooms WHERE camp=? ORDER BY building').all(camp).map((r) => r.building))], beds, items, shortages };
}));

app.get('/api/search', auth('commandant'), wrap((req) => {
  const q = `%${(req.query.q || '').trim()}%`;
  const date = req.query.date || today();
  if (q.length < 4) return [];
  return db.prepare(`SELECT * FROM (
      SELECT 'employee' kind, e.tab id, e.name, e.dept info, e.camp FROM employees e WHERE e.name LIKE ? OR e.tab LIKE ?
      UNION ALL SELECT 'guest', g.id, g.name, g.org, g.camp FROM guests g WHERE g.name LIKE ? OR g.id LIKE ? OR g.org LIKE ?) p
    LEFT JOIN (SELECT s.person, s.bed, s.check_in, s.check_out, s.id stay FROM stays s WHERE s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?) cur ON cur.person=p.id
    LIMIT 30`).all(q, q, q, q, q, date, date);
}));

// ---------- Импорт вахты ----------
const uploads = new Map(); // id -> parsed (до подтверждения)
app.post('/api/vahta/preview', auth('commandant'), upload.single('file'), wrap(async (req) => {
  if (!req.file) throw new HttpError(400, 'Файл не получен');
  // Браузер шлёт имя в UTF-8, а парсер может прочитать его как latin1 — восстанавливаем только в этом случае
  const raw = req.file.originalname;
  // Файлы из архива чемпионата распакованы с именами в cp866 — их тоже приводим к читаемому виду
  const name = fixName(/^[\x00-\xff]*$/.test(raw) ? Buffer.from(raw, 'latin1').toString('utf8') : raw);
  let parsed;
  try { parsed = await parseWorkbook(req.file.buffer, name); } catch { throw new HttpError(400, 'Не удалось прочитать Excel-файл (.xlsx)'); }
  if (!parsed.arrivals.length && !parsed.departures.length) throw new HttpError(400, 'В файле не найдены листы «Заезд»/«Выезд» с колонкой «Таб. №»');
  const v = validate(db, parsed);
  const id = crypto.randomUUID();
  uploads.set(id, { parsed, name });
  return { id, file: name, date: parsed.date, arrivals: parsed.arrivals.length, departures: parsed.departures.length, ...v,
    sample: parsed.arrivals.slice(0, 5) };
}));
app.post('/api/vahta/apply/:id', auth('commandant'), wrap((req) => {
  const u = uploads.get(req.params.id);
  if (!u) throw new HttpError(404, 'Загрузите файл заново');
  const v = validate(db, u.parsed);
  if (v.errors.length) throw new HttpError(400, 'В файле есть ошибки', { errors: v.errors });
  const g = placeGuests(db, { until: u.parsed.date, user: req.user.name });
  const r = applyVahta(db, u.parsed, { file: u.name, user: req.user.name });
  uploads.delete(req.params.id);
  return { ...r, guestsPlaced: g.placed.length, guestsPending: g.pending.length };
}));
app.get('/api/imports', auth('commandant'), wrap(() => db.prepare('SELECT * FROM imports ORDER BY id DESC').all().map((i) => ({ ...i, summary: JSON.parse(i.summary) }))));
app.get('/api/imports/:id', auth('commandant'), wrap((req) => {
  const stays = db.prepare(`SELECT s.*, e.name, e.dept, e.is_new, b.camp FROM stays s JOIN employees e ON e.tab=s.person JOIN beds b ON b.id=s.bed WHERE s.source=? ORDER BY s.reason NOT LIKE 'своя%', b.camp, s.bed`).all('import:' + req.params.id);
  const pending = db.prepare(`SELECT p.*, e.name FROM pending p LEFT JOIN employees e ON e.tab=p.person WHERE p.import_id=?`).all(req.params.id);
  return { stays, pending };
}));

// ---------- Гости ----------
app.get('/api/guests', auth('commandant'), wrap(() => db.prepare(`SELECT g.*, s.bed, s.id stay, p.problem FROM guests g
  LEFT JOIN stays s ON s.kind='guest' AND s.person=g.id AND s.cancelled=0
  LEFT JOIN pending p ON p.kind='guest' AND p.person=g.id AND p.resolved=0 ORDER BY g.date_in, g.org`).all()));
app.post('/api/guests/place', auth('commandant'), wrap((req) => placeGuests(db, { until: req.body?.until, user: req.user.name })));

// ---------- Ручное управление (комендант) ----------
const personOf = (kind, id) => makeAllocator(db).profile(kind, id);
app.get('/api/pending', auth('commandant'), wrap(() => db.prepare(`SELECT p.*, COALESCE(e.name,g.name) name, COALESCE(e.sex,g.sex) sex, e.shift, e.dept FROM pending p
  LEFT JOIN employees e ON p.kind='employee' AND e.tab=p.person LEFT JOIN guests g ON p.kind='guest' AND g.id=p.person WHERE p.resolved=0 ORDER BY p.check_in`).all()));

// Подходящие койки для человека (с причинами) — подсказка коменданту
app.get('/api/candidates', auth('commandant'), wrap((req) => {
  const { kind, person, from, to, stay } = req.query;
  const A = makeAllocator(db);
  const p = A.profile(kind, person);
  if (!p) throw new HttpError(404, 'Человек не найден');
  return A.rank(p, from, to, { limit: 15, ignoreStay: stay ? +stay : -1, camps: req.query.camp ? [req.query.camp] : undefined });
}));
// Проверка конкретной койки
app.get('/api/check', auth('commandant'), wrap((req) => {
  const { kind, person, bed, from, to, stay } = req.query;
  const A = makeAllocator(db);
  const p = A.profile(kind, person);
  return { violations: A.check(p, bed, from, to, stay ? +stay : -1).violations };
}));

// Переселить: с сегодняшнего дня человек живёт на новой койке
app.post('/api/stays/:id/move', auth('commandant'), wrap((req) => {
  const { bed, force, comment } = req.body;
  return tx(db, () => {
    const s = db.prepare('SELECT * FROM stays WHERE id=? AND cancelled=0').get(req.params.id);
    if (!s) throw new HttpError(404, 'Проживание не найдено');
    const from = s.check_in > today() ? s.check_in : today();
    if (from >= s.check_out) throw new HttpError(400, 'Проживание уже завершено');
    const A = makeAllocator(db);
    const { violations } = A.check(A.profile(s.kind, s.person), bed, from, s.check_out, s.id);
    if (violations.some((v) => v.startsWith('Койка занята'))) throw new HttpError(409, 'Койка занята', { violations });
    if (violations.length && !force) throw new HttpError(409, 'Нарушение правил расселения', { violations });
    const reason = 'Переселён вручную' + (comment ? `: ${comment}` : '') + (violations.length ? ` (в обход правил: ${violations.join('; ')})` : '');
    if (from > s.check_in) {
      db.prepare('UPDATE stays SET check_out=? WHERE id=?').run(from, s.id);
      db.prepare("INSERT INTO stays(bed,kind,person,check_in,check_out,source,reason) VALUES(?,?,?,?,?,'manual',?)").run(bed, s.kind, s.person, from, s.check_out, reason);
    } else db.prepare("UPDATE stays SET bed=?, source='manual', reason=? WHERE id=?").run(bed, reason, s.id);
    audit(db, req.user.name, 'Переселение', `${s.person}: ${s.bed} → ${bed}${violations.length ? ' (в обход правил)' : ''}`);
    return { ok: true, violations };
  });
}));
// Досрочный выезд
app.post('/api/stays/:id/checkout', auth('commandant'), wrap((req) => {
  const s = db.prepare('SELECT * FROM stays WHERE id=? AND cancelled=0').get(req.params.id);
  if (!s) throw new HttpError(404, 'Проживание не найдено');
  const d = today();
  if (s.check_in >= d) db.prepare('UPDATE stays SET cancelled=1 WHERE id=?').run(s.id);
  else db.prepare('UPDATE stays SET check_out=? WHERE id=?').run(d, s.id);
  audit(db, req.user.name, 'Выселение', `${s.person} с ${s.bed} (${isoToRu(d)})`);
}));
// Ручное заселение из очереди
app.post('/api/pending/:id/place', auth('commandant'), wrap((req) => {
  const { bed, force } = req.body;
  return tx(db, () => {
    const p = db.prepare('SELECT * FROM pending WHERE id=? AND resolved=0').get(req.params.id);
    if (!p) throw new HttpError(404, 'Запись не найдена');
    const A = makeAllocator(db);
    const { violations } = A.check(A.profile(p.kind, p.person), bed, p.check_in, p.check_out);
    if (violations.some((v) => v.startsWith('Койка занята'))) throw new HttpError(409, 'Койка занята', { violations });
    if (violations.length && !force) throw new HttpError(409, 'Нарушение правил расселения', { violations });
    db.prepare("INSERT INTO stays(bed,kind,person,check_in,check_out,source,reason) VALUES(?,?,?,?,?,'manual',?)")
      .run(bed, p.kind, p.person, p.check_in, p.check_out, 'Заселён комендантом вручную' + (violations.length ? ` (в обход правил: ${violations.join('; ')})` : ''));
    db.prepare('UPDATE pending SET resolved=1 WHERE id=?').run(p.id);
    if (p.kind === 'guest') db.prepare('UPDATE guests SET camp=(SELECT camp FROM beds WHERE id=?) WHERE id=?').run(bed, p.person);
    audit(db, req.user.name, 'Ручное заселение', `${p.person} → ${bed}`);
  });
}));
app.get('/api/audit', auth('commandant'), wrap(() => db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 300').all()));

// Выгрузка списка проживающих в Excel
app.get('/api/export', auth('commandant'), wrap(async (req, res) => {
  const date = req.query.date || today();
  const rows = db.prepare(`SELECT b.camp, b.building, b.room, b.id bed, s.kind, s.person, COALESCE(e.name,g.name) name, COALESCE(e.dept,g.org) dept, e.shift, s.check_in, s.check_out
    FROM beds b JOIN rooms r ON r.id=b.room LEFT JOIN stays s ON s.bed=b.id AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?
    LEFT JOIN employees e ON s.kind='employee' AND e.tab=s.person LEFT JOIN guests g ON s.kind='guest' AND g.id=s.person
    ORDER BY b.camp, b.id`).all(date, date);
  const wb = new ExcelJS.Workbook();
  for (const camp of [...new Set(rows.map((r) => r.camp))]) {
    const ws = wb.addWorksheet(camp);
    ws.addRow([`Проживающие на ${isoToRu(date)} — ${camp}`]).font = { bold: true, size: 14 };
    const h = ws.addRow(['Корпус', 'Комната', 'Койка', 'Кто', 'Таб. № / ID', 'ФИО', 'Подразделение / организация', 'Смена', 'Заезд', 'Выезд']);
    h.font = { bold: true }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCB018' } };
    for (const r of rows.filter((x) => x.camp === camp))
      ws.addRow([r.building, r.room, r.bed, r.kind === 'guest' ? 'Гость' : r.kind ? 'Сотрудник' : 'свободно', r.person || '', r.name || '', r.dept || '', r.shift || '', isoToRu(r.check_in), isoToRu(r.check_out)]);
    ws.columns.forEach((c, i) => (c.width = [8, 10, 12, 11, 12, 26, 28, 10, 12, 12][i]));
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`Проживающие_${date}.xlsx`)}`);
  await wb.xlsx.write(res);
  res.end();
}));

// ---------- Сотрудники ----------
app.get('/api/employees', auth('commandant'), wrap((req) => {
  const t = req.query.date || today();
  return db.prepare(`SELECT e.tab, e.name, e.sex, e.dept, e.position, e.category, e.camp, e.shift, e.partner, e.is_new,
      p.name partner_name, cur.bed, cur.check_out
    FROM employees e LEFT JOIN employees p ON p.tab=e.partner
    LEFT JOIN (SELECT s.person, s.bed, s.check_out FROM stays s WHERE s.kind='employee' AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?) cur ON cur.person=e.tab
    ORDER BY e.tab`).all(t, t);
}));

// ---------- Спорт ----------
const campOf = (tab, date) => db.prepare(`SELECT b.camp FROM stays s JOIN beds b ON b.id=s.bed WHERE s.kind='employee' AND s.person=? AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ?`).get(tab, date, date)?.camp;
const myStays = (tab) => db.prepare(`SELECT s.check_in, s.check_out, s.bed, s.source, b.room, b.camp, r.building, r.floor FROM stays s JOIN beds b ON b.id=s.bed JOIN rooms r ON r.id=b.room WHERE s.kind='employee' AND s.person=? AND s.cancelled=0 ORDER BY s.check_in`).all(tab);

app.get('/api/my', auth('worker'), wrap((req) => {
  const e = db.prepare('SELECT * FROM employees WHERE tab=?').get(req.user.tab);
  const stays = myStays(req.user.tab);
  const t = today();
  const current = stays.find((s) => s.check_in <= t && s.check_out > t) || stays.find((s) => s.check_in > t) || null;
  const roommates = current ? db.prepare(`SELECT e.name, e.shift, s.bed FROM stays s JOIN beds b ON b.id=s.bed JOIN employees e ON e.tab=s.person
      WHERE b.room=? AND s.cancelled=0 AND s.check_in <= ? AND s.check_out > ? AND s.person<>?`).all(current.room, t > current.check_in ? t : current.check_in, t > current.check_in ? t : current.check_in, req.user.tab) : [];
  // Сменщик: где он сейчас и когда приедет / уедет
  let partner = null;
  if (e.partner) {
    const p = db.prepare('SELECT tab, name FROM employees WHERE tab=?').get(e.partner);
    if (p) {
      const ps = myStays(p.tab);
      const now = ps.find((x) => x.check_in <= t && x.check_out > t);
      const next = ps.find((x) => x.check_in > t);
      partner = { ...p, onSite: !!now, until: now?.check_out || null, next: next?.check_in || null };
    }
  }
  return { employee: e, today: t, current, roommates, partner };
}));

const sessionsQuery = db.prepare(`SELECT ss.*, o.name object, o.camp, o.capacity, o.instructor,
   (SELECT COUNT(*) FROM bookings b WHERE b.session=ss.id AND b.status='booked') booked,
   (SELECT b.id FROM bookings b WHERE b.session=ss.id AND b.status='booked' AND b.tab=?) my_booking
   FROM sport_sessions ss JOIN sport_objects o ON o.id=ss.object
   WHERE o.camp=? AND ss.date BETWEEN ? AND ? ORDER BY ss.date, ss.start`);
app.get('/api/sport/sessions', auth(), wrap((req) => {
  const from = req.query.from || today();
  const to = req.query.to || addDays(from, 6);
  let camp = req.query.camp;
  if (req.user.role === 'worker') {
    const stays = myStays(req.user.tab);
    const cur = stays.find((s) => s.check_out > from);
    camp = cur?.camp || db.prepare('SELECT camp FROM employees WHERE tab=?').get(req.user.tab).camp;
    const rows = sessionsQuery.all(req.user.tab, camp, from, to);
    return { camp, today: today(), weekLimit: WEEK_LIMIT, sessions: rows.map((r) => ({ ...r, onShift: stays.some((s) => s.check_in <= r.date && s.check_out > r.date) })) };
  }
  return { camp, today: today(), sessions: sessionsQuery.all('', camp || 'Пионерский лагерь', from, to) };
}));
app.get('/api/sport/objects', auth(), wrap(() => db.prepare('SELECT * FROM sport_objects').all()));

const WEEK_LIMIT = 4;
// Текущее время лагеря (Джеруй, UTC+6) — сервер на Vercel работает в UTC
const campTime = () => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
// Запись: лимит мест проверяется внутри транзакции с блокировкой записи — гонки невозможны
function book(tab, sessionId, { walkIn = false } = {}) {
  return tx(db, () => {
    const s = db.prepare('SELECT ss.*, o.capacity, o.camp, o.name FROM sport_sessions ss JOIN sport_objects o ON o.id=ss.object WHERE ss.id=?').get(sessionId);
    if (!s) throw new HttpError(404, 'Занятие не найдено');
    if (s.date < today()) throw new HttpError(400, 'Занятие уже прошло');
    if (!walkIn && s.date === today() && s.start <= campTime()) throw new HttpError(400, 'Занятие уже началось');
    const camp = campOf(tab, s.date);
    if (!camp) throw new HttpError(400, `В этот день (${isoToRu(s.date)}) вы не на вахте`);
    if (camp !== s.camp) throw new HttpError(400, `Занятие проходит в «${s.camp}», а вы живёте в «${camp}»`);
    const clash = db.prepare(`SELECT o.name, ss.start FROM bookings b JOIN sport_sessions ss ON ss.id=b.session JOIN sport_objects o ON o.id=ss.object
       WHERE b.tab=? AND b.status='booked' AND ss.date=? AND ss.start < ? AND ss.end > ? AND ss.id<>?`).get(tab, s.date, s.end, s.start, s.id);
    if (clash) throw new HttpError(409, `В это время вы уже записаны: ${clash.name}, ${clash.start}`);
    if (db.prepare("SELECT 1 FROM bookings WHERE session=? AND tab=? AND status='booked'").get(s.id, tab)) throw new HttpError(409, 'Вы уже записаны');
    // Лимит: до 4 записей в календарную неделю (пн–вс)
    if (!walkIn) {
      const wd = (new Date(s.date + 'T00:00:00Z').getUTCDay() + 6) % 7, mon = addDays(s.date, -wd);
      const { w } = db.prepare(`SELECT COUNT(*) w FROM bookings b JOIN sport_sessions ss ON ss.id=b.session
         WHERE b.tab=? AND b.status='booked' AND ss.date BETWEEN ? AND ?`).get(tab, mon, addDays(mon, 6));
      if (w >= WEEK_LIMIT) throw new HttpError(409, `На этой неделе уже ${w} записи — это лимит. Отмените одну, чтобы записаться`);
    }
    const { n } = db.prepare("SELECT COUNT(*) n FROM bookings WHERE session=? AND status='booked'").get(s.id);
    if (n >= s.capacity) throw new HttpError(409, `Мест нет: занято ${n} из ${s.capacity}`);
    const { lastInsertRowid } = db.prepare("INSERT INTO bookings(session,tab,created,status,attended) VALUES(?,?,?,'booked',?)")
      .run(s.id, tab, new Date().toISOString(), walkIn ? 1 : null);
    return { id: Number(lastInsertRowid), left: s.capacity - n - 1 };
  });
}
app.post('/api/sport/sessions/:id/book', auth('worker'), wrap((req) => book(req.user.tab, +req.params.id)));
app.delete('/api/sport/bookings/:id', auth('worker'), wrap((req) => {
  const b = db.prepare(`SELECT b.*, ss.date FROM bookings b JOIN sport_sessions ss ON ss.id=b.session WHERE b.id=? AND b.tab=? AND b.status='booked'`).get(req.params.id, req.user.tab);
  if (!b) throw new HttpError(404, 'Запись не найдена');
  if (b.date < today()) throw new HttpError(400, 'Занятие уже прошло');
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(b.id);
}));
app.get('/api/sport/my', auth('worker'), wrap((req) => db.prepare(`SELECT b.*, ss.date, ss.start, ss.end, o.name object, o.camp FROM bookings b
   JOIN sport_sessions ss ON ss.id=b.session JOIN sport_objects o ON o.id=ss.object WHERE b.tab=? AND b.status='booked' ORDER BY ss.date, ss.start`).all(req.user.tab)));

// Инструктор
const instructorObjects = (user) => user.role === 'instructor'
  ? db.prepare('SELECT * FROM sport_objects WHERE instructor=?').all(user.name)
  : db.prepare('SELECT * FROM sport_objects').all();
app.get('/api/instructor/sessions', auth('instructor', 'commandant'), wrap((req) => {
  const date = req.query.date || today();
  const objs = instructorObjects(req.user);
  const ses = db.prepare(`SELECT ss.*, o.name object, o.camp, o.capacity FROM sport_sessions ss JOIN sport_objects o ON o.id=ss.object
     WHERE ss.date=? AND ss.object IN (${objs.map(() => '?').join(',') || 'NULL'}) ORDER BY ss.start`).all(date, ...objs.map((o) => o.id));
  const list = db.prepare(`SELECT b.id, b.tab, b.attended, e.name, e.dept, e.shift FROM bookings b JOIN employees e ON e.tab=b.tab WHERE b.session=? AND b.status='booked' ORDER BY e.name`);
  return { date, objects: objs, sessions: ses.map((s) => ({ ...s, people: list.all(s.id) })) };
}));
// Неделя инструктора: занятия его объектов с числом записей и отметок
app.get('/api/instructor/week', auth('instructor', 'commandant'), wrap((req) => {
  const from = req.query.from || today();
  const to = addDays(from, 6);
  const objs = instructorObjects(req.user);
  const sessions = db.prepare(`SELECT ss.*, o.name object, o.camp, o.capacity,
     COUNT(b.id) booked, COALESCE(SUM(b.attended=1),0) attended, COALESCE(SUM(b.attended=0),0) missed
     FROM sport_sessions ss JOIN sport_objects o ON o.id=ss.object
     LEFT JOIN bookings b ON b.session=ss.id AND b.status='booked'
     WHERE ss.date BETWEEN ? AND ? AND ss.object IN (${objs.map(() => '?').join(',') || 'NULL'})
     GROUP BY ss.id ORDER BY ss.date, ss.start`).all(from, to, ...objs.map((o) => o.id));
  return { from, to, today: today(), objects: objs, sessions };
}));
const ownsSession = (user, sessionId) => user.role === 'commandant' || !!db.prepare('SELECT 1 FROM sport_sessions ss JOIN sport_objects o ON o.id=ss.object WHERE ss.id=? AND o.instructor=?').get(sessionId, user.name);
app.post('/api/instructor/bookings/:id/attend', auth('instructor', 'commandant'), wrap((req) => {
  const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(req.params.id);
  if (!b || !ownsSession(req.user, b.session)) throw new HttpError(404, 'Запись не найдена');
  db.prepare('UPDATE bookings SET attended=? WHERE id=?').run(req.body.attended == null ? null : req.body.attended ? 1 : 0, b.id);
}));
// Пришёл без записи — инструктор добавляет, если есть места
app.post('/api/instructor/sessions/:id/walkin', auth('instructor', 'commandant'), wrap((req) => {
  if (!ownsSession(req.user, +req.params.id)) throw new HttpError(403, 'Это не ваше занятие');
  const tab = String(req.body.tab || '').trim();
  if (!db.prepare('SELECT 1 FROM employees WHERE tab=?').get(tab)) throw new HttpError(404, 'Сотрудник не найден');
  return book(tab, +req.params.id, { walkIn: true });
}));
app.get('/api/sport/stats', auth('commandant', 'instructor'), wrap((req) => db.prepare(`SELECT o.name, o.camp, o.capacity, COUNT(DISTINCT ss.id) sessions,
   COUNT(b.id) booked, SUM(b.attended=1) attended, SUM(b.attended=0) missed
   FROM sport_objects o JOIN sport_sessions ss ON ss.object=o.id LEFT JOIN bookings b ON b.session=ss.id AND b.status='booked'
   WHERE ss.date BETWEEN ? AND ? AND (? IS NULL OR o.instructor=?) GROUP BY o.id`).all(req.query.from || addDays(today(), -14), req.query.to || addDays(today(), 14),
   req.user.role === 'instructor' ? req.user.name : null, req.user.role === 'instructor' ? req.user.name : null)));

// ---------- Статика (собранный фронтенд) ----------
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// На Vercel сервер работает как функция (api/index.mjs), порт не слушаем
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 8080;
  app.listen(PORT, '0.0.0.0', () => console.log(`Платформа вахтовых лагерей: http://localhost:${PORT}`));
}
export default app;
