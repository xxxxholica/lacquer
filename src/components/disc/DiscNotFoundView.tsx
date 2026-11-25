import Link from "next/link";

interface DiscNotFoundViewProps {
  routeUsername: string;
  hasOwnDisc: boolean;
}

/**
 * Shared 404 screen when a requested user disc or QR view does not exist.
 */
export function DiscNotFoundView({
  routeUsername,
  hasOwnDisc,
}: DiscNotFoundViewProps) {
  return (
    <div className="min-h-dvh w-full flex flex-col bg-[#FAFAFA] text-[#111111]">
      <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5">
        <Link
          href="/"
          className="font-mono text-xs font-bold tracking-wider text-[#111111] hover:underline"
        >
          LACQUER
        </Link>
        <Link
          href="/studio"
          className="px-2.5 py-1 border border-[#111111] bg-[#111111] text-white font-mono text-[10px] tracking-wider"
        >
          {hasOwnDisc ? "自分の原盤" : "新規作成"}
        </Link>
      </header>

      <main className="flex-1 lacquer-grid-bg flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-6">
          <p className="font-mono text-[10px] tracking-widest text-[#666666] uppercase">
            404 / DISC NOT FOUND
          </p>
          <h1 className="text-lg font-bold text-[#111111] mt-1">
            @{routeUsername} の原盤が見つかりません
          </h1>
          <p className="text-xs text-[#555555] leading-relaxed mt-2">
            URLに誤りがあるか、まだこのユーザー名の原盤が登録されていません。
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/"
              className="px-4 py-2 bg-[#111111] text-white text-xs font-bold tracking-wider hover:bg-[#333333]"
            >
              トップギャラリーへ
            </Link>
            <Link
              href="/studio"
              className="px-4 py-2 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider hover:bg-[#FAFAFA]"
            >
              {hasOwnDisc ? "自分の原盤を開く" : "新規作成"}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
