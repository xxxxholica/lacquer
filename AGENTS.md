<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## リポジトリの禁止規則と検査機構

コミット時（`.githooks/`）および CI（`npm run check:hygiene`）で以下を自動検証します。

- **コミットメッセージ規約**:
  - 1行目は `<type>(<scope>): <日本語の要約>` の Conventional Commits 形式で記述し、本文を続ける場合は2行目に空行を1行入れます。
  - 使用可能な `type`: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `style`, `build`, `ci`, `revert`, `security`
  - 1行目の要約および PR タイトルに PR 番号や括弧（`「」` `『』` `()` `（）`）を含めないでください（`scope` の括弧は可）。
- **禁止情報・トレーラー**:
  - コミットメッセージ・コード・ドキュメント・PR 本文に AI ツール名を含む `Co-Authored-By:` トレーラーや、AI チャットのセッション識別トレーラー・セッション URL を記載しないでください。
  - macOS・Windows・Linux の個人ローカルホームパスをリポジトリ内に残さないでください。
  - API キー、OAuth トークン、クライアントシークレット、サービスアカウントメール、GitHub トークン、秘密鍵を含めないでください。
- **Author / Committer 設定**:
  - ローカルホスト名（`.local`）や個人用フリーメールではなく、GitHub の `users.noreply.github.com` アドレスを使用してください。
- **変更時の検証コマンド**:
  - コミット・PR 前に `npm run check:hygiene`、`npm run lint`、`npm run typecheck`、`npm test`、`npm run build` がすべて成功することを確認してください。
