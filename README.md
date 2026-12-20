# LACQUER｜好きな曲のつながりを12曲で一枚のCDに

好きな曲がどの曲からどうつながってきたのかを1枚12曲・最大3枚組（計36曲）の系譜図として残し、試聴しながら辿れる音楽ポートレート＆文脈プレイヤーです。

再生数ランキングでも単なるプレイリストでもなく、「この曲が好きになったのは、あの曲があったから」という音の道すじを一枚の原盤（または3枚組ボックス）として編むために作られています。アカウント登録は不要で、フロントエンドは Next.js の静的エクスポート（`output: "export"`）で配信でき、楽曲検索・ID 解決・試聴はブラウザから iTunes Search / Lookup API および YouTube oEmbed / IFrame API へ直接アクセスします。

## 12曲×最大3枚組の系譜と原盤

1. **1枚12曲・最大3枚組（DISC 1〜3 / 計36曲）**
   - 1画面の系譜図を最も見やすい12曲（原点1〜3曲）に保ちつつ、趣味が広い場合は別の原曲から DISC 2・DISC 3 を追加して1つのリンク／1枚のPNG原本でまとめて共有できます。
   - PC では全体系譜マップ＋プレイヤーの2ペイン、スマホではプレイヤーと前後の分岐ミニマップに絞った1画面構成で快適に辿れます。
   - YouTube 曲には任意で iTunes の正規ジャケット（トラック ID 参照）を紐づけられます。
2. **12種の繋がりアイコンと文脈メモ**
   - 曲同士を結ぶ実線には12種のモノクロ線画アイコンと接続理由メモ（最大60文字）、各曲にはノート（最大140文字）を添えられます。
   - 曲や接続を追加する際はトポロジカルソートで循環（閉路）を検証し、有向非巡回グラフ（DAG）の構造を保ちます。
3. **キュレーション盤とフォーク**
   - トップギャラリーに並ぶキュレーション盤や共有された盤を開いて系譜を辿りながら試聴でき、気に入った盤の曲とつながりを自分の原盤としてフォークして編集を始められます（プロフィール情報やアイコンは自分のものが維持されます）。

## 静的配信・PNG原本＆短縮URL共有の仕組み

1. **ポータブルディスク形式（曲ID＋文脈のみ）**
   - 共有用 JSON には曲名・アーティスト名・外部 URL を含めず、サービス種別（iTunes / YouTube）・曲 ID・接続エッジ・メモ・プロフィール（ユーザー名・自己紹介・内蔵アバタープリセット）だけを保持します。
   - 表示時に iTunes Lookup API の一括取得と YouTube oEmbed から最新メタデータを復元します。
2. **ジャケット PNG エクスポート（原本埋め込み＋短縮 QR）**
   - 3D CD 共有画面（`/qr`）の「PNG保存」から、アートワークコラージュ・帯・短縮 URL のみを収めたコンパクトな QR コードを描画したジャケット画像を書き出せます。
   - 同時に PNG の標準 `iTXt` チャンク（`lacquer:disc`）へポータブル JSON 全文を劣化なく埋め込むため、PNG ファイル自体がサーバー不要・無期限の原本になります。
3. **極小・ゼロ依存の短縮 URL サーバー（`server/shortener.mjs`）**
   - Node.js 標準モジュール（`node:http`, `node:crypto`, `node:sqlite`, `node:zlib`）のみで動作し、外部 npm 依存ゼロ・外向き通信ゼロで運用できます。
   - 暗号論的乱数による大小英数字 8 文字（Base62）の ID を発行し、厳格に検証済みの Lacquer 形式だけを 90 日 TTL 付きで保存します。任意 URL は保存せず、`/s/<id>` のリダイレクト先は常に自ドメイン固定（`/disc#<payload>`）です。
