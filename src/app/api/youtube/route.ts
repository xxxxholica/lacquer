import { NextResponse } from "next/server";
import { API_VARY_HEADERS, guardSameOriginGet } from "@/lib/apiSecurity";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type { CatalogCandidate } from "@/types/lacquer";

interface YouTubeOEmbedResponse {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

export async function GET(request: Request) {
  const blocked = guardSameOriginGet(request);
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const rawUrl = (searchParams.get("url") ?? "").trim();

  if (!rawUrl) {
    return NextResponse.json(
      { error: "YouTube URLを入力してください。" },
      { status: 400, headers: API_VARY_HEADERS }
    );
  }

  if (rawUrl.length > 512) {
    return NextResponse.json(
      { error: "URLが長すぎます。" },
      { status: 400, headers: API_VARY_HEADERS }
    );
  }

  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    return NextResponse.json(
      {
        error:
          "有効なYouTube URL（watch?v= / youtu.be/ / shorts/）を入力してください。",
      },
      { status: 400, headers: API_VARY_HEADERS }
    );
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      canonicalUrl
    )}&format=json`;

    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            res.status === 404 || res.status === 401
              ? "指定されたYouTube動画は非公開または埋め込み無効のため取得できませんでした。"
              : `YouTube oEmbed エラー (${res.status})`,
        },
        { status: res.status === 404 ? 404 : 502, headers: API_VARY_HEADERS }
      );
    }

    const data = (await res.json()) as YouTubeOEmbedResponse;

    const candidate: CatalogCandidate = {
      sourceType: "youtube",
      sourceId: videoId,
      title: (data.title?.trim() || `YouTube Video (${videoId})`).slice(0, 200),
      artist: (data.author_name?.trim() || "YouTube").slice(0, 200),
      year: String(new Date().getFullYear()),
      artworkUrl:
        sanitizeHttpsUrl(data.thumbnail_url) ??
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      youtubeUrl: canonicalUrl,
      externalUrl: canonicalUrl,
    };

    return NextResponse.json({ result: candidate }, { headers: API_VARY_HEADERS });
  } catch {
    return NextResponse.json(
      {
        error:
          "YouTube情報の取得に失敗しました。時間をおいて再度お試しください。",
      },
      { status: 502, headers: API_VARY_HEADERS }
    );
  }
}
