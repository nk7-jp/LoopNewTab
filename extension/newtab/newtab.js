'use strict';

(async () => {
	const bg = new LntBackground(document.getElementById('bg'), document.getElementById('source'));
	let cfg = null;

	// ---------- 音 ----------
	// 新しいタブを開いたときの音は設定で決める（いつも消音／前のタブの状態／いつも音あり）
	const soundBox = document.getElementById('sound');
	const vol = document.getElementById('vol');
	let muted = true;
	const showSound = () => {
		soundBox.classList.toggle('on', !muted);
		document.getElementById('soundBtn').dataset.i18nTitle = muted ? 'soundOn' : 'soundOff';
		lntApplyI18n(soundBox.parentElement);
	};
	const setMuted = async (m, remember) => {
		muted = m;
		bg.setAudio({ muted });
		showSound();
		if (remember) await chrome.storage.local.set({ lastMuted: m });
	};
	bg.onBlocked = () => { muted = true; showSound(); };
	document.getElementById('soundBtn').addEventListener('click', () => setMuted(!muted, true));
	let volTimer = 0;
	vol.addEventListener('input', () => {
		bg.setAudio({ volume: +vol.value });
		if (+vol.value > 0 && muted) setMuted(false, true);
		clearTimeout(volTimer);
		volTimer = setTimeout(() => {
			if (!cfg) return;
			cfg.bg.audio.volume = +vol.value;
			lntSave(cfg).catch(() => {});
		}, 600);
	});
	const initMuted = async (s) => {
		const a = s.bg.audio;
		if (a.start === 'sound') return false;
		if (a.start === 'last') {
			const { lastMuted } = await chrome.storage.local.get('lastMuted');
			return lastMuted !== false;
		}
		return true;
	};
	let firstRender = true;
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
		cfg = s;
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
		fav.href = lntFaviconHref(s.general);

		// 音：はじめて描くときだけ「開いたときの音」を決める。音量はいつも設定に合わせる
		soundBox.hidden = s.bg.mode === 'none';
		if (firstRender) { firstRender = false; muted = await initMuted(s); }
		if (document.activeElement !== vol) vol.value = s.bg.audio.volume;
		bg.setAudio({ muted, volume: s.bg.audio.volume });
		showSound();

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
	// 音が出るのは表に出ているタブだけ
	document.addEventListener('visibilitychange', () => {
		const v = document.querySelector('#bg video');
		if (v) { if (document.hidden) v.pause(); else v.play().catch(() => {}); }
		bg.applyAudio();
	});

	render(await lntLoad());
})();
