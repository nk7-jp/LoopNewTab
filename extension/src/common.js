// 新しいタブと設定画面の両方で使う、設定の読み書きと小さな道具
'use strict';

const LNT_POSITIONS = [
	'top-left', 'top-center', 'top-right',
	'middle-left', 'center', 'middle-right',
	'bottom-left', 'bottom-center', 'bottom-right',
];

const LNT_DEFAULTS = {
	general: {
		lang: 'auto', // auto | en | ja | zh_CN | ko
		favicon: 'none', // none（出さない）| ext（LoopNewTab のアイコン）| emoji | image
		faviconEmoji: '🏍️',
		faviconImage: '', // 画像の URL、またはファイルから読み込んだ小さな画像（data:）
	},
	bg: {
		mode: 'none', // none | youtube | server
		fit: 'cover', // cover（画面いっぱいに拡大）| contain（全体を表示）
		dim: 25, // 背景を暗くする（%）
		color: '#1d2430', // 動画がないときの背景色
		youtube: {
			source: '', // プレイリストURL、または動画URLを1行に1つ
			shuffle: true,
			playlistPlayer: false, // プレイリスト用のプレーヤー（YouTube に切り替えを任せる）を使う
		},
		audio: {
			start: 'muted', // 新しいタブを開いたときの音：muted（いつも消音）| last（前のタブの状態）| sound（いつも音あり）
			volume: 50, // 0〜100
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
		pos: 'bottom-right',
		scale: 100, // 大きさ（％）。100％が標準で、画面の大きさに合わせて伸び縮みする
		weight: 300,
	},
	weather: {
		show: true,
		source: 'place', // place | current | latlon
		place: null, // { name, lat, lon }
		latlon: { lat: '', lon: '' },
		wind: true,
		rain: true,
		pos: 'top-right',
		size: 100, // 大きさ（％）
	},
	shortcuts: {
		show: true,
		items: [
			{ title: 'Google', url: 'https://www.google.com/', icon: '' },
			{ title: 'YouTube', url: 'https://www.youtube.com/', icon: '' },
			{ title: 'GitHub', url: 'https://github.com/', icon: '' },
		],
		bookmarks: {
			on: false, // ブックマークのフォルダと同期する
			folderId: '1', // 1 = ブックマーク バー
			folderPath: [], // 別の端末で ID が違うとき用に、フォルダ名の並びも持つ
		},
		icons: {}, // ブックマーク同期のときの { URL: アイコン画像の URL }
		folderIcons: {}, // ブックマークのフォルダの見た目 { フォルダ名: { icon, svg, emoji, color } }（ほかの端末でも同じになるよう名前で持つ）
		linkLooks: {}, // ブックマーク同期のときのリンクのピクトグラム { URL: { icon, svg, color } }（手で作ったショートカットは item.look に持つ）
		cols: 6, // 1行に並べる最大の数（狭いときは折り返す）
		scale: 100, // 大きさ（％）
		labels: true,
		newTab: false,
		folderHover: true, // カーソルを合わせるとフォルダの中身を開く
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
		// 中身が自由な入れ物（icons など）は、保存された値をそのまま使う
		if (!Object.keys(base).length) return over && typeof over === 'object' && !Array.isArray(over) ? over : {};
		const out = {};
		for (const k of Object.keys(base)) {
			out[k] = over && k in over ? lntMerge(base[k], over[k]) : lntClone(base[k]);
		}
		return out;
	}
	if (base === null) return over === undefined ? null : over;
	return over === undefined || typeof over !== typeof base ? base : over;
}

// ---------- 保存先 ----------
// 設定は Google アカウント（chrome.storage.sync）で共有する。共有をオフにした端末は local。
// sync は1項目 8KB までなので、JSON を細かく分けて cfg_0, cfg_1 … に入れる。
const LNT_CHUNK = 2000; // 文字数（日本語でも 8KB に収まるように小さめ）

async function lntArea() {
	const { syncOff } = await chrome.storage.local.get('syncOff');
	return syncOff ? 'local' : 'sync';
}

async function lntReadFrom(area) {
	const all = await chrome.storage[area].get(null);
	const n = all.cfg_count | 0;
	if (!n) return null;
	let s = '';
	for (let i = 0; i < n; i++) s += all['cfg_' + i] || '';
	try { return JSON.parse(s); } catch (_) { return null; }
}

async function lntWriteTo(area, settings) {
	const str = JSON.stringify(settings);
	const n = Math.max(1, Math.ceil(str.length / LNT_CHUNK));
	const { cfg_count: old = 0 } = await chrome.storage[area].get('cfg_count');
	const obj = { cfg_count: n };
	for (let i = 0; i < n; i++) obj['cfg_' + i] = str.slice(i * LNT_CHUNK, (i + 1) * LNT_CHUNK);
	await chrome.storage[area].set(obj);
	const stale = [];
	for (let i = n; i < old; i++) stale.push('cfg_' + i);
	if (stale.length) await chrome.storage[area].remove(stale);
}

async function lntLoad() {
	const area = await lntArea();
	let raw = await lntReadFrom(area);
	if (!raw) {
		// 0.1.0 は local の settings に1つで入れていたので、引っ越す
		const { settings } = await chrome.storage.local.get('settings');
		if (settings) {
			raw = settings;
			await lntWriteTo(area, lntMerge(LNT_DEFAULTS, raw));
			await chrome.storage.local.remove('settings');
		}
	}
	const out = lntMerge(LNT_DEFAULTS, lntMigrate(raw || {}));
	// 端末ごとの設定（アカウントで共有しない）を上に重ねる
	const { audioStart } = await chrome.storage.local.get('audioStart');
	if (audioStart) out.bg.audio.start = audioStart;
	return out;
}

// 共有する設定から、端末ごとの設定を抜く（端末ごとの分は local に入れる）
// 今は「新しいタブを開いたときの音」だけが端末ごと
async function lntSplitLocal(settings) {
	await chrome.storage.local.set({ audioStart: settings.bg.audio.start });
	const shared = lntClone(settings);
	delete shared.bg.audio.start;
	return shared;
}

// 0.4 まではの時計・ショートカットの大きさを px で持っていたので、％にする
// （標準の大きさ＝時計 96px・アイコン 56px を 100％として換算）
function lntMigrate(raw) {
	const pct = (px, base) => Math.max(30, Math.min(300, Math.round(px / base * 10) * 10));
	if (raw.clock && raw.clock.scale === undefined && typeof raw.clock.size === 'number') raw.clock.scale = pct(raw.clock.size, 96);
	if (raw.shortcuts && raw.shortcuts.scale === undefined && typeof raw.shortcuts.size === 'number') raw.shortcuts.scale = pct(raw.shortcuts.size, 56);
	return raw;
}

async function lntSave(settings) {
	await lntWriteTo(await lntArea(), await lntSplitLocal(settings));
}

// 共有のオン・オフ。オンにしたとき、アカウントにもう設定があればそちらを使う
async function lntSetSync(on, current) {
	if (on) {
		await chrome.storage.local.remove('syncOff');
		const remote = await lntReadFrom('sync');
		if (remote) {
			const merged = lntMerge(LNT_DEFAULTS, lntMigrate(remote));
			merged.bg.audio.start = current.bg.audio.start; // 端末ごとの設定はそのまま
			return merged;
		}
		await lntWriteTo('sync', await lntSplitLocal(current));
		return current;
	}
	await chrome.storage.local.set({ syncOff: true });
	await lntWriteTo('local', await lntSplitLocal(current));
	return current;
}

function lntIsCfgChange(changes) {
	return Object.keys(changes).some((k) => k.startsWith('cfg_') || k === 'syncOff');
}

// ---------- ピクトグラム（Lucide） ----------
// 設定に入っている SVG の中身から、決まった図形と属性だけを使って作り直す（ほかのものは捨てる）
const LNT_SVG_TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g']);
const LNT_SVG_ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'fill', 'transform']);
function lntPictSvg(inner, cls) {
	const NS = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(NS, 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '2');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.setAttribute('aria-hidden', 'true');
	if (cls) svg.setAttribute('class', cls);
	const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${String(inner || '')}</svg>`, 'image/svg+xml');
	const copy = (from, to) => {
		for (const el of from.children) {
			const tag = el.localName;
			if (!LNT_SVG_TAGS.has(tag)) continue;
			const n = document.createElementNS(NS, tag);
			for (const a of el.attributes) {
				if (!LNT_SVG_ATTRS.has(a.name)) continue;
				if (a.name === 'fill' && !/^(none|currentColor)$/.test(a.value)) continue;
				if (!/^[\w\s.,\-()#]*$/.test(a.value)) continue;
				n.setAttribute(a.name, a.value);
			}
			copy(el, n);
			to.append(n);
		}
	};
	if (!doc.querySelector('parsererror')) copy(doc.documentElement, svg);
	return svg;
}

// ---------- タブのアイコン ----------
const LNT_BLANK_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function lntEmojiIcon(text) {
	const c = document.createElement('canvas');
	c.width = c.height = 64;
	const g = c.getContext('2d');
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.font = '52px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
	g.fillText(String(text || '').trim(), 32, 36);
	return c.toDataURL('image/png');
}

function lntFaviconHref(general) {
	switch (general.favicon) {
		case 'ext': return chrome.runtime.getURL('icons/icon32.png');
		case 'emoji': return general.faviconEmoji.trim() ? lntEmojiIcon(general.faviconEmoji) : LNT_BLANK_ICON;
		case 'image': return /^(https?:|data:image\/)/.test(general.faviconImage) ? general.faviconImage : LNT_BLANK_ICON;
		default: return LNT_BLANK_ICON;
	}
}

// ---------- URL の読み取り ----------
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
