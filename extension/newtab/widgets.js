// 時計・天気・ショートカット
'use strict';

// ---------- 時計 ----------
function lntClock(cfg) {
	const el = document.createElement('div');
	el.className = 'clock shadow';
	el.style.setProperty('--clock-scale', Math.max(30, Math.min(300, cfg.scale | 0)) / 100);
	el.style.setProperty('--clock-weight', Math.max(100, Math.min(900, cfg.weight | 0)));
	const time = document.createElement('div');
	time.className = 'time';
	const date = document.createElement('div');
	date.className = 'date';
	el.append(time);
	if (cfg.date) el.append(date);

	const pad = (n) => String(n).padStart(2, '0');
	let timer = 0;
	const tick = () => {
		const d = new Date();
		let h = d.getHours();
		time.textContent = '';
		let ap = null;
		if (!cfg.h24) {
			ap = document.createElement('span');
			ap.className = 'ampm' + (LNT_LANG === 'en' ? ' after' : '');
			ap.textContent = t(h < 12 ? 'am' : 'pm');
			if (LNT_LANG !== 'en') time.append(ap);
			h = h % 12 || 12;
		}
		time.append(`${cfg.h24 ? pad(h) : h}:${pad(d.getMinutes())}`);
		if (cfg.seconds) {
			const s = document.createElement('span');
			s.className = 'sec';
			s.textContent = pad(d.getSeconds());
			time.append(s);
		}
		if (ap && LNT_LANG === 'en') time.append(ap);
		if (cfg.date) date.textContent = d.toLocaleDateString(lntLocaleTag(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
		timer = setTimeout(tick, cfg.seconds ? 1000 - d.getMilliseconds() : 60000 - d.getSeconds() * 1000 - d.getMilliseconds());
	};
	tick();
	return { el, stop: () => clearTimeout(timer) };
}

// ---------- 天気（Open-Meteo） ----------
const LNT_WMO = {
	0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 45: '🌫️', 48: '🌫️',
	51: '🌦️', 53: '🌦️', 55: '🌦️', 56: '🌧️', 57: '🌧️',
	61: '🌧️', 63: '🌧️', 65: '🌧️', 66: '🌧️', 67: '🌧️',
	71: '🌨️', 73: '🌨️', 75: '❄️', 77: '🌨️',
	80: '🌦️', 81: '🌧️', 82: '⛈️', 85: '🌨️', 86: '❄️',
	95: '⛈️', 96: '⛈️', 99: '⛈️',
};

async function lntWeatherPlace(cfg) {
	if (cfg.source === 'place') return cfg.place && { lat: cfg.place.lat, lon: cfg.place.lon, name: cfg.place.name };
	if (cfg.source === 'latlon') {
		const lat = parseFloat(cfg.latlon.lat), lon = parseFloat(cfg.latlon.lon);
		return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, name: '' } : null;
	}
	// 現在地：1時間以内に取れた位置があればそれを使う
	const { geo } = await chrome.storage.local.get('geo');
	if (geo && Date.now() - geo.at < 3600e3) return { lat: geo.lat, lon: geo.lon, name: t('here') };
	try {
		const pos = await new Promise((ok, ng) => navigator.geolocation.getCurrentPosition(ok, ng, { timeout: 8000, maximumAge: 3600e3 }));
		const g = { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3), at: Date.now() };
		await chrome.storage.local.set({ geo: g });
		return { lat: g.lat, lon: g.lon, name: t('here') };
	} catch (_) {
		return geo ? { lat: geo.lat, lon: geo.lon, name: t('here') } : null;
	}
}

async function lntWeatherData(lat, lon) {
	const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
	const { weatherCache } = await chrome.storage.local.get('weatherCache');
	if (weatherCache && weatherCache.key === key && Date.now() - weatherCache.at < 30 * 60e3) return weatherCache.data;
	const p = new URLSearchParams({
		latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '1', wind_speed_unit: 'ms',
		current: 'temperature_2m,weather_code,wind_speed_10m,is_day',
		daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
	});
	const res = await fetch('https://api.open-meteo.com/v1/forecast?' + p, { credentials: 'omit' });
	if (!res.ok) throw new Error('HTTP ' + res.status);
	const data = await res.json();
	await chrome.storage.local.set({ weatherCache: { key, at: Date.now(), data } });
	return data;
}

