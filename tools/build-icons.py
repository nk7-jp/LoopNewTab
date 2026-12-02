#!/usr/bin/env python3
"""Lucide（ISC）のアイコンを、拡張に入れる小さな JSON にする。
使い方：npm pack lucide-static して展開したフォルダを引数に渡す
  python3 tools/build-icons.py /path/to/package
出力：extension/vendor/lucide/icons.json（名前 → SVG の中身）、tags.json（名前 → 検索語）、LICENSE"""
import json, pathlib, re, sys, shutil

pkg = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parent.parent / 'extension' / 'vendor' / 'lucide'
out.mkdir(parents=True, exist_ok=True)

icons = {}
for f in sorted((pkg / 'icons').glob('*.svg')):
    svg = f.read_text(encoding='utf-8')
    inner = re.search(r'<svg[^>]*>(.*)</svg>', svg, re.S).group(1)
    inner = re.sub(r'\s+', ' ', inner).replace('> <', '><').strip()
    icons[f.stem] = inner
tags = json.loads((pkg / 'tags.json').read_text(encoding='utf-8'))
tags = {k: v for k, v in tags.items() if k in icons}

# 日本語で探すときの言葉（→ 英語の検索語）
JA = {
 '学校': 'school', '大学': 'graduation', '勉強': 'book', '研究': 'flask', '授業': 'presentation', '本': 'book',
 '仕事': 'briefcase', 'バイト': 'briefcase', '会社': 'building', 'お店': 'store', '店': 'store', 'シフト': 'calendar-clock', '勤怠': 'clock',
 '開発': 'code', 'コード': 'code', 'プログラム': 'terminal', 'サーバー': 'server', 'データ': 'database', 'クラウド': 'cloud', 'サイト': 'globe', 'ウェブ': 'globe',
 'ネット': 'wifi', 'ネットワーク': 'network', 'ルーター': 'router', 'パソコン': 'laptop', 'PC': 'monitor', 'スマホ': 'smartphone', '設定': 'settings', '道具': 'wrench', 'ツール': 'wrench',
 'バイク': 'motorbike', '自転車': 'bike', '車': 'car', 'ドライブ': 'car', 'ツーリング': 'map', '道': 'route', '高速': 'route', 'ガソリン': 'fuel', 'ヘルメット': 'hard-hat',
 '旅行': 'plane', 'おでかけ': 'luggage', '電車': 'train', '新幹線': 'train', '飛行機': 'plane', 'ホテル': 'hotel', '宿': 'bed', '地図': 'map', '場所': 'map-pin', 'キャンプ': 'tent', '山': 'mountain',
 'くらし': 'home', '家': 'home', '生活': 'home', 'お金': 'wallet', '財布': 'wallet', '銀行': 'landmark', 'カード': 'credit-card', '証券': 'chart', '投資': 'trending-up', '電気': 'zap', '買い物': 'shopping', '病院': 'hospital', '薬': 'pill', '健康': 'heart-pulse',
 'メール': 'mail', '連絡': 'message', 'チャット': 'message', 'スレ': 'messages', '掲示板': 'messages', 'SNS': 'share', 'ニュース': 'newspaper', '天気': 'cloud-sun', '雨': 'cloud-rain',
 'カレンダー': 'calendar', '予定': 'calendar', '時計': 'clock', '動画': 'video', '映画': 'film', '音楽': 'music', '写真': 'image', 'カメラ': 'camera', 'ゲーム': 'gamepad',
 '食べ物': 'utensils', 'ごはん': 'utensils', 'コーヒー': 'coffee', 'パスワード': 'key', '鍵': 'lock', 'セキュリティ': 'shield', 'ファイル': 'file', 'フォルダ': 'folder', 'メモ': 'notebook', '星': 'star', 'お気に入り': 'star', 'ハート': 'heart',
}
(out / 'icons.json').write_text(json.dumps(icons, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(out / 'tags.json').write_text(json.dumps({'tags': tags, 'ja': JA}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
shutil.copy(pkg / 'LICENSE', out / 'LICENSE')
print(len(icons), 'icons', (out / 'icons.json').stat().st_size // 1024, 'KB', (out / 'tags.json').stat().st_size // 1024, 'KB')
