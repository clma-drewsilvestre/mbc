// Ticket printing. Two ways, chosen per device:
//  - 'browser': the device's own print system (a laptop/PC with the printer installed in
//    Windows, USB or Bluetooth). The ESC/POS ticket is drawn as a receipt-sized page and
//    sent with window.print(). With Chrome started with --kiosk-printing it prints silently.
//  - 'rawbt': the RawBT app on an Android tablet (below).
//
// RawBT (Google Play: "RawBT ESC/POS thermal printer driver") talks to the printer
// over Bluetooth, USB or LAN. A web page hands it raw ESC/POS bytes with an
// Android intent link:  intent:base64,<bytes>#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;
// The link must be opened from a tap (Chrome blocks app links that no tap started).
//
// Printer settings are per tablet, so they live in this device's localStorage.

import { load, save } from '../lib/store';

const RAWBT_SUFFIX = '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
const KEY = 'mbc.printer';
const PRINTED_KEY = 'mbc.printed';

export const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
export const DEFAULT_PRINTER = { enabled: false, width: 58, autoOnPaid: true, copies: 1, drawer: false };

export function getPrinter() { return { ...DEFAULT_PRINTER, method: isAndroid() ? 'rawbt' : 'browser', ...load(KEY, {}) }; }
export function setPrinter(p) { save(KEY, p); }

// ---- which orders already printed (so credit-covered orders stand out) ----
export function printedIds() {
  const v = load(PRINTED_KEY, { day: '', ids: [] });
  const today = new Date().toDateString();
  return new Set(v.day === today ? v.ids : []);
}
function markPrinted(id) {
  const today = new Date().toDateString();
  const ids = [...printedIds()];
  if (!ids.includes(id)) ids.push(id);
  save(PRINTED_KEY, { day: today, ids: ids.slice(-300) });
}

// ---- ESC/POS building ----
const ESC = 0x1b, GS = 0x1d;
const INIT = [ESC, 0x40];
const ALIGN = (n) => [ESC, 0x61, n];            // 0 left, 1 center, 2 right
const SIZE = (w, h) => [GS, 0x21, ((w - 1) << 4) | (h - 1)];
const BOLD = (on) => [ESC, 0x45, on ? 1 : 0];
const FEED = (n) => [ESC, 0x64, n];
const CUT = [GS, 0x56, 0x42, 0x00];             // feed + partial cut (ignored by printers without a cutter)
const DRAWER = [ESC, 0x70, 0x00, 0x19, 0xfa];    // pulse pin 2: opens a cash drawer plugged into the printer

