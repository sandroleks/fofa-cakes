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
        message: 'Pick an ingredient for this line.' };
    }
    if (!ing) {
      return { cost: 0, ok: false, problem: 'gone', name: '',
        message: 'This ingredient is no longer in the pantry. Pick another one, or remove the line.' };
    }
    if (!U.compatible(line.unit, ing.unit)) {
      return { cost: 0, ok: false, problem: 'unit', ingredient: ing, name: ing.name,
        message: U.mismatchMessage(ing.name, U.familyOf(ing.unit)),
        fixUnit: U.defaultUnitFor(U.familyOf(ing.unit)) };
    }
    var per = unitCostOf(ing);
    if (per === null) {
      return { cost: 0, ok: false, problem: 'no-price', ingredient: ing, name: ing.name,
        message: ing.name + ' has no usable package price yet. Open it in the pantry and set the price and package amount.' };
    }
    if (line.amount === null || line.amount === undefined || !isFinite(line.amount)) {
      return { cost: 0, ok: false, problem: 'no-amount', ingredient: ing, name: ing.name,
        message: 'Enter how much ' + ing.name + ' this cake uses.' };
    }
    if (line.amount < 0) {
      return { cost: 0, ok: false, problem: 'negative', ingredient: ing, name: ing.name,
        message: 'Amounts can\'t be negative. Enter a positive amount.' };
    }
    var base = U.toBase(line.amount, line.unit);
    return { cost: per * base, ok: true, problem: null, ingredient: ing, name: ing.name, perBase: per };
  }

  /**
   * Full costing for a recipe.
   * settings supplies hourly rate, floor and rounding step.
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
    var rawPrice = totalCost * (1 + markup / 100);
    var roundedPrice = F.ceilTo(rawPrice, num(settings.roundTo) || 5);

    var floor = num(settings.floor);
    var floorApplied = roundedPrice < floor;
    var price = floorApplied ? floor : roundedPrice;

    var slices = Math.max(1, Math.round(num(recipe.slices) || 1));

    var profit = price - totalCost;
    var margin = price > 0 ? (profit / price) * 100 : 0;

    var out = {
      lines: lines,
      problems: problems,
      ingredientCost: ingredientCost,
      box: box, energy: energy, delivery: delivery, extrasCost: extrasCost,
      hours: hours, rate: rate, labourCost: labourCost,
      totalCost: totalCost,
      markup: markup,
      rawPrice: rawPrice,
      roundedPrice: roundedPrice,
      floor: floor,
      floorApplied: floorApplied,
      price: price,
      slices: slices,
      costPerSlice: totalCost / slices,
      pricePerSlice: price / slices,
      profit: profit,
      margin: margin,
      share: shareOf(lines, ingredientCost)
    };

    // Her own number, checked against reality.
    if (recipe.myPrice !== null && recipe.myPrice !== undefined && isFinite(recipe.myPrice)) {
      var mp = num(recipe.myPrice);
      out.my = {
        price: mp,
        profit: mp - totalCost,
        margin: mp > 0 ? ((mp - totalCost) / mp) * 100 : 0,
        perSlice: mp / slices,
        belowFloor: mp < floor,
        belowCost: mp < totalCost
      };
    }

    return out;
  }

  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  /* Where the money goes. Heaviest first, tail merged so the bar stays readable. */
  var SHARE_COLOURS = ['#F0A6B6', '#8A4B2A', '#29578C', '#4A1F3D', '#D98BA0', '#B97A52', '#6B8CB8'];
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
      segs.push({ name: 'everything else', cost: rest, pct: (rest / total) * 100, colour: TAIL_COLOUR });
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
