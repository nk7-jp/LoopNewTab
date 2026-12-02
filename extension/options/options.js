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
		scLoad();
		favPreview();
	};
	const showHide = () => {
		for (const el of document.querySelectorAll('[data-show]')) {
			const [k, v] = el.dataset.show.split('=');
			el.hidden = v === undefined ? !get(k) : get(k) !== v;
		}
		for (const el of document.querySelectorAll('[data-show-not]')) {
			const [k, v] = el.dataset.showNot.split('=');
			el.hidden = get(k) === v;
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
	// 普通は s.shortcuts.items を編集する。ブックマーク同期がオンなら、フォルダの中身を直接編集する
	const favicon = (url) => {
		try {
			const u = new URL(url);
			if (u.protocol === 'http:' || u.protocol === 'https:') return chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(u.href) + '&size=32';
		} catch (_) { /* 未入力など */ }
		return '';
	};
	const validUrl = (v) => { try { const u = new URL(v); return /^(https?|ftp|file|chrome|edge|about):$/.test(u.protocol) ? u.href : ''; } catch (_) { return ''; } };
	let bm = { active: false, folderId: '1', items: [] };
	let pending = []; // ブックマーク同期中に「追加」した、URL がまだのもの

	const scLoad = async () => {
		const on = s.shortcuts.bookmarks.on;
		$('bmOn').checked = on;
		$('bmBox').hidden = !on;
		const avail = on && await lntBmAvailable();
		$('bmPermRow').hidden = !on || avail;
		$('bmMain').hidden = !avail;
		bm.active = avail;
		if (avail) {
			try {
				const r = await lntBmItems(s.shortcuts);
				bm.folderId = r.folderId;
				bm.items = r.items;
				const sel = $('bmFolder');
				sel.textContent = '';
				for (const f of await lntBmFolders()) {
					const o = document.createElement('option');
					o.value = f.id;
					o.textContent = '　'.repeat(f.depth) + (f.title || '—');
					sel.append(o);
				}
				sel.value = bm.folderId;
			} catch (e) {
				$('bmState').textContent = String(e.message || e);
			}
		}
		renderShortcuts();
	};

	// 入力中にブックマークが変わっても、書いている欄は消さない（書き終わってから読み直す）
	let scDirty = false;
	const typing = () => document.activeElement?.tagName === 'INPUT' && $('scList').contains(document.activeElement);
	const scRefresh = () => {
		if (typing()) { scDirty = true; return; }
		scLoad();
	};
	$('scList').addEventListener('focusout', () => setTimeout(() => {
		if (scDirty && !typing()) { scDirty = false; scLoad(); }
	}, 0));

	// 並べ替え（i 番目を j 番目へ）
	const scMove = async (i, j) => {
		if (bm.active) {
			const a = bm.items[i], b = bm.items[j];
			if (!a || !b || a.id == null || b.id == null) return;
			await chrome.bookmarks.move(a.id, { parentId: bm.folderId, index: b.index + (a.index < b.index ? 1 : 0) });
			return; // 画面はブックマークの変更を受けて描き直す
		}
		const items = s.shortcuts.items;
		const [m] = items.splice(i, 1);
		items.splice(j, 0, m);
		renderShortcuts();
		save();
	};
	const scDelete = async (i) => {
		if (bm.active) {
			const it = bm.items[i];
			if (it.id == null) { pending.splice(pending.indexOf(it), 1); renderShortcuts(); return; }
			await chrome.bookmarks.remove(it.id);
			return;
		}
		s.shortcuts.items.splice(i, 1);
		renderShortcuts();
		save();
	};

	let dragFrom = -1;
	const renderShortcuts = () => {
		const ol = $('scList');
		ol.textContent = '';
		const items = bm.active ? bm.items.concat(pending) : s.shortcuts.items;
		if (bm.active) bm.items = items.slice(0, bm.items.length);
		items.forEach((it, i) => {
			const isPending = bm.active && it.id == null;
			const li = document.createElement('li');
			if (isPending) li.className = 'pending';
			li.draggable = false;
			const grip = document.createElement('span');
			grip.className = 'grip';
			grip.textContent = '⋮⋮';
			grip.title = t('scDrag');
			grip.addEventListener('mousedown', () => { li.draggable = !isPending; });
			li.addEventListener('dragstart', (e) => { dragFrom = i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
			li.addEventListener('dragend', () => { li.draggable = false; li.classList.remove('drag'); });
			li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
			li.addEventListener('dragleave', () => li.classList.remove('over'));
			li.addEventListener('drop', (e) => {
				e.preventDefault();
				li.classList.remove('over');
				if (dragFrom < 0 || dragFrom === i || isPending) return;
				const from = dragFrom;
				dragFrom = -1;
				scMove(from, i).catch((err) => { $('bmState').textContent = String(err.message || err); });
			});

			const prev = document.createElement('span');
			prev.className = 'prev';
			const img = document.createElement('img');
			img.alt = '';
			const setPrev = () => {
				if (it.folder) {
					const look = s.shortcuts.folderIcons[it.title] || {};
					img.hidden = true;
					prev.textContent = '';
					prev.style.background = look.color || '';
					prev.style.color = look.color ? '#fff' : '#333';
					if (look.svg) prev.append(lntPictSvg(look.svg, 'pict'));
					else prev.textContent = look.emoji || '📁';
					return;
				}
				prev.querySelector('svg.pict')?.remove();
				const lk = linkLook() || {};
				prev.style.background = lk.color || '';
				prev.style.color = lk.color ? '#fff' : '#333';
				if (lk.svg) { img.hidden = true; prev.prepend(lntPictSvg(lk.svg, 'pict')); return; }
				const src = it.icon || favicon(it.url);
				img.hidden = !src;
				if (src) img.src = src;
			};
			// リンクのピクトグラム：ブックマーク同期なら URL ごとの設定、手で作ったものは項目に持つ
			const linkLook = () => (bm.active ? (it.url && s.shortcuts.linkLooks[it.url]) || it.pendingLook : it.look);
			const setLook = (patch) => {
				const next = { ...(linkLook() || {}), ...patch };
				for (const k of Object.keys(next)) if (!next[k]) delete next[k];
				const has = Object.keys(next).length > 0;
				if (!bm.active) { if (has) it.look = next; else delete it.look; }
				else if (isPending || !it.url) it.pendingLook = has ? next : null;
				else if (has) s.shortcuts.linkLooks[it.url] = next;
				else delete s.shortcuts.linkLooks[it.url];
				setPrev();
				save();
			};
			setPrev();
			prev.append(img);

			const mk = (cls, key, ph, type = 'text') => {
				const inp = document.createElement('input');
				inp.type = type;
				inp.className = cls;
				inp.placeholder = ph;
				inp.value = it[key] || '';
				return inp;
			};
			const tIn = mk('t', 'title', t('scName'));
			const uIn = mk('u', 'url', 'https://…', 'url');
			const iIn = mk('i', 'icon', t('scIconPh'), 'url');

			if (!bm.active) {
				for (const [inp, key] of [[tIn, 'title'], [uIn, 'url'], [iIn, 'icon']]) {
					inp.addEventListener('input', () => { it[key] = inp.value.trim(); setPrev(); save(); });
				}
			} else {
				// 名前・URL はブックマークに、アイコンはこの拡張の設定に保存
				let titleTimer = 0;
				tIn.addEventListener('input', () => {
					it.title = tIn.value;
					if (isPending) return;
					clearTimeout(titleTimer);
					titleTimer = setTimeout(() => chrome.bookmarks.update(it.id, { title: it.title }).catch(() => {}), 400);
				});
				uIn.addEventListener('change', async () => {
					const url = validUrl(uIn.value.trim());
					if (!url) { uIn.setCustomValidity('URL'); uIn.reportValidity(); return; }
					uIn.setCustomValidity('');
					const old = it.url;
					it.url = url;
					setPrev();
					try {
						if (isPending) {
							pending.splice(pending.indexOf(it), 1);
							await chrome.bookmarks.create({ parentId: bm.folderId, title: it.title || '', url });
							if (it.icon) s.shortcuts.icons[url] = it.icon;
							if (it.pendingLook) s.shortcuts.linkLooks[url] = it.pendingLook;
							save();
						} else {
							await chrome.bookmarks.update(it.id, { url });
							if (old && s.shortcuts.icons[old]) { s.shortcuts.icons[url] = s.shortcuts.icons[old]; delete s.shortcuts.icons[old]; save(); }
							if (old && s.shortcuts.linkLooks[old]) { s.shortcuts.linkLooks[url] = s.shortcuts.linkLooks[old]; delete s.shortcuts.linkLooks[old]; save(); }
						}
					} catch (err) {
						$('bmState').textContent = String(err.message || err);
					}
				});
				iIn.addEventListener('input', () => {
					it.icon = iIn.value.trim();
					setPrev();
					if (isPending || !it.url) return;
					if (it.icon) s.shortcuts.icons[it.url] = it.icon; else delete s.shortcuts.icons[it.url];
					save();
				});
			}

			const acts = document.createElement('span');
			acts.className = 'acts';
			const btn = (txt, title, fn) => {
				const b = document.createElement('button');
				b.type = 'button';
				b.textContent = txt;
				b.title = title;
				b.addEventListener('click', () => Promise.resolve(fn()).catch((err) => { $('bmState').textContent = String(err.message || err); }));
				return b;
			};
			const last = (bm.active ? bm.items.length : items.length) - 1;
			acts.append(
				btn('↑', t('scUp'), () => { if (!isPending && i > 0) return scMove(i, i - 1); }),
				btn('↓', t('scDown'), () => { if (!isPending && i < last) return scMove(i, i + 1); }),
			);
			if (it.folder) {
				// フォルダは並べ替えだけ。中身や名前の編集はブックマークマネージャで
				tIn.readOnly = true;
				const open = document.createElement('button');
				open.type = 'button';
				open.className = 'u';
				open.textContent = t('bmEditShort');
				open.title = t('bmEditInManager');
				open.addEventListener('click', () => chrome.tabs.create({ url: 'chrome://bookmarks/?id=' + it.id }));
				// フォルダの見た目：絵文字と色（フォルダ名で保存するので、ほかの端末でも同じ）
				const look = document.createElement('span');
				look.className = 'i folder-look';
				const cur = s.shortcuts.folderIcons[it.title] || {};
				const em = document.createElement('input');
				em.type = 'text';
				em.className = 'emoji-mini';
				em.maxLength = 8;
				em.placeholder = '📁';
				em.title = t('folderEmoji');
				em.value = cur.emoji || '';
				const col = document.createElement('input');
				col.type = 'color';
				col.title = t('folderColor');
				col.value = cur.color || '#ffffff';
				const clr = document.createElement('button');
				clr.type = 'button';
				clr.textContent = '↺';
				clr.title = t('folderReset');
				const store = (patch) => {
					const next = { ...(s.shortcuts.folderIcons[it.title] || {}), ...patch };
					for (const k of Object.keys(next)) if (!next[k]) delete next[k];
					if (Object.keys(next).length) s.shortcuts.folderIcons[it.title] = next; else delete s.shortcuts.folderIcons[it.title];
					setPrev();
					save();
				};
				// 絵文字を入れたらアイコンは外す（どちらか一方）
				em.addEventListener('input', () => store({ emoji: em.value.trim(), icon: '', svg: '' }));
				col.addEventListener('input', () => store({ color: col.value }));
				const pick = document.createElement('button');
				pick.type = 'button';
				pick.className = 'pick';
				pick.title = t('iconPick');
				pick.append(cur.svg ? lntPictSvg(cur.svg, 'pict') : document.createTextNode('◎'));
				pick.addEventListener('click', () => openIconPicker((name, svg) => {
					em.value = '';
					pick.textContent = '';
					pick.append(lntPictSvg(svg, 'pict'));
					store({ icon: name, svg, emoji: '' });
				}));
				clr.addEventListener('click', () => { em.value = ''; col.value = '#ffffff'; pick.textContent = '◎'; store({ emoji: '', color: '', icon: '', svg: '' }); });
				look.append(pick, em, col, clr);
				li.append(grip, prev, tIn, open, look, acts);
			} else {
				acts.append(btn('✕', t('scDelete'), () => scDelete(i)));
				// アイコン画像の URL の横に、ピクトグラム（◎）と色、元に戻す（↺）
				const box = document.createElement('span');
				box.className = 'i look-box';
				iIn.classList.remove('i');
				const lk = linkLook() || {};
				const pick = document.createElement('button');
				pick.type = 'button';
				pick.className = 'pick';
				pick.title = t('iconPick');
				pick.append(lk.svg ? lntPictSvg(lk.svg, 'pict') : document.createTextNode('◎'));
				pick.addEventListener('click', () => openIconPicker((name, svg) => {
					pick.textContent = '';
					pick.append(lntPictSvg(svg, 'pict'));
					setLook({ icon: name, svg });
				}));
				const col = document.createElement('input');
				col.type = 'color';
				col.title = t('folderColor');
				col.value = lk.color || '#ffffff';
				col.addEventListener('input', () => setLook({ color: col.value }));
				const rst = document.createElement('button');
				rst.type = 'button';
				rst.textContent = '↺';
				rst.title = t('folderReset');
				rst.addEventListener('click', () => { pick.textContent = '◎'; col.value = '#ffffff'; setLook({ icon: '', svg: '', color: '' }); });
				box.append(iIn, pick, col, rst);
				li.append(grip, prev, tIn, uIn, box, acts);
			}
			ol.append(li);
		});
	};
	// ---------- アイコンを選ぶ（Lucide のピクトグラム） ----------
	let iconData = null; // { icons: {名前: SVGの中身}, tags: {名前: [語]}, ja: {日本語: 英語} }
	let iconCb = null;
	const POPULAR = ['graduation-cap', 'school', 'book-open', 'briefcase', 'building-2', 'store', 'code', 'terminal', 'server', 'database', 'cloud', 'globe', 'network', 'wifi', 'router', 'laptop', 'monitor', 'smartphone', 'settings', 'wrench',
		'motorbike', 'bike', 'car', 'route', 'map', 'map-pin', 'fuel', 'mountain', 'tent', 'plane', 'train-front', 'luggage', 'hotel', 'bed', 'house', 'wallet', 'credit-card', 'landmark', 'chart-line', 'shopping-cart',
		'zap', 'hospital', 'pill', 'heart-pulse', 'mail', 'message-circle', 'messages-square', 'newspaper', 'cloud-sun', 'calendar', 'clock', 'video', 'film', 'music', 'image', 'camera', 'gamepad-2', 'utensils', 'coffee', 'key', 'lock', 'shield', 'folder', 'file', 'notebook', 'star', 'heart', 'bookmark'];
	const iconSearch = (q) => {
		const names = Object.keys(iconData.icons);
		q = q.trim().toLowerCase();
		if (!q) return POPULAR.filter((n) => iconData.icons[n]);
		const terms = [q];
		for (const [ja, en] of Object.entries(iconData.ja)) if (ja.toLowerCase().includes(q) || q.includes(ja.toLowerCase())) terms.push(en);
		const hit = (n) => terms.some((w) => n.includes(w) || (iconData.tags[n] || []).some((tg) => tg.includes(w)));
		const exact = names.filter((n) => terms.some((w) => n === w || n.startsWith(w + '-')));
		return [...new Set([...exact, ...names.filter(hit)])].slice(0, 240);
	};
	const renderIcons = () => {
		const list = iconSearch($('iconQ').value);
		const grid = $('iconGrid');
		grid.textContent = '';
		for (const n of list) {
			const b = document.createElement('button');
			b.type = 'button';
			b.title = n;
			b.append(lntPictSvg(iconData.icons[n]));
			b.addEventListener('click', () => { $('iconDlg').close(); iconCb?.(n, iconData.icons[n]); });
			grid.append(b);
		}
		$('iconCount').textContent = t('iconCount', list.length);
	};
	const openIconPicker = async (cb) => {
		iconCb = cb;
		if (!iconData) {
			const [icons, extra] = await Promise.all([
				fetch(chrome.runtime.getURL('vendor/lucide/icons.json')).then((r) => r.json()),
				fetch(chrome.runtime.getURL('vendor/lucide/tags.json')).then((r) => r.json()),
			]);
			iconData = { icons, tags: extra.tags, ja: extra.ja };
		}
		$('iconQ').value = '';
		renderIcons();
		$('iconDlg').showModal();
		$('iconQ').focus();
	};
	let iconTimer = 0;
	$('iconQ').addEventListener('input', () => { clearTimeout(iconTimer); iconTimer = setTimeout(renderIcons, 120); });
	$('iconClose').addEventListener('click', () => $('iconDlg').close());

	$('scAdd').addEventListener('click', () => {
		const it = { title: '', url: '', icon: '' };
		if (bm.active) pending.push(it); else { s.shortcuts.items.push(it); save(); }
		renderShortcuts();
		$('scList').lastElementChild?.querySelector('input.t')?.focus();
	});

	// ブックマーク同期のオン・オフ
	$('bmOn').addEventListener('change', async () => {
		if ($('bmOn').checked) {
			let ok = false;
			let why = '';
			try { ok = await chrome.permissions.request({ permissions: ['bookmarks'] }); } catch (e) { why = e.message || String(e); }
			if (!ok) {
				$('bmOn').checked = false;
				// 断られた・許可の画面が出せなかったときは、理由をその場に出す
				$('bmBox').hidden = false;
				$('bmPermRow').hidden = false;
				$('bmMain').hidden = true;
				$('bmPermMsg').textContent = why ? t('bmPermError', why) : t('bmPermDenied');
				return;
			}
			s.shortcuts.bookmarks.on = true;
			if (!s.shortcuts.bookmarks.folderPath.length) s.shortcuts.bookmarks.folderPath = [String(s.shortcuts.bookmarks.folderId)];
			// 許可したばかりのページでは chrome.bookmarks がまだ使えないので、保存して読み直す
			if (!chrome.bookmarks) {
				clearTimeout(saveTimer);
				await lntSave(s);
				location.hash = '#s-sc';
				location.reload();
				return;
			}
		} else {
			s.shortcuts.bookmarks.on = false;
			pending = [];
		}
		save();
		scLoad();
	});
	$('bmGrant').addEventListener('click', async () => {
		let ok = false;
		try { ok = await chrome.permissions.request({ permissions: ['bookmarks'] }); } catch (e) { $('bmPermMsg').textContent = t('bmPermError', e.message || e); return; }
		if (!ok) { $('bmPermMsg').textContent = t('bmPermDenied'); return; }
		s.shortcuts.bookmarks.on = true;
		await lntSave(s);
		location.reload(); // 許可したあとに chrome.bookmarks が使えるよう読み直す
	});
	$('bmFolder').addEventListener('change', async () => {
		const id = $('bmFolder').value;
		s.shortcuts.bookmarks.folderId = id;
		s.shortcuts.bookmarks.folderPath = await lntBmPath(id);
		pending = [];
		save();
		scLoad();
	});
	// 今のショートカット（ここで作った一覧）を、フォルダに足す（同じ URL があれば飛ばす）
	$('bmExport').addEventListener('click', async () => {
		const have = new Set(bm.items.map((x) => x.url));
		let n = 0;
		for (const it of s.shortcuts.items) {
			const url = validUrl(it.url);
			if (!url || have.has(url)) continue;
			await chrome.bookmarks.create({ parentId: bm.folderId, title: it.title || '', url });
			if (it.icon) s.shortcuts.icons[url] = it.icon;
			have.add(url);
			n++;
		}
		save();
		$('bmState').textContent = t('bmExported', n);
	});
	lntBmWatch(scRefresh);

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

	// ---------- タブのアイコン ----------
	const favPreview = () => {
		for (const [id, kind] of [['favPrevEmoji', 'emoji'], ['favPrevImage', 'image']]) {
			const box = $(id);
			box.textContent = '';
			const href = lntFaviconHref({ ...s.general, favicon: kind });
			if (href === LNT_BLANK_ICON) continue;
			const img = document.createElement('img');
			img.alt = '';
			img.src = href;
			box.append(img);
		}
		$('favUrl').value = s.general.faviconImage.startsWith('data:') ? '' : s.general.faviconImage;
		$('favUrl').placeholder = s.general.faviconImage.startsWith('data:') ? t('favFromFile') : t('favUrlPh');
	};
	document.querySelector('[data-k="general.faviconEmoji"]').addEventListener('input', favPreview);
	$('favUrl').addEventListener('change', () => {
		const v = $('favUrl').value.trim();
		if (v && !/^https?:\/\//.test(v)) { $('favUrl').setCustomValidity('URL'); $('favUrl').reportValidity(); return; }
		$('favUrl').setCustomValidity('');
		s.general.faviconImage = v;
		favPreview();
		save();
	});
	// ファイルの画像は 64×64 に縮めて設定に入れる（アカウントで共有できる大きさにする）
	$('favFile').addEventListener('change', async (e) => {
		const f = e.target.files[0];
		e.target.value = '';
		if (!f) return;
		try {
			const bmp = await createImageBitmap(f);
			const c = document.createElement('canvas');
			c.width = c.height = 64;
			const r = Math.min(64 / bmp.width, 64 / bmp.height);
			const w = bmp.width * r, h = bmp.height * r;
			c.getContext('2d').drawImage(bmp, (64 - w) / 2, (64 - h) / 2, w, h);
			s.general.faviconImage = c.toDataURL('image/png');
			favPreview();
			save();
		} catch (err) {
			alert(t('importFail', err.message || err));
		}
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
