import { decodeQR } from "qr/decode.js";
import { isValidShortId } from "./handle.ts";
import {
  extractPngITxtChunk,
  isPngBytes,
  LACQUER_PNG_KEYWORD,
} from "./pngMetadata.ts";
import {
  decodePortableDiscPayload,
  encodePortableDiscPayload,
  parsePortableDiscJson,
  type PortableDiscV1,
} from "./portableDisc.ts";
import { resolveShortShareId } from "./shareApi.ts";

const MAX_IMPORT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_CANVAS_SIDE = 2400;
const ALLOWED_IMPORT_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

/**
 * Verify raster image magic bytes (PNG, JPEG, or WebP) before decoding to canvas,
 * rejecting SVG/HTML/arbitrary payloads up front.
 */
export function isSupportedRasterImageBytes(bytes: Uint8Array): boolean {
  if (isPngBytes(bytes)) return true;
  // JPEG SOI marker: FF D8 FF
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return true;
  }
  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

export type ParsedQrTarget = {
  kind: "short-id";
  shortId: string;
};

/**
 * Strictly validate a QR code string against allowed same-origin Lacquer short URLs (`/s/<8-char>`).
 * Rejects all external origins, non-http(s) schemes, and arbitrary paths.
 */
export function parseAllowedLacquerQrUrl(
  rawText: string,
  allowedOrigin: string
): ParsedQrTarget | null {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed.length > 512) return null;

  let expectedOrigin: URL;
  try {
    expectedOrigin = new URL(allowedOrigin);
  } catch {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.origin !== expectedOrigin.origin) {
    return null;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return null;
  }
  if (
    parsed.protocol !== "https:" &&
    !(parsed.protocol === "http:" && expectedOrigin.protocol === "http:")
  ) {
    return null;
  }

  const match = parsed.pathname.match(/^\/s\/([A-Za-z0-9]{8})\/?$/);
  if (!match || !isValidShortId(match[1])) {
    return null;
  }

  return { kind: "short-id", shortId: match[1] };
}

/**
 * Decode a QR code from raw RGBA pixels using the zero-dependency `qr/decode.js` decoder.
 * Exposed for unit testing and browser fallback.
 */
export function decodeQrFromRgba(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  if (width < 21 || height < 21) return null;
  try {
    const result = decodeQR(
      { data, width, height },
      { format: "RGBA", effort: 2, timeLimit: 1200 }
    );
    return typeof result === "string" && result.trim() ? result.trim() : null;
  } catch {
    return null;
  }
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: string[] }): {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
  };
}

async function tryNativeBarcodeDetector(
  canvas: HTMLCanvasElement
): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const ctor = (
    window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }
  ).BarcodeDetector;
  if (typeof ctor !== "function") return null;
  try {
    const detector = new ctor({ formats: ["qr_code"] });
    const detected = await detector.detect(canvas);
    for (const item of detected) {
      if (typeof item.rawValue === "string" && item.rawValue.trim()) {
        return item.rawValue.trim();
      }
    }
  } catch {
    // Fall back to pure-JS decoder
  }
  return null;
}

function cropRegionToCanvas(
  source: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  upscaleFactor = 1
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(sw * upscaleFactor));
  out.height = Math.max(1, Math.round(sh * upscaleFactor));
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  ctx.imageSmoothingEnabled = upscaleFactor <= 1;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

async function decodeQrFromCanvasElement(
  fullCanvas: HTMLCanvasElement
): Promise<string | null> {
  const w = fullCanvas.width;
  const h = fullCanvas.height;

  // Try targeted regions first (exported jacket places QR in the bottom-left avatar slot;
  // legacy exports used bottom-right), then bottom strip, then full image.
  const candidates: HTMLCanvasElement[] = [];

  if (w >= 200 && h >= 200) {
    const cornerW = Math.round(w * 0.42);
    const cornerH = Math.round(h * 0.42);
    const scale = cornerW < 420 ? 2 : 1;
    candidates.push(
      cropRegionToCanvas(fullCanvas, 0, h - cornerH, cornerW, cornerH, scale)
    );
    candidates.push(
      cropRegionToCanvas(
        fullCanvas,
        w - cornerW,
        h - cornerH,
        cornerW,
        cornerH,
        scale
      )
    );
    const stripH = Math.round(h * 0.38);
    candidates.push(cropRegionToCanvas(fullCanvas, 0, h - stripH, w, stripH, 1));
  }
  candidates.push(fullCanvas);

  for (const candidate of candidates) {
    const nativeHit = await tryNativeBarcodeDetector(candidate);
    if (nativeHit) return nativeHit;

    const ctx = candidate.getContext("2d", { willReadFrequently: true });
    if (!ctx) continue;
    const imageData = ctx.getImageData(0, 0, candidate.width, candidate.height);
    const jsHit = decodeQrFromRgba(
      imageData.data,
      imageData.width,
      imageData.height
    );
    if (jsHit) return jsHit;
  }

  return null;
}

