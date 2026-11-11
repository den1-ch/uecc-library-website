(function() {
  function initFooterTheme() {
    var savedTheme = localStorage.getItem('library-footer-theme') || 'footer-variant-1';
    document.body.classList.remove('footer-variant-1', 'footer-variant-2');
    document.body.classList.add(savedTheme);

    var labelSpan = document.getElementById('footer-theme-label');
    if (labelSpan) {
      labelSpan.textContent = savedTheme === 'footer-variant-1' ? '1: Світлий' : '2: Темний (Slate)';
    }
  }

  window.toggleFooterTheme = function() {
    var current = document.body.classList.contains('footer-variant-2') ? 'footer-variant-2' : 'footer-variant-1';
    var next = current === 'footer-variant-1' ? 'footer-variant-2' : 'footer-variant-1';
    localStorage.setItem('library-footer-theme', next);
    initFooterTheme();

    // Smooth scroll down to footer so user can immediately evaluate the change
    var footer = document.getElementById('tg-footer');
    if (footer) {
      footer.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Run immediately and on DOM load
  if (document.body) {
    initFooterTheme();
  } else {
    document.addEventListener('DOMContentLoaded', initFooterTheme);
  }
})();
