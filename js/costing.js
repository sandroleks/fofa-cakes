/*
 * The money. Pure functions — no DOM, no state writes.
 * Anything uncertain becomes an explicit problem, never a silent zero.
 */
window.C = (function () {

  /** Cost of one base unit of an ingredient. Null when it can't be derived. */
  function unitCostOf(ing) {
    if (!ing) return null;
    var base = U.toBase(ing.amount, ing.unit);
    if (base === null || base <= 0) return null;
    if (typeof ing.price !== 'number' || !isFinite(ing.price) || ing.price < 0) return null;
    return ing.price / base;
  }

  /** "0,0148 €/g" or null. */
  function unitCostLabel(ing) {
    var c = unitCostOf(ing);
    if (c === null) return null;
    return F.unitCost(c, U.baseOf(ing.unit));
  }

  /**
   * One recipe line.
   * -> { cost, ok, problem, message, ingredient, name }
   *    ok:false means the cost is not counted and the line is shown blocked.
   */
  function lineCost(line, lookup) {
    var ing = line.ingredientId ? lookup(line.ingredientId) : null;

    if (!line.ingredientId) {
      return { cost: 0, ok: false, problem: 'no-ingredient', name: '',
        message: 'Choose an ingredient.' };
    }
    if (!ing) {
      return { cost: 0, ok: false, problem: 'gone', name: '',
        message: 'This ingredient was removed from the pantry.' };
    }
    if (!U.compatible(line.unit, ing.unit)) {
      return { cost: 0, ok: false, problem: 'unit', ingredient: ing, name: ing.name,
        message: U.mismatchMessage(ing.name, U.familyOf(ing.unit)),
        fixUnit: U.defaultUnitFor(U.familyOf(ing.unit)) };
    }
    var per = unitCostOf(ing);
    if (per === null) {
      return { cost: 0, ok: false, problem: 'no-price', ingredient: ing, name: ing.name,
        message: 'Set the package price and amount for ' + ing.name + ' in the pantry.' };
    }
    if (line.amount === null || line.amount === undefined || !isFinite(line.amount)) {
      return { cost: 0, ok: false, problem: 'no-amount', ingredient: ing, name: ing.name,
        message: 'Enter an amount.' };
    }
    if (line.amount < 0) {
      return { cost: 0, ok: false, problem: 'negative', ingredient: ing, name: ing.name,
        message: 'Amount cannot be negative.' };
    }
    if (line.amount === 0) {
      return { cost: 0, ok: false, problem: 'no-amount', ingredient: ing, name: ing.name,
        message: 'Enter an amount above 0.' };
    }
    var base = U.toBase(line.amount, line.unit);
    return { cost: per * base, ok: true, problem: null, ingredient: ing, name: ing.name, perBase: per };
  }

  /**
   * Full costing for a recipe. settings supplies the hourly rate.
   * Nothing is rounded, floored or capped — the price is the total cost
   * plus the markup, to the cent.
   */
  function costRecipe(recipe, lookup, settings) {
    var lines = recipe.lines.map(function (l) {
      var r = lineCost(l, lookup);
      r.line = l;
      return r;
    });

    var problems = lines.filter(function (l) { return !l.ok; });
    var ingredientCost = lines.reduce(function (sum, l) { return sum + (l.ok ? l.cost : 0); }, 0);

    var box = num(recipe.box);
    var energy = num(recipe.energy);
    var delivery = num(recipe.delivery);
    var extrasCost = box + energy + delivery;

    var hours = num(recipe.labourHours);
    var rate = num(settings.hourlyRate);
    var labourCost = hours * rate;

    var totalCost = ingredientCost + extrasCost + labourCost;

    var markup = num(recipe.markup);
    var price = totalCost * (1 + markup / 100);

    var profit = price - totalCost;

    var out = {
      lines: lines,
      problems: problems,
      ingredientCost: ingredientCost,
      box: box, energy: energy, delivery: delivery, extrasCost: extrasCost,
      hours: hours, rate: rate, labourCost: labourCost,
      totalCost: totalCost,
      markup: markup,
      price: price,
      profit: profit,
      margin: marginOf(profit, price),
      share: shareOf(lines, ingredientCost)
    };

    // Her own number, checked against reality.
    if (recipe.myPrice !== null && recipe.myPrice !== undefined && isFinite(recipe.myPrice)) {
      var mp = num(recipe.myPrice);
      out.my = {
        price: mp,
        profit: mp - totalCost,
        margin: marginOf(mp - totalCost, mp),
        belowCost: mp < totalCost
      };
    }

    return out;
  }

  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  /* Share of the price she keeps. Undefined at a price of nothing. */
  function marginOf(profit, price) {
    return price === 0 ? 0 : (profit / price) * 100;
  }

  /* Where the money goes. Heaviest first, tail merged so the bar stays readable. */
  /* Every entry has to be tellable from every other at 8px — the fifth used
     to be another pink and read as the first. */
  var SHARE_COLOURS = ['#F0A6B6', '#8A4B2A', '#29578C', '#4A1F3D', '#7FA98C', '#D9A05B', '#A67BA0'];
  var TAIL_COLOUR = 'rgba(42,33,30,.22)';
  var MAX_SEGMENTS = 6;

  function shareOf(lines, total) {
    if (!(total > 0)) return [];

    var byIngredient = {};
    lines.forEach(function (l) {
      if (!l.ok || !(l.cost > 0)) return;
      var key = l.ingredient.id;
      if (!byIngredient[key]) byIngredient[key] = { name: shortName(l.ingredient.name), cost: 0 };
      byIngredient[key].cost += l.cost;
    });

    var items = Object.keys(byIngredient).map(function (k) { return byIngredient[k]; });
    items.sort(function (a, b) { return b.cost - a.cost; });

    var head = items.slice(0, MAX_SEGMENTS);
    var tail = items.slice(MAX_SEGMENTS);

    var segs = head.map(function (it, i) {
      return { name: it.name, cost: it.cost, pct: (it.cost / total) * 100, colour: SHARE_COLOURS[i % SHARE_COLOURS.length] };
    });

    if (tail.length) {
      var rest = tail.reduce(function (s, it) { return s + it.cost; }, 0);
      segs.push({ name: 'Other', cost: rest, pct: (rest / total) * 100, colour: TAIL_COLOUR });
    }
    return segs;
  }

  /* "Cream cheese Philadelphia 300 g" -> "Cream cheese" — the bar has no room for packaging. */
  function shortName(name) {
    var s = String(name || '')
      .replace(/\s*[·|,-]\s*(dozen|dúzia|d[uú]zia).*$/i, '')
      .replace(/\s+\d+[.,]?\d*\s*(g|kg|ml|l)\b.*$/i, '')
      .replace(/\s*\d+\s*%.*$/, '')
      .trim();
    var words = s.split(/\s+/);
    if (words.length > 2) s = words.slice(0, 2).join(' ');
    return s || String(name || '').slice(0, 14);
  }

  /** Area factor between two round tins. 18 -> 22 gives 1.494. */
  function tinFactor(fromCm, toCm) {
    if (!(fromCm > 0) || !(toCm > 0)) return null;
    return (toCm * toCm) / (fromCm * fromCm);
  }

  return {
    unitCostOf: unitCostOf, unitCostLabel: unitCostLabel,
    lineCost: lineCost, costRecipe: costRecipe,
    tinFactor: tinFactor, shortName: shortName,
    SHARE_COLOURS: SHARE_COLOURS
  };
})();
