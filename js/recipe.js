/*
 * Cakes: the list, and the costing editor.
 * Outputs recompute on every keystroke without rebuilding the fields she's typing in.
 */
window.Recipes = (function () {

  var el = UI.el;
  var current = null;      // recipe being edited
  var refs = null;         // live DOM handles for cheap updates

  function costOf(r) { return C.costRecipe(r, S.ingredient, S.settings()); }

  /* Money and hours can't go negative — clamp live input the same way store.normalise() clamps saved data. */
  function nonNeg(v, fallback) {
    if (v === null) return fallback;
    return v < 0 ? 0 : v;
  }

  /* ═══════════════ list ═══════════════ */

  function renderList() {
    var host = UI.$('#cakes-list');
    UI.clear(host);

    var items = S.recipes();
    if (!items.length) {
      host.appendChild(UI.emptyState({
        title: 'Price your first cake',
        body: 'Pick ingredients from the pantry, add your hours, and Fofa tells you what to charge.',
        action: 'Add a cake',
        onAction: newCake
      }));
      return;
    }

    items.forEach(function (r) { host.appendChild(listRow(r)); });
  }

  function listRow(r) {
    var c = costOf(r);
    var name = r.name || 'Untitled cake';

    var badges = [];
    if (c.floorApplied && !c.my) badges.push(el('span', { class: 'badge badge--floor', text: 'Your minimum' }));
    if (c.problems.length) {
      badges.push(el('span', {
        class: 'badge badge--warn',
        text: c.problems.length + (c.problems.length === 1 ? ' line needs a look' : ' lines need a look')
      }));
    }

    var open = el('button', {
      class: 'cake__open', type: 'button',
      'aria-label': 'Open ' + name,
      onclick: function () { open_(r.id); }
    }, [
      el('div', { class: 'cake__top' }, [
        el('div', { class: 'cake__name', text: name }),
        el('div', { class: 'cake__price', text: F.eur(c.my ? c.my.price : c.price) })
      ]),
      badges.length ? el('div', { class: 'cake__badges' }, badges) : null,
      el('div', { class: 'cake__specs', text: F.num(r.tinCm, 1) + ' cm  ·  ' + c.slices + ' slices' }),
      el('div', { class: 'cake__money', text: F.eur(c.pricePerSlice) + '/slice  ·  ' + F.pct(c.margin) + ' margin' })
    ]);

    return el('div', { class: 'cake' }, [
      open,
      el('div', { class: 'cake__acts' }, [
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { duplicate(r.id); } }, [
          UI.icon('duplicate'), 'Duplicate'
        ]),
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openScale(r.id); } }, [
          UI.icon('scale'), 'Scale'
        ]),
        el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openTicket(r.id); } }, [
          UI.icon('ticket'), 'Ticket'
        ]),
        el('div', { class: 'cake__actspacer' }),
        el('button', {
          class: 'cake__del', type: 'button', title: 'Delete this cake',
          'aria-label': 'Delete ' + name,
          onclick: function () { removeCake(r); }
        }, [UI.icon('trash')])
      ])
    ]);
  }

  function newCake() {
    var r = S.addRecipe();
    open_(r.id);
    setTimeout(function () {
      var f = UI.$('#ed-name');
      if (f) f.focus();
    }, 60);
  }

  function duplicate(id) {
    var copy = S.duplicateRecipe(id);
    if (!copy) return;
    renderList();
    UI.toast({
      title: 'Duplicated as “' + copy.name + '”',
      action: {
        label: 'Open it',
        run: function () { open_(copy.id); }
      }
    });
  }

  /* ═══════════════ editor ═══════════════ */

  function open_(id) {
    current = S.recipe(id);
    if (!current) { UI.showView('cakes'); return; }
    buildEditor();
    UI.showView('recipe');
  }

  function leave() {
    current = null;
    refs = null;
    renderList();
    UI.showView('cakes');
  }

  function buildEditor() {
    var host = UI.$('#view-recipe');
    UI.clear(host);
    refs = { lines: {} };

    var r = current;

    /* ── back bar ── */
    var backbar = el('div', { class: 'backbar' }, [
      el('button', { class: 'backbar__btn', type: 'button', onclick: leave }, [
        UI.icon('arrowLeft', { size: 16 }), 'Cakes'
      ])
    ]);

    /* ── main column ── */
    var main = el('div', { class: 'ed__main ed__pad' });

    var nameInput = el('input', {
      class: 'ed__titlefield', id: 'ed-name', type: 'text',
      value: r.name, placeholder: 'Name this cake',
      'aria-label': 'Cake name', autocomplete: 'off'
    });
    nameInput.addEventListener('input', function () {
      S.updateRecipe(r.id, { name: nameInput.value });
    });
    main.appendChild(nameInput);

    main.appendChild(el('div', { class: 'fieldgrid fieldgrid--pair', style: 'margin-top:14px' }, [
      UI.numberField({
        label: 'Tin size', value: r.tinCm, unit: 'cm', placeholder: '18',
        onValue: function (v) { S.updateRecipe(r.id, { tinCm: nonNeg(v, 0) }); update(); }
      }),
      UI.numberField({
        label: 'Slices', value: r.slices, integer: true, placeholder: '8',
        onValue: function (v) { S.updateRecipe(r.id, { slices: v === null ? 1 : Math.max(1, Math.round(v)) }); update(); }
      })
    ]));

    main.appendChild(el('div', { class: 'ed__actions' }, [
      el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openScale(r.id); } }, [
        UI.icon('scale'), 'Scale'
      ]),
      el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { duplicate(r.id); } }, [
        UI.icon('duplicate'), 'Duplicate'
      ]),
      el('button', { class: 'btn btn--sm btn--ghost', type: 'button', onclick: function () { openTicket(r.id); } }, [
        UI.icon('ticket'), 'Ticket'
      ])
    ]));

    /* ── ingredient lines ── */
    main.appendChild(el('div', { class: 'sectitle' }, [
      el('h2', { text: 'Ingredients' }),
      refs.ingTotal = el('div', { class: 'sectitle__note', text: '' })
    ]));

    refs.linesHost = el('div', {});
    main.appendChild(refs.linesHost);

    var pantryEmpty = S.ingredients().length === 0;
    main.appendChild(el('div', { style: 'margin-top:12px' }, [
      pantryEmpty
        ? el('div', { class: 'blockmsg' }, [
            el('b', { text: 'The pantry is empty. ' }),
            document.createTextNode('Add an ingredient there first, then it shows up here.')
          ])
        : el('button', {
            class: 'btn btn--ghost btn--wide', type: 'button',
            onclick: function () {
              var first = S.ingredients()[0];
              S.addLine(r.id, first ? first.id : '');
              renderLines();
              update();
            }
          }, [UI.icon('plus'), 'Add ingredient line'])
    ]));

    /* ── share bar ── */
    refs.share = el('div', { class: 'share' });
    main.appendChild(refs.share);

    /* ── extras ── */
    main.appendChild(el('div', { class: 'sectitle' }, [el('h2', { text: 'Extra costs' })]));
    main.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'fieldgrid fieldgrid--2' }, [
        UI.numberField({
          label: 'Box & packaging', value: r.box, unit: '€',
          onValue: function (v) { S.updateRecipe(r.id, { box: nonNeg(v, 0) }); update(); }
        }),
        UI.numberField({
          label: 'Electricity & gas', value: r.energy, unit: '€',
          onValue: function (v) { S.updateRecipe(r.id, { energy: nonNeg(v, 0) }); update(); }
        }),
        UI.numberField({
          label: 'Delivery', value: r.delivery, unit: '€',
          onValue: function (v) { S.updateRecipe(r.id, { delivery: nonNeg(v, 0) }); update(); }
        })
      ]),
      el('p', { class: 'hint', text: 'These start from your settings. Change them here for this cake only.' })
    ]));

    /* ── labour ── */
    main.appendChild(el('div', { class: 'sectitle' }, [el('h2', { text: 'Your time' })]));
    main.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'fieldgrid fieldgrid--2' }, [
        UI.numberField({
          label: 'Hours on this cake', value: r.labourHours, unit: 'h',
          onValue: function (v) { S.updateRecipe(r.id, { labourHours: nonNeg(v, 0) }); update(); }
        }),
        el('div', { class: 'field' }, [
          el('span', { class: 'field__label', text: 'Your hourly rate' }),
          el('div', { class: 'pair' }, [
            refs.rate = el('div', { class: 'pair__v', text: F.eur(S.settings().hourlyRate) }),
            el('div', { class: 'pair__k', text: 'per hour' })
          ]),
          el('button', {
            class: 'linkbtn', type: 'button', text: 'Change my rate',
            onclick: function () { Settings.open(); }
          })
        ])
      ])
    ]));

    /* ── markup ── */
    main.appendChild(el('div', { class: 'sectitle' }, [el('h2', { text: 'Markup' })]));
    var slider = el('input', {
      class: 'slider', type: 'range', min: '0', max: '200', step: '5',
      value: String(r.markup), 'aria-label': 'Markup percent'
    });
    refs.markupVal = el('div', { class: 'markupval', text: F.pct(r.markup, 0) });
    slider.addEventListener('input', function () {
      var v = parseFloat(slider.value);
      refs.markupVal.textContent = F.pct(v, 0);
      S.updateRecipe(r.id, { markup: v });
      update();
    });
    main.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'markuprow' }, [
        el('span', { class: 'field__label', style: 'margin:0', text: 'On top of total cost' }),
        refs.markupVal
      ]),
      slider,
      el('p', { class: 'hint', text: 'Fofa multiplies your total cost by this, then rounds up to the nearest 5 €.' })
    ]));

    /* ── her own price ── */
    main.appendChild(el('div', { class: 'sectitle' }, [el('h2', { text: 'A price you have in mind' })]));
    refs.myResult = el('div', {});
    var myInput = UI.numberField({
      label: 'What you were thinking of charging', value: r.myPrice, unit: '€',
      placeholder: 'e.g. 55',
      hint: 'Leave this empty to use the suggested price. When it\'s filled in, the order ticket shows this price.'
    });
    myInput.input.addEventListener('input', function () {
      var raw = myInput.input.value.trim();
      var v = F.parseNum(raw);
      S.updateRecipe(r.id, { myPrice: raw === '' || v === null ? null : Math.max(0, v) });
      update();
    });
    main.appendChild(el('div', { class: 'card' }, [myInput, refs.myResult]));

    /* ── delete ── */
    main.appendChild(el('div', { class: 'row row--end', style: 'margin-top:26px' }, [
      el('button', {
        class: 'linkbtn linkbtn--danger', type: 'button', text: 'Delete this cake',
        onclick: function () { removeCake(r); }
      })
    ]));

    /* ── outputs ── */
    var out = buildOut();

    host.appendChild(el('div', { class: 'ed' }, [backbar, main, out]));

    renderLines();
    update();
    setOutOpen(window.matchMedia('(min-width:900px)').matches);
  }

  function removeCake(r) {
    var removed = S.removeRecipe(r.id);
    if (!removed) return;
    leave();
    UI.toast({
      title: 'Deleted “' + (r.name || 'Untitled cake') + '”',
      ms: 9000,
      action: {
        label: 'Undo',
        run: function () { S.restoreRecipe(removed.item, removed.index); renderList(); }
      }
    });
  }

  /* ── lines ─────────────────────────────────────────────── */

  function renderLines() {
    UI.clear(refs.linesHost);
    refs.lines = {};
    var r = current;

    if (!r.lines.length) {
      refs.linesHost.appendChild(el('div', { class: 'card card--flat' }, [
        el('p', { class: 'hint hint--lead', style: 'margin:0', text: 'No ingredients yet. Add the first line and the cost appears as you type.' })
      ]));
      return;
    }

    r.lines.forEach(function (line) {
      var node = lineRow(line);
      refs.linesHost.appendChild(node);
    });
  }

  function unitGroupsFor(ing, value) {
    if (!ing) {
      return [{ options: U.ALL.map(function (u) { return { value: u, label: U.label(u) }; }) }];
    }
    var fam = U.familyOf(ing.unit);
    var mine = U.unitsOfFamily(fam);
    var others = U.ALL.filter(function (u) { return mine.indexOf(u) === -1; });
    return [
      { options: mine.map(function (u) { return { value: u, label: U.label(u) }; }) },
      { label: 'Other units', options: others.map(function (u) { return { value: u, label: U.label(u) }; }) }
    ];
  }

  function lineRow(line) {
    var r = current;
    var ing = line.ingredientId ? S.ingredient(line.ingredientId) : null;

    var ingSel = UI.select({
      bare: true, ariaLabel: 'Ingredient',
      value: line.ingredientId,
      groups: [{
        options: [{ value: '', label: 'Pick an ingredient…' }].concat(
          S.ingredients().map(function (i) { return { value: i.id, label: i.name }; })
        )
      }],
      onValue: function (v) {
        S.updateLine(r.id, line.id, { ingredientId: v });
        replaceRow(line);
        update();
      }
    });

    var amountInput = UI.numberField({
      bare: true, value: line.amount, placeholder: '0', ariaLabel: 'Amount',
      onValue: function (v) {
        S.updateLine(r.id, line.id, { amount: v });
        update();
      }
    });

    var unitSel = UI.select({
      bare: true, ariaLabel: 'Unit',
      value: line.unit,
      groups: unitGroupsFor(ing, line.unit),
      onValue: function (v) {
        S.updateLine(r.id, line.id, { unit: v });
        update();
      }
    });

    ingSel.className += ' ln-ing';
    amountInput.className += ' ln-amt';
    unitSel.className += ' ln-unit';

    var del = el('button', {
      class: 'line__del ln-del', type: 'button',
      title: 'Remove this line',
      'aria-label': 'Remove ' + (ing ? ing.name : 'this line'),
      onclick: function () {
        var removed = S.removeLine(r.id, line.id);
        renderLines();
        update();
        if (removed) {
          UI.toast({
            title: 'Line removed',
            action: {
              label: 'Undo',
              run: function () { S.restoreLine(r.id, removed.item, removed.index); renderLines(); update(); }
            }
          });
        }
      }
    }, [UI.icon('close', { size: 16 })]);

    var perEl = el('span', { text: '' });
    var costEl = el('b', { text: '' });
    var msgHost = el('div', {});

    var node = el('div', { class: 'line' }, [
      el('div', { class: 'line__grid' }, [ingSel, amountInput, unitSel, del]),
      el('div', { class: 'line__cost' }, [perEl, costEl]),
      msgHost
    ]);

    refs.lines[line.id] = { node: node, perEl: perEl, costEl: costEl, msgHost: msgHost, unitSel: unitSel };
    return node;
  }

  function replaceRow(line) {
    var old = refs.lines[line.id];
    if (!old) { renderLines(); return; }
    var fresh = lineRow(line);
    old.node.parentNode.replaceChild(fresh, old.node);
  }

  /* ── outputs panel ─────────────────────────────────────── */

  function buildOut() {
    var out = el('div', { class: 'out', id: 'out' });
    refs.out = out;

    refs.peekLabel = el('span', { class: 'out__label', text: 'Cake costing' });
    refs.peekCost = el('span', { class: 'out__v', text: '' });
    refs.peekPrice = el('span', { class: 'out__price', text: '' });
    refs.chevText = el('span', { class: 'out__chevtext', text: 'Details' });
    refs.chevIcon = el('span', { class: 'out__chevicon' }, [UI.icon('chevronUp', { size: 18 })]);
    refs.chev = el('span', { class: 'out__chev' }, [refs.chevText, refs.chevIcon]);

    var peek = el('button', {
      class: 'out__peek', type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'out-full',
      onclick: function () { setOutOpen(!out.classList.contains('is-open')); }
    }, [
      refs.peekLabel,
      el('span', { class: 'out__peeksum' }, [
        el('span', { class: 'out__peekcell' }, [
          el('span', { class: 'out__k', text: 'Total cost' }),
          refs.peekCost
        ]),
        el('span', { class: 'out__peekcell out__peekcell--charge' }, [
          el('span', { class: 'out__k', text: 'Charge' }),
          refs.peekPrice
        ])
      ]),
      refs.chev
    ]);
    refs.peek = peek;

    refs.outFull = el('div', { class: 'out__full', id: 'out-full' });
    refs.outFullClip = el('div', { class: 'out__fullclip' });
    refs.outFull.appendChild(refs.outFullClip);

    var grab = el('div', {
      class: 'out__grab',
      'aria-hidden': 'true',
      onclick: function (e) {
        e.stopPropagation();
        setOutOpen(!out.classList.contains('is-open'));
      }
    });

    out.appendChild(grab);
    out.appendChild(el('div', { class: 'out__inner' }, [peek, refs.outFull]));
    bindOutGestures(out);
    return out;
  }

  function setOutOpen(open) {
    if (!refs.out) return;
    /* On wide screens the panel is always expanded — don't fight the layout. */
    if (window.matchMedia('(min-width:900px)').matches) open = true;
    refs.out.classList.toggle('is-open', open);
    if (refs.peek) {
      refs.peek.setAttribute('aria-expanded', open ? 'true' : 'false');
      var cost = refs.peekCost ? refs.peekCost.textContent : '';
      var price = refs.peekPrice ? refs.peekPrice.textContent : '';
      if (cost && price) {
        refs.peek.setAttribute(
          'aria-label',
          'Cake costing. Total cost ' + cost + ', charge ' + price +
            '. ' + (open ? 'Hide details' : 'Show details')
        );
      }
    }
    if (refs.chevText) refs.chevText.textContent = open ? 'Hide' : 'Details';
    if (refs.chevIcon) {
      UI.clear(refs.chevIcon);
      refs.chevIcon.appendChild(UI.icon(open ? 'chevronDown' : 'chevronUp', { size: 18 }));
    }
  }

  function bindOutGestures(out) {
    var startY = null;
    var dragging = false;

    out.addEventListener('touchstart', function (e) {
      if (window.matchMedia('(min-width:900px)').matches) return;
      if (!e.touches || !e.touches.length) return;
      /* A swipe that starts on the scrollable breakdown belongs to the scroll,
         unless it is already at the top and being pulled down to close. */
      var clip = refs.outFullClip;
      if (clip && e.target.closest && e.target.closest('.out__fullclip') && clip.scrollTop > 0) return;
      startY = e.touches[0].clientY;
      dragging = true;
    }, { passive: true });

    out.addEventListener('touchmove', function (e) {
      if (!dragging || startY === null) return;
      var dy = e.touches[0].clientY - startY;
      /* Pull up to open, pull down to close — require a deliberate swipe. */
      if (dy < -48) {
        setOutOpen(true);
        dragging = false;
      } else if (dy > 48) {
        setOutOpen(false);
        dragging = false;
      }
    }, { passive: true });

    out.addEventListener('touchend', function () {
      dragging = false;
      startY = null;
    });
  }

  function update() {
    var r = current;
    if (!r || !refs) return;
    var c = costOf(r);

    /* line costs */
    c.lines.forEach(function (lc) {
      var ref = refs.lines[lc.line.id];
      if (!ref) return;
      UI.clear(ref.msgHost);
      ref.node.classList.toggle('is-bad', !lc.ok);

      if (lc.ok) {
        ref.perEl.textContent = F.unitCost(lc.perBase, U.baseOf(lc.ingredient.unit))
          + '  ×  ' + F.num(lc.line.amount, 2) + ' ' + U.label(lc.line.unit);
        ref.costEl.textContent = F.eur(lc.cost);
      } else {
        ref.perEl.textContent = 'not counted';
        ref.costEl.textContent = '—';
        var msg = el('div', { class: 'blockmsg' }, [document.createTextNode(lc.message)]);
        if (lc.problem === 'unit' && lc.fixUnit) {
          msg.appendChild(el('div', { style: 'margin-top:8px' }, [
            el('button', {
              class: 'btn btn--sm btn--danger', type: 'button',
              text: 'Change this line to ' + U.label(lc.fixUnit),
              onclick: function () {
                S.updateLine(r.id, lc.line.id, { unit: lc.fixUnit });
                replaceRow(lc.line);
                update();
              }
            })
          ]));
        }
        if (lc.problem === 'no-price' || lc.problem === 'gone') {
          msg.appendChild(el('div', { style: 'margin-top:8px' }, [
            el('button', {
              class: 'btn btn--sm btn--danger', type: 'button', text: 'Open the pantry',
              onclick: function () { leave(); UI.showView('pantry'); }
            })
          ]));
        }
        ref.msgHost.appendChild(msg);
      }
    });

    refs.ingTotal.textContent = F.eur(c.ingredientCost)
      + (c.problems.length ? '  ·  ' + c.problems.length + ' not counted' : '');
    refs.rate.textContent = F.eur(c.rate);

    renderShare(c);
    renderMyResult(c);
    renderOutFull(c);

    refs.peekCost.textContent = F.eur(c.totalCost);
    refs.peekPrice.textContent = F.eur(c.my ? c.my.price : c.price);
    if (refs.peek) {
      refs.peek.setAttribute(
        'aria-label',
        'Cake costing. Total cost ' + F.eur(c.totalCost) +
          ', charge ' + F.eur(c.my ? c.my.price : c.price) +
          '. ' + (refs.out.classList.contains('is-open') ? 'Hide details' : 'Show details')
      );
    }
  }

  function renderShare(c) {
    UI.clear(refs.share);
    if (!c.share.length) return;

    var bar = el('div', {
      class: 'share__bar', role: 'img',
      'aria-label': 'Ingredient cost share: ' + c.share.map(function (s) {
        return s.name + ' ' + Math.round(s.pct) + ' percent';
      }).join(', ')
    }, c.share.map(function (s) {
      return el('div', {
        class: 'share__seg',
        style: 'width:' + s.pct.toFixed(2) + '%;background:' + s.colour
      });
    }));

    var keys = el('div', { class: 'share__keys' }, c.share.map(function (s) {
      return el('span', {}, [
        el('i', { style: 'background:' + s.colour, 'aria-hidden': 'true' }),
        document.createTextNode(s.name + ' ' + Math.round(s.pct) + '%')
      ]);
    }));

    refs.share.appendChild(bar);
    refs.share.appendChild(keys);
  }

  function renderMyResult(c) {
    UI.clear(refs.myResult);
    if (!c.my) {
      refs.myResult.appendChild(el('p', {
        class: 'hint',
        text: 'Suggested right now: ' + F.eur(c.price) + '.'
      }));
      return;
    }
    var m = c.my;
    var tone = m.belowCost ? 'blockmsg' : 'floornote';
    var text;
    if (m.belowCost) {
      text = 'At ' + F.eur(m.price) + ' you lose ' + F.eur(Math.abs(m.profit)) +
        ' on this cake. It costs you ' + F.eur(c.totalCost) + ' to make.';
    } else if (m.belowFloor) {
      text = 'At ' + F.eur(m.price) + ' you keep ' + F.eur(m.profit) + ' — a ' + F.pct(m.margin) +
        ' margin. It\'s under your ' + F.eur(c.floor) + ' minimum, though.';
    } else {
      text = 'At ' + F.eur(m.price) + ' you keep ' + F.eur(m.profit) + ' — a ' + F.pct(m.margin) +
        ' margin, ' + F.eur(m.perSlice) + ' a slice.';
    }
    refs.myResult.appendChild(el('div', { class: tone, style: 'margin-top:12px' }, [
      document.createTextNode(text)
    ]));
  }

  function renderOutFull(c) {
    var host = refs.outFullClip;
    UI.clear(host);

    if (c.problems.length) {
      host.appendChild(el('div', { class: 'blockmsg', style: 'margin:4px 0 12px' }, [
        el('b', { text: c.problems.length === 1 ? '1 line isn\'t counted. ' : c.problems.length + ' lines aren\'t counted. ' }),
        document.createTextNode('The totals below are lower than the real cost until you fix them.')
      ]));
    }

    var rows = [
      row('Ingredients', F.eur(c.ingredientCost)),
      row('Box & packaging', F.eur(c.box)),
      row('Electricity & gas', F.eur(c.energy))
    ];
    if (c.delivery > 0) rows.push(row('Delivery', F.eur(c.delivery)));
    rows.push(row('Labour', F.eur(c.labourCost), { sub: F.num(c.hours, 2) + ' h × ' + F.eur(c.rate) }));
    rows.push(row('Total cost', F.eur(c.totalCost), { sum: true }));
    rows.push(row('Suggested price', F.eur(c.price), {
      good: true,
      sub: c.floorApplied
        ? 'Your minimum price — see below'
        : F.pct(c.markup, 0) + ' markup, rounded up to 5 €'
    }));

    host.appendChild(el('div', { class: 'tot' }, rows));

    if (c.floorApplied) {
      host.appendChild(el('div', { class: 'floornote' }, [
        el('b', { text: 'That\'s your 40 € minimum, not the maths. ' }),
        document.createTextNode('The markup worked out at ' + F.eur(c.roundedPrice) +
          '. You charge ' + F.eur(c.floor) + ' because it isn\'t worth your morning for less.')
      ]));
    }

    host.appendChild(el('div', { class: 'pairgrid' }, [
      pair('Cost per slice', F.eur(c.costPerSlice)),
      pair('Price per slice', F.eur(c.my ? c.my.perSlice : c.pricePerSlice)),
      pair('Profit', F.eur(c.my ? c.my.profit : c.profit), (c.my ? c.my.profit : c.profit) < 0),
      pair('Real margin', F.pct(c.my ? c.my.margin : c.margin), (c.my ? c.my.margin : c.margin) < 0)
    ]));

    if (c.my) {
      host.appendChild(el('div', { class: 'tot', style: 'margin-top:12px' }, [
        row('Your price', F.eur(c.my.price), {
          good: !c.my.belowCost, bad: c.my.belowCost,
          sub: 'Instead of the suggested ' + F.eur(c.price)
        })
      ]));
    }

    host.appendChild(el('button', {
      class: 'btn btn--blue btn--wide', style: 'margin-top:14px', type: 'button',
      onclick: function () { openTicket(current.id); }
    }, [UI.icon('ticket'), 'Open order ticket']));
  }

  function row(label, value, opts) {
    opts = opts || {};
    return el('div', {
      class: 'tot__row' + (opts.sum ? ' tot__row--sum' : '') +
        (opts.good ? ' tot__row--good' : '') + (opts.bad ? ' tot__row--bad' : '')
    }, [
      el('span', {}, [
        document.createTextNode(label),
        opts.sub ? el('span', { class: 'tot__sub', text: opts.sub }) : null
      ]),
      el('b', { text: value })
    ]);
  }

  function pair(k, v, bad) {
    return el('div', { class: 'pair' }, [
      el('div', { class: 'pair__k', text: k }),
      el('div', { class: 'pair__v', text: v, style: bad ? 'color:#4A1F3D' : '' })
    ]);
  }

  /* ═══════════════ scale ═══════════════ */

  function openScale(id) {
    var r = S.recipe(id);
    if (!r) return;

    var mode = r.tinCm > 0 ? 'tin' : 'factor';
    var factorValue = 1.5;
    var targetCm = r.tinCm > 0 ? Math.round(r.tinCm + 4) : 22;

    UI.openSheet('Scale ' + (r.name || 'this cake'), function (body) {
      var fieldHost = el('div', { style: 'margin-top:14px' });
      var preview = el('div', {});

      var seg = el('div', { class: 'segbtns', role: 'group', 'aria-label': 'How to scale' }, [
        segBtn('By tin size', 'tin'),
        segBtn('By factor', 'factor')
      ]);

      function segBtn(label, value) {
        return el('button', {
          class: 'segbtn' + (mode === value ? ' is-on' : ''), type: 'button', text: label,
          'aria-pressed': mode === value ? 'true' : 'false',
          onclick: function () {
            mode = value;
            UI.$$('.segbtn', seg).forEach(function (b) {
              var on = b.textContent === label;
              b.classList.toggle('is-on', on);
              b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            renderFields();
          }
        });
      }

      function currentFactor() {
        if (mode === 'factor') return factorValue;
        var f = C.tinFactor(r.tinCm, targetCm);
        return f === null ? null : f;
      }

      function renderFields() {
        UI.clear(fieldHost);
        if (mode === 'tin') {
          if (!(r.tinCm > 0)) {
            fieldHost.appendChild(el('div', { class: 'blockmsg' }, [
              document.createTextNode('This cake has no tin size yet. Set the tin size on the cake, or scale by factor instead.')
            ]));
          } else {
            fieldHost.appendChild(el('div', { class: 'fieldgrid fieldgrid--2' }, [
              el('div', { class: 'field' }, [
                el('span', { class: 'field__label', text: 'From' }),
                el('div', { class: 'pair' }, [
                  el('div', { class: 'pair__v', text: F.num(r.tinCm, 1) + ' cm' }),
                  el('div', { class: 'pair__k', text: 'the tin now' })
                ])
              ]),
              UI.numberField({
                label: 'To', value: targetCm, unit: 'cm',
                onValue: function (v) { targetCm = v; renderPreview(); }
              })
            ]));
            fieldHost.appendChild(el('p', {
              class: 'hint',
              text: 'Round tins scale by area, so a 22 cm cake needs more than a 22/18 increase.'
            }));
          }
        } else {
          fieldHost.appendChild(UI.numberField({
            label: 'Multiply every amount by', value: factorValue,
            onValue: function (v) { factorValue = v; renderPreview(); }
          }));
        }
        renderPreview();
      }

      var applyBtn, newBtn;

      function renderPreview() {
        UI.clear(preview);
        var f = currentFactor();
        if (f === null || !(f > 0)) {
          preview.appendChild(el('div', { class: 'blockmsg' }, [
            document.createTextNode('Enter a size bigger than zero and the new amounts appear here.')
          ]));
          if (applyBtn) { applyBtn.disabled = true; newBtn.disabled = true; }
          return;
        }
        if (applyBtn) { applyBtn.disabled = false; newBtn.disabled = false; }

        preview.appendChild(el('div', { class: 'scalepv__factor', text: F.factor(f) }));

        var newSlices = Math.max(1, Math.round(r.slices * f));
        var pv = el('div', { class: 'scalepv' });

        r.lines.forEach(function (l) {
          var ing = S.ingredient(l.ingredientId);
          if (typeof l.amount !== 'number' || !isFinite(l.amount)) return;
          var to = l.unit === 'piece' ? Math.max(1, Math.round(l.amount * f)) : Math.round(l.amount * f * 10) / 10;
          pv.appendChild(el('div', { class: 'scalepv__row' }, [
            el('span', { text: ing ? C.shortName(ing.name) : 'line' }),
            el('span', {}, [
              document.createTextNode(F.num(l.amount, 2) + ' '),
              el('span', { class: 'scalepv__arrow', text: '→ ' }),
              document.createTextNode(F.num(to, 2) + ' ' + U.label(l.unit))
            ])
          ]));
        });

        pv.appendChild(el('div', { class: 'scalepv__row', style: 'border-top:1px dashed rgba(42,33,30,.16);margin-top:6px;padding-top:8px' }, [
          el('span', { text: 'slices' }),
          el('span', {}, [
            document.createTextNode(r.slices + ' '),
            el('span', { class: 'scalepv__arrow', text: '→ ' }),
            document.createTextNode(String(newSlices))
          ])
        ]));

        /* what it will cost afterwards */
        var probe = JSON.parse(JSON.stringify(r));
        probe.lines.forEach(function (l) {
          if (typeof l.amount !== 'number' || !isFinite(l.amount)) return;
          l.amount = l.unit === 'piece' ? Math.max(1, Math.round(l.amount * f)) : Math.round(l.amount * f * 10) / 10;
        });
        probe.slices = newSlices;
        var after = costOf(probe);
        var before = costOf(r);

        pv.appendChild(el('div', { class: 'scalepv__row', style: 'border-top:1.5px solid rgba(42,33,30,.5);margin-top:8px;padding-top:8px;font-weight:600' }, [
          el('span', { text: 'suggested price' }),
          el('span', {}, [
            document.createTextNode(F.eur(before.price) + ' '),
            el('span', { class: 'scalepv__arrow', text: '→ ' }),
            document.createTextNode(F.eur(after.price))
          ])
        ]));

        preview.appendChild(pv);
        preview.appendChild(el('p', {
          class: 'hint',
          text: 'Your hours, extras and markup stay as they are — check the hours if the bigger cake takes longer.'
        }));
      }

      body.appendChild(seg);
      body.appendChild(fieldHost);
      body.appendChild(preview);

      applyBtn = el('button', {
        class: 'btn btn--primary btn--wide', type: 'button',
        onclick: function () { apply(false); }
      }, [UI.icon('scale'), 'Scale this cake']);
      newBtn = el('button', {
        class: 'btn btn--ghost btn--wide', type: 'button',
        onclick: function () { apply(true); }
      }, [UI.icon('duplicate'), 'Save as a new cake']);

      body.appendChild(el('div', { class: 'stack', style: 'margin-top:20px' }, [applyBtn, newBtn]));

      function apply(asNew) {
        var f = currentFactor();
        if (f === null || !(f > 0)) return;
        var newSlices = Math.max(1, Math.round(r.slices * f));
        var patch = { slices: newSlices };
        if (mode === 'tin') patch.tinCm = targetCm;
        if (asNew) {
          patch.name = (r.name || 'Untitled cake') + (mode === 'tin' ? ' · ' + F.num(targetCm, 1) + ' cm' : ' · ' + F.factor(f));
        }
        var target = S.scaleRecipe(r.id, f, patch, asNew);
        UI.closeSheet();
        renderList();
        if (target) {
          open_(target.id);
          UI.toast({
            title: asNew ? 'Saved “' + target.name + '”' : 'Scaled by ' + F.factor(f),
            body: 'Amounts multiplied and slices set to ' + newSlices + '. Check your hours if the bigger cake takes longer.'
          });
        }
      }

      renderFields();
    });
  }

  /* ═══════════════ ticket ═══════════════ */

  function openTicket(id) {
    var r = S.recipe(id);
    if (!r) return;
    var c = costOf(r);

    UI.openSheet('Order ticket', function (body) {
      var wrap = el('div', { class: 'ticketwrap' }, [
        el('p', { class: 'ticketwrap__hint', text: 'Drawing the ticket…' })
      ]);
      body.appendChild(wrap);

      Ticket.render(r, c).then(function (res) {
        UI.clear(wrap);
        var img = el('img', {
          src: res.dataURL,
          alt: 'Order ticket for ' + (r.name || 'this cake') + ': total cost ' + F.eur(c.totalCost) +
               ', price ' + F.eur(c.my ? c.my.price : c.price)
        });
        wrap.appendChild(img);
        wrap.appendChild(el('p', {
          class: 'ticketwrap__hint',
          text: 'On your phone, press and hold the ticket to save it to Photos. Then send it in a DM.'
        }));

        var actions = el('div', { class: 'stack' }, [
          el('button', {
            class: 'btn btn--primary btn--wide', type: 'button',
            onclick: function () { download(res); }
          }, [UI.icon('download'), 'Save the ticket image'])
        ]);

        if (navigator.share && navigator.canShare) {
          actions.appendChild(el('button', {
            class: 'btn btn--ghost btn--wide', type: 'button',
            onclick: function () { share(res, r); }
          }, [UI.icon('share'), 'Share the ticket']));
        }
        wrap.appendChild(actions);
      }).catch(function () {
        UI.clear(wrap);
        wrap.appendChild(el('div', { class: 'blockmsg' }, [
          document.createTextNode('The ticket didn\'t draw. Close this and open it again — if it still fails, reload the page.')
        ]));
      });

      function download(res) {
        var a = el('a', { href: res.dataURL, download: Ticket.fileName(r) });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }

      function share(res, recipe) {
        res.canvas.toBlob(function (blob) {
          if (!blob) return;
          var file = new File([blob], Ticket.fileName(recipe), { type: 'image/png' });
          if (!navigator.canShare({ files: [file] })) { download(res); return; }
          navigator.share({ files: [file], title: recipe.name || 'Fofa' }).catch(function () { /* cancelled */ });
        }, 'image/png');
      }
    });
  }

  /* refresh the rate shown in the editor after a settings change */
  function refreshFromSettings() {
    if (current && refs) update();
  }

  return {
    renderList: renderList, open: open_, newCake: newCake,
    openScale: openScale, openTicket: openTicket,
    refreshFromSettings: refreshFromSettings,
    isEditing: function () { return !!current; },
    leave: leave
  };
})();
