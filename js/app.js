/* Wiring. */
(function () {

  S.load();
  UI.initSheet();
  UI.initToasts();

  Pantry.render();
  Recipes.renderList();
  Settings.init();

  /* keep the two lists honest whenever anything is saved */
  S.onChange(function () {
    if (!UI.$('#view-pantry').classList.contains('is-on')) return;
    Pantry.render();
  });

  UI.$$('#tabs .tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      var view = tab.getAttribute('data-view');
      if (view === 'pantry') Pantry.render();
      if (view === 'cakes') Recipes.renderList();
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

  /* Settings is reached from the header, so give it a way back. */
  var settingsView = UI.$('#view-settings');
  var back = UI.el('div', { class: 'backbar' }, [
    UI.el('button', {
      class: 'backbar__btn', type: 'button',
      onclick: function () { Recipes.renderList(); UI.showView('cakes'); }
    }, [UI.icon('arrowLeft', { size: 16 }), 'All cakes'])
  ]);
  settingsView.querySelector('.wrap').insertBefore(back, settingsView.querySelector('.viewhead'));

  UI.showView('cakes');
})();
