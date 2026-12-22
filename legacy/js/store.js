/*
 * State + persistence. One person, one device, localStorage.
 * Recipes reference ingredients by id — never copy prices in.
 */
window.S = (function () {

  var KEY = 'fofa-cost-v1';

  var DEFAULT_SETTINGS = {
    hourlyRate: 12,
    box: 1.50,
    energy: 0.80,
    delivery: 0,
    markup: 60
  };

  /* Settings that aren't numbers, so they skip the numeric clamp. */
  var DEFAULT_TEXT_SETTINGS = {
    menuTitle: 'Menu'
  };

  var RECIPE_TYPES = [
    { value: 'cheesecake', label: 'Cheesecakes' },
    { value: 'cake', label: 'Cakes' },
    { value: 'dessert', label: 'Desserts' }
  ];
  var DEFAULT_RECIPE_TYPE = 'cake';

  function isRecipeType(value) {
    return RECIPE_TYPES.some(function (type) { return type.value === value; });
  }

  function recipeTypeLabel(value) {
    for (var i = 0; i < RECIPE_TYPES.length; i++) {
      if (RECIPE_TYPES[i].value === value) return RECIPE_TYPES[i].label;
    }
    return 'Cakes';
  }

  function seed() {
    return {
      version: 1,
      settings: Object.assign({}, DEFAULT_SETTINGS, DEFAULT_TEXT_SETTINGS),
      ingredients: [
        { id: 'i-flour',    name: 'Flour T55 1 kg',                price: 0.89,  amount: 1,   unit: 'kg',    note: 'Continente',    checked: '2026-07-18' },
        { id: 'i-butter',   name: 'Unsalted butter 250 g',         price: 2.49,  amount: 250, unit: 'g',     note: 'Mimosa',        checked: '2026-07-18' },
        { id: 'i-eggs',     name: 'Eggs M · dozen',                price: 2.39,  amount: 12,  unit: 'piece', note: 'Mercado do Bolhão', checked: '2026-07-22' },
        { id: 'i-masc',     name: 'Mascarpone Galbani 500 g',      price: 4.29,  amount: 500, unit: 'g',     note: 'Continente',    checked: '2026-07-22' },
        { id: 'i-cheese',   name: 'Cream cheese Philadelphia 300 g', price: 3.19, amount: 300, unit: 'g',    note: 'Pingo Doce',    checked: '2026-07-25' },
        { id: 'i-sugar',    name: 'White sugar 1 kg',              price: 1.09,  amount: 1,   unit: 'kg',    note: 'Sidul',         checked: '2026-07-18' },
        { id: 'i-pistachio',name: 'Pistachio paste 200 g',         price: 12.90, amount: 200, unit: 'g',     note: 'Casa Oriental', checked: '2026-07-11' },
        { id: 'i-cream',    name: 'Whipping cream 33% 500 ml',     price: 2.19,  amount: 500, unit: 'ml',    note: 'Parmalat',      checked: '2026-07-25' }
      ],
      recipes: [
        {
          id: 'r-basque',
          name: 'Basque cheesecake',
          type: 'cheesecake',
          tinCm: 18,
          description: 'Burnt top, creamy centre, barely set.',
          weightLabel: '1,2 kg',
          menuVisible: true,
          lines: [
            { id: 'l1', ingredientId: 'i-cheese', amount: 600, unit: 'g'  },
            { id: 'l2', ingredientId: 'i-sugar',  amount: 150, unit: 'g'  },
            { id: 'l3', ingredientId: 'i-eggs',   amount: 3,   unit: 'piece' },
            { id: 'l4', ingredientId: 'i-cream',  amount: 250, unit: 'ml' },
            { id: 'l5', ingredientId: 'i-flour',  amount: 20,  unit: 'g'  }
          ],
          box: 1.50,
          energy: 0.80,
          delivery: 0,
          labourHours: 2.5,
          markup: 60,
          myPrice: null
        }
      ]
    };
  }

  var state = null;
  var listeners = [];
  var saveErrorListeners = [];

  /* ── ids ─────────────────────────────────────────────── */
  var seq = 0;
  function uid(prefix) {
    seq += 1;
    return prefix + '-' + Date.now().toString(36) + '-' + seq.toString(36);
  }

  /* ── load / save ─────────────────────────────────────── */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (!raw) { state = seed(); save(); return state; }
    try {
      var parsed = JSON.parse(raw);
      state = normalise(parsed);
    } catch (e) {
      state = seed();
    }
    return state;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function emit() { listeners.forEach(function (fn) { fn(); }); }
  function onChange(fn) { listeners.push(fn); }
  function onSaveError(fn) { saveErrorListeners.push(fn); }

  /* The change stays usable for this session either way, so the screen always
     refreshes. A failed write is reported instead of passing for a saved one. */
  function commit() {
    var ok = save();
    emit();
    if (!ok) saveErrorListeners.forEach(function (fn) { fn(); });
    return ok;
  }

  /* ── validation of anything coming from outside ───────── */
  function n(v, fallback) {
    var x = typeof v === 'number' ? v : F.parseNum(v);
    return (x === null || !isFinite(x)) ? fallback : x;
  }

  function normalise(raw) {
    var s = seed();
    if (!raw || typeof raw !== 'object') return s;

    var out = { version: 1, settings: {}, ingredients: [], recipes: [] };

    var rs = raw.settings || {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      out.settings[k] = n(rs[k], DEFAULT_SETTINGS[k]);
    });
    Object.keys(DEFAULT_TEXT_SETTINGS).forEach(function (k) {
      var v = typeof rs[k] === 'string' ? rs[k].trim().slice(0, 40) : '';
      out.settings[k] = v || DEFAULT_TEXT_SETTINGS[k];
    });

    (Array.isArray(raw.ingredients) ? raw.ingredients : []).forEach(function (i) {
      if (!i || typeof i !== 'object') return;
      var unit = U.isUnit(i.unit) ? i.unit : 'g';
      out.ingredients.push({
        id: String(i.id || uid('i')),
        name: String(i.name || 'Unnamed ingredient'),
        price: Math.max(0, n(i.price, 0)),
        amount: Math.max(0, n(i.amount, 0)),
        unit: unit,
        note: i.note ? String(i.note) : '',
        checked: typeof i.checked === 'string' ? i.checked.slice(0, 10) : ''
      });
    });

    var pantryUnits = {};
    out.ingredients.forEach(function (i) { pantryUnits[i.id] = i.unit; });

    (Array.isArray(raw.recipes) ? raw.recipes : []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var lines = (Array.isArray(r.lines) ? r.lines : []).map(function (l) {
        if (!l || typeof l !== 'object') return null;
        var ingredientId = l.ingredientId ? String(l.ingredientId) : '';
        var pantryUnit = pantryUnits[ingredientId];
        var lineHasUnit = U.isUnit(l.unit);
        var lineUnit = lineHasUnit ? l.unit : 'g';

        /* Repair old recipe lines that were created with the default `g`.
           Compatible choices such as g/kg and ml/L remain untouched because
           they may be intentional recipe measurements. */
        if (pantryUnit && (!lineHasUnit || !U.compatible(lineUnit, pantryUnit))) {
          lineUnit = pantryUnit;
        }
        return {
          id: String(l.id || uid('l')),
          ingredientId: ingredientId,
          amount: n(l.amount, null),
          unit: lineUnit
        };
      }).filter(Boolean);

      out.recipes.push({
        id: String(r.id || uid('r')),
        name: String(r.name || 'Untitled cake'),
        type: isRecipeType(r.type) ? r.type : DEFAULT_RECIPE_TYPE,
        tinCm: Math.max(0, n(r.tinCm, 18)),
        description: String(r.description || '').slice(0, 160),
        weightLabel: String(r.weightLabel || '').slice(0, 40),
        menuVisible: r.menuVisible === false ? false : true,
        lines: lines,
        box: Math.max(0, n(r.box, out.settings.box)),
        energy: Math.max(0, n(r.energy, out.settings.energy)),
        delivery: Math.max(0, n(r.delivery, out.settings.delivery)),
        labourHours: Math.max(0, n(r.labourHours, 0)),
        markup: Math.max(0, n(r.markup, out.settings.markup)),
        myPrice: r.myPrice === null || r.myPrice === undefined || r.myPrice === '' ? null : Math.max(0, n(r.myPrice, 0))
      });
    });

    return out;
  }

  /* ── reads ───────────────────────────────────────────── */
  function get() { return state; }
  function settings() { return state.settings; }
  function ingredients() { return state.ingredients; }
  function recipes() { return state.recipes; }
  function ingredient(id) {
    for (var i = 0; i < state.ingredients.length; i++) {
      if (state.ingredients[i].id === id) return state.ingredients[i];
    }
    return null;
  }
  function recipe(id) {
    for (var i = 0; i < state.recipes.length; i++) {
      if (state.recipes[i].id === id) return state.recipes[i];
    }
    return null;
  }
  function recipesUsing(ingredientId) {
    return state.recipes.filter(function (r) {
      return r.lines.some(function (l) { return l.ingredientId === ingredientId; });
    });
  }

  /* ── settings ────────────────────────────────────────── */
  function setSetting(key, value) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_TEXT_SETTINGS, key)) {
      var text = String(value === null || value === undefined ? '' : value).trim().slice(0, 40);
      state.settings[key] = text || DEFAULT_TEXT_SETTINGS[key];
      commit();
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) return;
    state.settings[key] = Math.max(0, n(value, DEFAULT_SETTINGS[key]));
    commit();
  }

  /* ── ingredients ─────────────────────────────────────── */
  function addIngredient(data) {
    var ing = {
      id: uid('i'),
      name: data.name,
      price: data.price,
      amount: data.amount,
      unit: data.unit,
      note: data.note || '',
      checked: data.checked || F.todayISO()
    };
    state.ingredients.push(ing);
    commit();
    return ing;
  }

  function updateIngredient(id, data) {
    var ing = ingredient(id);
    if (!ing) return null;
    var oldUnit = ing.unit;
    ['name', 'price', 'amount', 'unit', 'note', 'checked'].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(data, k)) ing[k] = data[k];
    });

    /* When a pantry item changes measurement family, keep every cake that
       uses it valid immediately. Preserve compatible recipe units. */
    if (U.isUnit(ing.unit) && ing.unit !== oldUnit) {
      state.recipes.forEach(function (r) {
        r.lines.forEach(function (line) {
          if (line.ingredientId !== id) return;
          if (!U.isUnit(line.unit) || !U.compatible(line.unit, ing.unit)) {
            line.unit = ing.unit;
          }
        });
      });
    }
    commit();
    return ing;
  }

  function removeIngredient(id) {
    var idx = -1;
    for (var i = 0; i < state.ingredients.length; i++) {
      if (state.ingredients[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return null;
    var removed = state.ingredients.splice(idx, 1)[0];
    commit();
    return { item: removed, index: idx };
  }

  function restoreIngredient(item, index) {
    state.ingredients.splice(Math.min(index, state.ingredients.length), 0, item);
    commit();
  }

  /* ── recipes ─────────────────────────────────────────── */
  function recipeTemplate() {
    var st = state.settings;
    return {
      id: uid('r'),
      name: '',
      type: DEFAULT_RECIPE_TYPE,
      tinCm: 18,
      description: '',
      weightLabel: '',
      menuVisible: false,
      lines: [],
      box: st.box,
      energy: st.energy,
      delivery: st.delivery,
      labourHours: 2,
      markup: st.markup,
      myPrice: null
    };
  }

  function addRecipe() {
    var r = recipeTemplate();
    state.recipes.push(r);
    commit();
    return r;
  }

  /* The editor works on detached copies. Nothing reaches durable state until
     saveRecipe succeeds, so Cancel can be a true discard action. */
  function recipeDraft(id) {
    var source = id ? recipe(id) : null;
    return JSON.parse(JSON.stringify(source || recipeTemplate()));
  }

  function saveRecipe(candidate) {
    if (!candidate || typeof candidate !== 'object') return null;

    var cleaned = normalise({
      settings: state.settings,
      ingredients: state.ingredients,
      recipes: [candidate]
    }).recipes[0];
    if (!cleaned) return null;

    var previous = state.recipes;
    var next = previous.slice();
    var idx = -1;
    for (var i = 0; i < next.length; i++) {
      if (next[i].id === cleaned.id) { idx = i; break; }
    }
    if (idx < 0) next.push(cleaned); else next[idx] = cleaned;

    state.recipes = next;
    if (!save()) {
      state.recipes = previous;
      return null;
    }
    emit();
    return cleaned;
  }

  var NON_NEGATIVE_RECIPE_FIELDS = ['tinCm', 'box', 'energy', 'delivery', 'labourHours', 'markup', 'myPrice'];

  function updateRecipe(id, data) {
    var r = recipe(id);
    if (!r) return null;
    Object.keys(data).forEach(function (k) {
      var v = data[k];
      if (k === 'type') v = isRecipeType(v) ? v : DEFAULT_RECIPE_TYPE;
      if (NON_NEGATIVE_RECIPE_FIELDS.indexOf(k) !== -1 && typeof v === 'number' && isFinite(v) && v < 0) {
        v = 0;
      }
      r[k] = v;
    });
    commit();
    return r;
  }

  function duplicateRecipe(id) {
    var r = recipe(id);
    if (!r) return null;
    var copy = JSON.parse(JSON.stringify(r));
    copy.id = uid('r');
    copy.name = nextCopyName(r.name);
    copy.lines = copy.lines.map(function (l) { l.id = uid('l'); return l; });
    var idx = state.recipes.indexOf(r);
    state.recipes.splice(idx + 1, 0, copy);
    commit();
    return copy;
  }

  function nextCopyName(name) {
    var base = (name || 'Untitled cake').replace(/\s+\(copy(?:\s+\d+)?\)$/i, '');
    var taken = state.recipes.map(function (r) { return r.name; });
    var candidate = base + ' (copy)';
    var k = 2;
    while (taken.indexOf(candidate) !== -1) { candidate = base + ' (copy ' + k + ')'; k += 1; }
    return candidate;
  }

  function removeRecipe(id) {
    var idx = -1;
    for (var i = 0; i < state.recipes.length; i++) {
      if (state.recipes[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return null;
    var removed = state.recipes.splice(idx, 1)[0];
    commit();
    return { item: removed, index: idx };
  }

  function restoreRecipe(item, index) {
    state.recipes.splice(Math.min(index, state.recipes.length), 0, item);
    commit();
  }

  function addLine(recipeId, ingredientId) {
    var r = recipe(recipeId);
    if (!r) return null;
    var ing = ingredient(ingredientId);
    var unit = ing && U.isUnit(ing.unit) ? ing.unit : 'g';
    var line = { id: uid('l'), ingredientId: ingredientId || '', amount: null, unit: unit };
    r.lines.push(line);
    commit();
    return line;
  }

  /* Selecting a pantry ingredient also selects the exact unit used to price
     it there. Keep the two values together so a new recipe line never starts
     with a stale or merely compatible unit. */
  function setLineIngredient(recipeId, lineId, ingredientId) {
    var ing = ingredient(ingredientId);
    var patch = { ingredientId: ingredientId || '' };
    if (ing && U.isUnit(ing.unit)) patch.unit = ing.unit;
    return updateLine(recipeId, lineId, patch);
  }

  function updateLine(recipeId, lineId, data) {
    var r = recipe(recipeId);
    if (!r) return null;
    for (var i = 0; i < r.lines.length; i++) {
      if (r.lines[i].id === lineId) {
        Object.keys(data).forEach(function (k) { r.lines[i][k] = data[k]; });
        commit();
        return r.lines[i];
      }
    }
    return null;
  }

  function removeLine(recipeId, lineId) {
    var r = recipe(recipeId);
    if (!r) return null;
    var idx = -1;
    for (var i = 0; i < r.lines.length; i++) {
      if (r.lines[i].id === lineId) { idx = i; break; }
    }
    if (idx < 0) return null;
    var removed = r.lines.splice(idx, 1)[0];
    commit();
    return { item: removed, index: idx };
  }

  function restoreLine(recipeId, item, index) {
    var r = recipe(recipeId);
    if (!r) return;
    r.lines.splice(Math.min(index, r.lines.length), 0, item);
    commit();
  }

  /**
   * Scale ingredient amounts. `patch` may also carry tinCm / name.
   * Every amount is simply multiplied — no rounding, so the cost after
   * scaling is the cost before scaling times the factor, exactly.
   */
  function scaleRecipe(id, factor, patch, asNew) {
    var r = recipe(id);
    if (!r) return null;
    var target = r;
    if (asNew) {
      target = duplicateRecipe(id);
      target.name = (patch && patch.name) || r.name;
    }
    target.lines.forEach(function (l) {
      if (typeof l.amount !== 'number' || !isFinite(l.amount)) return;
      l.amount = l.amount * factor;
    });
    if (patch) {
      if (patch.tinCm !== undefined) target.tinCm = patch.tinCm;
      if (patch.name !== undefined) target.name = patch.name;
    }
    commit();
    return target;
  }

  /* ── export / import ─────────────────────────────────── */
  function exportPayload() {
    return {
      app: 'Fofa Cost',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      ingredients: state.ingredients,
      recipes: state.recipes
    };
  }

  function replaceAll(raw) {
    state = normalise(raw);
    commit();
  }

  function resetToSeed() {
    state = seed();
    commit();
  }

  return {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    RECIPE_TYPES: RECIPE_TYPES,
    load: load, onChange: onChange, onSaveError: onSaveError, get: get,
    settings: settings, ingredients: ingredients, recipes: recipes,
    ingredient: ingredient, recipe: recipe, recipesUsing: recipesUsing,
    setSetting: setSetting,
    addIngredient: addIngredient, updateIngredient: updateIngredient,
    removeIngredient: removeIngredient, restoreIngredient: restoreIngredient,
    addRecipe: addRecipe, recipeDraft: recipeDraft, saveRecipe: saveRecipe,
    updateRecipe: updateRecipe, duplicateRecipe: duplicateRecipe,
    removeRecipe: removeRecipe, restoreRecipe: restoreRecipe,
    addLine: addLine, setLineIngredient: setLineIngredient,
    updateLine: updateLine, removeLine: removeLine, restoreLine: restoreLine,
    scaleRecipe: scaleRecipe,
    exportPayload: exportPayload, replaceAll: replaceAll, resetToSeed: resetToSeed,
    normalise: normalise, uid: uid, recipeTypeLabel: recipeTypeLabel
  };
})();
