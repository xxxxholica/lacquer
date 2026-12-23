# LACQUER｜辿ってきた音の系譜をCDに刻む

「この曲が好きになったのは、あの曲があったから。」  
辿ってきた音の系譜を 1 枚 12 曲・最大 3 枚組（計 36 曲）の CD に刻み、試聴しながら辿って共有できる音楽ポートレート＆文脈プレイヤーです。

再生数ランキングでも単なるプレイリストでもなく、出会いや影響の道すじを一枚の原盤として編むために作られています。アカウント登録は不要で、フロントエンドは Next.js の静的エクスポート（`output: "export"`）で配信でき、楽曲検索・ID 解決・試聴はブラウザから iTunes Search / Lookup API および YouTube oEmbed / IFrame API へ直接アクセスします。

![音の系譜マップとシングル再生プレイヤー・NOTE](public/introduce/lineage-poster.webp)

## 主な機能

### 1. 1 枚 12 曲・最大 3 枚組（計 36 曲）の系譜マップ

1 枚あたり最大 12 曲（原点 1〜3 曲）の単一親ツリー構造で音の繋がりを整理できます。テーマ・年代・時間帯などに応じて DISC 2・DISC 3 を追加し、1 つのリンクや 1 枚の PNG 原本にまとめて共有できます。

- 自前の非交差チャネル配線レイアウトエンジン（`src/lib/layout/miniGraphLayout.ts`）により、線の被りや交差なく分岐を描画します。
- Spotlight 風の楽曲検索（iTunes 検索・アーティスト名からの再検索・YouTube URL 貼り付け対応）と下部トレイから、ドラッグ＆ドロップやタップで原点への配置・派生・付け替えが行えます。
- 途中の曲を抜いたときは前後の繋がりを自動で繋ぎ直し、系譜が途切れないよう保ちます。

### 2. 1 曲ずつ向き合う再生と、3 項目穴埋め NOTE

自動連続再生は行わず、再生ボタンを押した 1 曲だけを聴くシングル再生構成（iTunes 30 秒試聴 / YouTube 埋め込み再生）です。

- 年・曲名・アーティストは再生を止めずにその場でインライン編集できます。
- 各曲の `NOTE` カードは「出会い」「シーン」「惹かれた点」の 3 項目（各 3 空欄）で構成され、候補からのワンタップ選択に加えて最大 16 文字の自由記述に対応しています。
- 下段の `LISTEN` カードから Apple Music / Spotify / YouTube へ直接移動できます。

![3項目穴埋めNOTEの編集と系譜マップ](public/introduce/note.webp)

### 3. モノクロ装丁の CD 棚とデザイン

`/shelf` では、作成した CD（`CREATED`）と保存・キュレーションされた CD（`SAVED`）をジュエルケース棚として管理できます。ヘッダーの `@username` から開く Spotlight パネルでは、カバーデザイン 5 種・ケースカラー 7 色・代表ジャケット曲を切り替えられます。

![作成したCDと保存したCDが並ぶCD棚](public/introduce/shelf.webp)

### 4. 3D CD と PNG 原本・短縮 URL による共有

3D CD 共有画面（`/qr`）ではケースカラーが前面・背面・側面・縦帯まで反映され、ドラッグ回転や表裏切替をしながら `URLコピー` または `PNG保存` でそのまま手渡せます。

![3D CDケースの共有画面](public/introduce/share-poster.webp)

## 設計と共有の仕組み

1. **ポータブルディスク形式（曲 ID＋文脈のみ）**
   - 共有用 JSON には曲名・アーティスト名・外部 URL を含めず、サービス種別（iTunes / YouTube）・曲 ID・接続エッジ・`NOTE`・ケース／カバー設定・プロフィール（ユーザー名・自己紹介・内蔵アバタープリセット）だけを保持します。
   - 表示時に iTunes Lookup API の一括取得と YouTube oEmbed から最新メタデータを復元します。
