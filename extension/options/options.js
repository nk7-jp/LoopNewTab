'use strict';

(async () => {
	const $ = (id) => document.getElementById(id);
	let s = await lntLoad();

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
		$('saved').textContent = '…';
		saveTimer = setTimeout(async () => {
			await lntSave(s);
			$('saved').textContent = '保存しました';
		}, 300);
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
		});
	}

	// 位置を選ぶ 3×3
	for (const p of document.querySelectorAll('[data-pos-k]')) {
		for (const [v, label] of LNT_POSITIONS) {
			const b = document.createElement('button');
			b.type = 'button';
			b.dataset.v = v;
			b.title = label;
			b.setAttribute('aria-label', label);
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
		$('grantState').textContent = ok ? `✓ ${o.replace('/*', '')} は許可済み` : `${o.replace('/*', '')} はまだ許可されていません`;
	};
	$('grant').addEventListener('click', async () => {
		const o = listOrigin();
		if (!o) { $('grantState').textContent = '先に URL を入れてください'; return; }
		try { await chrome.permissions.request({ origins: [o] }); } catch (e) { $('grantState').textContent = String(e.message || e); return; }
		grantState();
	});
	$('testList').addEventListener('click', async () => {
		const url = get('bg.server.listUrl');
		if (!url) { $('grantState').textContent = '先に URL を入れてください'; return; }
		$('grantState').textContent = '読み込み中…';
		try {
			const auth = get('bg.server.auth');
			const res = await fetch(url, { headers: auth ? { Authorization: auth } : {}, cache: 'no-cache', credentials: 'omit' });
			if (!res.ok) throw new Error('HTTP ' + res.status);
			const urls = lntParseVideoList(await res.json(), res.url || url);
			await chrome.storage.local.remove('serverList'); // 次に開くタブで読み直す
			$('grantState').textContent = urls.length ? `✓ 動画 ${urls.length} 本が見つかりました` : '一覧は読めましたが、動画が0本でした（JSON の形を確認）';
		} catch (e) {
			const granted = listOrigin() && await chrome.permissions.contains({ origins: [listOrigin()] });
			$('grantState').textContent = `読めませんでした：${e.message || e}` + (granted ? '' : '（先にアクセスを許可してください）');
		}
	});
	const cacheState = async () => {
		try {
			const n = (await (await caches.open('lnt-videos-v1')).keys()).length;
			const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
			$('cacheState').textContent = `いま ${n} 本` + (est ? `（約 ${Math.round(est.usage / 1048576)} MB）` : '');
		} catch (_) { $('cacheState').textContent = ''; }
	};
	$('clearCache').addEventListener('click', async () => {
		await caches.delete('lnt-videos-v1');
		await chrome.storage.local.remove(['serverList', 'lastFill']);
		cacheState();
	});

	// ---------- 天気の地点 ----------
	const placeNow = () => { $('placeNow').textContent = s.weather.place ? s.weather.place.name : '未設定'; };
	const searchPlace = async () => {
		const q = $('placeQ').value.trim();
		const list = $('placeList');
		list.textContent = '';
		if (!q) return;
		list.innerHTML = '<li class="state">探しています…</li>';
		try {
			const p = new URLSearchParams({ name: q, count: '10', language: 'ja', format: 'json' });
			const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + p, { credentials: 'omit' });
			const data = await res.json();
			list.textContent = '';
			const results = data.results || [];
			if (!results.length) { list.innerHTML = '<li class="state">見つかりませんでした。別の書き方（ひらがな・ローマ字・市の名前）で試してください。</li>'; return; }
			for (const r of results) {
				const li = document.createElement('li');
				const b = document.createElement('button');
				b.type = 'button';
				const area = [r.admin1, r.country].filter(Boolean).join('、');
				b.textContent = `${r.name}（${area}）`;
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
			list.innerHTML = '';
			const li = document.createElement('li');
			li.className = 'state';
			li.textContent = '探せませんでした：' + (e.message || e);
			list.append(li);
		}
	};
	$('placeSearch').addEventListener('click', searchPlace);
	$('placeQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });

	const geoShow = async () => {
		const { geo } = await chrome.storage.local.get('geo');
		$('geoState').textContent = geo ? `最後に取った位置：${geo.lat}, ${geo.lon}（${new Date(geo.at).toLocaleString('ja-JP')}）` : 'まだ取っていません';
	};
	$('geoBtn').addEventListener('click', () => {
		$('geoState').textContent = '取っています…';
		navigator.geolocation.getCurrentPosition(async (pos) => {
			await chrome.storage.local.set({ geo: { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3), at: Date.now() } });
			await chrome.storage.local.remove('weatherCache');
			geoShow();
		}, (err) => {
			$('geoState').textContent = '取れませんでした：' + (err.code === 1 ? '位置情報が許可されていません' : err.message);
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
			grip.title = 'ドラッグして並べ替え';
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
				btn('↑', '上へ', () => { if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderShortcuts(); save(); } }),
				btn('↓', '下へ', () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderShortcuts(); save(); } }),
				btn('✕', '消す', () => { items.splice(i, 1); renderShortcuts(); save(); }),
			);
			li.append(grip, prev, mk('t', 'title', '名前'), mk('u', 'url', 'https://…', 'url'), mk('i', 'icon', 'アイコン画像の URL（任意）', 'url'), acts);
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
			fill();
			save();
			$('saved').textContent = '読み込みました';
		} catch (err) {
			alert('読み込めませんでした：' + (err.message || err));
		}
	});
	$('reset').addEventListener('click', async () => {
		if (!confirm('すべての設定を初期状態に戻します。よろしいですか？')) return;
		s = lntClone(LNT_DEFAULTS);
		fill();
		save();
	});

	$('ver').textContent = 'v' + chrome.runtime.getManifest().version;
	fill();
	grantState();
	cacheState();
	geoShow();
})();