function lntWeather(cfg) {
	const el = document.createElement('div');
	el.className = 'weather shadow msg';
	el.style.setProperty('--weather-scale', Math.max(30, Math.min(300, cfg.size | 0)) / 100);
	el.title = t('wSource');
	el.textContent = t('wLoading');
	let alive = true;
	let timer = 0;

	const load = async () => {
		try {
			const place = await lntWeatherPlace(cfg);
			if (!alive) return;
			if (!place) { el.textContent = t('wNoPlace'); return; }
			const d = await lntWeatherData(place.lat, place.lon);
			if (!alive) return;
			const c = d.current || {};
			const day = d.daily || {};
			const icon = LNT_WMO[c.weather_code] || '🌡️';
			const label = LNT_WMO[c.weather_code] ? t('wmo' + c.weather_code) : '';
			const night = c.is_day === 0 && (c.weather_code === 0 || c.weather_code === 1);
			el.className = 'weather shadow';
			el.textContent = '';
			const ic = document.createElement('div');
			ic.className = 'icon';
			ic.textContent = night ? '🌙' : icon;
			const tp = document.createElement('div');
			tp.className = 'temp';
			tp.textContent = Math.round(c.temperature_2m) + '°';
			const sub = document.createElement('div');
			sub.className = 'sub';
			const l1 = document.createElement('div');
			if (place.name) {
				const pl = document.createElement('span');
				pl.className = 'place';
				pl.textContent = place.name + ' ';
				l1.append(pl);
			}
			l1.append(label);
			const parts = [];
			if (day.temperature_2m_max) parts.push(`${Math.round(day.temperature_2m_max[0])}° / ${Math.round(day.temperature_2m_min[0])}°`);
			if (cfg.rain && day.precipitation_probability_max && day.precipitation_probability_max[0] != null) parts.push(`☂ ${day.precipitation_probability_max[0]}%`);
			if (cfg.wind && c.wind_speed_10m != null) parts.push(t('wWindFmt', c.wind_speed_10m.toFixed(1)));
			const l2 = document.createElement('div');
			l2.textContent = parts.join('  ');
			sub.append(l1, l2);
			el.append(ic, tp, sub);
		} catch (e) {
			console.warn('LoopNewTab: weather', e);
			if (alive) { el.className = 'weather shadow msg'; el.textContent = t('wFail'); }
		}
		if (alive) timer = setTimeout(load, 30 * 60e3);
	};
	load();
	return { el, stop: () => { alive = false; clearTimeout(timer); } };
}

// ---------- ショートカット ----------
function lntIconFor(item) {
	if (item.icon) return { src: item.icon, full: true };
	try {
		const u = new URL(item.url);
		if (u.protocol === 'http:' || u.protocol === 'https:') {
			return { src: chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(u.href) + '&size=64', full: false };
		}
	} catch (_) { /* URL でなければ頭文字 */ }
	return null;
}

const LNT_FOLDER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z"/></svg>';

function lntOpenUrl(url, newTab, e) {
	// chrome:// などはリンクでは開けないので、タブの機能で開く
	if (!/^(https?|ftp|file):/i.test(url)) {
		e?.preventDefault();
		if (newTab) chrome.tabs.create({ url }); else chrome.tabs.update({ url });
	}
}

