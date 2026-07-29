/* Settings, backup, and starting over. */
window.Settings = (function () {

  var el = UI.el;

  var FIELDS = [
    { key: 'hourlyRate', label: 'Hourly rate', unit: '€', hint: 'Used for labour on every cake.' },
    { key: 'box',        label: 'Box & packaging',  unit: '€', hint: 'Default per cake.' },
    { key: 'energy',     label: 'Electricity & gas', unit: '€', hint: 'Default per bake.' },
    { key: 'delivery',   label: 'Delivery',         unit: '€', hint: '0 if they collect it.' },
    { key: 'markup',     label: 'Markup',           unit: '%', hint: 'Added on top of total cost.' }
  ];

  function render() {
    var host = UI.$('#settings-fields');
    UI.clear(host);
    var s = S.settings();

    FIELDS.forEach(function (f) {
      host.appendChild(UI.numberField({
        label: f.label,
        value: s[f.key],
        unit: f.unit,
        hint: f.hint,
        onValue: function (v) {
          if (v === null) return;
          S.setSetting(f.key, v);
          Recipes.refreshFromSettings();
        }
      }));
    });
  }

  function open() {
    render();
    UI.showView('settings');
  }

  /* ── export ─────────────────────────────────────────────── */

  function exportFile() {
    var payload = S.exportPayload();
    var text = JSON.stringify(payload, null, 2);
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: 'fofa-cost-backup-' + F.todayISO() + '.json' });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    UI.toast({
      title: 'Backup saved',
      body: payload.ingredients.length + ' ingredients, ' + payload.recipes.length + ' cakes.'
    });
  }

  /* ── import ─────────────────────────────────────────────── */

  function initImport() {
    var pick = UI.$('#import-pick');
    var input = UI.$('#import-file');
    var box = UI.$('#import-preview');

    pick.addEventListener('click', function () { input.click(); });

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;

      var reader = new FileReader();
      reader.onerror = function () { showError('Could not read that file. Try again.'); };
      reader.onload = function () {
        var data;
        try { data = JSON.parse(String(reader.result)); }
        catch (e) { showError('Not a valid backup file.'); return; }

        if (!data || typeof data !== 'object' || (!Array.isArray(data.ingredients) && !Array.isArray(data.recipes))) {
          showError('That file has no pantry or cakes.');
          return;
        }

        var preview = S.normalise(data);
        showConfirm(preview, file.name);
      };
      reader.readAsText(file);
    });

    function showError(message) {
      box.hidden = false;
      UI.clear(box);
      box.appendChild(el('div', { class: 'blockmsg', style: 'margin:0' }, [
        document.createTextNode(message)
      ]));
    }

    function showConfirm(preview, fileName) {
      box.hidden = false;
      UI.clear(box);
      var now = S.get();
      box.appendChild(el('div', {}, [
        el('b', { text: fileName }),
        el('div', { style: 'margin-top:6px' }, [
          document.createTextNode(
            preview.ingredients.length + ' ingredients, ' + preview.recipes.length + ' cakes.'
          )
        ]),
        el('div', { style: 'margin-top:6px' }, [
          document.createTextNode(
            'Replaces what is on this device now (' + now.ingredients.length +
            ' ingredients, ' + now.recipes.length + ' cakes). This cannot be undone.'
          )
        ]),
        el('div', { class: 'importbox__row' }, [
          el('button', {
            class: 'btn btn--danger', type: 'button', text: 'Replace data',
            onclick: function () {
              S.replaceAll(preview);
              box.hidden = true;
              UI.clear(box);
              render();
              Recipes.renderList();
              Pantry.render();
              UI.toast({
                title: 'Backup imported',
                body: preview.ingredients.length + ' ingredients, ' + preview.recipes.length + ' cakes.'
              });
            }
          }),
          el('button', {
            class: 'btn btn--ghost', type: 'button', text: 'Cancel',
            onclick: function () { box.hidden = true; UI.clear(box); }
          })
        ])
      ]));
    }
  }

  /* ── reset ──────────────────────────────────────────────── */

  function initReset() {
    var btn = UI.$('#reset-seed');
    var armed = false;
    var timer = null;

    btn.addEventListener('click', function () {
      if (!armed) {
        armed = true;
        btn.textContent = 'Tap again to confirm';
        btn.classList.remove('btn--danger-ghost');
        btn.classList.add('btn--danger');
        timer = setTimeout(disarm, 5000);
        return;
      }
      clearTimeout(timer);
      disarm();
      S.resetToSeed();
      render();
      Recipes.renderList();
      Pantry.render();
      UI.toast({ title: 'Data reset' });
    });

    function disarm() {
      armed = false;
      btn.textContent = 'Reset all data';
      btn.classList.add('btn--danger-ghost');
      btn.classList.remove('btn--danger');
    }
  }

  function init() {
    render();
    var exportBtn = UI.$('#export-json');
    exportBtn.appendChild(UI.icon('download'));
    exportBtn.appendChild(document.createTextNode('Export'));
    exportBtn.addEventListener('click', exportFile);

    var importBtn = UI.$('#import-pick');
    importBtn.appendChild(UI.icon('upload'));
    importBtn.appendChild(document.createTextNode('Import'));
    initImport();
    initReset();
  }

  return { init: init, render: render, open: open };
})();
