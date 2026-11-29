// 背景の動画：YouTube の埋め込み／自分のサーバーの mp4
'use strict';

const LNT_YT_ORIGIN = 'https://www.youtube-nocookie.com';
const LNT_CACHE = 'lnt-videos-v1';

function lntShuffle(a) {
	const b = a.slice();
	for (let i = b.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[b[i], b[j]] = [b[j], b[i]];
	}
	return b;
}

function lntPick(a) {
	return a[Math.floor(Math.random() * a.length)];
}

class LntBackground {
	constructor(bgEl, sourceEl) {
		this.bgEl = bgEl;
		this.sourceEl = sourceEl;
		this.cleanup = [];
	}

	stop() {
		for (const fn of this.cleanup.splice(0)) {
			try { fn(); } catch (_) { /* 片付けの失敗は無視 */ }
		}
		this.bgEl.textContent = '';
		this.setSource('');
	}

	setSource(text, href, title) {
		const a = this.sourceEl;
		if (!text) { a.hidden = true; a.textContent = ''; a.removeAttribute('href'); return; }
		a.hidden = false;
		a.textContent = text;
		a.title = title || text;
		if (href) a.href = href; else a.removeAttribute('href');
	}

	async start(bg) {
		this.stop();
		if (bg.mode === 'youtube') return this.startYouTube(bg.youtube);
		if (bg.mode === 'server') return this.startServer(bg.server);
	}

