// Вход по корпоративной почте: одноразовый код на e-mail.
// Письма уходят через почтовый сервер компании в локальной сети (SMTP), интернет не нужен.
// Если SMTP не настроен (демо), письмо складывается в «исходящие» в базе и выводится в консоль сервера.
import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';
import os from 'node:os';

export const MAIL = {
  domain: process.env.MAIL_DOMAIN || 'altyn.local',
  host: process.env.SMTP_HOST || '',
  port: +(process.env.SMTP_PORT || 25),
  secure: process.env.SMTP_SECURE === '1', // 1 — сразу TLS (порт 465); иначе STARTTLS, если сервер предлагает
  user: process.env.SMTP_USER || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.MAIL_FROM || '',
};
MAIL.from ||= `noreply@${MAIL.domain}`;
export const mailConfigured = () => !!MAIL.host;

const CODE_TTL_MIN = 10;     // код действует 10 минут
const RESEND_SEC = 60;       // повторная отправка не чаще раза в минуту
const MAX_ATTEMPTS = 5;      // после 5 неверных вводов код сгорает
const SECRET = crypto.randomBytes(32);

export function migrateMail(db) {
  for (const t of ['employees', 'users']) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    if (!cols.includes('email')) db.exec(`ALTER TABLE ${t} ADD COLUMN email TEXT`);
  }
  // registered — когда сотрудник сам подтвердил свой адрес (регистрация по почте)
  if (!db.prepare('PRAGMA table_info(employees)').all().some((c) => c.name === 'registered')) db.exec('ALTER TABLE employees ADD COLUMN registered TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_codes (email TEXT PRIMARY KEY, hash TEXT, expires TEXT, attempts INTEGER, sent TEXT);
    CREATE TABLE IF NOT EXISTS mail_outbox (id INTEGER PRIMARY KEY, recipient TEXT, subject TEXT, body TEXT, created TEXT, status TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS employees_email ON employees(email);
    CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email);`);
  const codeCols = db.prepare('PRAGMA table_info(email_codes)').all().map((c) => c.name);
  if (!codeCols.includes('purpose')) db.exec("ALTER TABLE email_codes ADD COLUMN purpose TEXT DEFAULT 'login'");
  if (!codeCols.includes('tab')) db.exec('ALTER TABLE email_codes ADD COLUMN tab TEXT');
  ensureEmails(db);
}

// Транслитерация ФИО в адрес вида u.kasymov@домен (как принято в корпоративной почте)
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ң: 'n' };
const tr = (s) => [...String(s).toLowerCase()].map((c) => TR[c] ?? (/[a-z0-9]/.test(c) ? c : '')).join('');

// Сотрудникам без адреса присваивается адрес по шаблону; если в файле отдела кадров есть адрес — используется он
export function ensureEmails(db) {
  const taken = new Set([
    ...db.prepare('SELECT email FROM employees WHERE email IS NOT NULL').all().map((r) => r.email),
    ...db.prepare('SELECT email FROM users WHERE email IS NOT NULL').all().map((r) => r.email),
  ]);
  const pick = (base, extra) => {
    let e = `${base}@${MAIL.domain}`;
    if (taken.has(e)) e = `${base}${extra}@${MAIL.domain}`;
    taken.add(e); return e;
  };
  const users = db.prepare('SELECT login, name FROM users WHERE email IS NULL').all();
  const emps = db.prepare('SELECT tab, name FROM employees WHERE email IS NULL ORDER BY tab').all();
  if (!users.length && !emps.length) return;
  db.exec('BEGIN');
  try {
    const setU = db.prepare('UPDATE users SET email=? WHERE login=?');
    for (const u of users) setU.run(pick(/^[a-z0-9._-]+$/.test(u.login) ? u.login : tr(u.login), ''), u.login);
    const setE = db.prepare('UPDATE employees SET email=? WHERE tab=?');
    for (const e of emps) {
      const [last = '', first = ''] = e.name.trim().split(/\s+/);
      setE.run(pick(`${tr(first).slice(0, 1)}.${tr(last)}`.replace(/^\./, ''), '.' + e.tab), e.tab);
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}

export const normEmail = (s) => String(s || '').trim().toLowerCase();
const hash = (email, code) => crypto.createHmac('sha256', SECRET).update(email + ':' + code).digest('hex');

// Найти учётную запись по адресу: служебные (комендант, инструктор) или сотрудник
export function findByEmail(db, email) {
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (u) return { login: u.login, role: u.role, name: u.name, tab: u.tab };
  const e = db.prepare('SELECT * FROM employees WHERE email=?').get(email);
  if (e) return { login: e.tab, role: 'worker', name: e.name, tab: e.tab };
  return null;
}

// Выдать код. purpose: 'login' — вход, 'reg' — подтверждение адреса при регистрации (tab — чей это адрес).
// Возвращает { code } только в демо-режиме без SMTP, чтобы код можно было показать на защите.
export async function issueCode(db, email, { purpose = 'login', tab = null } = {}) {
  const prev = db.prepare('SELECT sent FROM email_codes WHERE email=?').get(email);
  if (prev && Date.now() - Date.parse(prev.sent) < RESEND_SEC * 1000) {
    const wait = Math.ceil((RESEND_SEC * 1000 - (Date.now() - Date.parse(prev.sent))) / 1000);
    const err = new Error(`Код уже отправлен. Повторно можно через ${wait} с`); err.status = 429; throw err;
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const now = new Date();
  db.prepare('INSERT OR REPLACE INTO email_codes(email,hash,expires,attempts,sent,purpose,tab) VALUES(?,?,?,0,?,?,?)')
    .run(email, hash(email, code), new Date(now.getTime() + CODE_TTL_MIN * 60000).toISOString(), now.toISOString(), purpose, tab);
  const reg = purpose === 'reg';
  const subject = reg ? `Код подтверждения: ${code}` : `Код входа: ${code}`;
  const body = `Здравствуйте.\r\n\r\n${reg ? 'Код для подтверждения адреса при регистрации' : 'Код для входа'} в системе «Вахтовые лагеря»: ${code}\r\nКод действует ${CODE_TTL_MIN} минут.\r\n\r\nЕсли вы не ${reg ? 'регистрировались' : 'запрашивали вход'}, просто удалите это письмо.\r\n\r\nАльянс Алтын`;
  const out = db.prepare('INSERT INTO mail_outbox(recipient,subject,body,created,status) VALUES(?,?,?,?,?)');
  if (mailConfigured()) {
    try { await sendMail({ to: email, subject, text: body }); out.run(email, subject, '', now.toISOString(), 'sent'); }
    catch (e) {
      out.run(email, subject, '', now.toISOString(), 'error: ' + e.message);
      db.prepare('DELETE FROM email_codes WHERE email=?').run(email);
      console.error('SMTP:', e.message);
      const err = new Error('Почтовый сервер недоступен. Войдите по табельному номеру или обратитесь к коменданту'); err.status = 502; throw err;
    }
    return {};
  }
  out.run(email, subject, body, now.toISOString(), 'demo');
  console.log(`[почта · демо] ${email}: ${subject}`);
  return { code };
}

// Проверить код. Неверный ввод увеличивает счётчик; после MAX_ATTEMPTS код сгорает.
// Код для входа не подходит для регистрации и наоборот. Возвращает запись кода (с tab при регистрации).
export function checkCode(db, email, code, purpose = 'login') {
  const r = db.prepare('SELECT * FROM email_codes WHERE email=?').get(email);
  const fail = (m) => { const e = new Error(m); e.status = 400; return e; }; // не 401: клиент на 401 сбрасывает сессию
  if (!r || (r.purpose || 'login') !== purpose) throw fail('Запросите код ещё раз');
  if (Date.parse(r.expires) < Date.now()) { db.prepare('DELETE FROM email_codes WHERE email=?').run(email); throw fail('Срок действия кода истёк. Запросите новый'); }
  const ok = crypto.timingSafeEqual(Buffer.from(r.hash, 'hex'), Buffer.from(hash(email, String(code || '').trim()), 'hex'));
  if (!ok) {
    if (r.attempts + 1 >= MAX_ATTEMPTS) { db.prepare('DELETE FROM email_codes WHERE email=?').run(email); throw fail('Код введён неверно 5 раз. Запросите новый'); }
    db.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE email=?').run(email);
    throw fail(`Неверный код. Осталось попыток: ${MAX_ATTEMPTS - r.attempts - 1}`);
  }
  db.prepare('DELETE FROM email_codes WHERE email=?').run(email);
  return r;
}

// ---------- Минимальный SMTP-клиент (RFC 5321): EHLO, STARTTLS, AUTH LOGIN, одно письмо ----------
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const encHeader = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;

export function sendMail({ to, subject, text }) {
  return new Promise((resolve, reject) => {
    let sock = MAIL.secure ? tls.connect(MAIL.port, MAIL.host, { servername: MAIL.host }) : net.connect(MAIL.port, MAIL.host);
    let buf = '', waiter = null, done = false;
    const finish = (err) => { if (done) return; done = true; clearTimeout(timer); sock.destroy(); err ? reject(err) : resolve(); };
    const timer = setTimeout(() => finish(new Error('таймаут соединения с почтовым сервером')), 15000);
    const onData = (d) => {
      buf += d.toString('utf8');
      const lines = buf.split('\r\n'); // ответ завершён, когда пришла строка «NNN текст» без дефиса
      const last = lines.slice(0, -1).reverse().find((l) => /^\d{3}[ -]/.test(l));
      if (last && /^\d{3} /.test(last) && waiter) { const w = waiter; waiter = null; const resp = buf; buf = ''; w(resp); }
    };
    const attach = (s) => { s.on('data', onData); s.on('error', finish); };
    attach(sock);
    const read = () => new Promise((r) => { waiter = r; if (buf) onData(''); });
    const cmd = async (line, expect) => {
      if (line != null) sock.write(line + '\r\n');
      const resp = await read();
      if (!expect.includes(+resp.slice(0, 3))) throw new Error(`SMTP ${line ? line.split(' ')[0] : 'приветствие'}: ${resp.trim().split('\r\n').pop()}`);
      return resp;
    };
    (async () => {
      const me = os.hostname() || 'localhost';
      await cmd(null, [220]);
      let ehlo = await cmd(`EHLO ${me}`, [250]);
      if (!MAIL.secure && /STARTTLS/i.test(ehlo)) {
        await cmd('STARTTLS', [220]);
        sock.removeListener('data', onData);
        sock = tls.connect({ socket: sock, servername: MAIL.host });
        attach(sock);
        await new Promise((r, j) => { sock.once('secureConnect', r); sock.once('error', j); });
        ehlo = await cmd(`EHLO ${me}`, [250]);
      }
      if (MAIL.user) {
        await cmd('AUTH LOGIN', [334]);
        await cmd(b64(MAIL.user), [334]);
        await cmd(b64(MAIL.pass), [235]);
      }
      await cmd(`MAIL FROM:<${MAIL.from}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      const msg = [
        `From: ${encHeader('Вахтовые лагеря')} <${MAIL.from}>`, `To: <${to}>`, `Subject: ${encHeader(subject)}`,
        `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${MAIL.domain}>`,
        'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
        b64(text).replace(/.{76}/g, '$&\r\n'),
      ].join('\r\n');
      await cmd(msg + '\r\n.', [250]);
      await cmd('QUIT', [221]).catch(() => {}); // письмо уже принято; ответ на QUIT не обязателен
      finish();
    })().catch(finish);
  });
}