// アイコン（画像 → だめなら頭文字）
function lntIconEl(item, cls) {
	const ic = document.createElement('span');
	ic.className = cls;
	if (item.folder) {
		// フォルダは設定で選んだ絵文字・色で出す（なければフォルダの絵）
		ic.classList.add('folder');
		const look = item.look || {};
		if (look.color) ic.style.setProperty('--folder-color', look.color);
		if (look.svg) {
			ic.classList.add('has-pict');
			if (look.color) ic.classList.add('colored');
			ic.append(lntPictSvg(look.svg, 'pict'));
		} else if (look.emoji) {
			ic.classList.add('has-emoji');
			const e = document.createElement('span');
			e.className = 'emoji';
			e.textContent = look.emoji;
			ic.append(e);
		} else {
			ic.innerHTML = LNT_FOLDER_SVG;
		}
		return ic;
	}
	const letter = () => {
		ic.textContent = '';
		const s = document.createElement('span');
		s.className = 'letter';
		s.textContent = (item.title || item.url.replace(/^\w+:\/\/(www\.)?/, '')).trim().charAt(0).toUpperCase() || '?';
		ic.append(s);
	};
	// ピクトグラムを選んであれば、サイトのアイコンより優先する
	const look = item.look || {};
	if (look.svg) {
		ic.classList.add('has-pict');
		if (look.color) { ic.classList.add('colored'); ic.style.setProperty('--folder-color', look.color); }
		ic.append(lntPictSvg(look.svg, 'pict'));
		return ic;
	}
	const icon = lntIconFor(item);
	if (icon) {
		const img = document.createElement('img');
		img.alt = '';
		img.src = icon.src;
		if (icon.full) img.className = 'full';
		img.addEventListener('error', letter, { once: true });
		ic.append(img);
	} else {
		letter();
	}
	return ic;
}

// フォルダを押したとき（またはカーソルを合わせたとき）に出る中身の一覧
// 中のフォルダは、カーソルを合わせる（または押す）と横に一覧が開く（右に場所がなければ左）
let lntPop = null; // いちばん上の一覧
let lntPanels = []; // 開いている一覧（0 = いちばん上、1 = その中のフォルダ …）
let lntHoverOpen = 0;
let lntHoverClose = 0;
let lntSubTimer = 0;
// カーソルで開いた一覧は、フォルダからも一覧からも離れたら少し待って閉じる（クリックで開いたものは閉じない）
function lntPopLeave() {
	clearTimeout(lntHoverClose);
	if (lntPop && lntPop.dataset.hover === '1') lntHoverClose = setTimeout(lntClosePop, 350);
}
function lntPopStay() {
	clearTimeout(lntHoverClose);
}
function lntCloseFrom(level) {
	for (const p of lntPanels.splice(level)) p.remove();
	for (const r of document.querySelectorAll('.sc-pop .pop-row.open')) {
		if (+r.closest('.sc-pop').dataset.level >= level - 1) r.classList.remove('open');
	}
}
function lntClosePop() {
	clearTimeout(lntHoverOpen);
	clearTimeout(lntHoverClose);
	clearTimeout(lntSubTimer);
	if (!lntPop) return;
	lntCloseFrom(0);
	lntPop = null;
	document.removeEventListener('pointerdown', lntPopOutside, true);
	document.removeEventListener('keydown', lntPopKey, true);
}
function lntPopOutside(e) {
	if (lntPop && !lntPanels.some((p) => p.contains(e.target)) && !e.target.closest?.('.sc.folder')) lntClosePop();
}
function lntPopKey(e) {
	if (e.key !== 'Escape') return;
	// いちばん深い一覧から順に閉じる
	if (lntPanels.length > 1) lntCloseFrom(lntPanels.length - 1); else lntClosePop();
}