// Cheap printers only know plain ASCII well: drop accents (ñ → n) and swap ₱ for "P".
function ascii(s) {
  return String(s ?? '')
    .replace(/₱/g, 'P').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/·/g, '-')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e\n]/g, '');
}
const money = (n) => `P${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function wrap(text, cols) {
  const out = [];
  for (const para of ascii(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if ((line + ' ' + word).trim().length > cols) { if (line) out.push(line); line = word.slice(0, cols); }
      else line = (line + ' ' + word).trim();
    }
    if (line) out.push(line);
  }
  return out;
}
const pair = (l, r, cols) => { l = ascii(l); r = ascii(r); return l.slice(0, cols - r.length - 1).padEnd(cols - r.length) + r; };

class Ticket {
  constructor() { this.bytes = []; }
  raw(arr) { this.bytes.push(...arr); return this; }
  text(s) { for (const ch of ascii(s)) this.bytes.push(ch.charCodeAt(0)); return this; }
  line(s = '') { return this.text(s).raw([0x0a]); }
  out() { return new Uint8Array(this.bytes); }
}

const manilaTime = (iso) => new Date(iso).toLocaleString('en-PH', {
  timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

export function buildOrderTicket(o, width = 58) {
  const cols = width >= 80 ? 48 : 32;
  const dash = '-'.repeat(cols);
  const t = new Ticket().raw(INIT);

  t.raw(ALIGN(1)).raw(BOLD(true)).line('MENTORS BUSINESS CAFE').raw(BOLD(false));
  t.line(o.source === 'counter' ? 'COUNTER ORDER' : 'STUDIO QR ORDER');
  t.raw(SIZE(3, 3)).raw(BOLD(true)).line(`#${String(o.queue_no).padStart(3, '0')}`);
  t.raw(SIZE(2, 2)).line((wrap(o.customer_name, cols / 2)[0] || '').slice(0, cols / 2)).raw(SIZE(1, 1)).raw(BOLD(false));
  t.line(manilaTime(o.created_at));
  t.raw(ALIGN(0)).line(dash);

  for (const it of o.items || []) {
    t.raw(SIZE(1, 2)).raw(BOLD(true)).line(`${it.qty}x ${ascii(it.name).toUpperCase()}`).raw(SIZE(1, 1)).raw(BOLD(false));
    const opts = [it.temp === 'hot' ? 'HOT 12oz' : 'ICED 16oz', it.sweetness && it.sweetness !== 'Regular' ? it.sweetness.toUpperCase() : null]
      .filter(Boolean).join(' - ');
    const price = money(it.line_total);
    if (3 + opts.length + 1 + price.length <= cols) t.line(pair(`   ${opts}`, price, cols));
    else t.line(`   ${opts}`).line(price.padStart(cols)); // narrow paper: price on its own line
    if (it.note) wrap(`   Note: ${it.note}`, cols).forEach((l) => t.line(l));
  }
  if (o.notes) {
    t.line(dash).raw(BOLD(true));
    wrap(`NOTE: ${o.notes}`, cols).forEach((l) => t.line(l));
    t.raw(BOLD(false));
  }

  t.line(dash);
  t.line(pair('Subtotal', money(o.subtotal), cols));
  if (o.discount_amount) t.line(pair(`Less ${o.discount_label || 'discount'}`, `-${money(o.discount_amount)}`, cols));
  if (o.credit_applied) t.line(pair('Studio drink credit', `-${money(o.credit_applied)}`, cols));
  t.raw(BOLD(true)).raw(SIZE(1, 2)).line(pair('TOTAL', money(o.total), cols)).raw(SIZE(1, 1)).raw(BOLD(false));
  if (o.payment_method === 'cash' && o.cash_tendered) {
    t.line(pair('Cash', money(o.cash_tendered), cols));
    t.line(pair('Change', money(o.cash_tendered - o.total), cols));
  }
  const paid = o.payment_status === 'paid' ? (o.payment_method === 'cash' ? 'PAID - CASH' : 'PAID - QR Ph')
    : o.payment_status === 'not_needed' ? 'COVERED BY STUDIO CREDIT' : 'NOT PAID YET';
  t.raw(ALIGN(1)).raw(BOLD(true)).line(paid).raw(BOLD(false));

  t.line(dash);
  wrap('Order slip - not an official receipt', cols).forEach((l) => t.line(l));
  t.raw(FEED(4)).raw(CUT);
  return t.out();
}

