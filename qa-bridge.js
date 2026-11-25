/*!
 * qa-bridge.js — Легкий візуальний баг-репортер і жива телеметрія (vanilla JS, без збірки).
 * Активація: ?qa=1 (зберігається в localStorage) | Вимкнення: ?qa=0
 */
(function () {
  'use strict';

  var STORAGE_ENABLED = 'qa_bridge_enabled';
  var STORAGE_BREADCRUMBS = 'qa_bridge_breadcrumbs';
  var STORAGE_QUEUE = 'qa_bridge_pending_reports';
  var MAX_BREADCRUMBS = 50;
  var HTML2CANVAS_CDN = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';

  // --- 1. Перевірка активації (?qa=1 / ?qa=0 / localStorage) ---
  function isQaEnabled() {
    try {
      var params = new URLSearchParams(window.location.search);
      var qaParam = params.get('qa');
      if (qaParam === '1' || qaParam === 'true') {
        localStorage.setItem(STORAGE_ENABLED, '1');
        return true;
      }
      if (qaParam === '0' || qaParam === 'false') {
        localStorage.removeItem(STORAGE_ENABLED);
        return false;
      }
      return localStorage.getItem(STORAGE_ENABLED) === '1';
    } catch (e) {
      return false;
    }
  }

  if (!isQaEnabled()) {
    return;
  }

  // Захист від подвійної ініціалізації
  if (window.__qaBridgeLoaded) {
    return;
  }
  window.__qaBridgeLoaded = true;

  // --- 2. Breadcrumbs та пасивна телеметрія ---
  var breadcrumbs = [];
  try {
    var savedCrumbs = sessionStorage.getItem(STORAGE_BREADCRUMBS);
    if (savedCrumbs) {
      var parsed = JSON.parse(savedCrumbs);
      if (Array.isArray(parsed)) breadcrumbs = parsed.slice(-MAX_BREADCRUMBS);
    }
  } catch (e) {}

  function saveBreadcrumbs() {
    try {
      sessionStorage.setItem(STORAGE_BREADCRUMBS, JSON.stringify(breadcrumbs));
    } catch (e) {}
  }

  function addBreadcrumb(type, data) {
    var entry = {
      ts: new Date().toISOString(),
      type: type,
      page: window.location.pathname + window.location.search + window.location.hash,
      data: data || {}
    };
    breadcrumbs.push(entry);
    if (breadcrumbs.length > MAX_BREADCRUMBS) {
      breadcrumbs.splice(0, breadcrumbs.length - MAX_BREADCRUMBS);
    }
    saveBreadcrumbs();
    return entry;
  }

  function sendLog(entry) {
    try {
      var payload = JSON.stringify({
        ts: entry.ts,
        type: entry.type,
        page: entry.page,
        url: window.location.href,
        userAgent: navigator.userAgent,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
          dpr: window.devicePixelRatio || 1
        },
        data: entry.data
      });
      fetch('/__qa/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  function shortText(el, maxLen) {
    if (!el) return '';
    var txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    return txt.length > (maxLen || 120) ? txt.slice(0, (maxLen || 120) - 1) + '…' : txt;
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && depth < 5) {
      var tag = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift(tag + '#' + cur.id);
        break;
      }
      var cls = typeof cur.className === 'string'
        ? cur.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
        : '';
      var seg = tag + (cls ? '.' + cls : '');
      if (cur.parentElement) {
        var siblings = Array.prototype.filter.call(cur.parentElement.children, function (c) {
          return c.tagName === cur.tagName;
        });
        if (siblings.length > 1) {
          var idx = siblings.indexOf(cur) + 1;
          seg += ':nth-of-type(' + idx + ')';
        }
      }
      parts.unshift(seg);
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(' > ');
  }

  function describeElement(el) {
    if (!el || el.nodeType !== 1) return null;
    var r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className.trim() : '',
      selector: buildSelector(el),
      text: shortText(el, 160),
      href: el.getAttribute('href') || '',
      src: el.getAttribute('src') || el.currentSrc || '',
      rect: {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height)
      }
    };
  }

  // Подія відкриття сторінки
  addBreadcrumb('page_load', {
    title: document.title,
    viewport: window.innerWidth + 'x' + window.innerHeight
  });

  window.addEventListener('hashchange', function () {
    addBreadcrumb('navigation', { hash: window.location.hash });
  });

  window.addEventListener('popstate', function () {
    addBreadcrumb('navigation', { url: window.location.pathname + window.location.search });
  });

  // Кліки по ключових елементах (ігноруємо наш Shadow DOM хост)
  document.addEventListener('click', function (e) {
    if (uiHost && (e.target === uiHost || uiHost.contains(e.target))) return;
    var target = e.target && e.target.closest
      ? e.target.closest('a, button, input, select, textarea, [role="button"], .btn, .tg-btn')
      : null;
    if (!target) return;
    addBreadcrumb('click', {
      tag: target.tagName.toLowerCase(),
      id: target.id || '',
      text: shortText(target, 80),
      href: target.getAttribute('href') || ''
    });
  }, true);

  // Перехоплення JS-помилок та битих зображень
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && e.target.tagName === 'IMG') {
      var imgEntry = addBreadcrumb('img_error', {
        src: e.target.currentSrc || e.target.getAttribute('src') || '',
        alt: e.target.getAttribute('alt') || '',
        selector: buildSelector(e.target)
      });
      sendLog(imgEntry);
      return;
    }
    var errEntry = addBreadcrumb('js_error', {
      message: e.message || 'Unknown error',
      filename: e.filename || '',
      lineno: e.lineno || 0,
      colno: e.colno || 0,
      stack: e.error && e.error.stack ? String(e.error.stack).slice(0, 800) : ''
    });
    sendLog(errEntry);
  }, true);

  window.addEventListener('unhandledrejection', function (e) {
    var reason = e.reason;
    var msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled promise rejection');
    var stack = reason instanceof Error && reason.stack ? String(reason.stack).slice(0, 800) : '';
    var rejEntry = addBreadcrumb('unhandledrejection', {
      message: msg,
      stack: stack
    });
    sendLog(rejEntry);
  });

  // --- 3. Зняття скріншота + червоний приціл 🎯 ---
  var h2cPromise = null;
  function loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (h2cPromise) return h2cPromise;
    h2cPromise = new Promise(function (resolve) {
      var done = false;
      function finish(fn) {
        if (done) return;
        done = true;
        resolve(fn || null);
      }
      var timer = setTimeout(function () { finish(null); }, 2800);
      var s = document.createElement('script');
      s.src = HTML2CANVAS_CDN;
      s.async = true;
      s.onload = function () {
        clearTimeout(timer);
        finish(window.html2canvas || null);
      };
      s.onerror = function () {
        clearTimeout(timer);
        finish(null);
      };
      (document.head || document.documentElement).appendChild(s);
    });
    return h2cPromise;
  }

  // Fallback: легкий офлайн Canvas-знімок видимої частини DOM (працює без інтернету)
  function captureFallbackCanvas(targetRect) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var scale = Math.min(window.devicePixelRatio || 1, 2);
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    var bodyBg = window.getComputedStyle(document.body).backgroundColor;
    ctx.fillStyle = (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') ? bodyBg : '#ffffff';
    ctx.fillRect(0, 0, vw, vh);

    var nodes = document.body.querySelectorAll('*');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el === uiHost || el.getAttribute('data-qa-ignore') === '1') continue;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;

      var st = window.getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none' || parseFloat(st.opacity) === 0) continue;

      // Фон
      if (st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && st.backgroundColor !== 'transparent') {
        ctx.fillStyle = st.backgroundColor;
        ctx.fillRect(r.left, r.top, r.width, r.height);
      }

      // Рамка
      var bw = parseFloat(st.borderTopWidth) || 0;
      if (bw > 0 && st.borderTopStyle !== 'none') {
        ctx.strokeStyle = st.borderTopColor || '#cbd5e1';
        ctx.lineWidth = Math.min(bw, 3);
        ctx.strokeRect(r.left, r.top, r.width, r.height);
      }

      // Зображення
      if (el.tagName === 'IMG' && el.complete && el.naturalWidth > 0) {
        try {
          ctx.drawImage(el, r.left, r.top, r.width, r.height);
        } catch (err) {
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(r.left, r.top, r.width, r.height);
        }
      }

      // Прямий текст вузла
      for (var c = 0; c < el.childNodes.length; c++) {
        var child = el.childNodes[c];
        if (child.nodeType === 3) {
          var text = child.nodeValue.replace(/\s+/g, ' ').trim();
          if (!text) continue;
          var fontSize = parseFloat(st.fontSize) || 14;
          ctx.font = (st.fontWeight || '400') + ' ' + fontSize + 'px ' + (st.fontFamily || 'sans-serif');
          ctx.fillStyle = st.color || '#1e293b';
          ctx.textBaseline = 'top';
          ctx.save();
          ctx.beginPath();
          ctx.rect(r.left, r.top, r.width, r.height);
          ctx.clip();
          ctx.fillText(text.slice(0, 120), r.left + 2, r.top + 2);
          ctx.restore();
        }
      }
    }

    // Помітка, що використано офлайн fallback
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(8, vh - 26, 220, 20);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '11px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('QA Fallback Snapshot (offline DOM)', 14, vh - 16);

    return canvas;
  }

  function drawTargetMarker(canvas, clickX, clickY, targetRect) {
    var vw = window.innerWidth || 1;
    var vh = window.innerHeight || 1;
    var sx = canvas.width / vw;
    var sy = canvas.height / vh;
    var cx = clickX * sx;
    var cy = clickY * sy;
    var s = (sx + sy) / 2;
    var ctx = canvas.getContext('2d');

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Пунктирна рамка навколо елемента під кліком
    if (targetRect && targetRect.width > 0 && targetRect.height > 0) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = Math.max(2, 2 * s);
      ctx.setLineDash([6 * s, 4 * s]);
      ctx.strokeRect(
        targetRect.x * sx,
        targetRect.y * sy,
        targetRect.width * sx,
        targetRect.height * sy
      );
      ctx.setLineDash([]);
    }

    // Зовнішня червона аура
    ctx.beginPath();
    ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.fill();
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    // Біле кільце для контрасту
    ctx.beginPath();
    ctx.arc(cx, cy, 13 * s, 0, Math.PI * 2);
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Внутрішнє червоне кільце
    ctx.beginPath();
    ctx.arc(cx, cy, 11 * s, 0, Math.PI * 2);
    ctx.lineWidth = 2.5 * s;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    // Перехрестя
    ctx.beginPath();
    ctx.moveTo(cx - 32 * s, cy);
    ctx.lineTo(cx - 8 * s, cy);
    ctx.moveTo(cx + 8 * s, cy);
    ctx.lineTo(cx + 32 * s, cy);
    ctx.moveTo(cx, cy - 32 * s);
    ctx.lineTo(cx, cy - 8 * s);
    ctx.moveTo(cx, cy + 8 * s);
    ctx.lineTo(cx, cy + 32 * s);
    ctx.lineWidth = 2.5 * s;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    // Центральна точка
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();

    ctx.restore();
  }

  function captureScreenshot(clickX, clickY, targetRect) {
    return loadHtml2Canvas().then(function (h2c) {
      if (!h2c) {
        var fb = captureFallbackCanvas(targetRect);
        drawTargetMarker(fb, clickX, clickY, targetRect);
        return fb.toDataURL('image/png');
      }
      return h2c(document.documentElement, {
        x: window.scrollX,
        y: window.scrollY,
        width: window.innerWidth,
        height: window.innerHeight,
        windowWidth: window.innerWidth,
        windowHeight: window.innerHeight,
        scale: Math.min(window.devicePixelRatio || 1, 1.5),
        useCORS: true,
        allowTaint: false,
        logging: false,
        ignoreElements: function (el) {
          return el === uiHost || (el.getAttribute && el.getAttribute('data-qa-ignore') === '1');
        }
      }).then(function (canvas) {
        drawTargetMarker(canvas, clickX, clickY, targetRect);
        return canvas.toDataURL('image/png');
      }).catch(function () {
        var fb = captureFallbackCanvas(targetRect);
        drawTargetMarker(fb, clickX, clickY, targetRect);
        return fb.toDataURL('image/png');
      });
    });
  }

  // --- 4. Черга офлайн-репортів у localStorage ---
  function readQueue() {
    try {
      var raw = localStorage.getItem(STORAGE_QUEUE);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function writeQueue(arr) {
    try {
      localStorage.setItem(STORAGE_QUEUE, JSON.stringify(arr));
      return true;
    } catch (e) {
      // Якщо перевищено ліміт localStorage через PNG — збережемо без картинки
      try {
        var trimmed = arr.map(function (item) {
          var copy = Object.assign({}, item);
          if (copy.screenshotDataUrl && copy.screenshotDataUrl.length > 100000) {
            copy.screenshotDataUrl = '';
            copy.screenshotOmittedReason = 'localStorage quota exceeded';
          }
          return copy;
        });
        localStorage.setItem(STORAGE_QUEUE, JSON.stringify(trimmed));
        return true;
      } catch (e2) {
        return false;
      }
    }
  }

  function postReport(report) {
    return fetch('/__qa/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json().catch(function () { return { ok: true }; });
    });
  }

  function flushPendingReports() {
    var queue = readQueue();
    if (!queue.length) return;
    var remaining = [];
    var sent = 0;
    var chain = Promise.resolve();
    queue.forEach(function (item) {
      chain = chain.then(function () {
        return postReport(item).then(function () {
          sent++;
        }).catch(function () {
          remaining.push(item);
        });
      });
    });
    chain.then(function () {
      writeQueue(remaining);
      if (sent > 0) {
        showToast('Надіслано збережених баг-репортів: ' + sent, 'success');
      }
    });
  }

  // --- 5. Ізольований UI (Shadow DOM) ---
  var uiHost = null;
  var shadow = null;
  var fabBtn = null;
  var pickBanner = null;
  var modalBackdrop = null;
  var toastEl = null;
  var isPicking = false;
  var suppressNextClick = false;
  var activeCapture = null;
  var selectedCategory = '🎨 Верстка / Вигляд';

  var CATEGORIES = [
    { id: 'not_clickable', label: '👆 Не натискається' },
    { id: 'layout', label: '🎨 Верстка / Вигляд' },
    { id: 'media', label: '🖼️ Картинка / Медіа' },
    { id: 'other', label: '🐛 Інше' }
  ];

  var STYLES = [
    ':host { all: initial; position: fixed; z-index: 2147483640; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }',
    '* { box-sizing: border-box; }',
    '.qa-fab { position: fixed; right: 16px; bottom: 16px; z-index: 2147483641; display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border: 0; border-radius: 999px; background: #1e293b; color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: 0 6px 20px rgba(15,23,42,0.32); transition: transform .15s ease, background .15s ease; touch-action: manipulation; }',
    '.qa-fab:hover { background: #dc2626; transform: translateY(-1px); }',
    '.qa-fab.hidden { display: none; }',
    '.qa-banner { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483645; display: none; align-items: center; gap: 10px; max-width: calc(100vw - 24px); padding: 10px 14px; border-radius: 12px; background: #dc2626; color: #fff; font-size: 13px; font-weight: 600; box-shadow: 0 10px 28px rgba(220,38,38,0.38); }',
    '.qa-banner.open { display: flex; }',
    '.qa-banner button { border: 1px solid rgba(255,255,255,0.55); background: rgba(255,255,255,0.16); color: #fff; border-radius: 8px; padding: 4px 10px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }',
    '.qa-backdrop { position: fixed; inset: 0; z-index: 2147483646; display: none; align-items: center; justify-content: center; padding: 14px; background: rgba(15,23,42,0.58); backdrop-filter: blur(2px); }',
    '.qa-backdrop.open { display: flex; }',
    '.qa-modal { width: 100%; max-width: 440px; max-height: 92vh; overflow-y: auto; background: #fff; color: #0f172a; border-radius: 16px; padding: 16px; box-shadow: 0 20px 50px rgba(15,23,42,0.35); }',
    '.qa-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }',
    '.qa-title { font-size: 16px; font-weight: 800; margin: 0; }',
    '.qa-close { border: 0; background: transparent; color: #64748b; font-size: 20px; line-height: 1; cursor: pointer; padding: 4px; }',
    '.qa-preview-wrap { position: relative; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #f8fafc; margin-bottom: 12px; min-height: 110px; display: flex; align-items: center; justify-content: center; }',
    '.qa-preview-wrap img { display: block; width: 100%; max-height: 190px; object-fit: contain; background: #0f172a; }',
    '.qa-preview-loading { font-size: 12px; color: #64748b; padding: 24px 12px; }',
    '.qa-target-meta { font-size: 11px; color: #475569; background: #f1f5f9; border-radius: 8px; padding: 6px 8px; margin-bottom: 12px; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
    '.qa-cats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }',
    '.qa-cat { border: 1.5px solid #cbd5e1; background: #fff; color: #1e293b; border-radius: 10px; padding: 8px 10px; font-size: 12.5px; font-weight: 600; cursor: pointer; text-align: left; transition: all .12s ease; }',
    '.qa-cat.active { border-color: #dc2626; background: #fef2f2; color: #991b1b; }',
    '.qa-note { width: 100%; min-height: 68px; padding: 9px 10px; border: 1.5px solid #cbd5e1; border-radius: 10px; font: inherit; font-size: 13px; resize: vertical; margin-bottom: 12px; color: #0f172a; }',
    '.qa-note:focus { outline: none; border-color: #77b748; }',
    '.qa-actions { display: flex; justify-content: flex-end; gap: 8px; }',
    '.qa-btn { border: 0; border-radius: 10px; padding: 9px 14px; font-size: 13px; font-weight: 700; cursor: pointer; }',
    '.qa-btn-cancel { background: #e2e8f0; color: #334155; }',
    '.qa-btn-send { background: #77b748; color: #fff; }',
    '.qa-btn-send:disabled { opacity: 0.55; cursor: not-allowed; }',
    '.qa-toast { position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%); z-index: 2147483647; padding: 10px 16px; border-radius: 10px; background: #0f172a; color: #fff; font-size: 13px; font-weight: 600; box-shadow: 0 8px 24px rgba(15,23,42,0.3); opacity: 0; pointer-events: none; transition: opacity .2s ease; max-width: calc(100vw - 32px); text-align: center; }',
    '.qa-toast.show { opacity: 1; }',
    '.qa-toast.success { background: #15803d; }',
    '.qa-toast.warn { background: #b45309; }'
  ].join('\n');

  var toastTimer = null;
  function showToast(msg, kind) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = 'qa-toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.className = 'qa-toast';
    }, 3400);
  }

  function startPicking() {
    if (isPicking) return;
    isPicking = true;
    fabBtn.classList.add('hidden');
    pickBanner.classList.add('open');
    document.documentElement.style.cursor = 'crosshair';
    // Підвантажуємо html2canvas заздалегідь, поки користувач обирає точку
    loadHtml2Canvas();
  }

  function stopPicking() {
    if (!isPicking) return;
    isPicking = false;
    pickBanner.classList.remove('open');
    document.documentElement.style.cursor = '';
    if (!modalBackdrop.classList.contains('open')) {
      fabBtn.classList.remove('hidden');
    }
  }

  function openModal(capture) {
    activeCapture = capture;
    selectedCategory = CATEGORIES[1].label;
    var previewImg = shadow.getElementById('qa-preview-img');
    var previewLoading = shadow.getElementById('qa-preview-loading');
    var targetMeta = shadow.getElementById('qa-target-meta');
    var noteInput = shadow.getElementById('qa-note');
    var sendBtn = shadow.getElementById('qa-send');

    noteInput.value = '';
    previewImg.style.display = 'none';
    previewImg.src = '';
    previewLoading.style.display = 'block';
    previewLoading.textContent = 'Робимо знімок екрана…';
    sendBtn.disabled = false;
    sendBtn.textContent = 'Надіслати';

    var elInfo = capture.element;
    targetMeta.textContent = elInfo
      ? ('🎯 (' + capture.click.x + ', ' + capture.click.y + ') • ' + elInfo.selector + (elInfo.text ? ' — "' + elInfo.text.slice(0, 50) + '"' : ''))
      : ('🎯 (' + capture.click.x + ', ' + capture.click.y + ')');

    var catBtns = shadow.querySelectorAll('.qa-cat');
    catBtns.forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-label') === selectedCategory);
    });

    modalBackdrop.classList.add('open');

    capture.screenshotPromise.then(function (dataUrl) {
      if (activeCapture !== capture) return;
      capture.screenshotDataUrl = dataUrl;
      if (dataUrl) {
        previewImg.src = dataUrl;
        previewImg.style.display = 'block';
        previewLoading.style.display = 'none';
      } else {
        previewLoading.textContent = 'Не вдалося зняти скріншот (репорт все одно можна надіслати).';
      }
    });
  }

  function closeModal() {
    modalBackdrop.classList.remove('open');
    fabBtn.classList.remove('hidden');
    activeCapture = null;
  }

  function handlePickEvent(e) {
    if (!isPicking) return;
    // Дозволяємо натиснути «Скасувати» на нашому банері
    if (uiHost && (e.target === uiHost || uiHost.contains(e.target))) return;

    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();

    suppressNextClick = true;
    setTimeout(function () { suppressNextClick = false; }, 450);

    var clientX = Math.round(e.clientX);
    var clientY = Math.round(e.clientY);
    stopPicking();

    // Ховаємо хост на мить, щоб elementFromPoint і скріншот не бачили UI репортера
    uiHost.style.visibility = 'hidden';
    var pickedEl = document.elementFromPoint(clientX, clientY);
    var elInfo = describeElement(pickedEl);

    var capture = {
      ts: new Date().toISOString(),
      url: window.location.href,
      page: window.location.pathname + window.location.search + window.location.hash,
      title: document.title,
      userAgent: navigator.userAgent,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
        scrollX: Math.round(window.scrollX),
        scrollY: Math.round(window.scrollY)
      },
      click: {
        x: clientX,
        y: clientY,
        pageX: Math.round(clientX + window.scrollX),
        pageY: Math.round(clientY + window.scrollY)
      },
      element: elInfo,
      screenshotDataUrl: '',
      screenshotPromise: null
    };

    capture.screenshotPromise = captureScreenshot(clientX, clientY, elInfo ? elInfo.rect : null)
      .finally(function () {
        uiHost.style.visibility = 'visible';
      });

    // Повертаємо видимість одразу після початку скріншота для модалки
    setTimeout(function () {
      uiHost.style.visibility = 'visible';
      openModal(capture);
    }, 60);
  }

  function submitCurrentReport() {
    if (!activeCapture) return;
    var sendBtn = shadow.getElementById('qa-send');
    var noteInput = shadow.getElementById('qa-note');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Надсилання…';

    var capture = activeCapture;
    var waitShot = capture.screenshotDataUrl
      ? Promise.resolve(capture.screenshotDataUrl)
      : (capture.screenshotPromise || Promise.resolve(''));

    waitShot.then(function (dataUrl) {
      var payload = {
        ts: capture.ts,
        url: capture.url,
        page: capture.page,
        title: capture.title,
        category: selectedCategory,
        note: (noteInput.value || '').trim(),
        userAgent: capture.userAgent,
        viewport: capture.viewport,
        click: capture.click,
        element: capture.element,
        breadcrumbs: breadcrumbs.slice(-MAX_BREADCRUMBS),
        screenshotDataUrl: dataUrl || ''
      };

      return postReport(payload).then(function (res) {
        closeModal();
        var id = res && res.id ? ' (' + res.id + ')' : '';
        showToast('Баг-репорт збережено' + id, 'success');
      }).catch(function () {
        var q = readQueue();
        q.push(payload);
        writeQueue(q);
        closeModal();
        showToast('Немає звʼязку з сервером — збережено локально, надішлемо пізніше', 'warn');
      });
    });
  }

  function mountUI() {
    if (uiHost) return;
    uiHost = document.createElement('div');
    uiHost.id = 'qa-bridge-host';
    uiHost.setAttribute('data-qa-ignore', '1');
    shadow = uiHost.attachShadow({ mode: 'open' });

    var catsHtml = CATEGORIES.map(function (c) {
      return '<button type="button" class="qa-cat" data-label="' + c.label + '">' + c.label + '</button>';
    }).join('');

    shadow.innerHTML =
      '<style>' + STYLES + '</style>' +
      '<button type="button" class="qa-fab" id="qa-fab" title="Повідомити про баг (режим QA)">🐞 Баг</button>' +
      '<div class="qa-banner" id="qa-banner">' +
        '<span>🎯 Клікніть або торкніться проблемного місця</span>' +
        '<button type="button" id="qa-pick-cancel">Скасувати</button>' +
      '</div>' +
      '<div class="qa-backdrop" id="qa-backdrop">' +
        '<div class="qa-modal" role="dialog" aria-modal="true" aria-label="Повідомити про баг">' +
          '<div class="qa-header">' +
            '<h3 class="qa-title">🐞 Репорт багу</h3>' +
            '<button type="button" class="qa-close" id="qa-close" aria-label="Закрити">&times;</button>' +
          '</div>' +
          '<div class="qa-preview-wrap">' +
            '<span class="qa-preview-loading" id="qa-preview-loading">Робимо знімок…</span>' +
            '<img id="qa-preview-img" alt="Знімок екрана" style="display:none">' +
          '</div>' +
          '<div class="qa-target-meta" id="qa-target-meta"></div>' +
          '<div class="qa-cats">' + catsHtml + '</div>' +
          '<textarea class="qa-note" id="qa-note" placeholder="Коротка нотатка (необовʼязково)…"></textarea>' +
          '<div class="qa-actions">' +
            '<button type="button" class="qa-btn qa-btn-cancel" id="qa-cancel">Скасувати</button>' +
            '<button type="button" class="qa-btn qa-btn-send" id="qa-send">Надіслати</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="qa-toast" id="qa-toast"></div>';

    document.body.appendChild(uiHost);

    fabBtn = shadow.getElementById('qa-fab');
    pickBanner = shadow.getElementById('qa-banner');
    modalBackdrop = shadow.getElementById('qa-backdrop');
    toastEl = shadow.getElementById('qa-toast');

    fabBtn.addEventListener('click', startPicking);
    shadow.getElementById('qa-pick-cancel').addEventListener('click', stopPicking);
    shadow.getElementById('qa-close').addEventListener('click', closeModal);
    shadow.getElementById('qa-cancel').addEventListener('click', closeModal);
    shadow.getElementById('qa-send').addEventListener('click', submitCurrentReport);

    modalBackdrop.addEventListener('click', function (e) {
      if (e.target === modalBackdrop) closeModal();
    });

    shadow.querySelectorAll('.qa-cat').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedCategory = btn.getAttribute('data-label');
        shadow.querySelectorAll('.qa-cat').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    // Клік / тап у режимі прицілювання
    document.addEventListener('pointerdown', handlePickEvent, true);
    document.addEventListener('click', function (e) {
      if (!suppressNextClick) return;
      if (uiHost && (e.target === uiHost || uiHost.contains(e.target))) return;
      suppressNextClick = false;
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (isPicking) stopPicking();
        else if (modalBackdrop.classList.contains('open')) closeModal();
      }
    });

    flushPendingReports();
  }

  if (document.body) {
    mountUI();
  } else {
    document.addEventListener('DOMContentLoaded', mountUI);
  }
})();
