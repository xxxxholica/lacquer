# LACQUER

12曲上限のディスク単位で音楽の系譜と文脈を編み、試聴・再生しながら辿る DAG（有向非巡回グラフ）型の音楽アーカイブプレイヤーです。

## 主な機能

1. **12曲上限の系譜 DAG キャンバス**
   - `@xyflow/react` と `elkjs` により、曲同士の影響関係・サンプリング・文脈のつながりを系譜図としてレイアウト表示します。
   - PC・タブレット・スマートフォンの画面幅に応じて列数を切り替え、スマートフォン幅でも横スクロールなしでノードの閲覧と編集ができます。
   - トラック追加時にトポロジカルソートで循環（閉路）を検証し、DAG 構造と最大12曲の上限を保証します。

2. **文脈タグ・理由メモ・エッジ編集**
   - 曲同士を結ぶ矢印の中点ボタンから、文脈タグ（`Influenced by` / `Sampled` / `Same Scene` / `Mood Shift` 等）や接続理由のメモ（最大140文字）、接続方向を編集できます。
   - トラック名・アーティスト名・発表年・一言ノート・削除操作を専用モーダルで行えます。

3. **デュアルデッキ再生と試聴連携**
   - 右ペイン（スマートフォンでは下部ドロワー）のコンテキストプレイヤーで、選択中の曲や繋がりの文脈を確認しながら再生できます。
   - iTunes Search API 経由の30秒試聴と、YouTube IFrame API による動画再生を切り替えて再生できます。

4. **ローカル永続化と JSON 共有**
   - Zod スキーマで検証されたディスクデータを `localStorage` に自動保存します。
   - ディスク全体の JSON エクスポート／インポートやサンプル盤へのリセットに対応しています。

## 技術スタック

- **フレームワーク**: Next.js 16 (App Router) / React 19 / TypeScript
- **DAG・レイアウト**: `@xyflow/react` / `elkjs` / `zustand` / `zod`
- **UI**: Tailwind CSS v4 / `vaul` / `lucide-react`
- **テスト・検査**: Node.js Test Runner (`node:test`) / ESLint / TypeScript / `scripts/check-hygiene.mjs`

## 開発・検証コマンド

```bash
npm install
npm run dev           # 開発サーバー起動 (http://localhost:3000)
npm run lint          # ESLint 実行
npm run typecheck     # TypeScript 型チェック
npm test              # ユニットテスト実行
npm run build         # 本番ビルド
npm run check:hygiene # コミット規約・秘密情報・ローカルパスの衛生検査
```

## コミット・PR の規則

`npm install` で有効化される `.githooks/`（`core.hooksPath`）と GitHub Actions CI の `npm run check:hygiene` で自動検査します。

- **コミットメッセージ**: 1行目は `<type>(<scope>): <日本語の要約>` の Conventional Commits 形式で記述し、本文を続ける場合は1行空けます。
  - 使える `type`: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `style`, `build`, `ci`, `revert`, `security`
  - 1行目の要約には PR 番号や鉤括弧・丸括弧（`「」` `『』` `()` `（）`）を使いません（PR タイトルも同様）。
- **AI トレーラー・セッション情報の禁止**: AI ツール名を含む `Co-Authored-By:` トレーラーや、AI チャットのセッション識別トレーラー・セッション URL はコミットメッセージ・コード・PR 本文・コメントすべてに記載しません。
- **プライベート情報・秘密情報の禁止**:
  - コード・スクリプト・ドキュメント・コミット・PR 本文に個人のローカルホームパス、API キー、OAuth トークン、秘密鍵を残しません。
  - Git の Author / Committer メールアドレスには `.local` や個人のフリーメールを使わず、GitHub の `users.noreply.github.com` アドレスを使用します。
