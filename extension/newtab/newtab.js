'use strict';

// 透明な 1×1 の画像（タブにアイコンを出さないとき）
const LNT_BLANK_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

(async () => {
	const bg = new LntBackground(document.getElementById('bg'), document.getElementById('source'));
	const cells = Object.fromEntries([...document.querySelectorAll('.cell')].map((c) => [c.dataset.pos, c]));
	let widgets = [];
	let lastBg = '';

	const place = (pos, el) => (cells[pos] || cells.center).append(el);

	let seq = 0;
	const shortcutItems = async (s) => {
		if (s.shortcuts.bookmarks.on && await lntBmAvailable()) {
			try { return (await lntBmItems(s.shortcuts)).items; } catch (e) { console.warn('LoopNewTab: bookmarks', e); }
		}
		return s.shortcuts.items;
	};

	const render = async (s) => {
		const my = ++seq;
		await lntI18nInit(s.general.lang);
		const scItems = s.shortcuts.show ? await shortcutItems(s) : [];
		if (my !== seq) return; // もっと新しい描き直しが始まっている
		document.title = t('newTab');
		lntApplyI18n();
		const root = document.documentElement.style;
		root.setProperty('--dim', Math.max(0, Math.min(90, s.bg.dim)) / 100);
		root.setProperty('--bg-color', s.bg.color);

		for (const w of widgets) w.stop();
		widgets = [];
		for (const c of Object.values(cells)) c.textContent = '';
		// 同じマスに入れたときの並び：時計 → 天気 → ショートカット
		if (s.clock.show) widgets.push(Object.assign(lntClock(s.clock), { pos: s.clock.pos }));
		if (s.weather.show) widgets.push(Object.assign(lntWeather(s.weather), { pos: s.weather.pos }));
		if (s.shortcuts.show && scItems.length) widgets.push(Object.assign(lntShortcuts({ ...s.shortcuts, items: scItems }), { pos: s.shortcuts.pos }));
		for (const w of widgets) place(w.pos, w.el);

		// 背景は設定が変わったときだけ作り直す（時計などを変えても動画は止めない）
		document.getElementById('bg').classList.toggle('contain', s.bg.fit === 'contain');
		const fav = document.getElementById('fav');
		fav.href = s.general.favicon === 'ext' ? '../icons/icon32.png' : LNT_BLANK_ICON;

		const key = JSON.stringify(s.bg.mode === 'youtube' ? [s.bg.mode, s.bg.youtube] : s.bg.mode === 'server' ? [s.bg.mode, s.bg.server] : [s.bg.mode]);
		if (key !== lastBg) {
			lastBg = key;
			await bg.start(s.bg);
		}
	};

	document.getElementById('settings').addEventListener('click', () => chrome.runtime.openOptionsPage());

	// 設定が変わったら（ほかの端末からの同期も）その場で反映
	let reloadTimer = 0;
	chrome.storage.onChanged.addListener((changes) => {
		if (!lntIsCfgChange(changes)) return;
		clearTimeout(reloadTimer);
		reloadTimer = setTimeout(() => lntLoad().then(render), 150);
	});

	// ブックマークや権限が変わったら、ショートカットを作り直す
	const refresh = () => lntLoad().then(render);
	lntBmWatch(refresh);
	chrome.permissions.onAdded.addListener(() => location.reload());
	chrome.permissions.onRemoved.addListener(refresh);

	// 裏に回ったタブでは動画を止めて、電池と通信を節約する
	document.addEventListener('visibilitychange', () => {
		const v = document.querySelector('#bg video');
		if (v) { if (document.hidden) v.pause(); else v.play().catch(() => {}); }
	});

	render(await lntLoad());
})();
