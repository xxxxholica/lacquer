import Link from "next/link";
import { DiscImageImportTrigger } from "@/components/disc/DiscImageImportTrigger";

type DiscNotFoundVariant = "not-found" | "expired" | "invalid";

interface DiscNotFoundViewProps {
  routeUsername?: string;
  hasOwnDisc: boolean;
  variant?: DiscNotFoundVariant;
  detailMessage?: string;
}

/**
 * Shared empty/error screen for missing discs, expired short URLs, or malformed share hashes.
 * Includes an inline PNG/QR jacket dropzone so users can restore directly from an exported image.
 */
export function DiscNotFoundView({
  routeUsername,
  hasOwnDisc,
  variant = "not-found",
  detailMessage,
}: DiscNotFoundViewProps) {
  const badge =
    variant === "expired"
      ? "EXPIRED / SHARE LINK"
      : variant === "invalid"
        ? "INVALID / DISC DATA"
        : "404 / DISC NOT FOUND";

  const heading =
    variant === "expired"
      ? "共有リンクの有効期限が切れています"
      : variant === "invalid"
        ? "共有ディスクのデータを読み込めませんでした"
        : routeUsername
          ? `@${routeUsername} の原盤が見つかりません`
          : "原盤が見つかりません";

  const description =
    detailMessage ??
    (variant === "expired"
      ? "短縮URLの保管期限（90日）を過ぎているか、存在しないリンクです。書き出したPNGジャケット画像をお持ちであれば、下からそのまま復元できます。"
      : variant === "invalid"
        ? "URLパラメータが破損しているか、未対応の形式です。PNGジャケット画像をお持ちの場合は下から復元できます。"
        : "URLに誤りがあるか、この端末・ギャラリーに該当する原盤が登録されていません。共有されたPNGジャケット画像をお持ちの場合は下から復元できます。");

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
            {badge}
          </p>
          <h1 className="text-lg font-bold text-[#111111] mt-1">{heading}</h1>
          <p className="text-xs text-[#555555] leading-relaxed mt-2">
            {description}
          </p>

          <DiscImageImportTrigger variant="dropzone" />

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