async function renderBlobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("画像を読み込めませんでした"));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (naturalW <= 0 || naturalH <= 0) {
      throw new Error("画像のサイズを取得できませんでした");
    }

    const scale = Math.min(1, MAX_CANVAS_SIDE / Math.max(naturalW, naturalH));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalW * scale));
    canvas.height = Math.max(1, Math.round(naturalH * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("画像解析コンテキストを作成できませんでした");
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type DiscImageImportResult =
  | {
      ok: true;
      source: "png-chunk" | "qr-short-url";
      portable: PortableDiscV1;
      encodedPayload: string;
      shortId?: string;
    }
  | {
      ok: false;
      reason: "invalid-file" | "invalid-data" | "expired" | "unsupported-qr" | "not-found" | "network";
      error: string;
    };

/**
 * Restore a Lacquer disc from an uploaded or dropped image file:
 * 1. First attempts lossless restoration from the PNG `iTXt` chunk (works offline & never expires).
 * 2. If metadata was stripped (e.g. re-encoded by SNS), decodes the QR code in the image,
 *    verifies it points to our own origin's `/s/<id>`, and resolves the short URL.
 */
export async function importDiscFromImageFile(
  file: File,
  options?: { allowedOrigin?: string; signal?: AbortSignal }
): Promise<DiscImageImportResult> {
  if (file.size === 0 || file.size > MAX_IMPORT_IMAGE_BYTES) {
    return {
      ok: false,
      reason: "invalid-file",
      error: "画像ファイルは15MB以内のPNG・JPEG・WebPを選択してください。",
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime && !ALLOWED_IMPORT_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      reason: "invalid-file",
      error: "画像ファイルはPNG・JPEG・WebP形式を選択してください。",
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isSupportedRasterImageBytes(bytes)) {
    return {
      ok: false,
      reason: "invalid-file",
      error: "画像ファイルはPNG・JPEG・WebP形式を選択してください。",
    };
  }

  // Stage 1: Embedded PNG iTXt chunk (zero server dependency)
  const embeddedJson = extractPngITxtChunk(bytes, LACQUER_PNG_KEYWORD);
  if (embeddedJson !== null) {
    const validated = parsePortableDiscJson(embeddedJson);
    if (!validated.success) {
      return {
        ok: false,
        reason: "invalid-data",
        error: `画像内のディスク情報が破損しています: ${validated.error}`,
      };
    }
    const encodedPayload = await encodePortableDiscPayload(validated.data);
    return {
      ok: true,
      source: "png-chunk",
      portable: validated.data,
      encodedPayload,
    };
  }

  // Stage 2: QR fallback when PNG chunk was stripped or image was converted to JPEG/WebP
  let canvas: HTMLCanvasElement;
  try {
    canvas = await renderBlobToCanvas(file);
  } catch {
    return {
      ok: false,
      reason: "invalid-file",
      error: "画像ファイルをデコードできませんでした。PNG・JPEG・WebP画像を選択してください。",
    };
  }

  const qrText = await decodeQrFromCanvasElement(canvas);
  if (!qrText) {
    return {
      ok: false,
      reason: "not-found",
      error:
        "この画像からLacquerのディスク情報またはQRコードを読み取れませんでした。",
    };
  }

  const origin =
    options?.allowedOrigin ??
    process.env.NEXT_PUBLIC_SHARE_ORIGIN?.trim() ??
    (typeof window !== "undefined" ? window.location.origin : "");

  const parsedTarget = parseAllowedLacquerQrUrl(qrText, origin);
  if (!parsedTarget) {
    return {
      ok: false,
      reason: "unsupported-qr",
      error:
        "このQRコードは本サイトのLacquer共有リンクではないため開けません。",
    };
  }

  const resolved = await resolveShortShareId(parsedTarget.shortId, options?.signal);
  if (resolved.status === "expired") {
    return {
      ok: false,
      reason: "expired",
      error:
        "QRコードの短縮URLは90日間の有効期限が切れています。メタデータが残っている元のPNG画像があれば復元できます。",
    };
  }
  if (resolved.status === "error") {
    return {
      ok: false,
      reason: "network",
      error: resolved.error,
    };
  }

  const validated = await decodePortableDiscPayload(resolved.payload);
  if (!validated.success) {
    return {
      ok: false,
      reason: "invalid-data",
      error: `共有データの復元検証に失敗しました: ${validated.error}`,
    };
  }

  return {
    ok: true,
    source: "qr-short-url",
    portable: validated.data,
    encodedPayload: resolved.payload,
    shortId: parsedTarget.shortId,
  };
}
