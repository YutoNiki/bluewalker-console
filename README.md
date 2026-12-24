# BLUEWALKER // Tactical Cyber-Operations Console

映画的かつ技術的リアリティを追求した、OS風フローティングウィンドウ型 Webハッキングシミュレーター（Vite + React + TypeScript + Three.js + Web Audio API）。

## 主な機能

- **4つの作戦シナリオ（Mission Launcher & 上部バー即時切替）**
  1. `OPERATION: MARUBISHI LEDGER` — 基幹ERP侵入・権限昇格・SWIFT MT103送金バッチ改ざん (`$10,000,000` → `$100,000,000`)
  2. `OPERATION: SILENT NIGHT` — 通信交換局ARPスプーフィング・SIP/RTP傍受・BGP/RTT三角測量による敵拠点特定
  3. `OPERATION: IRON DOME / HQ-9` — 4ch監視カメラRTSPループ映像注入・防空レーダーDRFMジャミング＆PLC掌握
  4. `OPERATION: BAKU EXTRACTION` — 監視カメラ超解像AI（3段階パス）・68点顔認証照合・市街信号SCADA＆検問ゲート制御
- **エンドレス LIVE-OPS** — 全10フェーズ完了後も、8種類の作戦が内容を変えながら途切れず続く
- **厳密なターミナル入力エンジン**
  - グローバルキーキャプチャによる **1キー = 1文字進行**（未入力コマンドのゴースト表示なし）
  - `Enter` でコマンド実行・標準出力ログ順次ストリーム・GUIポップアップ＆全画面オーバーレイ連動
  - 実行したコマンドのデータが、プロンプトから連動ウィンドウへ流れ込むリンク演出
- **フローティングウィンドウ管理 & ドック**
  - ターミナルを含む全11ウィンドウの自由ドラッグ移動、8方向リサイズ、最前面フォーカス（`z-index`）、最小化・閉じる・下部ドック再表示
  - 4つのレイアウト: `GRID`（全ウィンドウを整列）／`FOCUS`（主画面1つ＋ライブサムネイル）／`CASCADE`（重ね表示）／`FREE`（手動配置）
  - 手で動かしたウィンドウはピン留めされ、自動整列の対象から外れる
- **キルチェーン・タイムライン**
  - 各フェーズの ATT&CK 戦術、結果の色、敵の逆探知率（TRACE）、経過時間。完了フェーズをクリックするとログの該当箇所へ移動
- **10種のリッチGUIモジュール**
  - 3D地球儀（海岸線・夜の街明かり・衛星軌道・大圏ルーティングアーク）
  - 4ch CCTV監視カメラマトリクス（NVG暗視 / FLIRサーマル / モノクロANPR / 地下廊下 + 1ch拡大）
  - 超解像・68点ランドマーク顔認証インスペクター
  - 衛星画像（合成開口レーダー / 光学 / 赤外線、6地点）
  - HQ-9 タクティカルレーダースコープ（SCAN / LOCK / DRFM JAM / SEIZE）
  - SWIFT MT103 送金システム改ざんモニター（Diff & HMAC-SHA256再計算演出）
  - 通話傍受（2chスペクトログラム・声紋・同期文字起こし）
  - パケット16進ダンプ＆ROPチェーン注入
  - 侵入経路トポロジ（ミッションごとのネットワーク図）
  - システムテレメトリ（コンソールの実音＋RFのスペクトラム / ファイアウォールポート行列 / 暗号解析）
- **プロシージャル音響（Web Audio API）& 全画面演出**
  - 外部音声ファイル依存ゼロ。機械的で暗いサイバーサウンドと、逆探知率に応じて緊迫する環境音（全体のミュートのほか、環境音だけのオフも可能）
  - 6種の全画面オーバーレイ（`ALERT` / `PASSED` / `BREACH` / `SATELLITE_LOCK` / `TRACE_EVADED` / `EMP_JAM`）。約1.4秒で自動消去、任意のキーかクリックで即解除

## キー操作

| キー | 動作 |
| --- | --- |
| 任意の文字キー | コマンドを1文字入力 |
| `Backspace` | 1文字削除 |
| `Enter` | コマンド実行（途中なら残りを自動補完） |
| `Alt` / `⌥` + `1`〜`4` | レイアウト切替（GRID / FOCUS / CASCADE / FREE） |
| `1`〜`4` | ミッション選択（Mission Launcher 表示中） |
| `Esc` | Mission Launcher を閉じて作戦に戻る |

ウィンドウのタイトルバーをダブルクリックすると主画面に拡大し、もう一度で元の配置に戻ります。

## セットアップ・起動

```bash
npm install
npm run dev
```

## ビルド

```bash
npm run build
```

## 公開（Cloudflare）

公開先は <https://bluewalker.eucaly-labs.net> です。ビルドした `dist/` を Cloudflare Workers の静的サイトとして配信します。設定とサブドメインは `wrangler.jsonc` に書いてあります。

公開・更新する（ビルドも自動で行います）:

```bash
npx wrangler deploy
```

1つ前の版に戻す:

```bash
npx wrangler rollback
```

公開をやめる（サイトを Cloudflare から削除します）:

```bash
npx wrangler delete
```

アクセス解析のスクリプトは読み込みません。Cloudflare が自動で差し込むのを `public/_headers` で止めています。このサイトだけの設定で、同じドメインの他のサイトには影響しません。

誰でも見られるページなので、シナリオに実在の IP アドレス・電話番号・銀行コードを書かないでください。文書用の範囲（`192.0.2.0/24`、`198.51.100.0/24`、`203.0.113.0/24`、`AS64496`〜`AS64511`）を使います。

## リンクのプレビューとアイコン

リンクを貼ったときに出る題名・説明文・画像は、`index.html` の `og:` の行で決めています。画像は `public/og-image.jpg`（1200×630）、アイコンは `public/` の `favicon.svg`・`favicon.ico`・`apple-touch-icon.png` です。

画像の文言やデザインは `design/og-image.html` で変えます。`npm run dev` を動かしたまま、次の2つで書き出します（Mac の場合。2つ目には ImageMagick が必要です）:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --user-data-dir="$(mktemp -d)" --window-size=600,315 --force-device-scale-factor=2 --hide-scrollbars --virtual-time-budget=10000 --screenshot=/tmp/og-image.png http://localhost:5173/design/og-image.html
```

```bash
magick /tmp/og-image.png -strip -sampling-factor 4:4:4 -interlace JPEG -quality 88 public/og-image.jpg
```

SNS やチャットは画像を URL で覚えています。差し替えたときは、`index.html` の `og:image` の末尾にある `?v=2` の数字を1つ増やします。

カードによっては画像の左右が正方形近くまで切り取られるため、文字は中央に収めてください。

## 元に戻す

2026年12月のブラッシュアップは、`feat/tactical-layouts-and-fx` ブランチの小さなコミットの積み重ねです。変更前の最後のコミットは `3024a09` です。

変更前の版を開く:

```bash
git switch -c before-brushup 3024a09
```

途中の段階を開く（番号は `git log --oneline 3024a09..feat/tactical-layouts-and-fx` で確認。どの段階も単独で型チェックが通ります）:

```bash
git switch -c my-version <コミット番号>
```

`main` に取り込んだ後で全体を取り消す（スカッシュマージした場合は `-m 1` を外す）:

```bash
git revert -m 1 <マージコミットの番号>
```

後のコミットは前のコミットを土台にしているため、個別に取り消すときは新しいものから順に行います。競合したら `git revert --abort` で何も変えずに中止できます。
