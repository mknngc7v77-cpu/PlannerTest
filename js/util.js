/* Werkstatt-Planer – Hilfsfunktionen (Datum, Zeit, Formatierung, Farben, DOM)
 * Wochentage werden im gesamten Projekt als 0–6 mit 0 = Montag … 6 = Sonntag geführt (ISO-Reihenfolge).
 */
(function (WP) {
  'use strict';

  const U = {};

  U.pad2 = (n) => String(n).padStart(2, '0');

  U.uid = function () {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (e) { /* unsicherer Kontext */ }
    const rnd = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return Date.now().toString(16) + '-' + rnd() + '-' + rnd() + '-' + rnd() + rnd();
  };

  /* ---------- Datum (lokal, YYYY-MM-DD) ---------- */
  U.toISODate = (d) => d.getFullYear() + '-' + U.pad2(d.getMonth() + 1) + '-' + U.pad2(d.getDate());

  // 12:00 Uhr mittags vermeidet Sommerzeit-Sprünge beim Rechnen mit Tagen
  U.parseISODate = function (s) {
    const p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12, 0, 0, 0);
  };

  U.isISODate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(U.parseISODate(s).getTime()) && U.toISODate(U.parseISODate(s)) === s;

  U.todayISO = () => U.toISODate(new Date());

  U.addDays = function (iso, n) {
    const d = U.parseISODate(iso);
    d.setDate(d.getDate() + n);
    return U.toISODate(d);
  };

  /** Wochentag 0 = Montag … 6 = Sonntag */
  U.weekdayMon0 = (iso) => (U.parseISODate(iso).getDay() + 6) % 7;

  /** Montag der Kalenderwoche (Mo–So) */
  U.weekStart = (iso) => U.addDays(iso, -U.weekdayMon0(iso));

  U.weekDates = function (iso) {
    const start = U.weekStart(iso);
    const out = [];
    for (let i = 0; i < 7; i++) out.push(U.addDays(start, i));
    return out;
  };

  U.inWeek = (iso, weekStartIso) => iso >= weekStartIso && iso <= U.addDays(weekStartIso, 6);

  U.isoWeekNumber = function (iso) {
    const d = U.parseISODate(iso);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 3); // Donnerstag dieser Woche
    const firstThu = new Date(d.getFullYear(), 0, 4, 12);
    firstThu.setDate(firstThu.getDate() - ((firstThu.getDay() + 6) % 7) + 3);
    return 1 + Math.round((d - firstThu) / (7 * 864e5));
  };

  U.WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  U.WD_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  U.MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  U.MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];

  U.fmtDateLong = function (iso) {
    const d = U.parseISODate(iso);
    return U.WD_LONG[U.weekdayMon0(iso)] + ', ' + d.getDate() + '. ' + U.MONTHS[d.getMonth()];
  };
  U.fmtDateMedium = function (iso) {
    const d = U.parseISODate(iso);
    return U.WD_SHORT[U.weekdayMon0(iso)] + ' ' + d.getDate() + '. ' + U.MONTHS_SHORT[d.getMonth()];
  };
  U.fmtDateShort = function (iso) {
    const d = U.parseISODate(iso);
    return U.pad2(d.getDate()) + '.' + U.pad2(d.getMonth() + 1) + '.';
  };
  U.fmtDateDE = function (iso) {
    if (!iso) return '';
    const d = U.parseISODate(iso);
    return U.pad2(d.getDate()) + '.' + U.pad2(d.getMonth() + 1) + '.' + d.getFullYear();
  };
  U.fmtRange = function (a, b) {
    const da = U.parseISODate(a), db = U.parseISODate(b);
    if (da.getMonth() === db.getMonth()) return da.getDate() + '.–' + db.getDate() + '. ' + U.MONTHS[db.getMonth()];
    return da.getDate() + '. ' + U.MONTHS_SHORT[da.getMonth()] + ' – ' + db.getDate() + '. ' + U.MONTHS_SHORT[db.getMonth()];
  };

  U.fmtDays = function (days) {
    const s = (days || []).slice().sort((a, b) => a - b);
    if (s.length === 7) return 'täglich';
    if (s.length === 5 && s.join() === '0,1,2,3,4') return 'Mo–Fr';
    if (s.length === 2 && s.join() === '5,6') return 'Sa, So';
    return s.map((d) => U.WD_SHORT[d]).join(', ');
  };

  /* ---------- Zeit ---------- */
  U.fmtTime = function (min) {
    min = Math.max(0, Math.min(24 * 60, Math.round(min)));
    return U.pad2(Math.floor(min / 60)) + ':' + U.pad2(min % 60);
  };
  U.parseTime = function (s) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const v = Number(m[1]) * 60 + Number(m[2]);
    return v >= 0 && v <= 1440 ? v : null;
  };
  U.fmtDuration = function (min) {
    min = Math.round(min);
    if (min < 60) return min + ' Min';
    const h = Math.floor(min / 60), m = min % 60;
    return h + ' Std' + (m ? ' ' + m + ' Min' : '');
  };
  U.fmtDurShort = function (min) {
    min = Math.round(min);
    if (min < 60) return min + 'm';
    const h = Math.floor(min / 60), m = min % 60;
    return h + 'h' + (m ? ' ' + m + 'm' : '');
  };
  U.fmtHours = function (min) {
    const h = Math.round((min / 60) * 10) / 10;
    return h.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Std';
  };

  U.SNAP = 15;
  U.snap = (min, step) => Math.round(min / (step || U.SNAP)) * (step || U.SNAP);
  U.snapFloor = (min, step) => Math.floor(min / (step || U.SNAP)) * (step || U.SNAP);
  U.clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- Farben ---------- */
  U.hexToRgb = function (hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  U.rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => U.pad2(Math.round(v).toString(16))).join('');
  U.mix = function (a, b, t) {
    const x = U.hexToRgb(a), y = U.hexToRgb(b);
    return U.rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
  };
  U.luminance = function (hex) {
    const c = U.hexToRgb(hex).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  U.textOn = (hex) => (U.luminance(hex) > 0.28 ? '#322D22' : '#FAF9F6');

  /* ---------- DOM ---------- */
  U.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  U.html = function (str) {
    const t = document.createElement('template');
    t.innerHTML = str.trim();
    return t.content.firstElementChild;
  };
  U.debounce = function (fn, ms) {
    let t;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(self, args), ms);
    };
  };
  U.clone = (o) => JSON.parse(JSON.stringify(o));

  U.timeOptions = function (selected, from, to) {
    let out = '';
    for (let m = from || 0; m <= (to == null ? 1425 : to); m += 15) {
      out += '<option value="' + m + '"' + (m === selected ? ' selected' : '') + '>' + U.fmtTime(m) + '</option>';
    }
    return out;
  };

  WP.U = U;
})(window.WP = window.WP || {});
