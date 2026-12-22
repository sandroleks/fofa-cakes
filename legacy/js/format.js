/* Formatting — pt-PT. Money reads like a kitchen scale. */
window.F = (function () {
  var LOCALE = 'pt-PT';

  var eurFmt = new Intl.NumberFormat(LOCALE, {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: 2, maximumFractionDigits: 2
  });

  /** 12.5 -> "12,50 €" */
  function eur(n) {
    if (!isFinite(n)) n = 0;
    return eurFmt.format(n);
  }

  /** Signed money, for deltas: "+5,00 €" */
  function eurDelta(n) {
    var s = n > 0 ? '+' : n < 0 ? '−' : '';
    return s + eur(Math.abs(n));
  }

  /** Unit cost, kept at 4 decimals so tiny amounts stay honest: "0,0148 €/g" */
  function unitCost(n, unit) {
    var v = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: 4, maximumFractionDigits: 4
    }).format(isFinite(n) ? n : 0);
    return v + ' €/' + unit;
  }

  /** Plain number, trimmed: 1500 -> "1500", 2.5 -> "2,5" */
  function num(n, maxDigits) {
    if (!isFinite(n)) n = 0;
    return new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxDigits === undefined ? 2 : maxDigits
    }).format(n);
  }

  /** "32,4 %" */
  function pct(n, digits) {
    if (!isFinite(n)) n = 0;
    return new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: digits === undefined ? 1 : digits,
      maximumFractionDigits: digits === undefined ? 1 : digits
    }).format(n) + ' %';
  }

  /** "×1,49" */
  function factor(n) {
    return '×' + num(n, 3);
  }

  /**
   * Accepts what a Portuguese keyboard produces: "1,5", "1.5", " 2 ", "".
   * Returns null when there is no number, so callers can tell empty from zero.
   */
  function parseNum(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim().replace(/\s/g, '').replace(',', '.');
    if (s === '') return null;
    if (!/^-?\d*\.?\d*$/.test(s)) return null;
    var v = parseFloat(s);
    return isFinite(v) ? v : null;
  }

  /**
   * For prefilling inputs: 1.5 -> "1,5" (comma, because that's her keyboard).
   * A scaled amount like 149.38271604938272 is truthful but unreadable in a
   * field, so the prefill shows four decimals — far past any kitchen scale.
   * The stored value stays exact until she types over it.
   */
  function toInput(n) {
    if (n === null || n === undefined || !isFinite(n)) return '';
    var v = Math.abs(n) >= 1e-4 ? Math.round(n * 1e4) / 1e4 : n;
    return String(v).replace('.', ',');
  }

  /** "20 Jul 2026" — short, unambiguous, no locale month-name surprises. */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDate(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return '';
    var m = parseInt(p[1], 10);
    if (!(m >= 1 && m <= 12)) return '';
    return parseInt(p[2], 10) + ' ' + MONTHS[m - 1] + ' ' + p[0];
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  return {
    eur: eur, eurDelta: eurDelta, unitCost: unitCost, num: num, pct: pct,
    factor: factor, parseNum: parseNum, toInput: toInput,
    shortDate: shortDate, todayISO: todayISO
  };
})();
