/* Wiring. */
(function () {

  S.load();
  UI.initSheet();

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

  UI.$('#nav-settings').addEventListener('click', function () { Settings.open(); });
  UI.$('#add-cake').addEventListener('click', function () { Recipes.newCake(); });
  UI.$('#add-ingredient').addEventListener('click', function () { Pantry.openForm(null); });

  /* Settings is reached from the header, so give it a way back. */
  var settingsView = UI.$('#view-settings');
  var back = UI.el('div', { class: 'backbar' }, [
    UI.el('button', {
      class: 'backbar__btn', type: 'button', text: '← Cakes',
      onclick: function () { Recipes.renderList(); UI.showView('cakes'); }
    })
  ]);
  settingsView.querySelector('.wrap').insertBefore(back, settingsView.querySelector('.viewhead'));

  UI.showView('cakes');
})();
