import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Noto_Sans_JP } from "next/font/google";
import "./globals.css";

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: 'LACQUER — 12" Master Disc & Context Player',
  description:
    "再生数ランキングではなく、どの曲からどの曲へどんな美学で辿り着いたかの文脈を12曲の原盤として刻む音楽ポートレート＆文脈プレイヤー。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${jetbrainsMono.variable} ${notoSansJp.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#FAFAFA] text-[#111111] font-sans selection:bg-[#111111] selection:text-white">
        {children}
      </body>
    </html>
  );
}