// 一覧を1つ作る（level 0 がいちばん上）
async function lntMakePanel(folder, level, cfg) {
	const pop = document.createElement('div');
	pop.className = 'sc-pop';
	pop.dataset.level = level;
	pop.addEventListener('mouseenter', lntPopStay);
	pop.addEventListener('mouseleave', lntPopLeave);

	let kids = [];
	try { kids = await lntBmChildren(folder.id, cfg.icons, cfg.folderIcons, cfg.linkLooks); } catch (_) { /* フォルダが消えた */ }

	const head = document.createElement('div');
	head.className = 'pop-head';
	const ttl = document.createElement('span');
	ttl.className = 'pop-title';
	ttl.textContent = folder.title || '—';
	const mgr = document.createElement('button');
	mgr.type = 'button';
	mgr.className = 'pop-mgr';
	mgr.textContent = '✎';
	mgr.title = t('bmEditInManager');
	mgr.addEventListener('click', () => chrome.tabs.create({ url: 'chrome://bookmarks/?id=' + folder.id }));
	head.append(ttl, mgr);
	pop.append(head);

	const list = document.createElement('div');
	list.className = 'pop-list';
	if (!kids.length) {
		const em = document.createElement('div');
		em.className = 'pop-empty';
		em.textContent = t('bmEmpty');
		list.append(em);
	}
	for (const k of kids) {
		const row = document.createElement(k.folder ? 'button' : 'a');
		row.className = 'pop-row';
		if (k.folder) {
			row.type = 'button';
			row.addEventListener('click', () => { clearTimeout(lntSubTimer); lntOpenSub(k, row, level, cfg); });
		} else {
			row.href = k.url;
			row.title = k.url;
			if (cfg.newTab) { row.target = '_blank'; row.rel = 'noopener'; }
			row.addEventListener('click', (e) => { lntOpenUrl(k.url, cfg.newTab, e); if (cfg.newTab) lntClosePop(); });
		}
		// カーソルを合わせて少し待つと、フォルダなら横に開き、リンクなら開いていた横の一覧を閉じる
		row.addEventListener('mouseenter', () => {
			clearTimeout(lntSubTimer);
			lntSubTimer = setTimeout(() => {
				if (k.folder) lntOpenSub(k, row, level, cfg);
				else lntCloseFrom(level + 1);
			}, 220);
		});
		const name = document.createElement('span');
		name.className = 'pop-name';
		name.textContent = k.title || (k.url || '').replace(/^\w+:\/\/(www\.)?/, '');
		row.append(lntIconEl(k, 'pop-ic'), name);
		if (k.folder) {
			const arrow = document.createElement('span');
			arrow.className = 'pop-arrow';
			arrow.textContent = '›';
			row.append(arrow);
		}
		list.append(row);
	}
	pop.append(list);
	return pop;
}

// 中のフォルダの一覧を、その行の右（なければ左）に出す
async function lntOpenSub(folder, row, level, cfg) {
	const cur = lntPanels[level + 1];
	if (cur && cur.dataset.folder === folder.id) return;
	const pop = await lntMakePanel(folder, level + 1, cfg);
	if (!lntPop || !row.isConnected) return;
	lntCloseFrom(level + 1);
	pop.dataset.folder = folder.id;
	row.classList.add('open');
	document.body.append(pop);
	lntPanels.push(pop);
	const pr = lntPanels[level].getBoundingClientRect();
	const rr = row.getBoundingClientRect();
	const w = pop.offsetWidth, h = pop.offsetHeight;
	// 親が左に開いていたら、続けて左を先に試す（行ったり来たりして重ならないように）
	const right = pr.right + 4, leftSide = pr.left - w - 4;
	const fitsRight = right + w <= window.innerWidth - 8, fitsLeft = leftSide >= 8;
	let goLeft = lntPanels[level].dataset.dir === 'left' ? (fitsLeft || !fitsRight) : (!fitsRight && fitsLeft);
	let left = goLeft ? leftSide : right;
	if (!fitsRight && !fitsLeft) {
		// どちらにも入らなければ、空きが広いほうの端に寄せる
		goLeft = pr.left > window.innerWidth - pr.right;
		left = goLeft ? 8 : window.innerWidth - w - 8;
	}
	pop.dataset.dir = goLeft ? 'left' : 'right';
	left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
	const top = Math.max(8, Math.min(window.innerHeight - h - 8, rr.top - 50));
	pop.style.left = left + 'px';
	pop.style.top = top + 'px';
}

