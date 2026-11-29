# LoopNewTab

**新しいタブの背景に動画をループ再生して、時計・天気・ショートカットを自由に並べられる Chrome 拡張機能**

- ストア：（公開後に追記）

| | |
|---|---|
| 背景 | **YouTube**（プレイリストか動画の URL）または **自分のサーバーの動画**（mp4 / WebM）を、音なしでループ再生 |
| 時計 | 24時間／12時間、秒、日付、大きさ、位置 |
| 天気 | [Open-Meteo](https://open-meteo.com/)（無料・登録不要）。地点は地名検索／現在地／緯度・経度。降水確率・風速の表示切り替え |
| ショートカット | 追加・並べ替え（ドラッグ）・アイコン（自動 or 画像 URL）・1行の数・大きさ・名前・別タブで開く |
| 配置 | 時計・天気・ショートカットは、画面の 9 か所（左上〜右下）から好きな位置に |

## 設定

ツールバーのアイコン、または新しいタブ右下の歯車から開きます。変更はすぐ保存され、開いている新しいタブにもその場で反映されます。

### YouTube

プレイリストの URL（`https://www.youtube.com/playlist?list=...`）か、動画の URL を1行に1つ入れます。「ランダムな順番で流す」をオンにすると、プレイリストのランダムな位置から始めます。

- YouTube の埋め込みプレーヤーで再生します（動画をダウンロードはしません）。広告が流れることや、埋め込みが禁止されている動画は再生できないことがあります
- 右下に再生中の動画へのリンクが出ます

### 自分のサーバーの動画

動画と一覧（JSON）をサーバーに置き、一覧の URL を設定します。

```json
{ "videos": [ { "url": "ride-01.mp4" }, { "url": "https://example.com/v/ride-02.mp4" } ] }
```

`["ride-01.mp4", "ride-02.mp4"]` のような配列でもかまいません。相対パスは JSON の場所から数えます。

1. 一覧の URL を入れて「このサーバーへのアクセスを許可」を押す（そのサーバーにだけアクセスします）
2. 認証が要るなら、`Authorization` ヘッダーの値（`Bearer ...` や `Basic ...`）を入れる
3. 「一覧を読んでみる」で本数が出れば OK

新しいタブを開くたびに、端末に保存済みの動画からランダムに1本流します。保存は1回に1本ずつ（10分以上あけて）、設定した本数まで増やします。一覧から消した動画は端末からも消えます。

動画のおすすめ：1080p 以下、H.264（mp4）、音声なし、10〜30秒のループ。例：

```sh
ffmpeg -i input.mov -an -vf "scale=-2:1080,fps=30" -c:v libx264 -crf 26 -preset veryfast -movflags +faststart output.mp4
```

> 自分で撮った動画など、配信してよい動画だけを置いてください。

## 開発版を試す

1. このリポジトリをダウンロード（または `git clone`）
2. Chrome で `chrome://extensions` を開き、右上の「デベロッパー モード」をオン
3. 「パッケージ化されていない拡張機能を読み込む」で `extension/` フォルダを選ぶ

## フォルダ構成

```
extension/
  manifest.json              … 拡張全体の設定。バージョンはここ
  src/common.js              … 設定の初期値・読み書き、URL の読み取り
  src/background.js          … YouTube 埋め込み用のヘッダー設定、インストール時に設定画面を開く
  newtab/newtab.html, .css   … 新しいタブ
  newtab/background-video.js … 背景の動画（YouTube／サーバー＋キャッシュ）
  newtab/widgets.js          … 時計・天気・ショートカット
  options/                   … 設定画面
```

## 更新のしかた

1. `extension/` の中のファイルを直す
2. `extension/manifest.json` の `version` を上げる（例：0.1.0 → 0.1.1）
3. main に push する

version が上がっていれば GitHub Actions（`.github/workflows/release.yml`）が zip を作ってリリースに付け、Chrome ウェブストアにアップロードして審査に出す（Secrets とアイテム ID が設定してあるときだけ）。

### ストア提出に使う Secrets

| 名前 | 中身 |
|---|---|
| `CWS_CLIENT_ID` | Google Cloud の OAuth クライアントID |
| `CWS_CLIENT_SECRET` | 同じクライアントのシークレット |
| `CWS_REFRESH_TOKEN` | `https://www.googleapis.com/auth/chromewebstore` で取ったリフレッシュトークン |
| `CWS_PUBLISHER_ID` | デベロッパーダッシュボードの「アカウント」に出るパブリッシャーID |

ストアのアイテム ID は、Settings → Secrets and variables → Actions →「Variables」の `CWS_EXTENSION_ID` に入れる（Secret ではなく Variable）。アイテム ID は、最初の1回をダッシュボードから手でアップロードしたときに決まる。

## しくみ・権限

| 権限 | 使い道 |
|---|---|
| 新しいタブの置き換え | 新しいタブをこの拡張のページにする |
| `storage`, `unlimitedStorage` | 設定と、サーバーから落とした動画をこの端末に保存する |
| `favicon` | ショートカットのアイコンを Chrome から取る（外部に問い合わせない） |
| `declarativeNetRequestWithHostAccess` + `youtube-nocookie.com` | YouTube の埋め込みは Referer がないと再生できない（エラー153）ため、この拡張が開く埋め込みにだけ Referer（`https://nk7.jp/`）を付ける |
| `api.open-meteo.com`, `geocoding-api.open-meteo.com` | 天気と地名検索 |
| 任意のサイト（必要なときだけ） | 自分のサーバーの動画を使うとき、設定画面で許可したサーバーだけ |

## プライバシー

プライバシーポリシー：https://nk7.jp/policy/privacy/loopnewtab/ （利用規約：https://nk7.jp/policy/app-terms/）

この拡張機能は、利用者のデータを集めたり販売したりしません。通信するのは、設定した YouTube の動画、設定したサーバー、天気（Open-Meteo に地点の緯度・経度だけ）です。設定・現在地・動画はこの端末の中だけに保存します。

## ライセンス

[MIT](LICENSE)

天気データ：[Open-Meteo.com](https://open-meteo.com/)（CC BY 4.0）。YouTube は Google LLC の商標です。
