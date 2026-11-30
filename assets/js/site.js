// Shared behaviour: theme toggle, active nav link, reveal on scroll.
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { return null; }
  }

  var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  function currentTheme() {
    return root.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
  }
  function announce() { document.dispatchEvent(new CustomEvent('themechange')); }

  document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      store('theme', next);
      announce();
    });
  });
  if (darkQuery.addEventListener) darkQuery.addEventListener('change', announce);

  var page = document.body.dataset.page;
  document.querySelectorAll('.site-nav a').forEach(function (a) {
    if (a.dataset.page === page) a.setAttribute('aria-current', 'page');
  });

  window.Site = { store: store };
})();
