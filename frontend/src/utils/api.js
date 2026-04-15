// ─── API & Auth Helpers ─────────────────────────

const API = '/api'

// ─── Token management ───────────────────────────
export function getToken() { return localStorage.getItem('token') }
export function setToken(t) { localStorage.setItem('token', t) }
export function clearToken() { localStorage.removeItem('token') }

// ─── Auth headers ───────────────────────────────
function authHeaders() {
  const token = getToken()
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' }
}

// ─── Generic API fetch with auth ────────────────
export async function apiFetch(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers },
  })
  const data = await res.json().catch(() => null)
  if (res.status === 401) {
    clearToken()
    window.location.reload()
  }
  return { ok: res.ok, status: res.status, data }
}
