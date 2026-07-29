/*
 * Pantry. She types what she paid for a package; the app does the division.
 * Editing a price ripples into every cake, and says so.
 */
window.Pantry = (function () {

  var el = UI.el;

  /* ── price ripple ─────────────────────────────────────── */

  function snapshot() {
    var map = {};
    S.recipes().forEach(function (r) {
      map[r.id] = C.costRecipe(r, S.ingredient, S.settings()).price;
    });
    return map;
  }

  function reportRipple(before, ingredientName) {
    var changed = [];
    S.recipes().forEach(function (r) {
      var now = C.costRecipe(r, S.ingredient, S.settings()).price;
      var was = before[r.id];
      if (was === undefined) return;
      if (Math.abs(now - was) < 0.005) return;
      changed.push({
        text: (r.name || 'Untitled cake') + '  ' + F.eur(was) + ' → ' + F.eur(now),
        delta: F.eurDelta(now - was),
        dir: now > was ? 'up' : 'down'
      });
    });

    if (!changed.length) {
      UI.toast({
        title: 'Saved ' + ingredientName,
        body: 'No cake prices moved — the change was too small to cross a 5 € step.'
      });
      return;
    }

    UI.toast({
      tone: 'pink',
      title: changed.length === 1 ? '1 cake repriced' : changed.length + ' cakes repriced',
      body: 'Because ' + ingredientName + ' changed.',
      lines: changed,
      ms: 9000
    });
  }

  /* ── list ─────────────────────────────────────────────── */

  function render() {
    var host = UI.$('#pantry-list');
    UI.clear(host);

    var items = S.ingredients();
    if (!items.length) {
      host.appendChild(UI.emptyState({
        title: 'Fill the pantry first',
        body: 'Add the things you buy — flour, butter, that expensive pistachio paste. Prices from the package, not per gram.',
        action: 'Add your first ingredient',
        onAction: function () { openForm(null); }
      }));
      return;
    }

    items.forEach(function (ing) {
      host.appendChild(row(ing));
    });
  }

  function row(ing) {
    var derived = C.unitCostLabel(ing);
    var used = S.recipesUsing(ing.id).length;

    var meta = [];
    if (ing.note) meta.push(ing.note);
    if (ing.checked) meta.push('checked ' + F.shortDate(ing.checked));
    if (used) meta.push('in ' + used + (used === 1 ? ' cake' : ' cakes'));

    return el('div', { class: 'ing' }, [
      el('div', { class: 'ing__main' }, [
        el('div', { class: 'ing__name', text: ing.name }),
        el('div', {
          class: 'ing__derived',
          text: derived || 'No unit cost yet — add the package amount'
        }),
        meta.length ? el('div', { class: 'ing__note', text: meta.join(' · ') }) : null
      ]),
      el('div', { class: 'ing__pkg' }, [
        el('b', { text: F.eur(ing.price) }),
        el('span', { text: F.num(ing.amount, 2) + ' ' + U.label(ing.unit) })
      ]),
      el('button', {
        class: 'btn btn--sm btn--ghost ing__edit', type: 'button',
        'aria-label': 'Edit ' + ing.name,
        onclick: function () { openForm(ing); }
      }, [UI.icon('edit'), 'Edit'])
    ]);
  }

  /* ── add / edit form ──────────────────────────────────── */

  function openForm(existing) {
    var isNew = !existing;
    var draft = existing
      ? { name: existing.name, price: existing.price, amount: existing.amount, unit: existing.unit, note: existing.note, checked: existing.checked }
      : { name: '', price: null, amount: null, unit: 'g', note: '', checked: F.todayISO() };

    UI.openSheet(isNew ? 'Add ingredient' : 'Edit ingredient', function (body) {
      var derivedNote = el('p', { class: 'hint', text: '' });
      var errBox = el('div', {});

      function refreshDerived() {
        var fake = { price: draft.price, amount: draft.amount, unit: draft.unit };
        var lbl = C.unitCostLabel(fake);
        derivedNote.textContent = lbl
          ? 'That works out at ' + lbl + '. Fofa uses this everywhere — you never divide.'
          : 'Enter the package price and amount, and the cost per ' + (U.baseOf(draft.unit) || 'unit') + ' appears here.';
      }

      var nameF = UI.textField({
        label: 'Name',
        value: draft.name,
        placeholder: 'Mascarpone Galbani 500 g',
        hint: 'Put the package size in the name if it helps you recognise it in the shop.',
        onValue: function (v) { draft.name = v; }
      });

      var priceF = UI.numberField({
        label: 'Package price',
        value: draft.price,
        unit: '€',
        placeholder: '4,29',
        onValue: function (v) { draft.price = v; refreshDerived(); }
      });

      var amountF = UI.numberField({
        label: 'Package amount',
        value: draft.amount,
        placeholder: '500',
        onValue: function (v) { draft.amount = v; refreshDerived(); }
      });

      var unitF = UI.select({
        label: 'Unit',
        value: draft.unit,
        options: [
          { value: 'g', label: 'g — grams' },
          { value: 'kg', label: 'kg — kilograms' },
          { value: 'ml', label: 'ml — millilitres' },
          { value: 'L', label: 'L — litres' },
          { value: 'piece', label: 'piece — eggs, bases, boxes' }
        ],
        onValue: function (v) { draft.unit = v; refreshDerived(); }
      });

      var noteF = UI.textField({
        label: 'Shop or brand',
        value: draft.note,
        placeholder: 'Continente · Mercado do Bolhão',
        hint: 'Optional.',
        onValue: function (v) { draft.note = v; }
      });

      var dateF = UI.dateField({
        label: 'Price last checked',
        value: draft.checked,
        onValue: function (v) { draft.checked = v; }
      });

      body.appendChild(el('div', { class: 'fieldgrid' }, [
        nameF,
        el('div', { class: 'fieldgrid fieldgrid--2' }, [priceF, el('div', { class: 'fieldgrid fieldgrid--2' }, [amountF, unitF])]),
        derivedNote,
        noteF,
        dateF,
        errBox
      ]));

      refreshDerived();

      var saveBtn = el('button', {
        class: 'btn btn--primary btn--wide', type: 'button',
        text: isNew ? 'Save ingredient' : 'Save changes',
        onclick: function () { submit(); }
      });

      body.appendChild(el('div', { class: 'row', style: 'margin-top:20px' }, [saveBtn]));

      if (!isNew) {
        body.appendChild(el('div', { class: 'row row--end', style: 'margin-top:6px' }, [
          el('button', {
            class: 'linkbtn linkbtn--danger', type: 'button',
            text: 'Remove from pantry',
            onclick: function () { remove(existing); }
          })
        ]));
      }

      function submit() {
        UI.clear(errBox);
        var problems = [];
        if (!draft.name.trim()) problems.push('Give the ingredient a name so you can find it in a recipe.');
        if (draft.price === null || draft.price < 0) problems.push('Enter what you paid for the package, in euros.');
        if (draft.amount === null || !(draft.amount > 0)) problems.push('Enter how much is in the package — more than zero.');
        if (problems.length) {
          errBox.appendChild(el('div', { class: 'blockmsg' }, [
            el('b', { text: problems.length === 1 ? 'One thing missing' : 'A few things missing' }),
            el('div', { text: ' ' + problems.join(' ') })
          ]));
          return;
        }

        draft.name = draft.name.trim();

        if (isNew) {
          S.addIngredient(draft);
          UI.closeSheet();
          UI.toast({ title: 'Saved ' + draft.name, body: 'It\'s in the pantry, ready to use in a cake.' });
          return;
        }

        var priceMoved = existing.price !== draft.price || existing.amount !== draft.amount || existing.unit !== draft.unit;
        var before = priceMoved ? snapshot() : null;
        S.updateIngredient(existing.id, draft);
        UI.closeSheet();
        if (priceMoved) reportRipple(before, draft.name);
        else UI.toast({ title: 'Saved ' + draft.name });
      }
    });
  }

  /* ── remove, with undo instead of a confirmation ───────── */

  function remove(ing) {
    var using = S.recipesUsing(ing.id);
    var removed = S.removeIngredient(ing.id);
    if (!removed) return;
    UI.closeSheet();

    var body = using.length
      ? 'Its lines in ' + using.map(function (r) { return r.name || 'Untitled cake'; }).join(', ') +
        ' are now blocked until you pick another ingredient.'
      : null;

    UI.toast({
      title: 'Removed ' + ing.name,
      body: body,
      ms: 9000,
      action: {
        label: 'Put it back',
        run: function () {
          S.restoreIngredient(removed.item, removed.index);
          UI.toast({ title: ing.name + ' is back in the pantry.' });
        }
      }
    });
  }

  /* Options for a recipe line's ingredient picker. */
  function pickerGroups() {
    return [{
      options: S.ingredients().map(function (i) {
        return { value: i.id, label: i.name };
      })
    }];
  }

  return { render: render, openForm: openForm, snapshot: snapshot, reportRipple: reportRipple, pickerGroups: pickerGroups };
})();
