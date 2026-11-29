// ショートカットとブックマークのフォルダの同期
// bookmarks は任意の権限。オンにしたときだけ許可を求める（別の端末で同期されてきた設定でも、許可がなければ普通のショートカットのまま）
'use strict';

async function lntBmAvailable() {
	try {
		return !!chrome.bookmarks && await chrome.permissions.contains({ permissions: ['bookmarks'] });
	} catch (_) {
		return false;
	}
}

// 設定のフォルダを、この端末のフォルダ ID にする（ID → 場所 → ブックマーク バー の順に探す）
// 場所は [いちばん上のフォルダの ID, その下のフォルダ名, …]。いちばん上（1 = バー、2 = その他）の ID は
// どの端末でも同じだが、名前は Chrome の言語で変わるので ID で持つ
async function lntBmFolderId(bm) {
	const path = bm.folderPath || [];
	try {
		const [n] = await chrome.bookmarks.get(String(bm.folderId));
		if (n && !n.url && (!path.length || (await lntBmPath(n.id)).join('/') === path.join('/'))) return n.id;
	} catch (_) { /* その ID のフォルダはない */ }
	if (path.length) {
		try {
			let [node] = await chrome.bookmarks.getSubTree(String(path[0]));
			for (const title of path.slice(1)) {
				node = (node.children || []).find((c) => !c.url && c.title === title);
				if (!node) break;
			}
			if (node) return node.id;
		} catch (_) { /* 見つからない */ }
	}
	return '1';
}

async function lntBmPath(id) {
	const titles = [];
	let cur = String(id);
	for (;;) {
		const [n] = await chrome.bookmarks.get(cur);
		if (!n.parentId || n.parentId === '0') return [n.id, ...titles];
		titles.unshift(n.title);
		cur = n.parentId;
	}
}

// フォルダの中のブックマーク（フォルダは飛ばす）をショートカットの形で返す
async function lntBmItems(sc) {
	const folderId = await lntBmFolderId(sc.bookmarks);
	const kids = await chrome.bookmarks.getChildren(folderId);
	const items = kids.filter((k) => k.url).map((k) => ({
		id: k.id, title: k.title, url: k.url, icon: (sc.icons || {})[k.url] || '', index: k.index,
	}));
	return { folderId, items, all: kids };
}

// すべてのフォルダを、字下げ付きの一覧にする（設定画面の選択用）
async function lntBmFolders() {
	const [root] = await chrome.bookmarks.getTree();
	const out = [];
	const walk = (nodes, depth) => {
		for (const n of nodes || []) {
			if (n.url) continue;
			out.push({ id: n.id, title: n.title, depth });
			walk(n.children, depth + 1);
		}
	};
	walk(root.children, 0);
	return out;
}

// ブックマークが変わったら呼ぶ（短い間にまとめて1回）
function lntBmWatch(fn) {
	if (!chrome.bookmarks) return;
	let timer = 0;
	const kick = () => { clearTimeout(timer); timer = setTimeout(fn, 200); };
	for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
		chrome.bookmarks[ev]?.addListener(kick);
	}
}
