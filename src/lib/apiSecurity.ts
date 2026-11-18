import { NextResponse } from "next/server";

export const API_VARY_HEADERS = { Vary: "Sec-Fetch-Site" } as const;

const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

/**
 * Reject cross-site browser fetches to internal API proxy routes via Fetch Metadata.
 */
export function guardSameOriginGet(request: Request): NextResponse | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && !ALLOWED_FETCH_SITES.has(site)) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: API_VARY_HEADERS }
    );
  }
  return null;
}
