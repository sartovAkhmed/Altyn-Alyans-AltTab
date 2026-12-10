// Обёртка над fetch с токеном и понятными ошибками
export const auth = {
  get token() { return localStorage.getItem('token'); },
  get user() { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } },
  set(token, user) { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('token'); localStorage.removeItem('user'); },
};

export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

// ---- Демо-синхронизация (Vercel): журнал изменений этого браузера ----
// У каждого экземпляра серверной функции своя база. Сервер помечает ответы заголовком x-demo-log,
// а браузер хранит свои изменения и досылает их экземпляру, который их не видел.
const LOG = 'demo.log';
const demoOn = () => localStorage.getItem('demo.on') === '1';
const demoClient = () => {
  let c = localStorage.getItem('demo.client');
  if (!c) { c = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('demo.client', c); }
  return c;
};
const readLog = () => { try { return JSON.parse(localStorage.getItem(LOG)) || []; } catch { return []; } };
const toB64 = (file) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(file); });
async function packForm(form) {
  const out = [];
  for (const [k, v] of form.entries()) out.push(typeof v === 'string' ? [k, v] : [k, { b64: await toB64(v), name: v.name, type: v.type }]);
  return out;
}
function unpackForm(list) {
  const f = new FormData();
  for (const [k, v] of list) {
    if (typeof v === 'string') { f.append(k, v); continue; }
    const bin = atob(v.b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    f.append(k, new Blob([arr], { type: v.type }), v.name);
  }
  return f;
}

async function send(path, { method = 'GET', body, form, token = auth.token, seq } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (demoOn()) {
    headers['x-demo-client'] = demoClient();
    if (seq != null) headers['x-demo-seq'] = String(seq);
    else headers['x-demo-total'] = String(readLog().length);
  }
  let res;
  try {
    res = await fetch('/api' + path, { method, headers, body: form || (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError('Нет связи с сервером лагеря. Проверьте Wi‑Fi.', 0);
  }
  if (res.headers.get('x-demo-log') === 'on' && !demoOn()) localStorage.setItem('demo.on', '1');
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.blob();
  return { res, data };
}

// Дослать экземпляру изменения начиная с номера from (не дальше upto)
async function replay(from, upto) {
  const log = readLog();
  for (let i = from, guard = 0; i < upto && guard < 500; guard++) {
    const e = log[i];
    if (!e) break;
    const { res, data } = await send(e.path, { method: e.method, body: e.body, form: e.form && unpackForm(e.form), token: e.token, seq: i });
    if (res.status === 202 && data?.error === 'demo-sync') { i = data.from; continue; }
    i++;
  }
}

export async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  let seq = null;
  if (demoOn() && method !== 'GET' && !path.startsWith('/login')) {
    const log = readLog();
    seq = log.length;
    log.push({ path, method, body: opts.body, form: opts.form ? await packForm(opts.form) : undefined, token: auth.token });
    try { localStorage.setItem(LOG, JSON.stringify(log)); } catch { seq = null; }
  }
  let res, data;
  for (let attempt = 0; attempt < 5; attempt++) {
    ({ res, data } = await send(path, { ...opts, seq }));
    if (!(res.status === 202 && data?.error === 'demo-sync')) break;
    await replay(data.from, seq ?? readLog().length);
  }
  if (res.status === 401 && !path.startsWith('/login')) { auth.clear(); location.href = '/'; }
  if (!res.ok) throw new ApiError(data?.error || 'Ошибка сервера', res.status, data);
  return data;
}

export const qs = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const d = (iso) => new Date(iso + 'T00:00:00Z');
export const ru = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
export const short = (iso) => { const x = d(iso); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };
export const wd = (iso) => WD[d(iso).getUTCDay()];
export const addDays = (iso, n) => { const x = d(iso); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const plural = (n, one, few, many) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; };
export const CAMPS = ['Пионерский лагерь', 'Лагерь 2700'];
