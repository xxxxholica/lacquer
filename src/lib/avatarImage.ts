import {
  isAllowedAvatarMimeType,
  isSafeAvatarDataUrl,
  MAX_AVATAR_DATA_URL_LENGTH,
} from "@/lib/urlSafety";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SOURCE_DIMENSION_PX = 8192;
const AVATAR_SIZE_PX = 160;

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement loader for formats createImageBitmap rejects
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("画像ファイルの読み込みに失敗しました。"));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Center-crop and resize a user-selected avatar image file into a 160x160 WebP/JPEG data URL.
 */
export async function resizeAvatarFile(file: File): Promise<string> {
  if (!isAllowedAvatarMimeType(file.type)) {
    throw new Error("画像ファイル（PNG / JPEG / WebP / GIF）を選択してください。");
  }
  if (file.size <= 0) {
    throw new Error("空の画像ファイルはアップロードできません。");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("画像サイズは 5MB 以下にしてください。");
  }

  const loaded = await loadImageSource(file);
  try {
    const { source, width, height } = loaded;
    if (width <= 0 || height <= 0) {
      throw new Error("画像のサイズを取得できませんでした。");
    }
    if (width > MAX_SOURCE_DIMENSION_PX || height > MAX_SOURCE_DIMENSION_PX) {
      throw new Error(
        `画像の解像度が大きすぎます（最大 ${MAX_SOURCE_DIMENSION_PX}px）。`
      );
    }

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("画像の変換コンテキストを初期化できませんでした。");
    }

    const side = Math.min(width, height);
    const sx = Math.floor((width - side) / 2);
    const sy = Math.floor((height - side) / 2);
    ctx.drawImage(source, sx, sy, side, side, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    let encoded = canvas.toDataURL("image/webp", 0.85);
    if (
      !encoded.startsWith("data:image/webp") ||
      encoded.length > MAX_AVATAR_DATA_URL_LENGTH
    ) {
      encoded = canvas.toDataURL("image/jpeg", 0.85);
    }

    if (!isSafeAvatarDataUrl(encoded)) {
      throw new Error(
        "アイコン画像のエンコード形式またはサイズが許容範囲を超えました。"
      );
    }

    return encoded;
  } finally {
    loaded.cleanup();
  }
}