2. **ジャケット PNG エクスポート（原本埋め込み＋帯内 QR）**
   - `PNG保存` で 1200×1200 のジャケット画像を書き出す際、標準 `iTXt` チャンク（`lacquer:disc`）へポータブル JSON 全文を劣化なく埋め込みます。PNG ファイル自体がサーバー不要・無期限の原本になります。
   - 同時に帯のアイコン枠へ短縮 URL 専用のコンパクトな QR コードを描画します。
3. **二段構えの画像読み込み**
   - `/shelf` へ PNG を読み込むと、まず `iTXt` チャンクの JSON 原本からサーバー不要で即復元します。SNS 投稿などでメタデータが剥がれていても、画像内の QR コードから自ドメインの `/s/<id>` を検証したうえで復元できます。
4. **極小・ゼロ依存の短縮 URL サーバー（`server/shortener.mjs`）**
   - Node.js 標準モジュール（`node:http`, `node:crypto`, `node:sqlite`, `node:zlib`）のみで動作し、外部 npm 依存ゼロ・外向き通信ゼロで運用できます。
   - 暗号論的乱数による Base62 8 文字の ID を発行し、厳格に検証済みの Lacquer 形式のみを 90 日 TTL 付きで保存します。任意 URL は保存せず、`/s/<id>` のリダイレクト先は常に自ドメイン固定（`/disc#<payload>`）です。

## 安全性・データ保護

- **静的配信＋最小バックエンド**: フロントエンドは完全静的に配信し、短縮 URL サーバーは外部依存ゼロ・外向き通信禁止の systemd サンドボックスと Nginx リバースプロキシ（CSP / HSTS / `X-Frame-Options: DENY` / レート制限）で隔離運用するテンプレート（[deploy/nginx-lacquer.conf.example](deploy/nginx-lacquer.conf.example), [deploy/lacquer-shortener.service.example](deploy/lacquer-shortener.service.example)）を備えています。
- **任意 URL・オープンリダイレクト・クロスサイト POST 防止**: 短縮 URL サーバーはスキーマ検証済みの Lacquer データのみを受理し、`Sec-Fetch-Site` と `Origin` ヘッダー検証・ループバック限定 `X-Forwarded-For`・HTTP タイムアウト・リダイレクト先構文検証を適用します。画像内 QR 読み取りも自ドメインの `/s/<8桁ID>` 以外は拒否します。
- **外部 API 防御とレート制限対策**: iTunes Search / Lookup API に対し、IME 変換中ガード・650ms デバウンス・LRU キャッシュ・`AbortController` による進行中通信キャンセル・初回試聴時の盤内一括 `/lookup`・`403/429` 検出・応答サイズ上限（512KB）を適用しています。
- **サイズ・形式・データ検証**: リクエストボディ上限（40KB）・展開後サイズ上限（32KB、ストリーミング解凍爆弾対策）・90 日 TTL・同一ペイロード重複排除を設定しています。画像読み込みでは PNG / JPEG / WebP のマジックバイトを検証し、`localStorage` 読み出し時も Zod スキーマで検証します。外部画像表示はすべて `https:` 限定かつ `referrerPolicy="no-referrer"` で描画します。

## 技術スタック・開発と実行

- **動作要件**: Node.js 22.5 以上（`node:sqlite` 利用のため、推奨 Node.js 22 LTS / 24+）
- **フレームワーク**: Next.js 16 (App Router / `output: "export"`) / React 19 / TypeScript
- **系譜図・状態管理**: 自前非交差ツリーレイアウトエンジン（`src/lib/layout/miniGraphLayout.ts`） / Zustand / Zod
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

ローカル開発で `npm run dev` と `npm run dev:shortener` を連携させる場合は `.env.local` に `NEXT_PUBLIC_SHORTENER_ORIGIN=http://127.0.0.1:8790` を設定します（本番の同一オリジン Nginx プロキシ配下では環境変数不要です）。LAN / VPN 経由で別端末から `npm run dev` へアクセスする場合は、起動時に環境変数 `LACQUER_DEV_ALLOWED_ORIGINS` へ許可ホストをカンマ区切りで指定します。

## ライセンス

[MIT License](./LICENSE) のもとで公開しています。
