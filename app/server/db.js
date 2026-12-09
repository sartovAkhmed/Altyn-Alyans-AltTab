// Подключение к SQLite (встроенный модуль Node.js, без нативных зависимостей)
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, '..', 'data');
// На Vercel файловая система только для чтения, кроме /tmp: база создаётся там заново при холодном старте
export const DB_PATH = process.env.DB_PATH || (process.env.VERCEL ? '/tmp/camps.db' : path.join(DATA_DIR, 'camps.db'));
if (!process.env.DB_PATH && !process.env.VERCEL) fs.mkdirSync(DATA_DIR, { recursive: true });

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS employees (
  tab TEXT PRIMARY KEY, name TEXT NOT NULL, sex TEXT NOT NULL, dept TEXT, position TEXT,
  category TEXT, camp TEXT, shift TEXT, grp TEXT, partner TEXT, is_new INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY, building TEXT, camp TEXT, floor INTEGER, places INTEGER,
  female INTEGER DEFAULT 0, status TEXT DEFAULT 'работает'
);

CREATE TABLE IF NOT EXISTS beds (
  id TEXT PRIMARY KEY, room TEXT REFERENCES rooms(id), building TEXT, camp TEXT,
  owner TEXT, partner TEXT
);

-- Проживание: кто занимает койку в интервале [check_in, check_out)
CREATE TABLE IF NOT EXISTS stays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bed TEXT REFERENCES beds(id),
  kind TEXT NOT NULL,            -- 'employee' | 'guest'
  person TEXT NOT NULL,          -- таб. № или ID гостя
  check_in TEXT NOT NULL,        -- ISO yyyy-mm-dd
  check_out TEXT NOT NULL,
  source TEXT,                   -- 'initial' | 'import:<id>' | 'guest' | 'manual'
  reason TEXT,                   -- пояснение, почему выбрана эта койка
  cancelled INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS stays_bed ON stays(bed, check_in, check_out);
CREATE INDEX IF NOT EXISTS stays_person ON stays(person);

CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY, name TEXT, sex TEXT, org TEXT, purpose TEXT,
  date_in TEXT, date_out TEXT, camp TEXT
);

-- Человек, которого не удалось расселить автоматически
CREATE TABLE IF NOT EXISTS pending (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, person TEXT, check_in TEXT, check_out TEXT,
  camp TEXT, problem TEXT, import_id INTEGER, resolved INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, file TEXT, vahta_date TEXT, created TEXT, summary TEXT
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, user TEXT, action TEXT, details TEXT
);

CREATE TABLE IF NOT EXISTS sport_objects (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, camp TEXT, capacity INTEGER, instructor TEXT
);

CREATE TABLE IF NOT EXISTS sport_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, object INTEGER REFERENCES sport_objects(id),
  date TEXT, start TEXT, end TEXT, type TEXT
);
CREATE INDEX IF NOT EXISTS sessions_date ON sport_sessions(date);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session INTEGER REFERENCES sport_sessions(id),
  tab TEXT, created TEXT, status TEXT DEFAULT 'booked', attended INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_unique ON bookings(session, tab) WHERE status = 'booked';

CREATE TABLE IF NOT EXISTS users (
  login TEXT PRIMARY KEY, pin TEXT, role TEXT, name TEXT, tab TEXT
);
`;

export function openDb(file = DB_PATH) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

// Транзакция с немедленной блокировкой записи — защищает от гонок
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const getSetting = (db, k, def = null) => db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value ?? def;
export const setSetting = (db, k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));

export function audit(db, user, action, details) {
  db.prepare('INSERT INTO audit(ts,user,action,details) VALUES(?,?,?,?)')
    .run(new Date().toISOString(), user || 'system', action, typeof details === 'string' ? details : JSON.stringify(details));
}

// dd.mm.yyyy -> yyyy-mm-dd
export const ruToIso = (s) => {
  if (!s) return null;
  if (s instanceof Date) return s.toISOString().slice(0, 10);
  const m = String(s).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return String(s).slice(0, 10);
  return null;
};
export const isoToRu = (s) => (s ? s.split('-').reverse().join('.') : '');
