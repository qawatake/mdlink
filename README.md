# mdlink

## ざっくり
表示中のブラウザあるいはクリップボード上の URL から, マークダウン用のリンクを生成する.

## 対応ブラウザ
- Safari
- Google Chrome
- Brave Browser
- Vivaldi
- Sidekick

## 使い方
1. Alfred の検索窓に `mdlink` と入力する.
2. 実行した状況により, 動作は変わる.
  - ブラウザを表示しながら実行した場合, 表示中のページのタイトルが表示される.
  - そうでない場合, クリップボードにある URL をもとにして, 参照先のページのタイトルが表示される.
4. エンターキーを押すと, 表示されたタイトルとページの URL を含むマークダウン用リンク (e.g., `[Google](https://www.google.com)` がクリップボードにコピーされる.

[![Image from Gyazo](https://i.gyazo.com/d1e9f97f64f9c365ceb1edb3562b66bd.gif)](https://gyazo.com/d1e9f97f64f9c365ceb1edb3562b66bd)

## インストール手順
1. https://github.com/qawatake/mdlink/releases/latest から `mdlink.alfredworkflow` をダウンロード.
2. ダウンロードしたファイルを開けば, Alfred が自動的に workflow を追加してくれる (はず).
3. URL に `#見出し` が付いたページで, 見出しもタイトルに含めたい場合は, ブラウザで Apple Events からの JavaScript を許可する (無くても, タブのタイトルでリンクは作れる).
    - Chrome 系: ツールバー: [View] -> [Developer] -> [Allow JavaScript from Apple Events]
    - Safari: 開発メニュー (または Settings の Developer) の [Allow JavaScript from Apple Events]

## しくみ
- ブラウザが最前面のときは, 表示中のタブの URL とタイトルをブラウザに直接たずねる. ページの HTML は読まない.
- URL に `#見出し` があるときだけ, その id の見出しの文字をページにたずね, タイトルの頭に付ける.
- そうでないとき (およびブラウザの結果を出した後) は, クリップボードの URL を取りに行き (5 秒で打ち切り), `<title>` (無ければ `og:title`) を使う.

## workflow を構成するファイル
- `mdlink.js`: JavaScript for Automation (JXA) のスクリプト. Alfred の Script Filter から `osascript -l JavaScript mdlink.js` で呼ばれ, Script Filter の JSON を返す. ビルドは不要.
- `test.js`: `mdlink.js` のうち macOS に触れない関数のテスト. `make test` で走る.
- `<UID>.png`: Script Filter (キーワード) ごとのアイコン. Alfred は部品の UID と同じ名前の画像を読む. 中身は `icon.png` と同じ.
- `info.plist`: XML ファイル. Alfred Workflow の全体構成を記述したもの. Alfred によって自動的に生成される.
- `make workflow` で, リリース用の `mdlink.alfredworkflow` を作る.
