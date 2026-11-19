(function() {
  var themes = [
    { id: 'theme-classic', label: '1: Класичний Зелений (#77b748)', color: '#77b748' },
    { id: 'theme-emerald', label: '2: Смарагд / Nature (#10b981)', color: '#10b981' },
    { id: 'theme-indigo',  label: '3: Київський Синій (#2563eb)', color: '#2563eb' },
    { id: 'theme-terracotta', label: '4: Теракота / Архів (#c2410c)', color: '#c2410c' }
  ];

  function applyTheme(themeId) {
    document.body.classList.remove('theme-classic', 'theme-emerald', 'theme-indigo', 'theme-terracotta');
    if (themeId && themeId !== 'theme-classic') {
      document.body.classList.add(themeId);
    }
    localStorage.setItem('library-color-theme', themeId);

    var labelSpan = document.getElementById('theme-palette-label');
    var dotSpan = document.getElementById('theme-palette-dot');
    var current = themes.find(function(t) { return t.id === themeId; }) || themes[0];

    if (labelSpan) {
      labelSpan.textContent = current.label.split(':')[1].trim();
    }
    if (dotSpan) {
      dotSpan.style.backgroundColor = current.color;
    }
  }

  window.toggleColorTheme = function() {
    var saved = localStorage.getItem('library-color-theme') || 'theme-classic';
    var currentIndex = themes.findIndex(function(t) { return t.id === saved; });
    if (currentIndex === -1) currentIndex = 0;
    var nextIndex = (currentIndex + 1) % themes.length;
    applyTheme(themes[nextIndex].id);
  };

  // Preview mode: language switcher + color palette are visible only when the
  // site is opened with ?preview=1 (remembered in this browser).
  // ?preview=0 turns it off again. Default (public) palette: classic #77b748.
  function isPreview() {
    try {
      var param = new URLSearchParams(window.location.search).get('preview');
      if (param === '1' || param === 'true') localStorage.setItem('library-preview', '1');
      if (param === '0' || param === 'false') localStorage.removeItem('library-preview');
      return localStorage.getItem('library-preview') === '1';
    } catch (e) {
      return false;
    }
  }

  var preview = isPreview();
  document.documentElement.classList.toggle('preview-mode', preview);

  var saved = preview
    ? (localStorage.getItem('library-color-theme') || 'theme-classic')
    : 'theme-classic';

  function init() {
    if (preview) {
      applyTheme(saved);
    } else {
      // Public visitors always get the classic green; ignore any saved palette.
      document.body.classList.remove('theme-emerald', 'theme-indigo', 'theme-terracotta');
    }
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
