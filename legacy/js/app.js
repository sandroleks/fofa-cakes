/* Wiring. */
(function () {

  S.load();
  UI.initSheet();
  UI.initToasts();

  Pantry.render();
  Recipes.renderList();
  MenuTab.render();
  Settings.init();

  /* keep the two lists honest whenever anything is saved */
  S.onChange(function () {
    if (!UI.$('#view-pantry').classList.contains('is-on')) return;
    Pantry.render();
  });

  /* Typing can fail to save on every keystroke, so keep a single message up. */
  var dismissSaveError = null;
  S.onSaveError(function () {
    if (dismissSaveError) dismissSaveError();
    dismissSaveError = UI.toast({
      title: 'Not saved on this device',
      body: 'Storage is full or blocked. Your latest changes may be lost when you close the app.',
      ms: 9000
    });
  });

  UI.$$('#tabs .tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      var view = tab.getAttribute('data-view');
      if (view === 'pantry') Pantry.render();
      if (view === 'cakes') Recipes.renderList();
      if (view === 'menu') MenuTab.render();
      UI.showView(view);
    });
  });

  var settingsBtn = UI.$('#nav-settings');
  settingsBtn.appendChild(UI.icon('settings', { size: 20 }));
  settingsBtn.addEventListener('click', function () {
    if (UI.$('#view-settings').classList.contains('is-on')) {
      Recipes.renderList();
      UI.showView('cakes');
    } else {
      Settings.open();
    }
  });

  var addCake = UI.$('#add-cake');
  addCake.appendChild(UI.icon('plus'));
  addCake.appendChild(document.createTextNode('Add a cake'));
  addCake.addEventListener('click', function () { Recipes.newCake(); });

  var addIng = UI.$('#add-ingredient');
  addIng.appendChild(UI.icon('plus'));
  addIng.appendChild(document.createTextNode('Add ingredient'));
  addIng.addEventListener('click', function () { Pantry.openForm(null); });

  /* Settings is reached from the header, so give it a way back — the same
     sticky chrome the recipe editor uses. It lives in its own full-width
     host (not the narrow reading column below it) so the back arrow lines
     up under the brand mark, the way the topbar and editor chrome do. */
  UI.$('#settings-chrome').appendChild(
    UI.el('div', { class: 'chrome' }, [
      UI.subhead({
        title: 'Settings',
        backLabel: 'Back to all cakes',
        onBack: function () { Recipes.renderList(); UI.showView('cakes'); }
      })
    ])
  );

  UI.initChrome();
  UI.showView('cakes');
})();
