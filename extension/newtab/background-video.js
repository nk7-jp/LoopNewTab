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
		this.audio = { muted: true, volume: 50 };
		this.player = null; // { kind: 'yt', frame } | { kind: 'video', el }
		this.onBlocked = null; // 音ありで再生できなかったとき（自動再生の制限）に呼ぶ
	}

	// ---------- 音 ----------
	// 音が出るのは表に出ているタブだけ（裏に回ったら消音にする）
	setAudio(a) {
		this.audio = { ...this.audio, ...a };
		this.applyAudio();
	}

	applyAudio() {
		const pl = this.player;
		if (!pl) return;
		const muted = this.audio.muted || document.hidden;
		const vol = Math.max(0, Math.min(100, this.audio.volume | 0));
		if (pl.kind === 'yt') {
			this.ytSend(pl.frame, 'setVolume', [vol]);
			this.ytSend(pl.frame, muted ? 'mute' : 'unMute');
		} else if (pl.kind === 'video') {
			const v = pl.el;
			v.volume = vol / 100;
			v.muted = muted;
			if (!muted) {
				// 操作なしで音を出そうとして止められたら、消音に戻して再生を続ける
				setTimeout(() => {
					if (v.paused && !document.hidden && !v.ended) {
						v.muted = true;
						v.play().catch(() => {});
						this.onBlocked?.();
					}
				}, 300);
			}
		}
	}

	stop() {
		this.player = null;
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
		this.bgEl.classList.toggle('contain', bg.fit === 'contain');
		if (bg.mode === 'youtube') {
			const { list } = lntParseYouTube(bg.youtube.source);
			if (list && bg.youtube.playlistPlayer) return this.startYouTubePlaylist(bg.youtube, list);
			return this.startYouTube(bg.youtube);
		}
		if (bg.mode === 'server') return this.startServer(bg.server);
	}

	// ---------- YouTube ----------
	// プレイリスト用のプレーヤー（embed/videoseries）は「前へ・一時停止・次へ」のボタンを画面の真ん中に出すので使わない。
	// プレイリストは裏で一度だけ読んで動画IDの一覧にし、再生は1本用のプレーヤーで、終わったら次の動画に切り替える。
	ytSend(frame, func, args = []) {
		frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 'lnt', channel: 'widget' }), LNT_YT_ORIGIN);
	}

	ytListen(frame, onData) {
		const onMsg = (e) => {
			if (e.origin !== LNT_YT_ORIGIN || e.source !== frame.contentWindow) return;
			let data;
			try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (_) { return; }
			if (data && typeof data === 'object') onData(data);
		};
		window.addEventListener('message', onMsg);
		// 埋め込みに「状態を教えて」と頼む（YouTube IFrame API と同じやりとり）
		const hello = () => frame.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'lnt', channel: 'widget' }), LNT_YT_ORIGIN);
		frame.addEventListener('load', () => { hello(); setTimeout(hello, 1000); setTimeout(hello, 3000); });
		return () => window.removeEventListener('message', onMsg);
	}

	ytParams(extra) {
		return new URLSearchParams({
			autoplay: '1', mute: '1', controls: '0', playsinline: '1', rel: '0',
			iv_load_policy: '3', disablekb: '1', fs: '0', enablejsapi: '1',
			origin: location.origin, ...extra,
		});
	}

	// プレイリストの動画IDを取る（6時間覚えておく）。見えない小さなプレーヤーで読む
	// 前に読んだ一覧があれば、待たずにそれを使う（6時間たっていたら、動画が始まってから裏で読み直す）
	async ytPlaylistIds(list) {
		const { ytList } = await chrome.storage.local.get('ytList');
		if (ytList && ytList.list === list && ytList.ids.length) {
			if (Date.now() - ytList.at > 6 * 3600e3) {
				const timer = setTimeout(() => this.ytFetchPlaylist(list, ytList).catch(() => {}), 15000);
				this.cleanup.push(() => clearTimeout(timer));
			}
			return ytList.ids;
		}
		return this.ytFetchPlaylist(list, ytList);
	}

	async ytFetchPlaylist(list, ytList) {
		const ids = await new Promise((resolve) => {
			const f = document.createElement('iframe');
			f.className = 'probe';
			f.src = `${LNT_YT_ORIGIN}/embed/videoseries?${this.ytParams({ list, autoplay: '0' })}`;
			f.allow = 'autoplay; encrypted-media';
			f.referrerPolicy = 'strict-origin-when-cross-origin';
			f.tabIndex = -1;
			let done = false;
			const finish = (v) => {
				if (done) return;
				done = true;
				off();
				clearTimeout(timer);
				f.remove();
				resolve(v);
			};
			const off = this.ytListen(f, (d) => {
				const pl = d.info && d.info.playlist;
				if (Array.isArray(pl) && pl.length) finish(pl.filter((x) => /^[\w-]{11}$/.test(x)));
			});
			const timer = setTimeout(() => finish([]), 12000);
			this.cleanup.push(() => finish([]));
			this.bgEl.appendChild(f);
		});
		if (ids.length) await chrome.storage.local.set({ ytList: { list, ids, at: Date.now() } });
		else if (ytList && ytList.list === list) return ytList.ids; // 読めなかったら前回の一覧
		return ids;
	}

	async startYouTube(cfg) {
		const { list, videos } = lntParseYouTube(cfg.source);
		if (!list && !videos.length) {
			this.setSource(t('ytBadUrl'));
			return;
		}
		let ids = videos.slice();
		if (list) {
			const fromList = await this.ytPlaylistIds(list);
			ids = ids.concat(fromList.filter((x) => !ids.includes(x)));
		}
		const listHref = list ? `https://www.youtube.com/playlist?list=${list}` : '';
		if (!ids.length) {
			this.setSource(t('ytError'), listHref);
			return;
		}

		let order = cfg.shuffle ? lntShuffle(ids) : ids;
		let pos = 0;
		const frame = document.createElement('iframe');
		frame.src = `${LNT_YT_ORIGIN}/embed/${order[0]}?${this.ytParams({})}`;
		frame.allow = 'autoplay; encrypted-media';
		frame.referrerPolicy = 'strict-origin-when-cross-origin';
		frame.title = 'YouTube';
		frame.tabIndex = -1;
		this.bgEl.appendChild(frame);
		this.player = { kind: 'yt', frame };

		const send = (func, args) => this.ytSend(frame, func, args);
		const linkFor = (id) => `https://www.youtube.com/watch?v=${id}${list ? '&list=' + list : ''}`;
		this.setSource('▶ YouTube', linkFor(order[0]));

		// 再生が始まったら見せる（読み込み中の黒い画面を出さないため）
		// 読み込みの間はサムネイルを出しておき、再生が始まったらすぐ動画に切り替える
		const poster = document.createElement('img');
		poster.className = 'poster';
		poster.alt = '';
		poster.src = `https://i.ytimg.com/vi/${order[0]}/maxresdefault.jpg`;
		poster.addEventListener('error', () => { if (!poster.src.includes('hqdefault')) poster.src = `https://i.ytimg.com/vi/${order[0]}/hqdefault.jpg`; });
		poster.addEventListener('load', () => { if (poster.naturalWidth <= 120 && !poster.src.includes('hqdefault')) poster.src = `https://i.ytimg.com/vi/${order[0]}/hqdefault.jpg`; });
		this.bgEl.insertBefore(poster, frame);
		const showVideo = () => { frame.classList.add('show'); poster.classList.add('gone'); };
		const showTimer = setTimeout(showVideo, 8000);
		let ending = false; // 終わりの直前に次へ切り替え済みか

		let errors = 0;
		const next = () => {
			if (order.length === 1) { send('seekTo', [0, true]); send('playVideo'); return; }
			pos++;
			if (pos >= order.length) { pos = 0; if (cfg.shuffle) order = lntShuffle(ids); }
			send('loadVideoById', [{ videoId: order[pos] }]);
			this.setSource('▶ YouTube', linkFor(order[pos]));
		};

		let currentId = '';
		const off = this.ytListen(frame, (d) => {
			const info = d.info || {};
			if (d.event === 'onReady') this.applyAudio();
			if (d.event === 'onError') {
				// 埋め込みできない動画などは飛ばす（全部だめなら知らせる）
				if (++errors >= Math.min(order.length, 5)) { this.setSource(t('ytError'), listHref || linkFor(order[pos])); return; }
				next();
				return;
			}
			const st = info.playerState;
			if (st === 1) { errors = 0; clearTimeout(showTimer); showVideo(); if (ending) this.applyAudio(); ending = false; }
			// 終わりの画面（関連動画など）が出る前に、1秒ほど手前で次へ（1本ならはじめから）
			if (!ending && typeof info.currentTime === 'number' && info.duration > 3 && info.currentTime >= info.duration - 1.2) {
				ending = true;
				next();
			}
			if (st === 0 && !ending) next();
			const vd = info.videoData;
			if (vd && vd.video_id && vd.video_id !== currentId) {
				currentId = vd.video_id;
				const tt = [vd.title, vd.author].filter(Boolean).join(' — ');
				if (tt) this.setSource('▶ ' + tt, linkFor(currentId));
			}
		});

		this.cleanup.push(off, () => clearTimeout(showTimer));
	}

	// プレイリスト用のプレーヤー：次の動画への切り替えを YouTube に任せる
	// （つなぎ目が自然になることがあるが、切り替わるときに「前へ・一時停止・次へ」のボタンが出る）
	startYouTubePlaylist(cfg, list) {
		const frame = document.createElement('iframe');
		frame.src = `${LNT_YT_ORIGIN}/embed/videoseries?${this.ytParams({ list, loop: '1' })}`;
		frame.allow = 'autoplay; encrypted-media';
		frame.referrerPolicy = 'strict-origin-when-cross-origin';
		frame.title = 'YouTube';
		frame.tabIndex = -1;
		this.bgEl.appendChild(frame);
		this.player = { kind: 'yt', frame };
		const send = (func, args) => this.ytSend(frame, func, args);
		const listHref = `https://www.youtube.com/playlist?list=${list}`;
		this.setSource('▶ YouTube', listHref);
		const showTimer = setTimeout(() => frame.classList.add('show'), 8000);
		let shuffled = !cfg.shuffle;
		let currentId = '';
		const off = this.ytListen(frame, (d) => {
			const info = d.info || {};
			if (d.event === 'onReady') this.applyAudio();
			if (d.event === 'onError') this.setSource(t('ytError'), listHref);
			// プレイリストの長さがわかったら、ランダムな位置から始める
			if (!shuffled && Array.isArray(info.playlist) && info.playlist.length > 1) {
				shuffled = true;
				send('setShuffle', [true]);
				send('setLoop', [true]);
				send('playVideoAt', [Math.floor(Math.random() * info.playlist.length)]);
			}
			if (info.playerState === 1) { clearTimeout(showTimer); frame.classList.add('show'); }
			const vd = info.videoData;
			if (vd && vd.video_id && vd.video_id !== currentId) {
				currentId = vd.video_id;
				this.applyAudio(); // 動画が替わっても音量を保つ
				const tt = [vd.title, vd.author].filter(Boolean).join(' — ');
				if (tt) this.setSource('▶ ' + tt, `https://www.youtube.com/watch?v=${currentId}&list=${list}`);
			}
		});
		this.cleanup.push(off, () => clearTimeout(showTimer));
	}

	// ---------- 自分のサーバー ----------
	async startServer(cfg) {
		if (!cfg.listUrl) {
			this.setSource(t('srvNoUrl'));
			return;
		}
		const headers = cfg.auth ? { Authorization: cfg.auth } : {};
		let urls;
		try {
			urls = await this.getList(cfg, headers);
		} catch (e) {
			console.warn('LoopNewTab: list', e);
			this.setSource(t('srvListFail'));
			return;
		}
		if (!urls.length) {
			this.setSource(t('srvEmpty'));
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
		this.player = { kind: 'video', el: video };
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

		video.addEventListener('playing', () => { video.classList.add('show'); this.applyAudio(); }, { once: true });
		video.addEventListener('error', () => this.setSource(t('srvPlayFail')));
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
			this.setSource(t('srvAuthFail'));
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
