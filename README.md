# BLUEWALKER // Tactical Cyber-Operations Console

映画的かつ技術的リアリティを追求した、OS風フローティングウィンドウ型 Webハッキングシミュレーター（Vite + React + TypeScript + Three.js + Web Audio API）。

## 主な機能

- **4つの作戦シナリオ（Mission Launcher & 上部バー即時切替）**
  1. `OPERATION: MARUBISHI LEDGER` — 基幹ERP侵入・権限昇格・SWIFT MT103送金バッチ改ざん (`$10,000,000` → `$100,000,000`)
  2. `OPERATION: SILENT NIGHT` — 通信交換局ARPスプーフィング・SIP/RTP傍受・BGP/RTT三角測量による敵拠点特定
  3. `OPERATION: IRON DOME / HQ-9` — 4ch監視カメラRTSPループ映像注入・防空レーダーDRFMジャミング＆PLC掌握
  4. `OPERATION: BAKU EXTRACTION` — 監視カメラ超解像AI（3段階パス）・68点顔認証照合・市街信号SCADA＆検問ゲート制御
- **厳密なターミナル入力エンジン**
  - グローバルキーキャプチャによる **1キー = 1文字進行**（未入力コマンドのゴースト表示なし）
  - `Enter` でコマンド実行・標準出力ログ順次ストリーム・GUIポップアップ＆全画面オーバーレイ連動
- **フローティングウィンドウ管理 & ドック**
  - ターミナルを含む全7ウィンドウの自由ドラッグ移動、8方向リサイズ、最前面フォーカス（`z-index`）、最小化・閉じる・下部ドック再表示
- **6種のリッチGUIモジュール**
  - Three.js 3Dワイヤーフレーム地球儀（大圏ルーティングアーク）
  - 4ch CCTV監視カメラマトリクス（NVG暗視 / FLIRサーマル / モノクロANPR / 地下廊下 + 1ch拡大）
  - 超解像・68点ランドマーク顔認証インスペクター
  - HQ-9 タクティカルレーダースコープ（SCAN / LOCK / DRFM JAM / SEIZE）
  - SWIFT MT103 送金システム改ざんモニター（Diff & HMAC-SHA256再計算演出）
  - システムテレメトリ（リアルタイムFFTスペクトラム＆オシロスコープ波形 / ファイアウォールポート行列 / 暗号解析）
- **プロシージャル音響（Web Audio API）& 全画面演出**
  - 外部音声ファイル依存ゼロの打鍵音・実行音・警報音・成功和音（ミュート切替対応）
  - カスケード警告付き赤エラー（`ALERT`）および緑成功（`PASSED`）オーバーレイ

## セットアップ・起動

```bash
npm install
npm run dev
```

## ビルド

```bash
npm run build
```
