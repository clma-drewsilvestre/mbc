export const peso = (n) => '₱' + Number(n || 0).toLocaleString('en-PH');
export const queueLabel = (n) => '#' + String(n).padStart(3, '0');

const TZ = 'Asia/Manila';
export const fmtTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('en-PH', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
export const hourLabel = (h) => {
  const s = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:00 ${s}`;
};
// Today's date in Manila as YYYY-MM-DD
export const manilaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const addDays = (ymd, n) => {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const isoDow = (ymd) => { const d = new Date(ymd + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; };
export const minsAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