export function buildTestTicket(width = 58) {
  const cols = width >= 80 ? 48 : 32;
  const t = new Ticket().raw(INIT).raw(ALIGN(1));
  t.raw(BOLD(true)).line('MENTORS BUSINESS CAFE').raw(BOLD(false));
  t.raw(SIZE(2, 2)).line('TEST PRINT').raw(SIZE(1, 1));
  t.line(`${width}mm paper - ${cols} characters`);
  t.raw(ALIGN(0)).line('1234567890'.repeat(5).slice(0, cols));
  t.line('The line above should fill one row exactly.');
  t.raw(FEED(4)).raw(CUT);
  return t.out();
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

// Must be called straight from a tap handler.
export function sendToRawBT(bytes, copies = 1) {
  let all = bytes;
  if (copies > 1) {
    all = new Uint8Array(bytes.length * copies);
    for (let i = 0; i < copies; i++) all.set(bytes, i * bytes.length);
  }
  window.location.href = `intent:base64,${toBase64(all)}${RAWBT_SUFFIX}`;
}

// Print any ticket the way this device is set up to.
export function printBytes(bytes, copies = 1) {
  const p = getPrinter();
  if (p.method === 'rawbt') sendToRawBT(bytes, copies);
  else printInBrowser(bytes, p.width, copies);
}

export function printOrder(o, { openDrawer = false } = {}) {
  const p = getPrinter();
  let bytes = buildOrderTicket(o, p.width);
  if (openDrawer && p.drawer) bytes = new Uint8Array([...DRAWER, ...bytes]);
  printBytes(bytes, p.copies);
  markPrinted(o.id);
}

// ---- Printing through the device's own print dialog (laptop / PC) ----
// Reads the same ESC/POS bytes and lays them out as a receipt page, so every
// ticket looks the same whichever way it is printed.
export function escposToHtml(bytes, width = 58) {
  const cols = width >= 80 ? 48 : 32;
  const lines = [];
  let st = { align: 0, bold: false, w: 1, h: 1 }, cur = '', curSt = null;
  const flush = () => { lines.push({ text: cur, ...(curSt || st) }); cur = ''; curSt = null; };
  for (let i = 0; i < bytes.length;) {
    const c = bytes[i];
    if (c === 0x1b) {
      const k = bytes[i + 1];
      if (k === 0x40) { st = { align: 0, bold: false, w: 1, h: 1 }; i += 2; }
      else if (k === 0x61) { st = { ...st, align: bytes[i + 2] % 48 }; i += 3; }
      else if (k === 0x45) { st = { ...st, bold: !!(bytes[i + 2] & 1) }; i += 3; }
      else if (k === 0x64) { if (cur) flush(); for (let n = 0; n < bytes[i + 2]; n++) flush(); i += 3; }
      else if (k === 0x70) i += 5; // cash drawer pulse: the print dialog can't send it
      else i += 2;
    } else if (c === 0x1d) {
      const k = bytes[i + 1];
      if (k === 0x21) { const n = bytes[i + 2]; st = { ...st, w: (n >> 4) + 1, h: (n & 15) + 1 }; i += 3; }
      else if (k === 0x56) i += (bytes[i + 2] === 0x41 || bytes[i + 2] === 0x42) ? 4 : 3;
      else i += 2;
    } else if (c === 0x0a) { flush(); i++; }
    else { if (!curSt) curSt = st; cur += String.fromCharCode(c); i++; }
  }
  if (cur) flush();
  while (lines.length && !lines[lines.length - 1].text) lines.pop();
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const BASE = 2.5; // mm; Courier New is 0.6em wide, so 32 or 48 columns fill 48 / 72 mm
  return '<div class="t">' + lines.map((l) =>
    `<div class="l" style="text-align:${['left', 'center', 'right'][l.align] || 'left'};font-weight:${l.bold ? 700 : 400};font-size:${BASE * l.w}mm;height:${(BASE * 1.25 * l.h).toFixed(2)}mm"><span style="transform:scaleY(${l.h / l.w})">${esc(l.text) || '&nbsp;'}</span></div>`
  ).join('') + '</div>';
}

function printInBrowser(bytes, width, copies = 1) {
  const page = escposToHtml(bytes, width);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ticket</title><style>
    @page { margin: 0; }
    html, body { margin: 0; background: #fff; color: #000; }
    body { font-family: 'Courier New', Courier, monospace; }
    .t { box-sizing: content-box; width: ${width >= 80 ? 72 : 48}mm; padding: 2mm ${width >= 80 ? 4 : 5}mm 8mm; break-after: page; }
    .t:last-child { break-after: auto; }
    .l { white-space: pre; line-height: 1.25; overflow: hidden; }
    .l span { display: inline-block; transform-origin: top; }
  </style></head><body>${page.repeat(Math.max(1, copies))}</body></html>`;
  document.getElementById('mbc-print-frame')?.remove();
  const f = document.createElement('iframe');
  f.id = 'mbc-print-frame';
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.error(e); } };
  f.srcdoc = html;
  document.body.appendChild(f);
}

// ---- End-of-day Z-report ----
export function buildCloseTicket(r, width = 58) {
  const cols = width >= 80 ? 48 : 32;
  const dash = '-'.repeat(cols);
  const t = new Ticket().raw(INIT).raw(ALIGN(1));
  t.raw(BOLD(true)).line('MENTORS BUSINESS CAFE').raw(SIZE(2, 2)).line('DAY CLOSE').raw(SIZE(1, 1)).raw(BOLD(false));
  t.line(r.status === 'closed' ? 'Z-REPORT' : 'X-REPORT (DAY STILL OPEN)');
  t.raw(ALIGN(0)).line(dash);
  t.line(pair('Opened', `${manilaTime(r.opened_at)}${r.opened_by ? ' ' + r.opened_by : ''}`, cols));
  if (r.closed_at) t.line(pair('Closed', `${manilaTime(r.closed_at)}${r.closed_by ? ' ' + r.closed_by : ''}`, cols));
  t.line(dash);

  t.raw(BOLD(true)).line('DRINKS').raw(BOLD(false));
  t.line(pair('Orders', String(r.orders), cols));
  t.line(pair('  Walk-in / Studio QR', `${r.walkin_orders} / ${r.online_orders}`, cols));
  t.line(pair('Cups', String(r.cups), cols));
  t.line(pair('Gross', money(r.gross), cols));
  if (r.discounts) t.line(pair('Discounts', `-${money(r.discounts)}`, cols));
  if (r.credit_redeemed) t.line(pair('Studio credit used', `-${money(r.credit_redeemed)}`, cols));
  t.line(pair('Cash sales', money(r.drinks_cash), cols));
  t.line(pair('QR Ph sales', money(r.drinks_qr), cols));
  if (r.unpaid_count) t.line(pair(`Unpaid (${r.unpaid_count})`, money(r.unpaid_amount), cols));
  t.line(dash);

  t.raw(BOLD(true)).line('QR PH TOTAL').raw(BOLD(false));
  t.line(pair('Drinks', money(r.drinks_qr), cols));
  t.line(pair('Studio bookings', money(r.studio_qr), cols));
  t.line(pair('Memberships', money(r.membership_qr), cols));
  t.raw(BOLD(true)).line(pair('Match with soundbox', money(r.qr_total), cols)).raw(BOLD(false));
  t.line(dash);

  t.raw(BOLD(true)).line('CASH DRAWER').raw(BOLD(false));
  t.line(pair('Starting cash', money(r.opening_float), cols));
  t.line(pair('+ Cash sales', money(r.drinks_cash), cols));
  for (const m of r.cash_moves || []) {
    t.line(pair(`${m.amount < 0 ? '- ' : '+ '}${m.reason}`, money(Math.abs(m.amount)), cols));
  }
  t.raw(BOLD(true)).line(pair('Expected', money(r.expected_cash), cols)).raw(BOLD(false));
  if (r.counted_cash != null) {
    t.line(pair('Counted', money(r.counted_cash), cols));
    const d = r.over_short;
    t.raw(BOLD(true)).raw(SIZE(1, 2))
      .line(pair(d === 0 ? 'BALANCED' : d > 0 ? 'OVER' : 'SHORT', d === 0 ? money(0) : money(Math.abs(d)), cols))
      .raw(SIZE(1, 1)).raw(BOLD(false));
  }
  t.line(dash);

  if ((r.by_drink || []).length) {
    t.raw(BOLD(true)).line('CUPS BY DRINK').raw(BOLD(false));
    for (const d of r.by_drink) t.line(pair(`${ascii(d.name).toUpperCase()}${d.hot ? ` (${d.hot} hot)` : ''}`, `${d.qty}  ${money(d.amount)}`, cols));
    t.line(dash);
  }
  if ((r.cancelled || []).length) {
    t.raw(BOLD(true)).line(`CANCELLED (${r.cancelled.length})`).raw(BOLD(false));
    for (const c of r.cancelled) {
      t.line(pair(`#${String(c.queue_no).padStart(3, '0')} ${c.name}`, money(c.total), cols));
      wrap(`   ${c.reason || 'no reason'}${c.by ? ' - ' + c.by : ''}`, cols).forEach((l) => t.line(l));
    }
    t.line(dash);
  }
  if (r.note) { wrap(`Note: ${r.note}`, cols).forEach((l) => t.line(l)); t.line(dash); }
  t.raw(ALIGN(1));
  wrap('Internal report - not an official receipt', cols).forEach((l) => t.line(l));
  t.raw(FEED(4)).raw(CUT);
  return t.out();
}
