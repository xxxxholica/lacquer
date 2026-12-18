import { formatShortSharePath, isValidShortId } from "./handle.ts";
import {
  isValidEncodedPayloadSyntax,
  serializePortableDisc,
  type PortableDiscV1,
} from "./portableDisc.ts";

export interface ShortShareRecord {
  id: string;
  path: string;
  url: string;
  expiresAt: string;
}

const REQUEST_TIMEOUT_MS = 8000;

// Reuse already-issued short URLs during the browser session when the disc content hasn't changed.
const sessionShortUrlCache = new Map<string, ShortShareRecord>();

function getApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_SHORTENER_ORIGIN?.trim() ?? "";
  if (!configured) return "";
  return configured.replace(/\/+$/, "");
}

function getSharePublicOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SHARE_ORIGIN?.trim() ?? "";
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

function buildShortUrl(shortId: string): string {
  const origin = getSharePublicOrigin();
  const path = formatShortSharePath(shortId);
  return origin ? `${origin}${path}` : path;
}

/**
 * Request a new 8-character short URL for a validated PortableDiscV1.
 * Caches by canonical JSON within the session to avoid duplicate writes.
 */
export async function createShortShareUrl(
  portable: PortableDiscV1,
  signal?: AbortSignal
): Promise<ShortShareRecord> {
  const canonicalJson = serializePortableDisc(portable);
  const cached = sessionShortUrlCache.get(canonicalJson);
  if (cached) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(`${getApiBase()}/api/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: canonicalJson,
      signal: controller.signal,
    });

    const body = (await res.json().catch(() => ({}))) as {
      id?: string;
      expiresAt?: string;
      error?: string;
    };

    if (!res.ok) {
      throw new Error(
        body.error || `短縮URLの発行に失敗しました (${res.status})`
      );
    }

    if (!body.id || !isValidShortId(body.id)) {
      throw new Error("短縮URLサーバーから不正なIDが返されました");
    }

    const record: ShortShareRecord = {
      id: body.id,
      path: formatShortSharePath(body.id),
      url: buildShortUrl(body.id),
      expiresAt: body.expiresAt ?? "",
    };

    sessionShortUrlCache.set(canonicalJson, record);
    return record;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (err instanceof Error && err.message.includes("短縮URL")) {
      throw err;
    }
    throw new Error("短縮URLサーバーに接続できませんでした");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export type ResolveShortShareResult =
  | { status: "ok"; payload: string; expiresAt: string }
  | { status: "expired" }
  | { status: "error"; error: string };

/**
 * Resolve an 8-character short ID into its encoded Lacquer hash payload via GET /api/share/:id.
 */
export async function resolveShortShareId(
  shortId: string,
  signal?: AbortSignal
): Promise<ResolveShortShareResult> {
  if (!isValidShortId(shortId)) {
    return { status: "expired" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(
      `${getApiBase()}/api/share/${encodeURIComponent(shortId)}`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }
    );

    if (res.status === 404 || res.status === 410) {
      return { status: "expired" };
    }

    if (!res.ok) {
      return {
        status: "error",
        error: `共有リンクの取得に失敗しました (${res.status})`,
      };
    }

    const data = (await res.json()) as {
      payload?: string;
      expiresAt?: string;
    };

    if (!data.payload || !isValidEncodedPayloadSyntax(data.payload)) {
      return {
        status: "error",
        error: "共有データの形式が不正です",
      };
    }

    return {
      status: "ok",
      payload: data.payload,
      expiresAt: data.expiresAt ?? "",
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    return {
      status: "error",
      error: "短縮URLサーバーに接続できませんでした",
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
