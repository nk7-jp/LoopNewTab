# ストア掲載用メモ

## 掲載の基本情報

- カテゴリ：Chrome をカスタマイズ（Make Chrome Yours）＞ 機能と UI（Functionality & UI）
- 言語：日本語（_locales で英語・中国語（簡体）・韓国語にも対応）
- 公式 URL：https://nk7.jp
- ホームページ URL：https://github.com/nk7-jp/LoopNewTab
- サポート URL：https://github.com/nk7-jp/LoopNewTab/issues/new
- プライバシーポリシー：https://nk7.jp/policy/privacy/loopnewtab/
- 利用規約：https://nk7.jp/policy/app-terms/

## 説明（詳細）

新しいタブの背景に動画をループ再生して、時計・天気・ショートカットを好きな位置に並べられる拡張機能です。

■ 背景の動画
・YouTube：プレイリストか動画の URL を入れるだけ。音なしでループ再生します（ランダム再生も可）
・自分のサーバー：mp4 / WebM と一覧の JSON を置けば、開くたびにランダムで1本流します。動画は端末に保存するので、毎回ダウンロードしません。認証（Authorization ヘッダー）にも対応

■ 時計
24時間／12時間、秒、日付、太さ、大きさ、位置を選べます

■ 天気
Open-Meteo の天気を表示。地点は地名検索・現在地・緯度経度から。降水確率と風速の表示も切り替えられます

■ ショートカット
追加・ドラッグで並べ替え・アイコン画像・1行の数・大きさ・名前の表示・別タブで開くを設定できます。ブックマークのフォルダと相互に同期することもできます（オン・オフ可）

■ 配置
時計・天気・ショートカットは、画面の9か所から好きな位置に置けます

設定は Google アカウントで共有され、同じアカウントの Chrome でそろいます。ファイルへの書き出し・読み込みもできます。
表示言語：日本語・English・简体中文・한국어
ソースコード：https://github.com/nk7-jp/LoopNewTab

## 単一用途の説明

新しいタブを、ループ再生する動画の背景と、時計・天気・ショートカットのページに置き換える。

## 権限の理由

- chrome_url_overrides（newtab）：新しいタブをこの拡張のページに置き換えるため
- storage：設定を保存し、Google アカウントで同期するため
- unlimitedStorage：利用者が指定したサーバーの背景動画を端末に保存し、新しいタブを開くたびにダウンロードしないようにするため
- favicon：ショートカットのアイコンを Chrome から取得するため（外部に問い合わせない）
- declarativeNetRequestWithHostAccess：YouTube の埋め込みプレーヤーは Referer がないと再生できない（エラー153）ため、この拡張が新しいタブで開く youtube-nocookie.com の埋め込みにだけ Referer ヘッダーを付けるため
- ホスト権限 www.youtube-nocookie.com：上記の Referer の付与のため
- ホスト権限 api.open-meteo.com / geocoding-api.open-meteo.com：天気の取得と地名検索のため
- bookmarks（optional）：利用者が「ブックマークのフォルダと同期する」をオンにしたときだけ許可を求め、選んだフォルダのブックマークをショートカットとして表示・編集するため
- 任意のホスト権限（optional）：利用者が背景動画のサーバーを設定したときだけ、そのサーバー1つに限って許可を求め、動画一覧と動画を読むため

## リモートコード

使っていない（スクリプトはすべて拡張の中にある。YouTube は iframe の埋め込みのみ）

## データの扱い

- 位置情報：天気の地点を「現在地」にしたときだけ使う。端末に保存し、Open-Meteo には緯度・経度だけ送る
- 認証情報：利用者が入れたサーバーの Authorization の値を端末に保存し、そのサーバーにだけ送る
- 販売・第三者への提供・目的外の利用はしない

## 画像（store/ フォルダ）

| ファイル | 大きさ | ストアの欄 |
|---|---|---|
| icon-128.png | 128×128 | ストアのアイコン（拡張の icons/icon128.png と同じ） |
| shot1-newtab.png | 1280×800 | スクリーンショット 1：新しいタブ（動画の背景・天気・時計・ショートカット） |
| shot2-folder.png | 1280×800 | スクリーンショット 2：ブックマークのフォルダを開いたところ |
| shot3-settings.png | 1280×800 | スクリーンショット 3：設定（全般・背景） |
| shot4-settings-clock.png | 1280×800 | スクリーンショット 4：設定（時計・天気） |
| shot5-english.png | 1280×800 | スクリーンショット 5：英語表示・別の配置 |
| promo-small-440x280.png | 440×280 | 小さいプロモーション タイル（必須） |
| promo-marquee-1400x560.png | 1400×560 | マーキー プロモーション タイル（任意） |

背景の風景は架空のもの（store/source/scene.svg）、ショートカットのサイトは example.com の架空のもの、天気は見本の値です。プロモ画像は store/source/promo.html を Chrome で各サイズに開いて撮っています。
