# LACQUER｜辿ってきた音の系譜をCDに刻む

「この曲が好きになったのは、あの曲があったから。」辿ってきた音の系譜を 1 枚 12 曲・最大 3 枚組（計 36 曲）の CD に刻み、試聴しながら辿って共有できる音楽ポートレート＆文脈プレイヤーです。

再生数ランキングでも単なるプレイリストでもなく、出会いや影響の道すじを一枚の原盤（または 3 枚組セット）として編むために作られています。アカウント登録は不要で、フロントエンドは Next.js の静的エクスポート（`output: "export"`）で配信でき、楽曲検索・ID 解決・試聴はブラウザから iTunes Search / Lookup API および YouTube oEmbed / IFrame API へ直接アクセスします。

## 主な機能と仕様

1. **1 枚 12 曲・最大 3 枚組（DISC 1〜3 / 計 36 曲）の系譜マップ**
   - 1 枚あたり最大 12 曲（原点 1〜3 曲）の単一親ツリー構造で音の繋がりを整理でき、趣味や入口が広い場合は DISC 2・DISC 3 を追加して 1 つのリンク・1 枚の PNG 原本にまとめて共有できます。
   - PC・スマホ共通のインタラクティブ系譜マップ上で、下部トレイと Spotlight 風の楽曲検索（自動検索・アーティスト名クリックでの再検索・YouTube URL 貼り付け対応）から曲を集め、ドラッグ＆ドロップやタップで原点への配置・派生・付け替え・トレイへの退避が行えます。
   - 途中の曲を抜いたときは前後の繋がりを自動で繋ぎ直し、系譜が途切れないよう保ちます。YouTube 曲には任意で iTunes の正規ジャケット（トラック ID 参照）を紐づけられます。
2. **シングル再生プレイヤー・便箋風 NOTE・外部配信リンク**
   - 盤面から曲を開いたときだけその曲を再生します（iTunes 30 秒試聴 / YouTube 埋め込み再生）。自動連続再生を行わず、1 曲ずつ向き合って聴ける構成です。
   - 各曲に 7 行固定の便箋風 `NOTE`（最大 140 文字・自動保存）と、`LISTEN` カード（Apple Music / Spotify / YouTube への外部リンク）を備えています。
3. **CD デザインと 3D 共有画面（`/qr`）**
   - ヘッダーの `@username` から開くモーダルの `TRACK` / `DESIGN` タブで、カバーデザイン 5 種・ケースカラー 7 色・代表ジャケット曲を切り替えられます。
   - 3D CD 共有画面ではドラッグ回転・タップ表裏切替・トランスポート操作ができ、右上の `URLコピー` と `PNG保存` から共有できます。
4. **トップギャラリーとフォーク**
   - 作成した原盤（`CREATED`）と保存・キュレーションされた盤（`SAVED`）を CD ジュエルケースの棚として管理でき、共有盤やキュレーション盤を自分の原盤としてフォークして編集を始められます。

## 静的配信・PNG 原本＆短縮 URL 共有の仕組み

1. **ポータブルディスク形式（曲 ID＋文脈のみ）**
   - 共有用 JSON には曲名・アーティスト名・外部 URL を含めず、サービス種別（iTunes / YouTube）・曲 ID・接続エッジ・メモ・ケース／カバー設定・プロフィール（ユーザー名・自己紹介・内蔵アバタープリセット）だけを保持します。
   - 表示時に iTunes Lookup API の一括取得と YouTube oEmbed から最新メタデータを復元します。
2. **ジャケット PNG エクスポート（原本埋め込み＋帯内 QR）**
   - 3D CD 共有画面（`/qr`）の `PNG保存` から、選択したカバーデザイン・ケース色・帯（短縮 URL のみを収めたコンパクトな QR コードを帯のアイコン枠へ配置）を描画した 1200×1200 のジャケット画像を書き出せます。
   - 同時に PNG の標準 `iTXt` チャンク（`lacquer:disc`）へポータブル JSON 全文を劣化なく埋め込むため、PNG ファイル自体がサーバー不要・無期限の原本になります。
3. **極小・ゼロ依存の短縮 URL サーバー（`server/shortener.mjs`）**
   - Node.js 標準モジュール（`node:http`, `node:crypto`, `node:sqlite`, `node:zlib`）のみで動作し、外部 npm 依存ゼロ・外向き通信ゼロで運用できます。
   - 暗号論的乱数による大小英数字 8 文字（Base62）の ID を発行し、厳格に検証済みの Lacquer 形式だけを 90 日 TTL 付きで保存します。任意 URL は保存せず、`/s/<id>` のリダイレクト先は常に自ドメイン固定（`/disc#<payload>`）です。
4. **二段構えの画像読み込み**
   - トップギャラリーや期限切れ画面の「画像を開く」またはドラッグ＆ドロップでジャケット画像を読み込むと、まず PNG チャンクの JSON 原本からサーバー不要で即復元します。
   - SNS 投稿などでメタデータが剥がれていても、画像内の QR コードをクライアント側で自動読み取りし、自ドメインの `/s/<id>` であることを検証したうえで復元します。

## 安全性・データ保護

- **静的配信＋最小バックエンド**: フロントエンドは完全静的に配信し、短縮 URL サーバーは外部依存ゼロ・外向き通信禁止の systemd サンドボックスと Nginx リバースプロキシ（CSP / HSTS / `X-Frame-Options: DENY` / レート制限）で隔離運用するテンプレート（[deploy/nginx-lacquer.conf.example](deploy/nginx-lacquer.conf.example), [deploy/lacquer-shortener.service.example](deploy/lacquer-shortener.service.example)）を備えています。
- **任意 URL・オープンリダイレクト・クロスサイト POST 防止**: 短縮 URL サーバーはスキーマ検証済みの Lacquer データのみを受理し、`Sec-Fetch-Site` と `Origin` ヘッダー検証・ループバック限定 `X-Forwarded-For`・HTTP タイムアウト設定・リダイレクト先ペイロード構文検証を適用します。画像内 QR 読み取りも自ドメインの `/s/<8桁ID>` 以外は拒否します。
- **サイズ・形式・データ検証**: リクエストボディ上限（40KB）・展開後サイズ上限（32KB、ストリーミング解凍爆弾対策）・90 日 TTL・同一ペイロード重複排除を設定しています。画像読み込みでは PNG / JPEG / WebP のマジックバイトを検証して SVG 等を事前排除し、`localStorage` 読み出し時も Zod スキーマ・ID 形式・サイズ上限で検証します。外部画像表示はすべて `https:` 限定かつ `referrerPolicy="no-referrer"` で描画します。

## 技術スタック・開発コマンド

- **フレームワーク**: Next.js 16 (App Router / `output: "export"`) / React 19 / TypeScript
- **系譜図・状態管理**: 自前ツリーレイアウトエンジン（`src/lib/layout/miniGraphLayout.ts`） / Zustand / Zod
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