async function lntOpenFolder(item, anchor, cfg, byHover) {
	if (lntPop && lntPop.dataset.root === item.id) {
		if (byHover) return;
		// カーソルで開いていたものをクリックしたら、開いたまま固定する
		if (lntPop.dataset.hover === '1') { lntPop.dataset.hover = '0'; lntPopStay(); return; }
		lntClosePop();
		return;
	}
	lntClosePop();
	const pop = await lntMakePanel(item, 0, cfg);
	lntClosePop(); // 読み込みの間にほかを開いていたら閉じる
	pop.dataset.root = item.id;
	pop.dataset.hover = byHover ? '1' : '0';
	lntPop = pop;
	lntPanels = [pop];
	document.body.append(pop);
	document.addEventListener('pointerdown', lntPopOutside, true);
	document.addEventListener('keydown', lntPopKey, true);

	// アイコンの上か下（空いているほう）に出す
	const r = anchor.getBoundingClientRect();
	const w = pop.offsetWidth, h = pop.offsetHeight;
	const below = r.top < window.innerHeight / 2;
	let top = below ? r.bottom + 8 : r.top - h - 8;
	top = Math.max(8, Math.min(window.innerHeight - h - 8, top));
	const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
	pop.style.top = top + 'px';
	pop.style.left = left + 'px';
}

function lntShortcuts(cfg) {
	const el = document.createElement('nav');
	el.className = 'shortcuts';
	el.style.setProperty('--sc-cols', Math.max(1, Math.min(12, cfg.cols | 0)));
	el.style.setProperty('--sc-scale', Math.max(30, Math.min(300, cfg.scale | 0)) / 100);
	for (const item of cfg.items) {
		if (!item || (!item.url && !item.folder)) continue;
		let a;
		if (item.folder) {
			a = document.createElement('button');
			a.type = 'button';
			a.className = 'sc folder shadow';
			a.title = item.title || '';
			a.addEventListener('click', () => lntOpenFolder(item, a, cfg, false));
			if (cfg.folderHover) {
				a.addEventListener('mouseenter', () => {
					lntPopStay();
					clearTimeout(lntHoverOpen);
					lntHoverOpen = setTimeout(() => lntOpenFolder(item, a, cfg, true), 220);
				});
				a.addEventListener('mouseleave', () => { clearTimeout(lntHoverOpen); lntPopLeave(); });
			}
		} else {
			a = document.createElement('a');
			a.className = 'sc shadow';
			a.href = item.url;
			a.title = item.title ? `${item.title}\n${item.url}` : item.url;
			if (cfg.newTab) { a.target = '_blank'; a.rel = 'noopener'; }
			a.addEventListener('click', (e) => lntOpenUrl(item.url, cfg.newTab, e));
		}
		a.append(lntIconEl(item, 'ic'));
		if (cfg.labels) {
			const lb = document.createElement('span');
			lb.className = 'label';
			lb.textContent = item.title || (item.url || '').replace(/^\w+:\/\/(www\.)?/, '').replace(/\/$/, '');
			a.append(lb);
		}
		el.append(a);
	}

	// 折り返すときは、各段の数をそろえる（8個なら 4・4、7個なら 4・3）
	let raf = 0;
	const balance = () => {
		cancelAnimationFrame(raf);
		el.style.removeProperty('--sc-per');
		raf = requestAnimationFrame(() => {
			const kids = [...el.children];
			if (kids.length < 2 || !el.isConnected) return;
			const top = kids[0].offsetTop;
			const fit = kids.filter((k) => k.offsetTop === top).length;
			if (fit >= kids.length) return;
			const rows = Math.ceil(kids.length / fit);
			el.style.setProperty('--sc-per', Math.ceil(kids.length / rows));
		});
	};
	requestAnimationFrame(balance);
	window.addEventListener('resize', balance);
	return { el, stop: () => { lntClosePop(); cancelAnimationFrame(raf); window.removeEventListener('resize', balance); } };
}
