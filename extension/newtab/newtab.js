'use strict';

(async () => {
	const bg = new LntBackground(document.getElementById('bg'), document.getElementById('source'));
	const cells = Object.fromEntries([...document.querySelectorAll('.cell')].map((c) => [c.dataset.pos, c]));
	let widgets = [];
	let lastBg = '';

	const place = (pos, el) => (cells[pos] || cells.center).append(el);

	const render = async (s) => {
		await lntI18nInit(s.general.lang);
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
		if (s.shortcuts.show && s.shortcuts.items.length) widgets.push(Object.assign(lntShortcuts(s.shortcuts), { pos: s.shortcuts.pos }));
		for (const w of widgets) place(w.pos, w.el);

		// 背景は設定が変わったときだけ作り直す（時計などを変えても動画は止めない）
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

	// 裏に回ったタブでは動画を止めて、電池と通信を節約する
	document.addEventListener('visibilitychange', () => {
		const v = document.querySelector('#bg video');
		if (v) { if (document.hidden) v.pause(); else v.play().catch(() => {}); }
	});

	render(await lntLoad());
})();
