/*
 * Units. Convert inside a family only (kg<->g, L<->ml).
 * Never across families. No densities, ever — that would be guessing with money.
 */
window.U = (function () {

  var UNITS = {
    g:     { family: 'weight', base: 'g',     factor: 1,    label: 'g'  },
    kg:    { family: 'weight', base: 'g',     factor: 1000, label: 'kg' },
    ml:    { family: 'volume', base: 'ml',    factor: 1,    label: 'ml' },
    L:     { family: 'volume', base: 'ml',    factor: 1000, label: 'L'  },
    piece: { family: 'count',  base: 'piece', factor: 1,    label: 'piece' }
  };

  var FAMILIES = {
    weight: { base: 'g',     units: ['g', 'kg'],  word: 'weight', enter: 'g or kg' },
    volume: { base: 'ml',    units: ['ml', 'L'],  word: 'volume', enter: 'ml or L' },
    count:  { base: 'piece', units: ['piece'],    word: 'the piece', enter: 'pieces' }
  };

  var ALL = ['g', 'kg', 'ml', 'L', 'piece'];

  function isUnit(u) { return Object.prototype.hasOwnProperty.call(UNITS, u); }
  function familyOf(u) { return isUnit(u) ? UNITS[u].family : null; }
  function baseOf(u) { return isUnit(u) ? UNITS[u].base : null; }
  function label(u) { return isUnit(u) ? UNITS[u].label : String(u || ''); }
  function unitsOfFamily(f) { return FAMILIES[f] ? FAMILIES[f].units.slice() : []; }
  function baseOfFamily(f) { return FAMILIES[f] ? FAMILIES[f].base : null; }

  /** Amount expressed in the family's base unit. Returns null if the unit is unknown. */
  function toBase(amount, unit) {
    if (!isUnit(unit)) return null;
    if (typeof amount !== 'number' || !isFinite(amount)) return null;
    return amount * UNITS[unit].factor;
  }

  /** True when the two units can be converted between. */
  function compatible(a, b) {
    return isUnit(a) && isUnit(b) && UNITS[a].family === UNITS[b].family;
  }

  /**
   * The message shown when a line is blocked. Names the ingredient, says how
   * it was priced, and says exactly what to type instead.
   */
  function mismatchMessage(ingredientName, pricedFamily) {
    var f = FAMILIES[pricedFamily];
    var name = ingredientName || 'This ingredient';
    if (!f) return name + ' has no usable unit. Open it in the pantry and set the package amount.';
    if (pricedFamily === 'count') {
      return name + ' is priced per piece. Enter the amount in pieces.';
    }
    return name + ' is priced by ' + f.word + '. Enter the amount in ' + f.enter + '.';
  }

  /** A sensible unit to offer for an ingredient's family. */
  function defaultUnitFor(family) {
    return baseOfFamily(family) || 'g';
  }

  return {
    UNITS: UNITS, FAMILIES: FAMILIES, ALL: ALL,
    isUnit: isUnit, familyOf: familyOf, baseOf: baseOf, label: label,
    unitsOfFamily: unitsOfFamily, baseOfFamily: baseOfFamily,
    toBase: toBase, compatible: compatible,
    mismatchMessage: mismatchMessage, defaultUnitFor: defaultUnitFor
  };
})();
