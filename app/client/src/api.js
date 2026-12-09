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

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  if (auth.token) headers.authorization = 'Bearer ' + auth.token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res;
  try {
    res = await fetch('/api' + path, { method, headers, body: form || (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError('Нет связи с сервером лагеря. Проверьте Wi‑Fi.', 0);
  }
  if (res.status === 401 && !path.startsWith('/login')) { auth.clear(); location.href = '/'; }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.blob();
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
