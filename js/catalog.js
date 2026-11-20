/*
 * Каталог книг: пошук (нормалізація, транслітерація, нечіткий), фільтри, сітка/список.
 * Працює з двома форматами даних:
 *   - старий:  [{ "author": "...", "title": "..." }]
 *   - v2:      { "schemaVersion": 2, "genres": [...], "books": [{ c, t, a, g, y, ci, cv, s, v }] }
 * Фільтри за жанром/роком, перемикач «сітка» та «лише з обкладинкою» з'являються
 * автоматично, коли в даних є відповідні поля.
 * Для тестів: books.html?data=data/v2-preview/catalog.json
 */
(() => {
	'use strict';

	const qs = new URLSearchParams(location.search);
	const DATA_URL = (() => {
		const p = qs.get('data');
		return p && /^data\/[\w\-\/]+\.json$/.test(p) ? p : 'data/catalog.json';
	})();
	const PAGE_SIZE = { list: 25, grid: 24 };

	// ---------- Нормалізація та транслітерація ----------
	const norm = (s) => String(s || '').toLowerCase()
		.replace(/[ʼ'’`ʹ]/g, '')
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.replace(/\s+/g, ' ').trim();

	const TRANSLIT = {
		а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z',
		и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
		р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
		щ: 'shch', ь: '', ю: 'iu', я: 'ia'
	};
	const toLatin = (s) => s.replace(/[а-щьюяєіїґ]/g, (c) => TRANSLIT[c] ?? c);
	// Згортання варіантів написання: Shevchenko / Schevchenko, Yurii / Iurii, Kh / H тощо
	const latinFold = (s) => s
		.replace(/shch|sch|sch/g, 'sh').replace(/kh/g, 'h').replace(/ts/g, 'c')
		.replace(/ia|ya/g, 'a').replace(/iu|yu/g, 'u').replace(/ie|ye/g, 'e')
		.replace(/y/g, 'i').replace(/w/g, 'v').replace(/x/g, 'ks').replace(/q/g, 'k')
		.replace(/(.)\1+/g, '$1');

	function lev1(a, b) { // true, якщо відстань Левенштейна ≤ 1
		if (Math.abs(a.length - b.length) > 1) return false;
		let i = 0, j = 0, edits = 0;
		while (i < a.length && j < b.length) {
			if (a[i] === b[j]) { i++; j++; continue; }
			if (++edits > 1) return false;
			if (a.length > b.length) i++;
			else if (a.length < b.length) j++;
			else { i++; j++; }
		}
		return edits + (a.length - i) + (b.length - j) <= 1;
	}

	// ---------- Стан ----------
	let books = [];
	let genres = [];
	let hasGenres = false, hasYears = false, hasCovers = false, hasPages = false;
	const state = {
		q: qs.get('q') || '',
		sort: qs.get('sort') || 'author-asc',
		page: Math.max(1, parseInt(qs.get('page'), 10) || 1),
		genre: qs.has('g') ? parseInt(qs.get('g'), 10) : null,
		decade: qs.get('dec') ? parseInt(qs.get('dec'), 10) : null,
		onlyCover: qs.get('cv') === '1',
		view: qs.get('view') === 'grid' ? 'grid' : (localStorage.getItem('catalog-view') || 'list')
	};
	let filtered = [];

	const $ = (id) => document.getElementById(id);
	const el = {
		table: $('table-container'), pag: $('pagination-controls'), search: $('search-box'),
		clear: $('clear-search'), sort: $('sort-filter'), count: $('catalog-count'),
		filters: $('filters-row'), genreChips: $('genre-chips'), decade: $('decade-filter'),
		cover: $('cover-filter'), coverWrap: $('cover-filter-wrap'), decadeWrap: $('decade-filter-wrap'),
		viewToggle: $('view-toggle'), reset: $('reset-filters')
	};
	const collator = new Intl.Collator('uk');
	const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;').replace(/'/g, '&#039;');

	// ---------- Завантаження ----------
	fetch(DATA_URL)
		.then((r) => { if (!r.ok) throw new Error('Catalog data not found'); return r.json(); })
		.then((data) => { prepare(data); init(); })
		.catch((err) => {
			console.error('Error loading catalog:', err);
			el.table.innerHTML = `
				<div class="p-8 text-center text-red-600 bg-red-50 rounded-lg">
					<p class="font-semibold">Не вдалося завантажити каталог книг.</p>
					<p class="text-sm mt-1 text-red-500">Спробуйте оновити сторінку пізніше.</p>
				</div>`;
			el.count.textContent = 'Помилка завантаження';
		});

	function prepare(data) {
		const raw = Array.isArray(data) ? data : data.books;
		genres = Array.isArray(data) ? [] : (data.genres || []);
		hasPages = !Array.isArray(data) && data.bookPages === true;
		books = raw.map((r) => {
			const b = Array.isArray(data)
				? { code: null, title: r.title || '', author: r.author || '' }
				: { code: r.c, title: r.t || '', author: r.a || '', series: r.s || '', volume: r.v || null,
					genre: Number.isInteger(r.g) ? r.g : null, year: r.y || null, city: r.ci || '', cover: !!r.cv };
			b.series = b.series || '';
			b._u = norm(`${b.author} ${b.title} ${b.series}`);
			b._l = latinFold(toLatin(b._u));
			b._words = b._u.split(' ');
			b._tk = norm(b.title); b._ak = norm(b.author);
			return b;
		});
		hasGenres = books.some((b) => b.genre !== null);
		hasYears = books.some((b) => b.year);
		hasCovers = books.some((b) => b.cover);
	}

	// ---------- Пошук і фільтри ----------
	function matches(b, tokens, fuzzy) {
		return tokens.every((t) => {
			if (/^[a-z0-9]+$/.test(t) && !/^\d+$/.test(t)) return b._l.includes(latinFold(t));
			if (b._u.includes(t)) return true;
			return fuzzy && t.length >= 5 && b._words.some((w) => lev1(w, t) || lev1(w.slice(0, t.length), t));
		});
	}

	function applyFilters() {
		const tokens = norm(state.q).split(' ').filter(Boolean);
		let list = books;
		if (hasGenres && state.genre !== null) list = list.filter((b) => b.genre === state.genre);
		if (hasYears && state.decade !== null) list = list.filter((b) => b.year && Math.floor(b.year / 10) * 10 === state.decade);
		if (hasCovers && state.onlyCover) list = list.filter((b) => b.cover);
		if (tokens.length) {
			let res = list.filter((b) => matches(b, tokens, false));
			if (!res.length) res = list.filter((b) => matches(b, tokens, true));
			list = res;
		}
		filtered = list.slice();
		const s = state.sort;
		filtered.sort((a, b) => {
			if (s === 'author-asc') return collator.compare(a.author, b.author) || collator.compare(a.title, b.title);
			if (s === 'author-desc') return collator.compare(b.author, a.author) || collator.compare(a.title, b.title);
			if (s === 'title-asc') return collator.compare(a.title, b.title);
			if (s === 'title-desc') return collator.compare(b.title, a.title);
			if (s === 'year-asc') return (a.year || 9999) - (b.year || 9999) || collator.compare(a.title, b.title);
			if (s === 'year-desc') return (b.year || 0) - (a.year || 0) || collator.compare(a.title, b.title);
			return 0;
		});
	}

	// ---------- Відображення ----------
	function placeholder(b) {
		let h = 0;
		for (const ch of (b.title + b.author)) h = (h * 31 + ch.charCodeAt(0)) % 360;
		return `<div class="w-full h-full flex items-center justify-center p-3 text-center text-sm font-semibold text-white" style="background:linear-gradient(135deg,hsl(${h},35%,38%),hsl(${(h + 40) % 360},40%,28%))">${esc(b.title.slice(0, 60))}</div>`;
	}

	function titleHtml(b) {
		const t = esc(b.title || '—');
		return hasPages && b.code ? `<a class="hover:underline hover:text-[#5c9435]" href="book/${esc(b.code)}.html">${t}</a>` : t;
	}

	function seriesLine(b) {
		if (!b.series && !b.volume) return '';
		const txt = b.series ? `${b.series}${b.volume ? `, кн. ${b.volume}` : ''}` : `кн. ${b.volume}`;
		return `<div class="text-xs text-slate-500 mt-0.5">Серія: ${esc(txt)}</div>`;
	}

	function meta(b) {
		const bits = [b.city, b.year].filter(Boolean).join(', ');
		return bits ? `<div class="text-xs text-slate-500 mt-0.5">${esc(bits)}</div>` : '';
	}

	function renderItems(slice, startIndex) {
		if (!slice.length) {
			el.table.innerHTML = `
				<div class="p-12 text-center text-slate-500">
					<p class="text-base font-semibold text-slate-700">Нічого не знайдено</p>
					<p class="text-sm text-slate-500 mt-1">Спробуйте змінити пошуковий запит, фільтри або перевірити написання. Можна шукати й латинкою, наприклад «Shevchenko».</p>
				</div>`;
			return;
		}
		if (state.view === 'grid' && hasCovers) {
			el.table.innerHTML = `<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 p-4">${slice.map((b) => `
				<div class="flex flex-col">
					<div class="aspect-[2/3] rounded-lg overflow-hidden shadow-sm border border-slate-200 bg-slate-100">
						${b.cover && b.code ? `<img src="images/covers/thumb/${esc(b.code)}.jpg" alt="${esc(b.title)}" loading="lazy" decoding="async" width="400" height="600" class="w-full h-full object-cover">` : placeholder(b)}
					</div>
					<div class="mt-2 text-sm font-semibold text-slate-900 leading-snug">${titleHtml(b)}</div>
					<div class="text-xs text-slate-600">${esc(b.author || '—')}</div>
					${meta(b)}
				</div>`).join('')}</div>`;
			return;
		}
		const rows = slice.map((b, i) => `
			<tr class="hover:bg-slate-50 transition border-b border-slate-100 last:border-b-0">
				<td class="px-5 py-3.5 text-xs font-mono text-slate-400 w-16 text-center select-none">${startIndex + i + 1}</td>
				<td class="px-5 py-3.5 font-semibold text-slate-900 text-sm whitespace-normal sm:w-1/3">${esc(b.author || '—')}</td>
				<td class="px-5 py-3.5 text-slate-700 text-sm whitespace-normal leading-relaxed">${titleHtml(b)}${seriesLine(b)}${meta(b)}</td>
			</tr>`).join('');
		el.table.innerHTML = `
			<div class="overflow-x-auto">
				<table class="min-w-full text-left">
					<thead class="bg-slate-100/80 border-b border-slate-200 text-xs uppercase font-semibold text-slate-600 tracking-wider">
						<tr><th class="px-5 py-3 w-16 text-center">#</th><th class="px-5 py-3 sm:w-1/3">Автор</th><th class="px-5 py-3">Назва книжки</th></tr>
					</thead>
					<tbody class="divide-y divide-slate-100">${rows}</tbody>
				</table>
			</div>`;
	}

	function renderPagination(totalPages) {
		if (filtered.length <= PAGE_SIZE[state.view]) {
			el.pag.innerHTML = `<span class="text-slate-500 text-xs">Показано ${filtered.length} з ${filtered.length} записів</span><span></span>`;
			return;
		}
		const first = state.page === 1, last = state.page === totalPages;
		const btn = (id, label, dis) => `<button id="${id}" class="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 ${dis ? 'btn-disabled' : ''}" ${dis ? 'disabled' : ''}>${label}</button>`;
		el.pag.innerHTML = `
			<div class="text-slate-500 text-xs">Сторінка <strong class="text-slate-800 font-semibold">${state.page}</strong> з <strong class="text-slate-800 font-semibold">${totalPages}</strong>
				<span class="ml-1 text-slate-400">(${filtered.length} знайдено)</span></div>
			<div class="flex items-center space-x-1">
				${btn('btn-first', '«', first)}${btn('btn-prev', '‹ Назад', first)}
				<span class="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-emerald-50 border border-emerald-300 rounded">${state.page}</span>
				${btn('btn-next', 'Вперед ›', last)}${btn('btn-last', '»', last)}
			</div>`;
		const go = (p) => { state.page = p; render(); el.table.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
		$('btn-first')?.addEventListener('click', () => go(1));
		$('btn-prev')?.addEventListener('click', () => go(Math.max(1, state.page - 1)));
		$('btn-next')?.addEventListener('click', () => go(Math.min(totalPages, state.page + 1)));
		$('btn-last')?.addEventListener('click', () => go(totalPages));
	}

	function syncUrl() {
		const p = new URLSearchParams();
		if (state.q) p.set('q', state.q);
		if (state.sort !== 'author-asc') p.set('sort', state.sort);
		if (state.genre !== null) p.set('g', state.genre);
		if (state.decade !== null) p.set('dec', state.decade);
		if (state.onlyCover) p.set('cv', '1');
		if (state.view === 'grid') p.set('view', 'grid');
		if (state.page > 1) p.set('page', state.page);
		if (qs.get('data')) p.set('data', qs.get('data'));
		if (qs.get('preview')) p.set('preview', qs.get('preview'));
		const s = p.toString();
		history.replaceState(null, '', s ? `?${s}` : location.pathname);
	}

	function renderGenreChips() {
		if (!hasGenres) return;
		const chip = (label, val) => {
			const on = state.genre === val;
			return `<button type="button" data-g="${val === null ? '' : val}" aria-pressed="${on}" class="px-3 py-1 rounded-full border text-xs font-medium ${on ? 'bg-[#77b748] text-white border-[#77b748]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">${esc(label)}</button>`;
		};
		el.genreChips.innerHTML = chip('Усі жанри', null) + genres.map((g, i) => chip(g, i)).join('');
	}

	function render() {
		applyFilters();
		const size = PAGE_SIZE[state.view];
		const totalPages = Math.max(1, Math.ceil(filtered.length / size));
		if (state.page > totalPages) state.page = totalPages;
		const start = (state.page - 1) * size;
		el.count.textContent = `${filtered.length.toLocaleString('uk-UA')} книг`;
		el.clear.classList.toggle('hidden', !state.q);
		renderItems(filtered.slice(start, start + size), start);
		renderPagination(totalPages);
		renderGenreChips();
		if (el.viewToggle) {
			el.viewToggle.querySelectorAll('button').forEach((b) => {
				const on = b.dataset.view === state.view;
				b.setAttribute('aria-pressed', on);
				b.classList.toggle('bg-[#77b748]', on);
				b.classList.toggle('text-white', on);
				b.classList.toggle('bg-white', !on);
			});
		}
		syncUrl();
	}

	// ---------- Ініціалізація ----------
	function init() {
		el.search.value = state.q;
		if (hasYears) {
			['year-asc|Сортувати: Рік (старіші)', 'year-desc|Сортувати: Рік (новіші)'].forEach((s) => {
				const [v, l] = s.split('|');
				el.sort.insertAdjacentHTML('beforeend', `<option value="${v}">${l}</option>`);
			});
			const decades = [...new Set(books.filter((b) => b.year).map((b) => Math.floor(b.year / 10) * 10))].sort();
			el.decade.innerHTML = '<option value="">Усі десятиліття</option>' + decades.map((d) => `<option value="${d}">${d}-ті</option>`).join('');
			el.decade.value = state.decade ?? '';
			el.decadeWrap.classList.remove('hidden');
		}
		el.sort.value = [...el.sort.options].some((o) => o.value === state.sort) ? state.sort : 'author-asc';
		state.sort = el.sort.value;
		if (hasCovers) { el.coverWrap.classList.remove('hidden'); el.cover.checked = state.onlyCover; el.viewToggle.classList.remove('hidden'); }
		else state.view = 'list';
		if (hasGenres || hasYears || hasCovers) el.filters.classList.remove('hidden');

		let timer;
		el.search.addEventListener('input', () => {
			clearTimeout(timer);
			timer = setTimeout(() => { state.q = el.search.value.trim(); state.page = 1; render(); }, 120);
		});
		el.clear.addEventListener('click', () => { el.search.value = ''; state.q = ''; state.page = 1; render(); el.search.focus(); });
		el.sort.addEventListener('change', () => { state.sort = el.sort.value; state.page = 1; render(); });
		el.genreChips?.addEventListener('click', (e) => {
			const b = e.target.closest('button[data-g]');
			if (!b) return;
			state.genre = b.dataset.g === '' ? null : parseInt(b.dataset.g, 10);
			state.page = 1; render();
		});
		el.decade?.addEventListener('change', () => { state.decade = el.decade.value ? parseInt(el.decade.value, 10) : null; state.page = 1; render(); });
		el.cover?.addEventListener('change', () => { state.onlyCover = el.cover.checked; state.page = 1; render(); });
		el.viewToggle?.addEventListener('click', (e) => {
			const b = e.target.closest('button[data-view]');
			if (!b) return;
			state.view = b.dataset.view; localStorage.setItem('catalog-view', state.view); state.page = 1; render();
		});
		el.reset?.addEventListener('click', () => {
			Object.assign(state, { q: '', genre: null, decade: null, onlyCover: false, page: 1 });
			el.search.value = ''; if (el.decade) el.decade.value = ''; if (el.cover) el.cover.checked = false;
			render();
		});
		render();
	}
})();
