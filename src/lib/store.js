// Small localStorage helpers for the customer's own device (cart + recent orders).
export function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}
export function rememberRecent(kind, id) {
  const list = load('mbc.recent', []).filter((r) => r.id !== id);
  list.unshift({ kind, id, at: Date.now() });
  save('mbc.recent', list.slice(0, 8));
}
