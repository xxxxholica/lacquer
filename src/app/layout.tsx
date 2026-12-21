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
  metadataBase: new URL("https://lacquer.hinata.works"),
  title: "LACQUER｜辿ってきた音の系譜をCDに刻む",
  description:
    "曲だけでなく、ルーツと辿ってきた過程ごと共有し、誰かの軌跡に触れるための音楽系譜CDアプリ。登録不要・ブラウザ完結。",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    type: "website",
    siteName: "LACQUER",
    url: "https://lacquer.hinata.works/",
    title: "LACQUER｜辿ってきた音の系譜をCDに刻む",
    description:
      "曲だけでなく、ルーツと辿ってきた過程ごと共有し、誰かの軌跡に触れるための音楽系譜CDアプリ。登録不要・ブラウザ完結。",
    images: [
      {
        url: "/introduce/shelf.png",
        width: 1280,
        height: 720,
        alt: "LACQUER の CD ジュエルケース棚",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#fafafa",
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
