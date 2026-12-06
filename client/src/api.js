// Small wrapper around fetch. The session token is kept in this browser's localStorage.
const BASE = '/api';
const TOKEN_KEY = 'fleet_token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch (_) {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch (_) {
    // Storage can be blocked (private mode). The user will simply need to sign in again.
  }
}

export async function api(path, { method = 'GET', body, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (raw) {
    if (!res.ok) throw new Error('The request failed.');
    return res.text();
  }

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/auth/login') setToken(null);
  if (!res.ok) throw new Error(data.message || 'Something went wrong.');
  return data;
}

export const money = (n) => `RWF ${Number(n || 0).toLocaleString('en-US')}`;
export const METHOD_LABELS = {
  mtn_momo: 'MTN MoMo',
  airtel_money: 'Airtel Money',
  cash: 'Cash',
  bank: 'Bank transfer',
};
