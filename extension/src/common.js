// 新しいタブと設定画面の両方で使う、設定の読み書きと小さな道具
'use strict';

const LNT_POSITIONS = [
	['top-left', '左上'], ['top-center', '上'], ['top-right', '右上'],
	['middle-left', '左'], ['center', '中央'], ['middle-right', '右'],
	['bottom-left', '左下'], ['bottom-center', '下'], ['bottom-right', '右下'],
];

const LNT_DEFAULTS = {
	bg: {
		mode: 'none', // none | youtube | server
		dim: 25, // 背景を暗くする（%）
		color: '#1d2430', // 動画がないときの背景色
		youtube: {
			source: '', // プレイリストURL、または動画URLを1行に1つ
			shuffle: true,
		},
		server: {
			listUrl: '', // 動画一覧の JSON
			auth: '', // Authorization ヘッダーの値（任意）
			cacheMax: 5, // 端末に保存しておく本数
			next: false, // 1本をループ（false）／終わったら次の動画（true）
			refreshHours: 6, // 一覧を読み直す間隔
		},
	},
	clock: {
		show: true,
		h24: true,
		seconds: false,
		date: true,
		pos: 'center',
		size: 96,
	},
	weather: {
		show: true,
		source: 'place', // place | current | latlon
		place: null, // { name, lat, lon }
		latlon: { lat: '', lon: '' },
		wind: true,
		rain: true,
		pos: 'top-right',
		size: 100,
	},
	shortcuts: {
		show: true,
		items: [
			{ title: 'Google', url: 'https://www.google.com/', icon: '' },
			{ title: 'YouTube', url: 'https://www.youtube.com/', icon: '' },
			{ title: 'GitHub', url: 'https://github.com/', icon: '' },
		],
		cols: 6,
		size: 56,
		labels: true,
		newTab: false,
		pos: 'bottom-center',
	},
};

function lntClone(v) {
	return JSON.parse(JSON.stringify(v));
}

// 保存された値に、足りない項目を初期値で補う
function lntMerge(base, over) {
	if (Array.isArray(base)) return Array.isArray(over) ? over : base;
	if (base && typeof base === 'object') {
		const out = {};
		for (const k of Object.keys(base)) {
			out[k] = over && k in over ? lntMerge(base[k], over[k]) : lntClone(base[k]);
		}
		return out;
	}
	if (base === null) return over === undefined ? null : over;
	return over === undefined || typeof over !== typeof base ? base : over;
}

async function lntLoad() {
	const { settings } = await chrome.storage.local.get('settings');
	return lntMerge(LNT_DEFAULTS, settings || {});
}

async function lntSave(settings) {
	await chrome.storage.local.set({ settings });
}

// YouTube の URL からプレイリストIDと動画IDを取り出す
function lntParseYouTube(text) {
	const out = { list: '', videos: [] };
	for (const raw of String(text || '').split(/[\s,]+/)) {
		const s = raw.trim();
		if (!s) continue;
		let u = null;
		try { u = new URL(s.includes('://') ? s : 'https://' + s); } catch (_) { /* IDだけのとき */ }
		if (u && /(^|\.)youtube(-nocookie)?\.com$|^youtu\.be$/.test(u.hostname)) {
			const list = u.searchParams.get('list');
			if (list && !out.list) out.list = list;
			let v = u.searchParams.get('v');
			if (!v && u.hostname === 'youtu.be') v = u.pathname.slice(1);
			if (!v) {
				const m = u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/);
				if (m) v = m[1];
			}
			if (v && /^[\w-]{11}$/.test(v)) out.videos.push(v);
		} else if (/^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/.test(s)) {
			if (!out.list) out.list = s;
		} else if (/^[\w-]{11}$/.test(s)) {
			out.videos.push(s);
		}
	}
	return out;
}

// 動画一覧の JSON を URL の配列にする
// 使える形：["a.mp4", ...] / [{"url": "a.mp4"}, ...] / {"videos": [...]}
function lntParseVideoList(json, baseUrl) {
	const arr = Array.isArray(json) ? json : (json && Array.isArray(json.videos) ? json.videos : []);
	const out = [];
	for (const it of arr) {
		const s = typeof it === 'string' ? it : (it && typeof it.url === 'string' ? it.url : '');
		if (!s) continue;
		try {
			const u = new URL(s, baseUrl);
			if (u.protocol === 'https:' || u.protocol === 'http:') out.push(u.href);
		} catch (_) { /* 読めない行は飛ばす */ }
	}
	return [...new Set(out)];
}

function lntOriginPattern(url) {
	const u = new URL(url);
	return u.protocol + '//' + u.hostname + '/*';
}
