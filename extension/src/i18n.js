// 表示の言語。Chrome の言語に合わせるか、設定で選んだ言語を使う
// （chrome.i18n は言語を切り替えられないので、_locales の JSON を自分で読む）
'use strict';

const LNT_LANGS = [['en', 'English'], ['ja', '日本語'], ['zh_CN', '简体中文'], ['ko', '한국어']];
const LNT_TAGS = { en: 'en', ja: 'ja-JP', zh_CN: 'zh-CN', ko: 'ko-KR' };
let LNT_LANG = 'en';
let LNT_MSG = {};
let LNT_FALLBACK = {};

function lntAutoLang() {
	const ui = (chrome.i18n.getUILanguage() || 'en').toLowerCase();
	if (ui.startsWith('ja')) return 'ja';
	if (ui.startsWith('zh')) return 'zh_CN';
	if (ui.startsWith('ko')) return 'ko';
	return 'en';
}

async function lntReadLocale(lang) {
	try {
		const res = await fetch(chrome.runtime.getURL(`_locales/${lang}/messages.json`));
		return await res.json();
	} catch (_) {
		return {};
	}
}

async function lntI18nInit(pref) {
	const lang = pref && pref !== 'auto' && LNT_TAGS[pref] ? pref : lntAutoLang();
	if (!Object.keys(LNT_FALLBACK).length) LNT_FALLBACK = await lntReadLocale('en');
	LNT_MSG = lang === 'en' ? LNT_FALLBACK : await lntReadLocale(lang);
	LNT_LANG = lang;
	document.documentElement.lang = LNT_TAGS[lang];
}

function t(key, ...subs) {
	const m = LNT_MSG[key] || LNT_FALLBACK[key];
	let s = m ? m.message : key;
	subs.forEach((v, i) => { s = s.split('$' + (i + 1)).join(String(v)); });
	return s;
}

function lntLocaleTag() {
	return LNT_TAGS[LNT_LANG] || 'en';
}

// data-i18n などの付いた要素に文言を入れる
function lntApplyI18n(root = document) {
	for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
	for (const el of root.querySelectorAll('[data-i18n-html]')) el.innerHTML = t(el.dataset.i18nHtml); // 自前の文言だけ
	for (const el of root.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);
	for (const el of root.querySelectorAll('[data-i18n-title]')) { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); }
}
