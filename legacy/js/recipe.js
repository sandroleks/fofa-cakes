/* Cakes list and transactional cake editor. */
window.Recipes = (function () {
  var el = UI.el;
  var current = null;
  var originalId = null;
  var refs = null;
  var undoToasts = [];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function costOf(recipe) { return C.costRecipe(recipe, S.ingredient, S.settings()); }
  function nonNeg(value, fallback) {
    if (value === null) return fallback;
    return value < 0 ? 0 : value;
  }

  /* Scaling by tin area gives amounts like 896,2963 g. Round to what a kitchen
     scale can show, but never round a real amount down to nothing. */
  function roundAmount(value, unit) {
    var digits = 1;
    if (unit === 'kg' || unit === 'L') digits = 3;
    else if (unit !== 'piece' && value >= 10) digits = 0;
    var factor = Math.pow(10, digits);
    return Math.round(value * factor) / factor || value;
  }

  /* Per gram or per ml, most prices round to 0,00 €, so show them per kg or L. */
  function unitCostText(lineCost) {
    var base = U.baseOf(lineCost.ingredient.unit);
    if (base === 'g') return F.eur(lineCost.perBase * 1000) + '/kg';
    if (base === 'ml') return F.eur(lineCost.perBase * 1000) + '/L';
    return F.eur(lineCost.perBase) + '/pc';
  }

  function dismissUndo() {
    undoToasts.forEach(function (dismiss) { dismiss(); });
    undoToasts = [];
  }

  /* ═══════════════ list ═══════════════ */

  function renderList() {
    var host = UI.$('#cakes-list');
    UI.clear(host);
    var items = S.recipes();

    if (!items.length) {
      host.appendChild(UI.emptyState({
        title: 'No cakes yet',
        body: 'Build a recipe, check the cost, and set the price.',
        action: 'Add a cake',
        onAction: newCake
      }));
      return;
    }

    items.forEach(function (recipe) { host.appendChild(listRow(recipe)); });
  }

  function listRow(recipe) {
    var cost = costOf(recipe);
    var name = recipe.name || 'Untitled cake';
    var specs = [S.recipeTypeLabel(recipe.type)];
    if (recipe.tinCm > 0) specs.push(F.num(recipe.tinCm, 1) + ' cm tin');
    if (recipe.menuVisible) specs.push('on menu');

    var badges = cost.problems.length ? [el('span', {
      class: 'badge badge--warn',
      text: cost.problems.length + (cost.problems.length === 1 ? ' issue' : ' issues')
    })] : [];

    var open = el('button', {
      class: 'cake__open', type: 'button',
      'aria-label': 'Edit ' + name,
      onclick: function () { open_(recipe.id); }
    }, [
      el('div', { class: 'cake__top' }, [
        el('div', { class: 'cake__name', text: name }),
        el('div', { class: 'cake__price', text: F.eur(cost.my ? cost.my.price : cost.price) })
      ]),
      badges.length ? el('div', { class: 'cake__badges' }, badges) : null,
      el('div', { class: 'cake__specs', text: specs.join('  ·  ') }),
      el('div', {
        class: 'cake__money',
        text: F.eur(cost.totalCost) + ' cost  ·  ' + F.pct(cost.my ? cost.my.margin : cost.margin) + ' margin'
      })
    ]);

    return el('div', { class: 'cake' }, [
      open,
      el('div', { class: 'cake__acts' }, [
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { duplicate(recipe.id); } }, [
          UI.icon('duplicate'), 'Duplicate'
        ]),
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openScale(recipe.id); } }, [
          UI.icon('scale'), 'Scale'
        ]),
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openTicket(recipe.id); } }, [
          UI.icon('ticket'), 'Ticket'
        ]),
        el('div', { class: 'cake__actspacer' }),
        el('button', {
          class: 'cake__del', type: 'button', title: 'Delete',
          'aria-label': 'Delete ' + name,
          onclick: function () { removeCake(recipe); }
        }, [UI.icon('trash')])
      ])
    ]);
  }

  function newCake() {
    current = S.recipeDraft();
    originalId = null;
    buildEditor();
    UI.showView('recipe');
    setTimeout(function () {
      var field = UI.$('#ed-name');
      if (field) field.focus();
    }, 60);
  }

  function duplicate(id) {
    var copy = S.duplicateRecipe(id);
    if (!copy) return;
    renderList();
    UI.toast({
      title: 'Duplicated “' + copy.name + '”',
      action: { label: 'Open', run: function () { open_(copy.id); } }
    });
  }

  function removeCake(recipe) {
    var removed = S.removeRecipe(recipe.id);
    if (!removed) return;
    renderList();
    UI.toast({
      title: 'Deleted “' + (recipe.name || 'Untitled cake') + '”',
      ms: 9000,
      action: {
        label: 'Undo',
        run: function () { S.restoreRecipe(removed.item, removed.index); renderList(); }
      }
    });
  }

  /* ═══════════════ editor session ═══════════════ */

  function open_(id) {
    current = S.recipeDraft(id);
    if (!current || !S.recipe(id)) { UI.showView('cakes'); return; }
    originalId = id;
    buildEditor();
    UI.showView('recipe');
  }

  function cancel() {
    dismissUndo();
    current = null;
    originalId = null;
    refs = null;
    renderList();
    UI.showView('cakes');
  }

  function recipeError(cost) {
    if (!current.lines.length) return 'Add at least one ingredient.';
    return cost.problems.length ? 'Fix the ingredient rows before saving.' : '';
  }

  function saveCurrent() {
    if (!current || !refs) return;
    refs.showErrors = true;
    refs.saveError.hidden = true;
    var nameOk = current.name.trim().length > 0;
    var cost = costOf(current);
    var recipeOk = !recipeError(cost);
    var priceOk = refs.priceMode !== 'manual' || current.myPrice > 0;

    refs.nameError.textContent = nameOk ? '' : 'Enter a cake name.';
    renderLines();
    update();

    if (!nameOk || !recipeOk) {
      showPanel('recipe');
      var target = !nameOk ? refs.nameInput : refs.ingredientsTitle;
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!nameOk && refs.nameInput) refs.nameInput.focus();
      return;
    }

    if (!priceOk) {
      showPanel('price');
      refs.priceInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      refs.priceInput.focus({ preventScroll: true });
      return;
    }

    current.name = current.name.trim();
    var stored = S.saveRecipe(current);
    if (!stored) {
      refs.saveError.hidden = false;
      refs.saveError.textContent = 'Could not save this cake. Try again.';
      return;
    }
    cancel();
  }

  function buildEditor() {
    var host = UI.$('#view-recipe');
    dismissUndo();
    UI.clear(host);
    refs = { lines: {}, showErrors: false };

    var cancelBtn = el('button', {
      class: 'btn btn--text ce-head__cancel', type: 'button', text: 'Cancel', onclick: cancel
    });
    var saveBtn = el('button', {
      class: 'btn btn--primary ce-head__save', type: 'button', text: 'Save', onclick: saveCurrent
    });
    var title = el('h1', {
      class: 'ce-head__title', text: originalId ? 'Edit cake' : 'Create cake'
    });

    refs.tabs = UI.segmented({
      class: 'ce-tabs',
      ariaLabel: 'Cake sections',
      value: 'recipe',
      options: [
        { value: 'recipe', label: 'Recipe' },
        { value: 'price', label: 'Price' }
      ],
      onValue: showPanel
    });

    var head = el('div', { class: 'ce-head' }, [
      el('div', { class: 'ce-head__row' }, [cancelBtn, title, saveBtn]),
      el('div', { class: 'ce-tabsrow' }, [refs.tabs]),
      refs.saveError = el('div', { class: 'ce-save-error', hidden: true })
    ]);

    refs.panels = {
      recipe: el('section', { class: 'ce-panel is-on', role: 'tabpanel', 'aria-label': 'Recipe' }),
      price: el('section', { class: 'ce-panel', role: 'tabpanel', 'aria-label': 'Price' })
    };
    buildRecipePanel(refs.panels.recipe);
    buildPricePanel(refs.panels.price);

    var main = el('div', { class: 'ce-main' }, [refs.panels.recipe, refs.panels.price]);
    refs.summary = el('aside', { class: 'ce-summary', 'aria-label': 'Cake summary' });

    host.appendChild(el('div', { class: 'cakeeditor' }, [
      head,
      el('div', { class: 'ce-grid' }, [main, refs.summary])
    ]));

    renderLines();
    renderPricingMethod();
    update();
    UI.watchChrome();
  }

  function showPanel(name) {
    if (!refs || !refs.panels) return;
    Object.keys(refs.panels).forEach(function (key) {
      refs.panels[key].classList.toggle('is-on', key === name);
    });
    if (refs.tabs && refs.tabs.pick) refs.tabs.pick(name);
    window.scrollTo(0, 0);
  }

  /* ═══════════════ recipe panel ═══════════════ */

  function buildRecipePanel(panel) {
    refs.nameInput = el('input', {
      class: 'input input--text', id: 'ed-name', type: 'text',
      value: current.name, placeholder: 'e.g. Lemon cake', autocomplete: 'off',
      'aria-label': 'Cake name'
    });
    refs.nameInput.addEventListener('input', function () {
      current.name = refs.nameInput.value;
      refs.nameError.textContent = '';
    });

    var typeField = UI.select({
      label: 'Type', value: current.type, options: S.RECIPE_TYPES,
      onValue: function (value) { current.type = value; }
    });
    var tinField = UI.numberField({
      label: 'Tin size', value: current.tinCm, unit: 'cm', placeholder: '18',
      onValue: function (value) { current.tinCm = nonNeg(value, 0); update(); }
    });
    var moreBtn = el('button', {
      class: 'btn btn--ghost ce-more', type: 'button', onclick: openActions
    }, [UI.icon('MoreVertical'), 'More']);

    panel.appendChild(el('section', { class: 'ce-section ce-details' }, [
      el('h2', { class: 'ce-section__title', text: 'Cake details' }),
      el('div', { class: 'ce-detailgrid' }, [
        el('label', { class: 'field ce-namefield' }, [
          el('span', { class: 'field__label', text: 'Cake name' }),
          refs.nameInput,
          refs.nameError = el('span', { class: 'ce-field-error' })
        ]),
        typeField,
        tinField,
        el('div', { class: 'ce-morewrap' }, [moreBtn])
      ])
    ]));

    refs.ingredientsTitle = el('h2', { class: 'ce-section__title', text: 'Ingredients' });
    refs.linesHost = el('div', { class: 'ce-lines' });
    refs.ingredientsError = el('div', { class: 'ce-section-error' });

    var addButton = el('button', {
      class: 'btn btn--text ce-addline', type: 'button',
      onclick: function () {
        current.lines.push({ id: S.uid('l'), ingredientId: '', amount: null, unit: 'g' });
        refs.showErrors = false;
        renderLines();
        update();
      }
    }, [UI.icon('plus'), 'Add ingredient']);

    panel.appendChild(el('section', { class: 'ce-section ce-ingredients' }, [
      refs.ingredientsTitle,
      el('div', { class: 'ce-linehead', 'aria-hidden': 'true' }, [
        el('span', { text: 'Ingredient' }),
        el('span', { text: 'Quantity' }),
        el('span', { text: 'Unit cost' }),
        el('span', { text: 'Cost' }),
        el('span', {})
      ]),
      refs.linesHost,
      refs.ingredientsError,
      addButton,
      el('div', { class: 'ce-subtotal' }, [
        el('span', { text: 'Ingredients subtotal' }),
        refs.ingredientSubtotal = el('b', { text: '—' })
      ])
    ]));
  }

  function unitGroupsFor(ingredient) {
    function shortUnit(unit) { return unit === 'piece' ? 'pc' : U.label(unit); }
    if (!ingredient) {
      return [{ options: U.ALL.map(function (unit) { return { value: unit, label: shortUnit(unit) }; }) }];
    }
    var family = U.familyOf(ingredient.unit);
    var compatible = U.unitsOfFamily(family);
    var others = U.ALL.filter(function (unit) { return compatible.indexOf(unit) === -1; });
    return [
      { options: compatible.map(function (unit) { return { value: unit, label: shortUnit(unit) }; }) },
      { label: 'Other units', options: others.map(function (unit) { return { value: unit, label: shortUnit(unit) }; }) }
    ];
  }

  function renderLines() {
    if (!refs || !refs.linesHost) return;
    UI.clear(refs.linesHost);
    refs.lines = {};

    if (!current.lines.length) {
      refs.linesHost.appendChild(el('div', { class: 'ce-lines-empty' }, [
        el('b', { text: 'No ingredients yet' }),
        el('span', { text: 'Add the first ingredient to start the recipe.' })
      ]));
      return;
    }

    current.lines.forEach(function (line) { refs.linesHost.appendChild(lineRow(line)); });
  }

  function lineRow(line) {
    var ingredient = line.ingredientId ? S.ingredient(line.ingredientId) : null;
    var ingredientSelect = UI.select({
      bare: true, ariaLabel: 'Ingredient', value: line.ingredientId,
      groups: [{
        options: [{ value: '', label: 'Choose ingredient' }].concat(
          S.ingredients().map(function (item) { return { value: item.id, label: C.shortName(item.name) }; })
        )
      }],
      onValue: function (value) {
        line.ingredientId = value;
        var selected = value ? S.ingredient(value) : null;
        if (selected && U.isUnit(selected.unit)) line.unit = selected.unit;
        renderLines();
        update();
      }
    });
    ingredientSelect.className += ' ce-line__ingredient';

    var amountInput = UI.numberField({
      bare: true, value: line.amount, placeholder: '—', ariaLabel: 'Quantity',
      onValue: function (value) { line.amount = value; update(); }
    });
    amountInput.className += ' ce-line__amount';

    var unitSelect = UI.select({
      bare: true, ariaLabel: 'Unit', value: line.unit,
      groups: unitGroupsFor(ingredient),
      onValue: function (value) { line.unit = value; update(); }
    });
    unitSelect.className += ' ce-line__unit';

    var per = el('span', { class: 'ce-line__per', text: '—' });
    var cost = el('b', { class: 'ce-line__cost', text: '—' });
    var error = el('div', { class: 'ce-line__error' });
    var remove = el('button', {
      class: 'ce-line__remove', type: 'button',
      'aria-label': 'Remove ' + (ingredient ? C.shortName(ingredient.name) : 'ingredient'),
      onclick: function () { removeLine(line); }
    }, [UI.icon('close')]);

    var node = el('div', { class: 'ce-line' }, [
      el('div', { class: 'ce-line__ingwrap' }, [
        el('span', { class: 'ce-mobile-label', text: 'Ingredient' }),
        ingredientSelect
      ]),
      el('div', { class: 'ce-line__qty' }, [
        el('span', { class: 'ce-mobile-label', text: 'Quantity' }),
        amountInput,
        unitSelect
      ]),
      el('div', { class: 'ce-line__perwrap' }, [
        el('span', { class: 'ce-mobile-label', text: 'Unit cost' }),
        per
      ]),
      el('div', { class: 'ce-line__costwrap' }, [
        el('span', { class: 'ce-mobile-label', text: 'Cost' }),
        cost
      ]),
      remove,
      error
    ]);

    refs.lines[line.id] = { node: node, per: per, cost: cost, error: error };
    return node;
  }

  function removeLine(line) {
    var index = current.lines.indexOf(line);
    if (index < 0) return;
    var ingredient = line.ingredientId ? S.ingredient(line.ingredientId) : null;
    current.lines.splice(index, 1);
    renderLines();
    update();

    /* An untouched row has nothing worth bringing back. */
    if (!ingredient && line.amount === null) return;
    undoToasts.push(UI.toast({
      title: 'Removed ' + (ingredient ? C.shortName(ingredient.name) : 'ingredient'),
      action: {
        label: 'Undo',
        run: function () {
          current.lines.splice(Math.min(index, current.lines.length), 0, line);
          renderLines();
          update();
        }
      }
    }));
  }

  /* ═══════════════ price panel ═══════════════ */

  function buildPricePanel(panel) {
    var assumptions = el('section', { class: 'ce-section' }, [
      el('h2', { class: 'ce-section__title', text: 'Cost assumptions' }),
      el('div', { class: 'ce-costgrid' }, [
        UI.numberField({
          label: 'Box & packaging', value: current.box, unit: '€',
          onValue: function (value) { current.box = nonNeg(value, 0); update(); }
        }),
        UI.numberField({
          label: 'Electricity & gas', value: current.energy, unit: '€',
          onValue: function (value) { current.energy = nonNeg(value, 0); update(); }
        }),
        UI.numberField({
          label: 'Delivery', value: current.delivery, unit: '€',
          onValue: function (value) { current.delivery = nonNeg(value, 0); update(); }
        }),
        UI.numberField({
          label: 'Labour', value: current.labourHours, unit: 'h',
          onValue: function (value) { current.labourHours = nonNeg(value, 0); update(); }
        }),
        el('div', { class: 'field ce-readonly' }, [
          el('span', { class: 'field__label', text: 'Hourly rate' }),
          refs.rate = el('div', { class: 'ce-readonly__value', text: F.eur(S.settings().hourlyRate) })
        ])
      ]),
      el('p', { class: 'ce-settings-note', text: 'Packaging, energy and hourly rate use your Settings defaults. Changes here apply only to this cake.' })
    ]);

    refs.methodHost = el('div', { class: 'ce-method' });
    refs.mobileSummary = el('section', { class: 'ce-mobile-summary', 'aria-label': 'Cake summary' });

    panel.appendChild(assumptions);
    panel.appendChild(el('section', { class: 'ce-section' }, [
      el('h2', { class: 'ce-section__title', text: 'Pricing method' }),
      refs.methodHost
    ]));
    panel.appendChild(refs.mobileSummary);
  }

  function renderPricingMethod() {
    if (!refs || !refs.methodHost) return;
    UI.clear(refs.methodHost);
    /* Kept apart from myPrice, so an emptied price field stays a missing price
       instead of quietly becoming 0 € or switching back to markup. */
    if (!refs.priceMode) {
      refs.priceMode = current.myPrice === null || current.myPrice === undefined ? 'markup' : 'manual';
    }
    var mode = refs.priceMode;
    var buttons = UI.segmented({
      class: 'ce-method__switch', ariaLabel: 'Pricing method', value: mode,
      options: [
        { value: 'markup', label: 'Markup' },
        { value: 'manual', label: 'Set price' }
      ],
      onValue: function (value) {
        refs.priceMode = value;
        current.myPrice = value === 'markup' ? null : Math.round(costOf(current).price * 100) / 100;
        renderPricingMethod();
        update();
      }
    });
    refs.methodHost.appendChild(buttons);

    if (mode === 'markup') {
      refs.methodHost.appendChild(UI.numberField({
        label: 'Markup', value: current.markup, unit: '%',
        onValue: function (value) { current.markup = nonNeg(value, 0); update(); }
      }));
    } else {
      var priceField = UI.numberField({
        label: 'Your price', value: current.myPrice, unit: '€',
        onValue: function (value) { current.myPrice = nonNeg(value, null); update(); }
      });
      refs.priceInput = priceField.input;
      refs.methodHost.appendChild(priceField);
      refs.methodHost.appendChild(refs.priceNote = el('div', { class: 'blockmsg', role: 'status', hidden: true }));
    }
  }

  /* ═══════════════ totals ═══════════════ */

  function update() {
    if (!current || !refs) return;
    var cost = costOf(current);

    cost.lines.forEach(function (lineCost) {
      var ref = refs.lines[lineCost.line.id];
      if (!ref) return;
      var showError = !lineCost.ok && (refs.showErrors || lineCost.line.ingredientId || lineCost.line.amount !== null);
      ref.node.classList.toggle('is-bad', !!showError);
      ref.error.textContent = showError ? lineCost.message : '';
      if (lineCost.ok) {
        ref.per.textContent = unitCostText(lineCost);
        ref.cost.textContent = F.eur(lineCost.cost);
      } else {
        ref.per.textContent = '—';
        ref.cost.textContent = '—';
      }
    });

    refs.ingredientsError.textContent = refs.showErrors ? recipeError(cost) : '';
    renderPriceNote(cost);
    refs.ingredientSubtotal.textContent = F.eur(cost.ingredientCost);
    refs.rate.textContent = F.eur(cost.rate);
    renderSummary(refs.summary, cost, true);
    renderSummary(refs.mobileSummary, cost, false);
  }

  function renderPriceNote(cost) {
    if (refs.priceMode !== 'manual' || !refs.priceNote) return;
    var text = '';
    if (!(current.myPrice > 0)) text = 'Enter a price above 0 €.';
    else if (cost.my.belowCost) {
      text = 'Loss of ' + F.eur(Math.abs(cost.my.profit)) + '. Cost is ' + F.eur(cost.totalCost) + '.';
    }
    refs.priceNote.textContent = text;
    refs.priceNote.hidden = !text;
  }

  function renderSummary(host, cost, detailed) {
    if (!host) return;
    UI.clear(host);
    var result = cost.my || cost;
    var noPrice = refs.priceMode === 'manual' && !(current.myPrice > 0);
    var loss = !noPrice && result.profit < 0;
    host.appendChild(el('h2', { class: 'ce-summary__title', text: 'Summary' }));

    if (detailed) {
      host.appendChild(el('div', { class: 'ce-summary__breakdown' }, [
        summaryLine('Ingredients subtotal', F.eur(cost.ingredientCost)),
        summaryLine('Extra costs', F.eur(cost.extrasCost)),
        summaryLine('Labour', F.eur(cost.labourCost))
      ]));
    }

    host.appendChild(el('div', { class: 'ce-summary__results' }, [
      summaryLine('Total cost', F.eur(cost.totalCost), 'total'),
      summaryLine('Price', noPrice ? '—' : F.eur(result.price), 'price'),
      summaryLine(loss ? 'Loss' : 'Profit', noPrice ? '—' : F.eur(loss ? -result.profit : result.profit), 'profit', loss),
      summaryLine('Margin', noPrice ? '—' : F.pct(result.margin), 'margin', loss)
    ]));
  }

  function summaryLine(label, value, tone, isLoss) {
    return el('div', {
      class: 'ce-summary__line' + (tone ? ' ce-summary__line--' + tone : '') + (isLoss ? ' is-loss' : '')
    }, [
      el('span', { text: label }),
      el('b', { text: value })
    ]);
  }

  /* ═══════════════ secondary actions ═══════════════ */

  function openActions() {
    UI.openSheet('Cake actions', function (body) {
      body.appendChild(el('div', { class: 'stack' }, [
        el('button', {
          class: 'btn btn--ghost btn--wide', type: 'button',
          onclick: function () { UI.closeSheet(); openScaleDraft(); }
        }, [UI.icon('scale'), 'Scale recipe']),
        el('button', {
          class: 'btn btn--ghost btn--wide', type: 'button',
          onclick: function () { UI.closeSheet(); duplicateDraft(); }
        }, [UI.icon('duplicate'), 'Duplicate as new'])
      ]));
    });
  }

  function duplicateDraft() {
    current = clone(current);
    current.id = S.uid('r');
    current.name = (current.name || 'Untitled cake') + ' (copy)';
    current.menuVisible = false;
    current.lines.forEach(function (line) { line.id = S.uid('l'); });
    originalId = null;
    buildEditor();
    UI.showView('recipe');
  }

  function openScaleDraft() {
    var originalTin = current.tinCm;
    var targetTin = originalTin > 0 ? Math.round(originalTin + 4) : 22;
    var factor = 1.5;

    UI.openSheet('Scale recipe', function (body) {
      var fields = originalTin > 0
        ? UI.numberField({ label: 'New tin size', value: targetTin, unit: 'cm', onValue: function (value) { targetTin = value; } })
        : UI.numberField({ label: 'Multiply amounts by', value: factor, onValue: function (value) { factor = value; } });
      body.appendChild(fields);
      body.appendChild(el('p', {
        class: 'hint',
        text: originalTin > 0 ? 'Ingredient amounts scale by the tin area.' : 'Every ingredient amount uses the same factor.'
      }));
      body.appendChild(el('button', {
        class: 'btn btn--primary btn--wide space-top-lg', type: 'button',
        onclick: function () {
          var scale = originalTin > 0 ? C.tinFactor(originalTin, targetTin) : factor;
          if (!(scale > 0)) return;
          current.lines.forEach(function (line) {
            if (typeof line.amount === 'number' && isFinite(line.amount)) {
              line.amount = roundAmount(line.amount * scale, line.unit);
            }
          });
          if (originalTin > 0) current.tinCm = targetTin;
          UI.closeSheet();
          buildEditor();
          UI.showView('recipe');
        }
      }, [UI.icon('scale'), 'Apply scale']));
    });
  }

  /* List Scale now opens a protected edit session, then scales the working copy. */
  function openScale(id) {
    open_(id);
    if (current) openScaleDraft();
  }

  function openTicket(id) {
    var recipe = S.recipe(id);
    if (!recipe) return;
    var cost = costOf(recipe);

    UI.openSheet('Order ticket', function (body) {
      var wrap = el('div', { class: 'ticketwrap' }, [
        el('p', { class: 'ticketwrap__hint', text: 'Drawing the ticket…' })
      ]);
      body.appendChild(wrap);

      Ticket.render(recipe, cost).then(function (result) {
        UI.clear(wrap);
        wrap.appendChild(el('img', {
          src: result.dataURL,
          alt: 'Order ticket for ' + (recipe.name || 'this cake')
        }));
        wrap.appendChild(el('p', {
          class: 'ticketwrap__hint',
          text: 'Press and hold to save, then send to your customer.'
        }));
        wrap.appendChild(el('button', {
          class: 'btn btn--primary btn--wide', type: 'button',
          onclick: function () {
            var link = el('a', { href: result.dataURL, download: Ticket.fileName(recipe) });
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        }, [UI.icon('download'), 'Save image']));
      }).catch(function () {
        UI.clear(wrap);
        wrap.appendChild(el('div', { class: 'blockmsg' }, [
          document.createTextNode('Could not draw the ticket. Close and try again.')
        ]));
      });
    });
  }

  function refreshFromSettings() {
    if (current && refs) update();
  }

  return {
    renderList: renderList,
    open: open_,
    newCake: newCake,
    openScale: openScale,
    openTicket: openTicket,
    refreshFromSettings: refreshFromSettings,
    isEditing: function () { return !!current; },
    leave: cancel
  };
})();
