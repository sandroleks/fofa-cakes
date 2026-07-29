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
      UI.toast({ title: 'Saved ' + ingredientName });
      return;
    }

    UI.toast({
      tone: 'pink',
      title: changed.length === 1 ? '1 cake updated' : changed.length + ' cakes updated',
      body: ingredientName + ' changed.',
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
        title: 'No ingredients yet',
        body: 'Add what you buy: flour, butter, cream. Use the package price and size.',
        action: 'Add ingredient',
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
    var hasCost = !!derived;

    var open = el('button', {
      class: 'ing__open', type: 'button',
      'aria-label': 'Edit ' + ing.name,
      onclick: function () { openForm(ing); }
    }, [
      el('div', { class: 'ing__top' }, [
        el('div', { class: 'ing__name', text: ing.name }),
        el('div', {
          class: 'ing__cost' + (hasCost ? '' : ' ing__cost--missing'),
          text: derived || 'No unit cost'
        })
      ]),
      el('div', {
        class: 'ing__pkg',
        text: F.eur(ing.price) + ' · ' + F.num(ing.amount, 2) + ' ' + U.label(ing.unit)
      }),
      ing.note ? el('div', { class: 'ing__note', text: ing.note }) : null
    ]);

    return el('div', { class: 'ing' }, [open]);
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
          ? 'Unit cost: ' + lbl
          : 'Enter price and amount to see the unit cost.';
      }

      var nameF = UI.textField({
        label: 'Name',
        value: draft.name,
        placeholder: 'Mascarpone Galbani 500 g',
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
          { value: 'g', label: 'g' },
          { value: 'kg', label: 'kg' },
          { value: 'ml', label: 'ml' },
          { value: 'L', label: 'L' },
          { value: 'piece', label: 'piece' }
        ],
        onValue: function (v) { draft.unit = v; refreshDerived(); }
      });

      var noteF = UI.textField({
        label: 'Shop or brand',
        value: draft.note,
        placeholder: 'Continente',
        hint: 'Optional.',
        onValue: function (v) { draft.note = v; }
      });

      var dateF = UI.dateField({
        label: 'Last checked',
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
            text: 'Remove',
            onclick: function () { remove(existing); }
          })
        ]));
      }

      function submit() {
        UI.clear(errBox);
        var problems = [];
        if (!draft.name.trim()) problems.push('Name is required.');
        if (draft.price === null || draft.price < 0) problems.push('Enter the package price.');
        if (draft.amount === null || !(draft.amount > 0)) problems.push('Enter the package amount.');
        if (problems.length) {
          errBox.appendChild(el('div', { class: 'blockmsg' }, [
            document.createTextNode(problems.join(' '))
          ]));
          return;
        }

        draft.name = draft.name.trim();

        if (isNew) {
          S.addIngredient(draft);
          UI.closeSheet();
          UI.toast({ title: 'Saved ' + draft.name });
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
      ? 'Used in ' + using.map(function (r) { return r.name || 'Untitled cake'; }).join(', ') +
        '. Those lines need a new ingredient.'
      : null;

    UI.toast({
      title: 'Removed ' + ing.name,
      body: body,
      ms: 9000,
      action: {
        label: 'Undo',
        run: function () {
          S.restoreIngredient(removed.item, removed.index);
          UI.toast({ title: 'Restored ' + ing.name });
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
