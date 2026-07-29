/*
 * Menu tab — pick cakes, preview story slides, save or share.
 */
window.MenuTab = (function () {

  var el = UI.el;
  var open = {};           // recipe id → row expanded, kept across re-renders

  function costOf(r) { return C.costRecipe(r, S.ingredient, S.settings()); }

  function title() { return S.settings().menuTitle || 'Menu'; }

  function itemModel(r) {
    var c = costOf(r);
    return {
      id: r.id,
      name: r.name || 'Untitled cake',
      weightLabel: r.weightLabel || '',
      price: F.eur(c.my ? c.my.price : c.price),
      description: r.description || ''
    };
  }

  function render() {
    var host = UI.$('#menu-host');
    UI.clear(host);

    var recipes = S.recipes();
    if (!recipes.length) {
      host.appendChild(UI.emptyState({
        title: 'No cakes yet',
        body: 'Add cakes first, then come back to build a menu card.',
        action: 'Add a cake',
        onAction: function () { Recipes.newCake(); }
      }));
      return;
    }

    host.appendChild(el('p', {
      class: 'viewhead__sub viewhead__sub--flush',
      text: 'Pick cakes for Instagram stories. Each story holds up to 3 cakes; longer menus split automatically.'
    }));

    host.appendChild(el('div', { class: 'sectitle' }, [
      el('h2', { text: 'On the menu' }),
      el('div', {
        class: 'sectitle__note',
        text: recipes.filter(function (r) { return r.menuVisible; }).length + ' of ' + recipes.length
      })
    ]));

    var list = el('div', { class: 'stack' });
    recipes.forEach(function (r) { list.appendChild(menuRow(r)); });
    host.appendChild(list);

    host.appendChild(el('div', { class: 'sectitle' }, [el('h2', { text: 'Poster' })]));
    host.appendChild(el('div', { class: 'card' }, [
      el('div', { class: 'fieldgrid' }, [
        UI.textField({
          label: 'Title on the card',
          value: title(),
          placeholder: 'Cake menu',
          maxlength: 40,
          tight: true,
          onValue: function (v) { S.setSetting('menuTitle', v); }
        })
      ])
    ]));

    host.appendChild(el('div', { class: 'menuacts' }, [
      el('button', {
        class: 'btn btn--primary', type: 'button',
        onclick: generate
      }, [UI.icon('image'), 'Generate poster'])
    ]));
  }

  /* A row is a body you can expand plus a switch that stays its own target —
     same split as a cake list row. */
  function menuRow(r) {
    var c = costOf(r);
    var name = r.name || 'Untitled cake';
    var isOpen = !!open[r.id];

    var meta = [];
    if (r.weightLabel) meta.push(r.weightLabel);
    meta.push(F.eur(c.my ? c.my.price : c.price));

    var needsDetails = r.menuVisible && !r.weightLabel && !r.description;

    var toggle = el('input', {
      type: 'checkbox',
      class: 'switch__input',
      checked: r.menuVisible ? true : false,
      'aria-label': 'Show ' + name + ' on menu'
    });
    toggle.addEventListener('change', function () {
      S.updateRecipe(r.id, { menuVisible: toggle.checked });
      render();
    });

    var descField = UI.textArea({
      label: 'Description',
      value: r.description,
      placeholder: 'Short line for customers',
      maxlength: 160,
      hint: 'Up to 160 characters.',
      onValue: function (v) { S.updateRecipe(r.id, { description: v }); }
    });

    var fields = el('div', { class: 'menurow__fields', hidden: !isOpen || null }, [
      el('div', { class: 'fieldgrid' }, [
        UI.textField({
          label: 'Weight',
          value: r.weightLabel,
          placeholder: 'e.g. 1,2 kg',
          maxlength: 40,
          tight: true,
          hint: 'Free text — shown next to the price.',
          onValue: function (v) { S.updateRecipe(r.id, { weightLabel: v }); }
        }),
        descField
      ])
    ]);

    var chev = el('span', { class: 'menurow__chev' }, [
      UI.icon(isOpen ? 'chevronUp' : 'chevronDown', { size: 18 })
    ]);

    var opener = el('button', {
      class: 'menurow__open', type: 'button',
      'aria-expanded': isOpen ? 'true' : 'false',
      'aria-label': (isOpen ? 'Hide' : 'Show') + ' menu details for ' + name,
      onclick: function () {
        var nowOpen = fields.hidden;
        fields.hidden = !nowOpen;
        open[r.id] = nowOpen;
        row.classList.toggle('is-open', nowOpen);
        opener.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
        opener.setAttribute('aria-label', (nowOpen ? 'Hide' : 'Show') + ' menu details for ' + name);
        UI.clear(chev);
        chev.appendChild(UI.icon(nowOpen ? 'chevronUp' : 'chevronDown', { size: 18 }));
        if (nowOpen) {
          /* Now measurable — fit the textarea to whatever is in it. */
          descField.grow();
          var first = fields.querySelector('input,textarea');
          if (first) first.focus();
        }
      }
    }, [
      el('div', { class: 'menurow__body' }, [
        el('div', { class: 'menurow__name', text: name }),
        el('div', { class: 'menurow__meta', text: meta.join('  ·  ') }),
        r.description
          ? el('div', { class: 'menurow__desc', text: r.description })
          : null,
        needsDetails
          ? el('div', { class: 'menurow__prompt', text: 'Add weight and description' })
          : null
      ]),
      chev
    ]);

    var row = el('div', { class: 'menurow' + (isOpen ? ' is-open' : '') }, [
      el('div', { class: 'menurow__top' }, [
        opener,
        el('span', { class: 'switch' }, [toggle])
      ]),
      fields
    ]);
    if (isOpen) requestAnimationFrame(function () { descField.grow(); });
    return row;
  }

  /* Same sheet component as Add ingredient and the order ticket — bottom
     backdrop on a phone, centered modal on desktop. */
  function generate() {
    var selected = S.recipes().filter(function (r) { return r.menuVisible; });
    if (!selected.length) {
      UI.toast({ title: 'No cakes selected', body: 'Turn on at least one cake.' });
      return;
    }

    var items = selected.map(itemModel);

    UI.openSheet('Poster', function (body) {
      var wrap = el('div', { class: 'postersheet' }, [
        el('p', { class: 'menupreview__hint', text: 'Drawing…' })
      ]);
      body.appendChild(wrap);

      Menu.render({ title: title(), items: items }).then(function (res) {
        UI.clear(wrap);

        wrap.appendChild(el('p', {
          class: 'menupreview__hint',
          text: res.slideCount > 1
            ? res.slideCount + ' slides — swipe through on Instagram, or save each image.'
            : 'Press and hold to save, then post to your story.'
        }));

        res.slides.forEach(function (slide) {
          wrap.appendChild(el('div', { class: 'menupreview__slide' }, [
            res.slideCount > 1
              ? el('div', {
                  class: 'menupreview__label',
                  text: 'Slide ' + slide.index + ' of ' + res.slideCount
                })
              : null,
            el('img', {
              src: slide.dataURL,
              alt: 'Menu poster slide ' + slide.index + ' of ' + res.slideCount,
              class: 'menupreview__img'
            }),
            el('div', { class: 'stack' }, [
              el('button', {
                class: 'btn btn--primary btn--wide', type: 'button',
                onclick: function () { download(slide, res.slideCount); }
              }, [UI.icon('download'), 'Save image']),
              canShareFiles()
                ? el('button', {
                    class: 'btn btn--ghost btn--wide', type: 'button',
                    onclick: function () { share(slide, res.slideCount); }
                  }, [UI.icon('share'), 'Share'])
                : null
            ])
          ]));
        });
      }).catch(function () {
        UI.clear(wrap);
        wrap.appendChild(el('div', { class: 'blockmsg' }, [
          document.createTextNode('Could not draw the poster. Close and try again.')
        ]));
      });
    });
  }

  function canShareFiles() {
    return navigator.share && navigator.canShare;
  }

  function download(slide, total) {
    var a = el('a', {
      href: slide.dataURL,
      download: Menu.fileName(slide.index, total)
    });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function share(slide, total) {
    slide.canvas.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], Menu.fileName(slide.index, total), { type: 'image/png' });
      if (!navigator.canShare({ files: [file] })) { download(slide, total); return; }
      navigator.share({ files: [file], title: title() }).catch(function () { /* cancelled */ });
    }, 'image/png');
  }

  return { render: render };
})();