4. **二段構えの画像読み込み**
   - トップギャラリーや期限切れ画面へジャケット画像をドロップ／選択すると、まず PNG チャンクの JSON 原本からサーバー不要で即復元します。
   - SNS 投稿などでメタデータが剥がれていても、画像内の QR コードをクライアント側で自動読み取りし、自ドメインの `/s/<id>` であることを検証したうえで復元します。

## 安全性・データ保護

- **静的配信＋最小バックエンド**: フロントエンドは完全静的に配信し、短縮 URL サーバーは外部依存ゼロ・外向き通信禁止の systemd サンドボックスで隔離運用するテンプレート（[deploy/nginx-lacquer.conf.example](deploy/nginx-lacquer.conf.example), [deploy/lacquer-shortener.service.example](deploy/lacquer-shortener.service.example)）を備えています。
- **任意 URL・オープンリダイレクト防止**: 短縮 URL サーバーはスキーマ検証済みの Lacquer データのみを受理し、リダイレクト先を自ドメイン相対パス固定にします。画像内 QR 読み取りも自ドメインの `/s/<8桁ID>` 以外は拒否します。
- **サイズ・期限・データ検証**: リクエストボディ上限（40KB）・展開後サイズ上限（32KB、解凍爆弾対策）・90 日 TTL・同一ペイロード重複排除を設定し、`localStorage` 読み出し時も Zod スキーマで検証します。

## 技術スタック・開発コマンド

- **フレームワーク**: Next.js 16 (App Router / `output: "export"`) / React 19 / TypeScript
- **系譜図・状態管理**: `@xyflow/react` / `elkjs` / Zustand / Zod
- **UI・QR**: Tailwind CSS v4 / `vaul` / `lucide-react` / `uqr` / `qr`
- **短縮 URL サーバー**: Node.js 標準モジュールのみ（`node:http`, `node:crypto`, `node:sqlite`, `node:zlib`）
- **テスト・検査**: Node.js Test Runner (`node:test`) / ESLint / TypeScript / `scripts/check-hygiene.mjs`

```bash
npm install
npm run dev           # フロントエンド開発サーバー起動 (http://localhost:3000)
npm run dev:shortener # 短縮URLサーバーをローカル起動 (http://127.0.0.1:8790)
npm run lint          # ESLint 実行
npm run typecheck     # TypeScript 型チェック
npm test              # ユニットテスト実行
npm run build         # 静的エクスポート出力 (out/)
npm run check:hygiene # コミット規約・秘密情報・ローカルパスの衛生検査
```

ローカル開発で `npm run dev` と `npm run dev:shortener` を連携させる場合は `.env.local` に `NEXT_PUBLIC_SHORTENER_ORIGIN=http://127.0.0.1:8790` を設定します（本番の同一オリジン Nginx プロキシ配下では環境変数不要です）。

## コミット・PR の規則

`npm install` で有効化される `.githooks/`（`core.hooksPath`）と GitHub Actions CI の `npm run check:hygiene` で自動検査します。

- **コミットメッセージ**: 1行目は `<type>(<scope>): <日本語の要約>` の Conventional Commits 形式で記述し、本文を続ける場合は1行空けます。
  - 使える `type`: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `style`, `build`, `ci`, `revert`, `security`
  - 1行目の要約には PR 番号や鉤括弧・丸括弧（`「」` `『』` `()` `（）`）を使いません（PR タイトルも同様）。
- **AI トレーラー・セッション情報の禁止**: AI ツール名を含む `Co-Authored-By:` トレーラーや、AI チャットのセッション識別トレーラー・セッション URL はコミットメッセージ・コード・PR 本文・コメントすべてに記載しません。
- **プライベート情報・秘密情報の禁止**:
  - コード・スクリプト・ドキュメント・コミット・PR 本文に個人のローカルホームパス、API キー、OAuth トークン、秘密鍵を残しません。
  - Git の Author / Committer メールアドレスには `.local` や個人のフリーメールを使わず、GitHub の `users.noreply.github.com` アドレスを使用します。