	// ---------- YouTube ----------
	startYouTube(cfg) {
		const { list, videos } = lntParseYouTube(cfg.source);
		if (!list && !videos.length) {
			this.setSource('YouTube の URL が読めませんでした（設定を確認）');
			return;
		}
		const p = new URLSearchParams({
			autoplay: '1', mute: '1', controls: '0', playsinline: '1', rel: '0',
			iv_load_policy: '3', disablekb: '1', fs: '0', loop: '1', enablejsapi: '1',
			origin: location.origin,
		});
		let path;
		if (list) {
			path = 'videoseries';
			p.set('list', list);
		} else {
			const order = cfg.shuffle ? lntShuffle(videos) : videos;
			path = order[0];
			p.set('playlist', order.join(',')); // 1本でもループさせるのに要る
		}

		const frame = document.createElement('iframe');
		frame.src = `${LNT_YT_ORIGIN}/embed/${path}?${p}`;
		frame.allow = 'autoplay; encrypted-media; picture-in-picture';
		frame.referrerPolicy = 'strict-origin-when-cross-origin';
		frame.title = 'YouTube';
		frame.tabIndex = -1;
		this.bgEl.appendChild(frame);

		const fallbackHref = list ? `https://www.youtube.com/playlist?list=${list}` : `https://www.youtube.com/watch?v=${path}`;
		this.setSource('▶ YouTube', fallbackHref);

		const send = (func, args = []) => {
			frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 'lnt', channel: 'widget' }), LNT_YT_ORIGIN);
		};
		let shuffled = !list || !cfg.shuffle;
		let currentId = '';
		const showTimer = setTimeout(() => frame.classList.add('show'), 4000);

		const onMsg = (e) => {
			if (e.origin !== LNT_YT_ORIGIN || e.source !== frame.contentWindow) return;
			let data;
			try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (_) { return; }
			if (!data || typeof data !== 'object') return;
			const info = data.info || {};
			if (data.event === 'onReady') send('mute');
			if (data.event === 'onError') this.setSource('YouTube を再生できませんでした（埋め込み不可の動画かもしれません）', fallbackHref);
			// プレイリストの長さがわかったら、ランダムな位置から始める
			if (!shuffled && Array.isArray(info.playlist) && info.playlist.length > 1) {
				shuffled = true;
				send('setShuffle', [true]);
				send('setLoop', [true]);
				send('playVideoAt', [Math.floor(Math.random() * info.playlist.length)]);
			}
			if (info.playerState === 1) {
				clearTimeout(showTimer);
				frame.classList.add('show');
			}
			const vd = info.videoData;
			if (vd && vd.video_id && vd.video_id !== currentId) {
				currentId = vd.video_id;
				const t = [vd.title, vd.author].filter(Boolean).join(' — ');
				if (t) this.setSource('▶ ' + t, `https://www.youtube.com/watch?v=${currentId}${list ? '&list=' + list : ''}`);
			}
		};
		window.addEventListener('message', onMsg);
		// 埋め込みに「状態を教えて」と頼む（YouTube IFrame API と同じやりとり）
		const listen = () => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'lnt', channel: 'widget' }), LNT_YT_ORIGIN);
		frame.addEventListener('load', () => { listen(); setTimeout(listen, 1000); });

		this.cleanup.push(() => window.removeEventListener('message', onMsg), () => clearTimeout(showTimer));
	}

	// ---------- 自分のサーバー ----------
	async startServer(cfg) {
		if (!cfg.listUrl) {
			this.setSource('動画一覧の URL が未設定です');
			return;
		}
		const headers = cfg.auth ? { Authorization: cfg.auth } : {};
		let urls;
		try {
			urls = await this.getList(cfg, headers);
		} catch (e) {
			console.warn('LoopNewTab: list', e);
			this.setSource('動画一覧を読めませんでした（URL・アクセス許可・認証を確認）');
			return;
		}
		if (!urls.length) {
			this.setSource('動画一覧が空です');
			return;
		}

		let cache = null;
		try { cache = await caches.open(LNT_CACHE); } catch (_) { /* キャッシュが使えないときはそのまま再生 */ }
		let cached = [];
		if (cache) {
			const keys = (await cache.keys()).map((r) => r.url);
			// 一覧から消えた動画は端末からも消す
			for (const k of keys) if (!urls.includes(k)) await cache.delete(k);
			cached = keys.filter((k) => urls.includes(k));
		}

		const video = document.createElement('video');
		video.muted = true;
		video.autoplay = true;
		video.playsInline = true;
		video.loop = !cfg.next;
		video.setAttribute('disablepictureinpicture', '');
		this.bgEl.appendChild(video);
		let objUrl = '';
		let playing = '';
		const revoke = () => { if (objUrl) URL.revokeObjectURL(objUrl); objUrl = ''; };
		this.cleanup.push(revoke, () => { video.pause(); video.removeAttribute('src'); video.load(); });

		const play = async (url) => {
			playing = url;
			revoke();
			let resp = cache ? await cache.match(url) : null;
			if (!resp && cfg.auth) {
				resp = await fetch(url, { headers, credentials: 'omit' });
				if (!resp.ok) throw new Error('HTTP ' + resp.status);
				if (cache) await cache.put(url, resp.clone()).catch(() => {});
			}
			if (resp) {
				objUrl = URL.createObjectURL(await resp.blob());
				video.src = objUrl;
			} else {
				video.src = url; // 認証なしなら、保存されるまではそのまま流す
			}
			await video.play().catch(() => {});
		};

		video.addEventListener('playing', () => video.classList.add('show'), { once: true });
		video.addEventListener('error', () => this.setSource('動画を再生できませんでした'));
		if (cfg.next) {
			video.addEventListener('ended', async () => {
				const pool = (cache ? (await cache.keys()).map((r) => r.url).filter((k) => urls.includes(k)) : urls)
					.filter((u) => u !== playing);
				play(pool.length ? lntPick(pool) : playing).catch(() => {});
			});
		}

		const first = cached.length ? lntPick(cached) : lntPick(urls);
		try {
			await play(first);
		} catch (e) {
			console.warn('LoopNewTab: play', e);
			this.setSource('動画を読めませんでした（認証を確認）');
			return;
		}

		if (cache) this.fillCache(cache, cfg, headers, urls, playing).catch((e) => console.warn('LoopNewTab: cache', e));
	}

	async getList(cfg, headers) {
		const { serverList } = await chrome.storage.local.get('serverList');
		const fresh = serverList && serverList.listUrl === cfg.listUrl && serverList.auth === !!cfg.auth
			&& Date.now() - serverList.at < Math.max(0.25, cfg.refreshHours) * 3600e3;
		if (fresh) return serverList.urls;
		try {
			const res = await fetch(cfg.listUrl, { headers, cache: 'no-cache', credentials: 'omit' });
			if (!res.ok) throw new Error('HTTP ' + res.status);
			const urls = lntParseVideoList(await res.json(), res.url || cfg.listUrl);
			await chrome.storage.local.set({ serverList: { listUrl: cfg.listUrl, auth: !!cfg.auth, at: Date.now(), urls } });
			return urls;
		} catch (e) {
			// 読めなかったときは前回の一覧で続ける
			if (serverList && serverList.listUrl === cfg.listUrl) return serverList.urls;
			throw e;
		}
	}

	// 端末に保存する本数まで、1回に1本ずつ足していく
	async fillCache(cache, cfg, headers, urls, playing) {
		const max = Math.max(1, Math.min(50, cfg.cacheMax | 0));
		let keys = (await cache.keys()).map((r) => r.url).filter((k) => urls.includes(k));
		// 多すぎる分は、再生中以外から消す
		const extra = lntShuffle(keys.filter((k) => k !== playing)).slice(0, Math.max(0, keys.length - max));
		for (const k of extra) await cache.delete(k);
		keys = keys.filter((k) => !extra.includes(k));
		if (keys.length >= max) return;
		const todo = urls.filter((u) => !keys.includes(u));
		if (!todo.length) return;

		// 同時に開いたタブで何本も落とさないよう、最低10分あける（1本もないときは別）
		const { lastFill = 0 } = await chrome.storage.local.get('lastFill');
		if (keys.length > 0 && Date.now() - lastFill < 10 * 60e3) return;
		await chrome.storage.local.set({ lastFill: Date.now() });

		const url = todo.includes(playing) ? playing : lntPick(todo);
		const res = await fetch(url, { headers, credentials: 'omit' });
		if (res.ok) await cache.put(url, res);
	}
}
