'use strict';

// YouTube の埋め込みは、どのサイトから再生されているか（Referer）がないと
// 「エラー153」で止まる。chrome-extension:// のページからは Referer が送られないので、
// この拡張が開いた埋め込みにだけ、配布元（nk7.jp）を Referer として付ける。
const YT_RULE_ID = 1;

async function setupYouTubeReferer() {
	await chrome.declarativeNetRequest.updateDynamicRules({
		removeRuleIds: [YT_RULE_ID],
		addRules: [{
			id: YT_RULE_ID,
			priority: 1,
			action: {
				type: 'modifyHeaders',
				requestHeaders: [{ header: 'Referer', operation: 'set', value: 'https://nk7.jp/' }],
			},
			condition: {
				urlFilter: '||www.youtube-nocookie.com/embed/',
				resourceTypes: ['sub_frame'],
				initiatorDomains: [chrome.runtime.id],
			},
		}],
	});
}

chrome.runtime.onInstalled.addListener(async (details) => {
	try { await setupYouTubeReferer(); } catch (e) { console.warn('LoopNewTab: rule', e); }
	if (details.reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => {
	setupYouTubeReferer().catch((e) => console.warn('LoopNewTab: rule', e));
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
