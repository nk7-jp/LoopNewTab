'use strict';

(async () => {
	const $ = (id) => document.getElementById(id);
	let s = await lntLoad();
	await lntI18nInit(s.general.lang);
	document.title = t('optTitle');
	lntApplyI18n();

	// 言語の選択肢
	for (const [v, label] of LNT_LANGS) {
		const o = document.createElement('option');
		o.value = v;
		o.textContent = label;
		$('lang').append(o);
	}
	const POS_KEYS = {
		'top-left': 'posTopLeft', 'top-center': 'posTopCenter', 'top-right': 'posTopRight',
		'middle-left': 'posMiddleLeft', center: 'posCenter', 'middle-right': 'posMiddleRight',
		'bottom-left': 'posBottomLeft', 'bottom-center': 'posBottomCenter', 'bottom-right': 'posBottomRight',
	};

	const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), s);
	const set = (path, v) => {
		const keys = path.split('.');
		const last = keys.pop();
		keys.reduce((o, k) => o[k], s)[last] = v;
	};

	// ---------- 保存（入力するたびに少し待って保存） ----------
	let saveTimer = 0;
	const save = () => {
		clearTimeout(saveTimer);
		$('saved').textContent = t('saving');
		saveTimer = setTimeout(async () => {
			try {
				await lntSave(s);
				$('saved').textContent = t('saved');
			} catch (e) {
				$('saved').textContent = t('saveFail', e.message || e);
			}
		}, 600);
	};

	// ---------- data-k の入力欄をつなぐ ----------
	const inputs = [...document.querySelectorAll('[data-k]')];
	const fill = () => {
		for (const el of inputs) {
			const v = get(el.dataset.k);
			if (el.type === 'checkbox') el.checked = !!v;
			else if (el.type === 'radio') el.checked = el.value === v;
			else el.value = v ?? '';
		}
		for (const o of document.querySelectorAll('[data-o]')) o.value = get(o.dataset.o);
		for (const p of document.querySelectorAll('[data-pos-k]')) {
			for (const b of p.children) b.setAttribute('aria-pressed', String(b.dataset.v === get(p.dataset.posK)));
		}
		for (const b of $('weights').children) b.setAttribute('aria-pressed', String(+b.dataset.v === s.clock.weight));
		showHide();
		placeNow();
		renderShortcuts();
	};
	const showHide = () => {
		for (const el of document.querySelectorAll('[data-show]')) {
			const [k, v] = el.dataset.show.split('=');
			el.hidden = v === undefined ? !get(k) : get(k) !== v;
		}
	};
	for (const el of inputs) {
		el.addEventListener(el.type === 'checkbox' || el.type === 'radio' ? 'change' : 'input', () => {
			const k = el.dataset.k;
			let v;
			if (el.type === 'checkbox') v = el.checked;
			else if (el.type === 'radio') { if (!el.checked) return; v = el.value; }
			else if (el.type === 'number' || el.type === 'range') { v = Number(el.value); if (!Number.isFinite(v)) return; }
			else v = el.value.trim() === '' ? '' : el.value;
			set(k, v);
			const o = document.querySelector(`[data-o="${k}"]`);
			if (o) o.value = v;
			showHide();
			if (k === 'bg.server.listUrl') grantState();
			save();
			if (k === 'general.lang') relabel();
		});
	}

	// 位置を選ぶ 3×3
	for (const p of document.querySelectorAll('[data-pos-k]')) {
		for (const v of LNT_POSITIONS) {
			const b = document.createElement('button');
			b.type = 'button';
			b.dataset.v = v;
			b.dataset.i18nTitle = POS_KEYS[v];
			b.addEventListener('click', () => {
				set(p.dataset.posK, v);
				for (const x of p.children) x.setAttribute('aria-pressed', String(x === b));
				save();
			});
			p.append(b);
		}
	}

	// ---------- 自分のサーバー ----------
	const listOrigin = () => {
		try { return lntOriginPattern(get('bg.server.listUrl')); } catch (_) { return ''; }
	};
	const grantState = async () => {
		const o = listOrigin();
		if (!o) { $('grantState').textContent = ''; return; }
		const ok = await chrome.permissions.contains({ origins: [o] });
		$('grantState').textContent = t(ok ? 'granted' : 'notGranted', o.replace('/*', ''));
	};
	$('grant').addEventListener('click', async () => {
		const o = listOrigin();
		if (!o) { $('grantState').textContent = t('needUrl'); return; }
		try { await chrome.permissions.request({ origins: [o] }); } catch (e) { $('grantState').textContent = String(e.message || e); return; }
		grantState();
	});
	$('testList').addEventListener('click', async () => {
		const url = get('bg.server.listUrl');
		if (!url) { $('grantState').textContent = t('needUrl'); return; }
		$('grantState').textContent = t('loading');
		try {
			const auth = get('bg.server.auth');
			const res = await fetch(url, { headers: auth ? { Authorization: auth } : {}, cache: 'no-cache', credentials: 'omit' });
			if (!res.ok) throw new Error('HTTP ' + res.status);
			const urls = lntParseVideoList(await res.json(), res.url || url);
			await chrome.storage.local.remove('serverList'); // 次に開くタブで読み直す
			$('grantState').textContent = urls.length ? t('foundVideos', urls.length) : t('zeroVideos');
		} catch (e) {
			const granted = listOrigin() && await chrome.permissions.contains({ origins: [listOrigin()] });
			$('grantState').textContent = t('readFail', e.message || e) + (granted ? '' : t('grantFirst'));
		}
	});
	const cacheState = async () => {
		try {
			const n = (await (await caches.open('lnt-videos-v1')).keys()).length;
			const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
			$('cacheState').textContent = t('cacheNow', n) + (est ? t('cacheMB', Math.round(est.usage / 1048576)) : '');
		} catch (_) { $('cacheState').textContent = ''; }
	};
	$('clearCache').addEventListener('click', async () => {
		await caches.delete('lnt-videos-v1');
		await chrome.storage.local.remove(['serverList', 'lastFill']);
		cacheState();
	});

	// ---------- 天気の地点 ----------
	const placeNow = () => { $('placeNow').textContent = s.weather.place ? s.weather.place.name : t('wUnset'); };
	const searchPlace = async () => {
		const q = $('placeQ').value.trim();
		const list = $('placeList');
		list.textContent = '';
		if (!q) return;
		const msgLi = (text) => { list.textContent = ''; const li = document.createElement('li'); li.className = 'state'; li.textContent = text; list.append(li); };
		msgLi(t('wSearching'));
		try {
			const p = new URLSearchParams({ name: q, count: '10', language: LNT_LANG.slice(0, 2), format: 'json' });
			const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + p, { credentials: 'omit' });
			const data = await res.json();
			list.textContent = '';
			const results = data.results || [];
			if (!results.length) { msgLi(t('wNotFound')); return; }
			for (const r of results) {
				const li = document.createElement('li');
				const b = document.createElement('button');
				b.type = 'button';
				const area = [r.admin1, r.country].filter(Boolean).join(', ');
				b.textContent = `${r.name} (${area})`;
				b.addEventListener('click', () => {
					s.weather.place = { name: r.name, lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3) };
					list.textContent = '';
					placeNow();
					save();
				});
				li.append(b);
				list.append(li);
			}
		} catch (e) {
			msgLi(t('wSearchFail', e.message || e));
		}
	};
	$('placeSearch').addEventListener('click', searchPlace);
	$('placeQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });

	const geoShow = async () => {
		const { geo } = await chrome.storage.local.get('geo');
		$('geoState').textContent = geo ? t('geoLast', `${geo.lat}, ${geo.lon}`, new Date(geo.at).toLocaleString(lntLocaleTag())) : t('geoNone');
	};
	$('geoBtn').addEventListener('click', () => {
		$('geoState').textContent = t('geoGetting');
		navigator.geolocation.getCurrentPosition(async (pos) => {
			await chrome.storage.local.set({ geo: { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3), at: Date.now() } });
			await chrome.storage.local.remove('weatherCache');
			geoShow();
		}, (err) => {
			$('geoState').textContent = t('geoFail', err.code === 1 ? t('geoDenied') : err.message);
		}, { timeout: 10000 });
	});

	// ---------- ショートカット ----------
	const favicon = (url) => {
		try {
			const u = new URL(url);
			if (u.protocol === 'http:' || u.protocol === 'https:') return chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(u.href) + '&size=32';
		} catch (_) { /* 未入力など */ }
		return '';
	};
	let dragFrom = -1;
	const renderShortcuts = () => {
		const ol = $('scList');
		ol.textContent = '';
		const items = s.shortcuts.items;
		items.forEach((it, i) => {
			const li = document.createElement('li');
			li.draggable = false;
			const grip = document.createElement('span');
			grip.className = 'grip';
			grip.textContent = '⋮⋮';
			grip.title = t('scDrag');
			grip.addEventListener('mousedown', () => { li.draggable = true; });
			li.addEventListener('dragstart', (e) => { dragFrom = i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
			li.addEventListener('dragend', () => { li.draggable = false; li.classList.remove('drag'); });
			li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
			li.addEventListener('dragleave', () => li.classList.remove('over'));
			li.addEventListener('drop', (e) => {
				e.preventDefault();
				li.classList.remove('over');
				if (dragFrom < 0 || dragFrom === i) return;
				const [m] = items.splice(dragFrom, 1);
				items.splice(i, 0, m);
				dragFrom = -1;
				renderShortcuts();
				save();
			});

			const prev = document.createElement('span');
			prev.className = 'prev';
			const img = document.createElement('img');
			img.alt = '';
			const setPrev = () => {
				const src = it.icon || favicon(it.url);
				img.hidden = !src;
				if (src) img.src = src;
			};
			setPrev();
			prev.append(img);

			const mk = (cls, key, ph, type = 'text') => {
				const inp = document.createElement('input');
				inp.type = type;
				inp.className = cls;
				inp.placeholder = ph;
				inp.value = it[key] || '';
				inp.addEventListener('input', () => { it[key] = inp.value.trim(); setPrev(); save(); });
				return inp;
			};
			const acts = document.createElement('span');
			acts.className = 'acts';
			const btn = (t, title, fn) => {
				const b = document.createElement('button');
				b.type = 'button';
				b.textContent = t;
				b.title = title;
				b.addEventListener('click', fn);
				return b;
			};
			acts.append(
				btn('↑', t('scUp'), () => { if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderShortcuts(); save(); } }),
				btn('↓', t('scDown'), () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderShortcuts(); save(); } }),
				btn('✕', t('scDelete'), () => { items.splice(i, 1); renderShortcuts(); save(); }),
			);
			li.append(grip, prev, mk('t', 'title', t('scName')), mk('u', 'url', 'https://…', 'url'), mk('i', 'icon', t('scIconPh'), 'url'), acts);
			ol.append(li);
		});
	};
	$('scAdd').addEventListener('click', () => {
		s.shortcuts.items.push({ title: '', url: '', icon: '' });
		renderShortcuts();
		const last = $('scList').lastElementChild;
		last?.querySelector('input.t')?.focus();
	});

	// ---------- 書き出し・読み込み ----------
	$('export').addEventListener('click', () => {
		const out = lntClone(s);
		out.bg.server.auth = '';
		const blob = new Blob([JSON.stringify({ app: 'LoopNewTab', version: 1, settings: out }, null, 2)], { type: 'application/json' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = 'loopnewtab-settings.json';
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});
	$('import').addEventListener('change', async (e) => {
		const f = e.target.files[0];
		e.target.value = '';
		if (!f) return;
		try {
			const j = JSON.parse(await f.text());
			const auth = s.bg.server.auth;
			s = lntMerge(LNT_DEFAULTS, j.settings || j);
			if (!s.bg.server.auth) s.bg.server.auth = auth; // 認証は書き出さないので、今の値を残す
			await relabel();
			fill();
			save();
			$('saved').textContent = t('loaded');
		} catch (err) {
			alert(t('importFail', err.message || err));
		}
	});
	$('reset').addEventListener('click', async () => {
		if (!confirm(t('resetConfirm'))) return;
		s = lntClone(LNT_DEFAULTS);
		await relabel();
		fill();
		save();
	});

	// ---------- 時計の太さ ----------
	for (const w of [100, 200, 300, 400, 500, 600, 700, 800]) {
		const b = document.createElement('button');
		b.type = 'button';
		b.dataset.v = w;
		b.dataset.i18n = 'wt' + w;
		b.style.fontWeight = w;
		b.addEventListener('click', () => {
			s.clock.weight = w;
			for (const x of $('weights').children) x.setAttribute('aria-pressed', String(x === b));
			save();
		});
		$('weights').append(b);
	}

	// ---------- アカウントで共有 ----------
	$('sync').checked = (await lntArea()) === 'sync';
	$('sync').addEventListener('change', async () => {
		clearTimeout(saveTimer);
		const before = JSON.stringify(s);
		try {
			s = await lntSetSync($('sync').checked, s);
			if (JSON.stringify(s) !== before) {
				await relabel();
				fill();
				$('saved').textContent = t('syncOnLoaded');
			} else {
				$('saved').textContent = t('saved');
			}
		} catch (e) {
			$('saved').textContent = t('saveFail', e.message || e);
		}
	});

	// 言語を変えたら、画面の文言を入れ直す
	const relabel = async () => {
		await lntI18nInit(s.general.lang);
		document.title = t('optTitle');
		lntApplyI18n();
		placeNow();
		renderShortcuts();
		grantState();
		cacheState();
		geoShow();
	};

	$('ver').textContent = 'v' + chrome.runtime.getManifest().version;
	lntApplyI18n();
	fill();
	grantState();
	cacheState();
	geoShow();
})();
