import { NextResponse } from "next/server";
import { API_VARY_HEADERS, guardSameOriginGet } from "@/lib/apiSecurity";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import type { CatalogCandidate } from "@/types/lacquer";

interface ITunesSearchItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
}

interface ITunesSearchResponse {
  resultCount?: number;
  results?: ITunesSearchItem[];
}

export async function GET(request: Request) {
  const blocked = guardSameOriginGet(request);
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);
  const term = (searchParams.get("term") ?? "").trim();

  if (!term) {
    return NextResponse.json(
      { error: "検索キーワードを入力してください。" },
      { status: 400, headers: API_VARY_HEADERS }
    );
  }

  if (term.length > 120) {
    return NextResponse.json(
      { error: "検索キーワードが長すぎます。" },
      { status: 400, headers: API_VARY_HEADERS }
    );
  }

  try {
    const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(
      term
    )}&entity=song&country=jp&limit=10`;

    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `iTunes Search API エラー (${res.status})` },
        { status: 502, headers: API_VARY_HEADERS }
      );
    }

    const json = (await res.json()) as ITunesSearchResponse;
    const results: CatalogCandidate[] = (json.results ?? [])
      .filter((item) => item.trackId && item.trackName && item.artistName)
      .map((item) => ({
        sourceType: "itunes",
        sourceId: String(item.trackId),
        title: item.trackName!,
        artist: item.artistName!,
        year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : "----",
        artworkUrl:
          sanitizeHttpsUrl(
            item.artworkUrl100?.replace("100x100bb", "600x600bb")
          ) ?? "",
        previewUrl: sanitizeHttpsUrl(item.previewUrl),
        externalUrl: sanitizeHttpsUrl(item.trackViewUrl),
      }));

    return NextResponse.json({ results }, { headers: API_VARY_HEADERS });
  } catch {
    return NextResponse.json(
      {
        error:
          "iTunes APIへの接続に失敗しました。時間をおいて再度お試しください。",
      },
      { status: 502, headers: API_VARY_HEADERS }
    );
  }
}
