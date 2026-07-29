/* Settings, backup, and starting over. */
window.Settings = (function () {

  var el = UI.el;

  var FIELDS = [
    { key: 'hourlyRate', label: 'Your hourly rate', unit: '€', hint: 'What an hour of your work is worth. Used on every cake.' },
    { key: 'box',        label: 'Box & packaging',  unit: '€', hint: 'Default per cake. You can change it on a single cake.' },
    { key: 'energy',     label: 'Electricity & gas', unit: '€', hint: 'Rough cost of one bake.' },
    { key: 'delivery',   label: 'Delivery',         unit: '€', hint: 'Leave at 0 if they collect it themselves.' },
    { key: 'markup',     label: 'Default markup',   unit: '%', hint: 'Where the slider starts on a new cake.' },
    { key: 'floor',      label: 'Your minimum price', unit: '€', hint: 'No cake is ever priced below this, whatever the maths says.' }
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
      body: payload.ingredients.length + ' ingredients and ' + payload.recipes.length +
        ' cakes. Keep the file somewhere you\'ll find it again.'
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
      reader.onerror = function () { showError('That file couldn\'t be read. Try choosing it again.'); };
      reader.onload = function () {
        var data;
        try { data = JSON.parse(String(reader.result)); }
        catch (e) { showError('That isn\'t a Fofa Cost backup — it isn\'t valid JSON. Choose the .json file you exported.'); return; }

        if (!data || typeof data !== 'object' || (!Array.isArray(data.ingredients) && !Array.isArray(data.recipes))) {
          showError('That file has no pantry or cakes in it. Choose the .json file you exported from Fofa Cost.');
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
            'Holds ' + preview.ingredients.length + ' ingredients and ' + preview.recipes.length + ' cakes.'
          )
        ]),
        el('div', { style: 'margin-top:6px' }, [
          document.createTextNode(
            'Importing replaces what\'s on this device now — ' + now.ingredients.length +
            ' ingredients and ' + now.recipes.length + ' cakes. This one can\'t be undone.'
          )
        ]),
        el('div', { class: 'importbox__row' }, [
          el('button', {
            class: 'btn btn--danger', type: 'button', text: 'Replace my data',
            onclick: function () {
              S.replaceAll(preview);
              box.hidden = true;
              UI.clear(box);
              render();
              Recipes.renderList();
              Pantry.render();
              UI.toast({
                title: 'Backup imported',
                body: preview.ingredients.length + ' ingredients and ' + preview.recipes.length + ' cakes are in place.'
              });
            }
          }),
          el('button', {
            class: 'btn btn--ghost', type: 'button', text: 'Keep what I have',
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
        btn.textContent = 'Tap again to reset everything';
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
      UI.toast({ title: 'Back to the starting data', body: 'The pantry and the Basque cheesecake are as they came.' });
    });

    function disarm() {
      armed = false;
      btn.textContent = 'Reset to the starting data';
      btn.classList.add('btn--danger-ghost');
      btn.classList.remove('btn--danger');
    }
  }

  function init() {
    render();
    var exportBtn = UI.$('#export-json');
    exportBtn.appendChild(UI.icon('download'));
    exportBtn.appendChild(document.createTextNode('Export backup file'));
    exportBtn.addEventListener('click', exportFile);

    var importBtn = UI.$('#import-pick');
    importBtn.appendChild(UI.icon('upload'));
    importBtn.appendChild(document.createTextNode('Choose a backup to import'));
    initImport();
    initReset();
  }

  return { init: init, render: render, open: open };
})();
