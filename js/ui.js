/* Small DOM helpers, the sheet, the toasts, and view switching. */
window.UI = (function () {

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  /* ── icons (Lucide) ────────────────────────────────────
     https://lucide.dev — stroke icons, currentColor. */
  var LUCIDE = {
    arrowLeft: 'ArrowLeft',
    chevronDown: 'ChevronDown',
    chevronUp: 'ChevronUp',
    close: 'X',
    download: 'Download',
    duplicate: 'Copy',
    edit: 'Pencil',
    image: 'Image',
    plus: 'Plus',
    scale: 'Scaling',
    settings: 'Settings',
    share: 'Share',
    ticket: 'Ticket',
    trash: 'Trash2',
    upload: 'Upload'
  };
  function icon(name, opts) {
    var size = (opts && opts.size) || 16;
    var lib = window.lucide;
    var key = LUCIDE[name] || name;
    var def = lib && (lib[key] || (lib.icons && lib.icons[key.charAt(0).toLowerCase() + key.slice(1)]));
    if (!lib || !lib.createElement || !def) return el('span', { 'aria-hidden': 'true' });
    var kebab = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();
    var svg = lib.createElement([
      def[0],
      Object.assign({}, def[1], {
        width: size,
        height: size,
        'stroke-width': 1.75,
        'aria-hidden': 'true',
        class: 'lucide lucide-' + kebab
      }),
      def[2]
    ]);
    if (opts && opts.color) svg.style.color = opts.color;
    return svg;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  /* ── number field ──────────────────────────────────────
     Every number field gets a numeric keypad and accepts commas. */
  function numberField(opts) {
    var input = el('input', {
      class: 'input' + (opts.class ? ' ' + opts.class : ''),
      type: 'text',
      inputmode: opts.integer ? 'numeric' : 'decimal',
      autocomplete: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      value: opts.value === null || opts.value === undefined ? '' : F.toInput(opts.value),
      placeholder: opts.placeholder || '',
      'aria-label': opts.ariaLabel || opts.label || ''
    });
    input.addEventListener('input', function () {
      var v = F.parseNum(input.value);
      var empty = input.value.trim() === '';
      var bad = !empty && v === null;
      input.classList.toggle('is-bad', bad);
      if (opts.onValue) opts.onValue(bad ? null : v, input);
    });
    if (opts.bare) return input;

    var body = [
      opts.label ? el('span', { class: 'field__label', text: opts.label }) : null,
      opts.unit
        ? el('span', { class: 'affix' }, [input, el('span', { class: 'affix__unit', text: opts.unit })])
        : input,
      opts.hint ? el('span', { class: 'field__hint', text: opts.hint }) : null
    ];
    var wrap = el('label', { class: fieldClass(opts) }, body);
    wrap.input = input;
    return wrap;
  }

  /* `tight: true` caps the control's width — a field holding "18" or "1,2 kg"
     shouldn't stretch across a desktop column. */
  function fieldClass(opts) {
    return 'field' + (opts.tight ? ' field--tight' : '');
  }

  function textField(opts) {
    var input = el('input', {
      class: 'input input--text',
      type: 'text',
      value: opts.value || '',
      placeholder: opts.placeholder || '',
      maxlength: opts.maxlength || null,
      autocomplete: 'off',
      'aria-label': opts.ariaLabel || opts.label || ''
    });
    if (opts.onValue) {
      input.addEventListener('input', function () { opts.onValue(input.value, input); });
    }
    if (opts.bare) return input;
    var wrap = el('label', { class: fieldClass(opts) }, [
      opts.label ? el('span', { class: 'field__label', text: opts.label }) : null,
      input,
      opts.hint ? el('span', { class: 'field__hint', text: opts.hint }) : null
    ]);
    wrap.input = input;
    return wrap;
  }

  /* Grows to fit its content, so there's no native resize handle sitting
     inside a rounded field. */
  function textArea(opts) {
    var ta = el('textarea', {
      class: 'input input--textarea',
      rows: String(opts.rows || 3),
      maxlength: opts.maxlength ? String(opts.maxlength) : null,
      placeholder: opts.placeholder || '',
      'aria-label': opts.ariaLabel || opts.label || ''
    });
    ta.value = opts.value || '';

    function grow() {
      /* scrollHeight is 0 while an ancestor is hidden — leave the height
         alone rather than collapsing it, and let the caller re-grow on
         reveal. Otherwise overflow:hidden would clip the text. */
      ta.style.height = 'auto';
      if (!ta.scrollHeight) return;
      /* border-box height has to carry the borders too — scrollHeight
         doesn't count them, and the difference clips the last line. */
      ta.style.height = (ta.scrollHeight + (ta.offsetHeight - ta.clientHeight)) + 'px';
    }
    ta.addEventListener('input', function () {
      grow();
      if (opts.onValue) opts.onValue(ta.value, ta);
    });
    /* Height needs a laid-out element to measure. */
    requestAnimationFrame(grow);

    var wrap = el('label', { class: fieldClass(opts) }, [
      opts.label ? el('span', { class: 'field__label', text: opts.label }) : null,
      ta,
      opts.hint ? el('span', { class: 'field__hint', text: opts.hint }) : null
    ]);
    wrap.input = ta;
    wrap.grow = grow;
    return wrap;
  }

  /* Segmented switch — used for the editor's tabs and the scale modes.
     Visually distinct from the top-level pink pill nav on purpose. */
  function segmented(opts) {
    var value = opts.value;
    var host = el('div', {
      class: 'segbtns' + (opts.class ? ' ' + opts.class : ''),
      role: 'tablist',
      'aria-label': opts.ariaLabel || ''
    });

    opts.options.forEach(function (o) {
      var btn = el('button', {
        class: 'segbtn' + (o.value === value ? ' is-on' : ''),
        type: 'button', role: 'tab', text: o.label,
        'aria-selected': o.value === value ? 'true' : 'false',
        onclick: function () { pick(o.value); }
      });
      btn.dataset.value = o.value;
      host.appendChild(btn);
    });

    function pick(v) {
      if (v === value) return;
      value = v;
      $$('.segbtn', host).forEach(function (b) {
        var on = b.dataset.value === v;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (opts.onValue) opts.onValue(v);
    }

    host.pick = pick;
    return host;
  }

  function dateField(opts) {
    var input = el('input', {
      class: 'input',
      type: 'date',
      value: opts.value || '',
      'aria-label': opts.ariaLabel || opts.label || ''
    });
    if (opts.onValue) {
      input.addEventListener('input', function () { opts.onValue(input.value, input); });
    }
    var wrap = el('label', { class: 'field' }, [
      opts.label ? el('span', { class: 'field__label', text: opts.label }) : null,
      input,
      opts.hint ? el('span', { class: 'field__hint', text: opts.hint }) : null
    ]);
    wrap.input = input;
    return wrap;
  }

  function select(opts) {
    var sel = el('select', { class: 'select', 'aria-label': opts.ariaLabel || opts.label || '' });
    (opts.groups || [{ options: opts.options }]).forEach(function (g) {
      var parent = sel;
      if (g.label) {
        parent = el('optgroup', { label: g.label });
        sel.appendChild(parent);
      }
      (g.options || []).forEach(function (o) {
        parent.appendChild(el('option', { value: o.value, text: o.label, selected: o.value === opts.value }));
      });
    });
    if (opts.onValue) sel.addEventListener('change', function () { opts.onValue(sel.value, sel); });
    if (opts.bare) return sel;
    var wrap = el('label', { class: 'field' }, [
      opts.label ? el('span', { class: 'field__label', text: opts.label }) : null,
      sel,
      opts.hint ? el('span', { class: 'field__hint', text: opts.hint }) : null
    ]);
    wrap.input = sel;
    return wrap;
  }

  /* ── sheet ─────────────────────────────────────────────── */
  var sheetEl, sheetBody, sheetTitle, lastFocus = null;

  function openSheet(title, buildBody) {
    sheetEl = sheetEl || $('#sheet');
    sheetBody = sheetBody || $('#sheet-body');
    sheetTitle = sheetTitle || $('#sheet-title');
    lastFocus = document.activeElement;
    sheetTitle.textContent = title;
    clear(sheetBody);
    buildBody(sheetBody);
    sheetEl.hidden = false;
    document.body.style.overflow = 'hidden';
    scheduleToastInset();
    var focusable = sheetBody.querySelector('input,select,button,textarea');
    if (focusable) focusable.focus();
    else $('.iconbtn--close', sheetEl).focus();
  }

  function closeSheet() {
    if (!sheetEl || sheetEl.hidden) return;
    sheetEl.hidden = true;
    document.body.style.overflow = '';
    scheduleToastInset();
    clear(sheetBody);
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
    lastFocus = null;
  }

  function initSheet() {
    sheetEl = $('#sheet');
    sheetBody = $('#sheet-body');
    sheetTitle = $('#sheet-title');
    var closeBtn = $('.iconbtn--close', sheetEl);
    if (closeBtn && !closeBtn.querySelector('svg')) {
      clear(closeBtn);
      closeBtn.appendChild(icon('close', { size: 18 }));
    }
    sheetEl.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-close]')) closeSheet();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheetEl && !sheetEl.hidden) closeSheet();
    });
  }

  function isSheetOpen() { return sheetEl && !sheetEl.hidden; }

  /* ── toasts ────────────────────────────────────────────── */
  var toastInsetTimer;
  var toastAnchorObserver;

  function syncToastInset() {
    var inset = 12;
    if (window.matchMedia('(max-width:899px)').matches && document.body.classList.contains('is-recipe')) {
      var out = document.getElementById('out');
      if (out) inset = Math.ceil(out.getBoundingClientRect().height) + 8;
    }
    document.documentElement.style.setProperty('--toast-inset', inset + 'px');
  }

  function scheduleToastInset() {
    syncToastInset();
    requestAnimationFrame(syncToastInset);
    clearTimeout(toastInsetTimer);
    toastInsetTimer = setTimeout(syncToastInset, 320);
  }

  function watchToastAnchor(node) {
    if (toastAnchorObserver) {
      toastAnchorObserver.disconnect();
      toastAnchorObserver = null;
    }
    if (!node || !window.ResizeObserver) return;
    toastAnchorObserver = new ResizeObserver(function () { syncToastInset(); });
    toastAnchorObserver.observe(node);
    scheduleToastInset();
  }

  function unwatchToastAnchor() {
    if (toastAnchorObserver) {
      toastAnchorObserver.disconnect();
      toastAnchorObserver = null;
    }
    scheduleToastInset();
  }

  function initToasts() {
    window.addEventListener('resize', scheduleToastInset, { passive: true });
    scheduleToastInset();
  }

  /* ── sticky chrome heights ─────────────────────────────
     The summary sidebar parks below the topbar and the view's own chrome.
     Measure them instead of hardcoding a total that quietly goes stale. */
  var chromeObserver;

  /* Every view carries its own .chrome, so only the visible one counts. */
  function chromeNodes() {
    return [$('.topbar'), $('.view.is-on .chrome')];
  }

  function syncChrome() {
    var nodes = chromeNodes();
    var root = document.documentElement;
    ['--topbar-h', '--chrome-h'].forEach(function (name, i) {
      var node = nodes[i];
      var h = node ? Math.round(node.getBoundingClientRect().height) : 0;
      root.style.setProperty(name, h + 'px');
    });
  }

  function watchChrome() {
    if (chromeObserver) { chromeObserver.disconnect(); chromeObserver = null; }
    syncChrome();
    if (!window.ResizeObserver) return;
    chromeObserver = new ResizeObserver(function () { syncChrome(); });
    chromeNodes().forEach(function (node) {
      if (node) chromeObserver.observe(node);
    });
  }

  function initChrome() {
    window.addEventListener('resize', syncChrome, { passive: true });
    watchChrome();
  }

  function toast(opts) {
    var host = $('#toasts');
    var node = el('div', { class: 'toast' + (opts.tone === 'pink' ? ' toast--pink' : ''), role: 'status' }, [
      opts.title ? el('div', { class: 'toast__title', text: opts.title }) : null,
      opts.body ? el('div', { text: opts.body }) : null,
      opts.lines && opts.lines.length
        ? el('ul', { class: 'toast__list' }, opts.lines.map(function (l) {
            return el('li', {}, [
              document.createTextNode(l.text + ' '),
              el('b', { class: l.dir === 'up' ? 'toast__up' : l.dir === 'down' ? 'toast__down' : '', text: l.delta })
            ]);
          }))
        : null,
      opts.action
        ? el('button', {
            class: 'toast__act', type: 'button', text: opts.action.label,
            onclick: function () { opts.action.run(); remove(); }
          })
        : null
    ]);
    host.appendChild(node);

    var timer = setTimeout(remove, opts.ms || 5200);
    function remove() {
      clearTimeout(timer);
      if (node.parentNode) node.parentNode.removeChild(node);
    }
    return remove;
  }

  /* ── views ─────────────────────────────────────────────── */
  function showView(name) {
    $$('.view').forEach(function (v) { v.classList.toggle('is-on', v.id === 'view-' + name); });
    $$('#tabs .tab').forEach(function (t) {
      var on = t.getAttribute('data-view') === name;
      t.classList.toggle('is-on', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    $('#tabs').hidden = (name === 'recipe' || name === 'settings');
    document.body.classList.toggle('is-recipe', name === 'recipe');
    document.body.classList.toggle('is-settings', name === 'settings');
    scheduleToastInset();
    watchChrome();
    var settingsBtn = $('#nav-settings');
    if (settingsBtn) {
      settingsBtn.classList.toggle('is-on', name === 'settings');
      settingsBtn.setAttribute('aria-pressed', name === 'settings' ? 'true' : 'false');
    }
    window.scrollTo(0, 0);
  }

  /* The one back-nav component: icon-only back, title, optional trailing
     action. Used by the recipe editor and by Settings. */
  function subhead(opts) {
    var kids = [
      el('button', {
        class: 'subhead__back', type: 'button',
        'aria-label': opts.backLabel || 'Back',
        title: opts.backLabel || 'Back',
        onclick: opts.onBack
      }, [icon('arrowLeft', { size: 20 })]),
      el('div', {
        class: 'subhead__title' + (opts.placeholder ? ' subhead__title--placeholder' : ''),
        text: opts.title
      })
    ];
    if (opts.action) kids.push(opts.action);
    var node = el('div', { class: 'subhead' }, kids);
    node.titleEl = kids[1];
    return node;
  }

  function emptyState(opts) {
    return el('div', { class: 'empty' }, [
      el('div', { class: 'empty__art', 'aria-hidden': 'true' }),
      el('h2', { class: 'empty__title', text: opts.title }),
      el('p', { class: 'empty__body', text: opts.body }),
      el('button', { class: 'btn btn--primary', type: 'button', text: opts.action, onclick: opts.onAction })
    ]);
  }

  return {
    el: el, $: $, $$: $$, clear: clear, icon: icon,
    numberField: numberField, textField: textField, textArea: textArea,
    dateField: dateField, select: select, segmented: segmented,
    openSheet: openSheet, closeSheet: closeSheet, initSheet: initSheet, isSheetOpen: isSheetOpen,
    initToasts: initToasts, syncToastInset: syncToastInset, scheduleToastInset: scheduleToastInset,
    watchToastAnchor: watchToastAnchor, unwatchToastAnchor: unwatchToastAnchor,
    initChrome: initChrome, syncChrome: syncChrome, watchChrome: watchChrome,
    toast: toast, showView: showView, subhead: subhead, emptyState: emptyState
  };
})();
