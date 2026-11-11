(function() {
  var variants = [
    { id: 'footer-variant-1', label: '1: Світлий (2-кол)' },
    { id: 'footer-variant-2', label: '2: Темний Slate' },
    { id: 'footer-variant-3', label: '3: Баланс (3-кол)' }
  ];

  function initFooterTheme() {
    var savedTheme = localStorage.getItem('library-footer-theme') || 'footer-variant-3';
    document.body.classList.remove('footer-variant-1', 'footer-variant-2', 'footer-variant-3');
    document.body.classList.add(savedTheme);

    var labelSpan = document.getElementById('footer-theme-label');
    if (labelSpan) {
      var found = variants.find(function(v) { return v.id === savedTheme; });
      labelSpan.textContent = found ? found.label : '3: Баланс (3-кол)';
    }
  }

  window.toggleFooterTheme = function() {
    var current = 'footer-variant-1';
    for (var i = 0; i < variants.length; i++) {
      if (document.body.classList.contains(variants[i].id)) {
        current = variants[i].id;
        break;
      }
    }

    var currentIndex = variants.findIndex(function(v) { return v.id === current; });
    var nextIndex = (currentIndex + 1) % variants.length;
    var nextTheme = variants[nextIndex].id;

    localStorage.setItem('library-footer-theme', nextTheme);
    initFooterTheme();

    var footer = document.getElementById('tg-footer');
    if (footer) {
      footer.scrollIntoView({ behavior: 'smooth' });
    }
  };

  if (document.body) {
    initFooterTheme();
  } else {
    document.addEventListener('DOMContentLoaded', initFooterTheme);
  }
})();
