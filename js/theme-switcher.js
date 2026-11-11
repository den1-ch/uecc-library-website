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

  var saved = localStorage.getItem('library-color-theme') || 'theme-classic';
  if (document.body) {
    applyTheme(saved);
  } else {
    document.addEventListener('DOMContentLoaded', function() {
      applyTheme(saved);
    });
  }
})();
