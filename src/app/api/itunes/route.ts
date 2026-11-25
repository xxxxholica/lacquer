import { NextResponse } from "next/server";
import { API_VARY_HEADERS, guardSameOriginGet } from "@/lib/apiSecurity";
import { isValidItunesTrackId, sanitizeHttpsUrl } from "@/lib/urlSafety";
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

function mapITunesItem(item: ITunesSearchItem): CatalogCandidate | null {
  if (
    typeof item.trackId !== "number" ||
    !Number.isFinite(item.trackId) ||
    item.trackId <= 0 ||
    !item.trackName?.trim() ||
    !item.artistName?.trim()
  ) {
    return null;
  }

  const rawYear = item.releaseDate
    ? String(item.releaseDate).trim().slice(0, 4)
    : "";

  return {
    sourceType: "itunes",
    sourceId: String(item.trackId),
    title: item.trackName.trim().slice(0, 200),
    artist: item.artistName.trim().slice(0, 200),
    year: rawYear ? rawYear.slice(0, 12) : "----",
    artworkUrl:
      sanitizeHttpsUrl(
        item.artworkUrl100?.replace("100x100bb", "600x600bb")
      ) ?? "",
    previewUrl: sanitizeHttpsUrl(item.previewUrl),
    externalUrl: sanitizeHttpsUrl(item.trackViewUrl),
  };
}

export async function GET(request: Request) {
  const blocked = guardSameOriginGet(request);
  if (blocked) return blocked;

  const { searchParams } = new URL(request.url);

  if (searchParams.has("id")) {
    const rawId = (searchParams.get("id") ?? "").trim();
    if (!isValidItunesTrackId(rawId)) {
      return NextResponse.json(
        { error: "無効なトラックIDです。" },
        { status: 400, headers: API_VARY_HEADERS }
      );
    }

    try {
      const endpoint = `https://itunes.apple.com/lookup?id=${encodeURIComponent(
        rawId
      )}&entity=song&country=jp`;

      const res = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: `iTunes Lookup API エラー (${res.status})` },
          { status: 502, headers: API_VARY_HEADERS }
        );
      }

      const json = (await res.json()) as ITunesSearchResponse;
      const mapped = (json.results ?? [])
        .map(mapITunesItem)
        .filter((item): item is CatalogCandidate => item !== null);
      const matched =
        mapped.find((item) => item.sourceId === rawId) ?? mapped[0];

      if (!matched || !matched.previewUrl) {
        return NextResponse.json(
          { error: "このトラックの試聴プレビューが見つかりませんでした。" },
          { status: 404, headers: API_VARY_HEADERS }
        );
      }

      return NextResponse.json(
        { previewUrl: matched.previewUrl, result: matched },
        { headers: API_VARY_HEADERS }
      );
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
      .map(mapITunesItem)
      .filter((item): item is CatalogCandidate => item !== null);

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
