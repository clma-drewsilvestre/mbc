// Receipt printing through the RawBT app on the Android bar tablet.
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

export const DEFAULT_PRINTER = { enabled: false, width: 58, autoOnPaid: true, copies: 1, drawer: false };

export function getPrinter() { return { ...DEFAULT_PRINTER, ...load(KEY, {}) }; }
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

export function printOrder(o, { openDrawer = false } = {}) {
  const p = getPrinter();
  let bytes = buildOrderTicket(o, p.width);
  if (openDrawer && p.drawer) bytes = new Uint8Array([...DRAWER, ...bytes]);
  sendToRawBT(bytes, p.copies);
  markPrinted(o.id);
}
