// 時計・天気・ショートカット
'use strict';

// ---------- 時計 ----------
function lntClock(cfg) {
	const el = document.createElement('div');
	el.className = 'clock shadow';
	el.style.setProperty('--clock-size', Math.max(24, Math.min(240, cfg.size | 0)) + 'px');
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
		if (!cfg.h24) {
			const ap = document.createElement('span');
			ap.className = 'ampm';
			ap.textContent = h < 12 ? '午前' : '午後';
			time.append(ap);
			h = h % 12 || 12;
		}
		time.append(`${cfg.h24 ? pad(h) : h}:${pad(d.getMinutes())}`);
		if (cfg.seconds) {
			const s = document.createElement('span');
			s.className = 'sec';
			s.textContent = pad(d.getSeconds());
			time.append(s);
		}
		if (cfg.date) date.textContent = d.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
		timer = setTimeout(tick, cfg.seconds ? 1000 - d.getMilliseconds() : 60000 - d.getSeconds() * 1000 - d.getMilliseconds());
	};
	tick();
	return { el, stop: () => clearTimeout(timer) };
}

// ---------- 天気（Open-Meteo） ----------
const LNT_WMO = {
	0: ['☀️', '快晴'], 1: ['🌤️', '晴れ'], 2: ['⛅', '晴れ時々くもり'], 3: ['☁️', 'くもり'],
	45: ['🌫️', '霧'], 48: ['🌫️', '霧（着氷）'],
	51: ['🌦️', '弱い霧雨'], 53: ['🌦️', '霧雨'], 55: ['🌦️', '強い霧雨'], 56: ['🌧️', '着氷性の霧雨'], 57: ['🌧️', '着氷性の霧雨'],
	61: ['🌧️', '小雨'], 63: ['🌧️', '雨'], 65: ['🌧️', '大雨'], 66: ['🌧️', '着氷性の雨'], 67: ['🌧️', '着氷性の雨'],
	71: ['🌨️', '小雪'], 73: ['🌨️', '雪'], 75: ['❄️', '大雪'], 77: ['🌨️', '霧雪'],
	80: ['🌦️', 'にわか雨'], 81: ['🌧️', 'にわか雨'], 82: ['⛈️', '激しいにわか雨'], 85: ['🌨️', 'にわか雪'], 86: ['❄️', '強いにわか雪'],
	95: ['⛈️', '雷雨'], 96: ['⛈️', '雷雨（ひょう）'], 99: ['⛈️', '激しい雷雨（ひょう）'],
};

async function lntWeatherPlace(cfg) {
	if (cfg.source === 'place') return cfg.place && { lat: cfg.place.lat, lon: cfg.place.lon, name: cfg.place.name };
	if (cfg.source === 'latlon') {
		const lat = parseFloat(cfg.latlon.lat), lon = parseFloat(cfg.latlon.lon);
		return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, name: '' } : null;
	}
	// 現在地：1時間以内に取れた位置があればそれを使う
	const { geo } = await chrome.storage.local.get('geo');
	if (geo && Date.now() - geo.at < 3600e3) return { lat: geo.lat, lon: geo.lon, name: '現在地' };
	try {
		const pos = await new Promise((ok, ng) => navigator.geolocation.getCurrentPosition(ok, ng, { timeout: 8000, maximumAge: 3600e3 }));
		const g = { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3), at: Date.now() };
		await chrome.storage.local.set({ geo: g });
		return { lat: g.lat, lon: g.lon, name: '現在地' };
	} catch (_) {
		return geo ? { lat: geo.lat, lon: geo.lon, name: '現在地' } : null;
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
	el.style.setProperty('--weather-scale', Math.max(50, Math.min(250, cfg.size | 0)) / 100);
	el.title = '天気：Open-Meteo.com';
	el.textContent = '天気を読み込み中…';
	let alive = true;
	let timer = 0;

	const load = async () => {
		try {
			const place = await lntWeatherPlace(cfg);
			if (!alive) return;
			if (!place) { el.textContent = '天気の地点が未設定です（設定から選べます）'; return; }
			const d = await lntWeatherData(place.lat, place.lon);
			if (!alive) return;
			const c = d.current || {};
			const day = d.daily || {};
			const [icon, label] = LNT_WMO[c.weather_code] || ['🌡️', ''];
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
			if (cfg.wind && c.wind_speed_10m != null) parts.push(`風 ${c.wind_speed_10m.toFixed(1)}m/s`);
			const l2 = document.createElement('div');
			l2.textContent = parts.join('　');
			sub.append(l1, l2);
			el.append(ic, tp, sub);
		} catch (e) {
			console.warn('LoopNewTab: weather', e);
			if (alive) { el.className = 'weather shadow msg'; el.textContent = '天気を取得できませんでした'; }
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

function lntShortcuts(cfg) {
	const el = document.createElement('nav');
	el.className = 'shortcuts';
	el.style.setProperty('--sc-cols', Math.max(1, Math.min(12, cfg.cols | 0)));
	el.style.setProperty('--sc-size', Math.max(24, Math.min(128, cfg.size | 0)) + 'px');
	for (const item of cfg.items) {
		if (!item || !item.url) continue;
		const a = document.createElement('a');
		a.className = 'sc shadow';
		a.href = item.url;
		a.title = item.title ? `${item.title}\n${item.url}` : item.url;
		if (cfg.newTab) { a.target = '_blank'; a.rel = 'noopener'; }
		// chrome:// などはリンクでは開けないので、タブの機能で開く
		if (!/^(https?|ftp|file):/i.test(item.url)) {
			a.addEventListener('click', (e) => {
				e.preventDefault();
				if (cfg.newTab) chrome.tabs.create({ url: item.url }); else chrome.tabs.update({ url: item.url });
			});
		}
		const ic = document.createElement('span');
		ic.className = 'ic';
		const letter = () => {
			ic.textContent = '';
			const s = document.createElement('span');
			s.className = 'letter';
			s.textContent = (item.title || item.url.replace(/^\w+:\/\/(www\.)?/, '')).trim().charAt(0).toUpperCase() || '?';
			ic.append(s);
		};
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
		a.append(ic);
		if (cfg.labels) {
			const lb = document.createElement('span');
			lb.className = 'label';
			lb.textContent = item.title || item.url.replace(/^\w+:\/\/(www\.)?/, '').replace(/\/$/, '');
			a.append(lb);
		}
		el.append(a);
	}
	return { el, stop: () => {} };
}
