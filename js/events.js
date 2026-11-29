/*!
 * js/events.js — Рендер подій із data/events.json (UA / EN),
 * хронологічне сортування (найновіші вгорі), фільтр за роками,
 * повна дата під афішею та автоматичний статус («Незабаром» / «Сьогодні» / «Відбулася»).
 */
(function () {
  'use strict';

  var FB_URL = 'https://www.facebook.com/profile.php?id=61567091679195';
  var isEn = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
  var basePrefix = isEn ? '../' : '';
  var dataUrl = basePrefix + 'data/events.json';

  var filtersEl = document.getElementById('events-year-filters');
  var gridEl = document.getElementById('events-grid');
  if (!gridEl) return;

  var T = isEn
    ? {
        all: 'All',
        upcoming: 'Upcoming',
        today: 'Today',
        past: 'Past',
        details: 'Details on Facebook',
        noPoster: 'Poster coming soon',
        loadError: 'Could not load events list. Please try refreshing the page.',
        empty: 'No events found for this year.'
      }
    : {
        all: 'Усі',
        upcoming: 'Незабаром',
        today: 'Сьогодні',
        past: 'Відбулася',
        details: 'Детальніше',
        noPoster: 'Афіша буде додана згодом',
        loadError: 'Не вдалося завантажити список подій. Спробуйте оновити сторінку.',
        empty: 'Подій за цей рік не знайдено.'
      };

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getStatus(ev, today) {
    var start = ev.date || '';
    var end = ev.endDate || start;
    if (!start) return { key: 'past', label: T.past };
    if (today >= start && today <= end) return { key: 'today', label: T.today };
    if (today < start) return { key: 'upcoming', label: T.upcoming };
    return { key: 'past', label: T.past };
  }

  function getYear(ev) {
    return String(ev.date || '').slice(0, 4);
  }

  var allEvents = [];
  var activeYear = 'all';

  function renderFilters() {
    if (!filtersEl) return;
    var counts = {};
    allEvents.forEach(function (ev) {
      var y = getYear(ev);
      if (y) counts[y] = (counts[y] || 0) + 1;
    });
    var years = Object.keys(counts).sort(function (a, b) {
      return b.localeCompare(a);
    });

    var buttons = [
      '<button type="button" class="events-year-btn' + (activeYear === 'all' ? ' active' : '') + '" data-year="all" aria-pressed="' + (activeYear === 'all') + '">' +
        esc(T.all) + ' <span class="events-year-count">' + allEvents.length + '</span></button>'
    ];

    years.forEach(function (y) {
      var active = activeYear === y;
      buttons.push(
        '<button type="button" class="events-year-btn' + (active ? ' active' : '') + '" data-year="' + esc(y) + '" aria-pressed="' + active + '">' +
          esc(y) + ' <span class="events-year-count">' + counts[y] + '</span></button>'
      );
    });

    filtersEl.innerHTML = buttons.join('');
  }

  function renderCard(ev, today) {
    var title = isEn ? (ev.titleEn || ev.title) : ev.title;
    var desc = isEn ? (ev.descriptionEn || ev.description) : ev.description;
    var cat = isEn ? (ev.categoryEn || ev.category) : ev.category;
    var loc = isEn ? (ev.locationEn || ev.location) : ev.location;
    var dateText = isEn ? (ev.dateLabelEn || ev.dateLabel) : ev.dateLabel;
    if (ev.time) dateText += ' • ' + ev.time;

    var status = getStatus(ev, today);
    var year = getYear(ev);

    var figureHtml;
    if (ev.image) {
      var imgSrc = basePrefix + ev.image;
      figureHtml =
        '<div class="event-card-figure" data-lightbox-src="' + esc(imgSrc) + '" role="button" tabindex="0" aria-label="' + esc(title) + '">' +
          '<img src="' + esc(imgSrc) + '" alt="' + esc(title) + '" loading="lazy" decoding="async">' +
          '<span class="event-card-badge">' + esc(cat) + '</span>' +
        '</div>';
    } else {
      figureHtml =
        '<div class="event-card-figure event-card-figure--placeholder">' +
          '<div class="event-card-placeholder">' +
            '<span class="event-placeholder-year">' + esc(year) + '</span>' +
            '<span class="event-placeholder-date">' + esc(isEn ? (ev.dateLabelEn || ev.dateLabel) : ev.dateLabel) + '</span>' +
            '<span class="event-placeholder-hint">' + esc(T.noPoster) + '</span>' +
          '</div>' +
          '<span class="event-card-badge">' + esc(cat) + '</span>' +
        '</div>';
    }

    return (
      '<article class="event-card" data-event-date="' + esc(ev.date) + '">' +
        figureHtml +
        '<div class="event-card-body">' +
          '<div class="event-card-date-row">' +
            '<span class="event-card-date"><i class="fa fa-calendar" aria-hidden="true"></i> ' + esc(dateText) + '</span>' +
            '<span class="event-status-badge event-status-' + status.key + '">' + esc(status.label) + '</span>' +
          '</div>' +
          '<div class="event-card-meta">' +
            '<span><i class="icon-apartment" aria-hidden="true"></i> ' + esc(loc) + '</span>' +
          '</div>' +
          '<h3 class="event-card-title">' + esc(title) + '</h3>' +
          '<p class="event-card-desc">' + esc(desc) + '</p>' +
          '<div class="event-card-footer">' +
            '<a href="' + FB_URL + '" target="_blank" rel="noopener noreferrer" class="event-card-btn">' +
              esc(T.details) + ' <i class="fa fa-angle-right" aria-hidden="true"></i>' +
            '</a>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderGrid() {
    var today = todayIso();
    var list = activeYear === 'all'
      ? allEvents
      : allEvents.filter(function (ev) { return getYear(ev) === activeYear; });

    if (!list.length) {
      gridEl.innerHTML = '<p class="events-empty-msg">' + esc(T.empty) + '</p>';
      return;
    }

    gridEl.innerHTML = list.map(function (ev) { return renderCard(ev, today); }).join('');
  }

  if (filtersEl) {
    filtersEl.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-year]');
      if (!btn) return;
      activeYear = btn.getAttribute('data-year') || 'all';
      renderFilters();
      renderGrid();
    });
  }

  gridEl.addEventListener('click', function (e) {
    var fig = e.target.closest('.event-card-figure[data-lightbox-src]');
    if (!fig || typeof window.openLightbox !== 'function') return;
    window.openLightbox(fig.getAttribute('data-lightbox-src'));
  });

  gridEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var fig = e.target.closest('.event-card-figure[data-lightbox-src]');
    if (!fig || typeof window.openLightbox !== 'function') return;
    e.preventDefault();
    window.openLightbox(fig.getAttribute('data-lightbox-src'));
  });

  fetch(dataUrl)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (items) {
      allEvents = (Array.isArray(items) ? items : []).slice().sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
      renderFilters();
      renderGrid();
    })
    .catch(function (err) {
      console.error('Error loading events:', err);
      gridEl.innerHTML = '<p class="events-empty-msg">' + esc(T.loadError) + '</p>';
    });
})();
