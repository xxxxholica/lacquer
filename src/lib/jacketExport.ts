import { extractDiscArtworks } from "../components/gallery/CdCoverArtwork";
import { MAX_DISC_GROOVES } from "../constants/presets";
import type { LacquerDisc } from "../types/lacquer";
import { embedPngITxtChunk, LACQUER_PNG_KEYWORD } from "./pngMetadata";
import { serializePortableDisc, toPortableDisc } from "./portableDisc";
import { encodeQrMatrix, QR_QUIET_ZONE } from "./qrSvg";
import { isAvatarPresetValue, isSafeAvatarDataUrl, sanitizeHttpsUrl } from "./urlSafety";

export const JACKET_EXPORT_SIZE = 1200;

export interface JacketExportResult {
  blob: Blob;
  filename: string;
  shortUrl: string | null;
  qrIncluded: boolean;
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    const timer = window.setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      resolve(null);
    }, 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (sw <= 0 || sh <= 0) return;

  const scale = Math.max(dw / sw, dh / sh);
  const cropW = dw / scale;
  const cropH = dh / scale;
  const sx = (sw - cropW) / 2;
  const sy = (sh - cropH) / 2;
  ctx.drawImage(img, sx, sy, cropW, cropH, dx, dy, dw, dh);
}

function drawEmptyTrayBackground(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.fillStyle = "#1a1d22";
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2;
  const cy = y + h / 2;

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 3;
  for (const r of [140, 210, 280, 350]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = '600 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EMPTY MASTER", cx, cy + 100);
  ctx.restore();
}

function drawPresetAvatar(
  ctx: CanvasRenderingContext2D,
  presetId: string,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  ctx.fillStyle = "#FAFAFA";
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = "#111111";
  ctx.fillStyle = "#111111";

  const s = size / 48;
  ctx.translate(x, y);
  ctx.scale(s, s);

  if (presetId === "vinyl") {
    ctx.beginPath();
    ctx.arc(24, 24, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(24, 24, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(24, 24, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(24, 24, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.beginPath();
    ctx.arc(24, 24, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (presetId === "wave") {
    const heights = [10, 22, 32, 16, 26, 12];
    const xs = [7, 13, 19, 25, 31, 37];
    for (let i = 0; i < xs.length; i += 1) {
      const h = heights[i];
      ctx.fillRect(xs[i], 24 - h / 2, 3.6, h);
    }
  } else if (presetId === "grid") {
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        if ((row + col) % 2 === 0) {
          ctx.fillRect(6 + col * 12, 6 + row * 12, 10, 10);
        }
      }
    }
  } else if (presetId === "prism") {
    ctx.beginPath();
    ctx.moveTo(24, 8);
    ctx.lineTo(40, 38);
    ctx.lineTo(8, 38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.moveTo(24, 18);
    ctx.lineTo(31, 32);
    ctx.lineTo(17, 32);
    ctx.closePath();
    ctx.fill();
  } else if (presetId === "needle") {
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(16, 16, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, 20);
    ctx.lineTo(36, 36);
    ctx.stroke();
    ctx.fillRect(32, 32, 7, 7);
  } else {
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 32, 32);
    ctx.lineWidth = 2;
    ctx.strokeRect(15, 15, 18, 18);
    ctx.fillRect(21, 21, 6, 6);
  }

  ctx.restore();
}

function drawMonogramAvatar(
  ctx: CanvasRenderingContext2D,
  username: string,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  ctx.fillStyle = "#111111";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 ${Math.round(size * 0.4)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const initials = username.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "LQ";
  ctx.fillText(initials, x + size / 2, y + size / 2 + 2);
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): void {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length === 0) return;

  const lines: string[] = [];
  let current = "";
  for (const ch of chars) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length === maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
}

function drawCrispQrBox(
  ctx: CanvasRenderingContext2D,
  qrUrl: string,
  boxX: number,
  boxY: number,
  boxSize: number
): boolean {
  const matrix = encodeQrMatrix(qrUrl, "Q");
  if (!matrix) return false;

  const totalModules = matrix.size + QR_QUIET_ZONE * 2;
  const innerSize = boxSize - 12;
  const modulePx = Math.max(2, Math.floor(innerSize / totalModules));
  const renderedSize = modulePx * totalModules;
  const originX = Math.floor(boxX + (boxSize - renderedSize) / 2);
  const originY = Math.floor(boxY + (boxSize - renderedSize) / 2);

  // Crisp pure white background card + black frame
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(boxX, boxY, boxSize, boxSize);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 3;
  ctx.strokeRect(boxX + 1.5, boxY + 1.5, boxSize - 3, boxSize - 3);

  ctx.fillStyle = "#111111";
  for (let row = 0; row < matrix.size; row += 1) {
    const rowData = matrix.data[row];
    if (!rowData) continue;
    for (let col = 0; col < matrix.size; col += 1) {
      if (rowData[col]) {
        ctx.fillRect(
          originX + (col + QR_QUIET_ZONE) * modulePx,
          originY + (row + QR_QUIET_ZONE) * modulePx,
          modulePx,
          modulePx
        );
      }
    }
  }
  ctx.restore();
  return true;
}

/**
 * Render a 1200x1200 CD jacket PNG containing:
 * - Track artwork collage
 * - Bottom obi strip with user profile & track count
 * - Compact QR code encoding ONLY the short URL (when provided)
 * - Full portable Lacquer JSON embedded losslessly in a PNG `iTXt` chunk
 */
export async function generateJacketPng(
  disc: LacquerDisc,
  options: { shortUrl: string | null }
): Promise<JacketExportResult> {
  const size = JACKET_EXPORT_SIZE;
  const obiHeight = 256;
  const artHeight = size - obiHeight;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("画像描画コンテキストを作成できませんでした");
  }

  // 1. Load & draw artwork mosaic
  const artworkUrls = extractDiscArtworks(disc.nodes, 4);
  const loadedArtworks = (
    await Promise.all(artworkUrls.map((url) => loadCorsImage(url)))
  ).filter((img): img is HTMLImageElement => img !== null);

  if (loadedArtworks.length === 0) {
    drawEmptyTrayBackground(ctx, 0, 0, size, artHeight);
  } else if (loadedArtworks.length === 1) {
    drawCoverImage(ctx, loadedArtworks[0], 0, 0, size, artHeight);
  } else if (loadedArtworks.length === 2) {
    const halfW = Math.floor(size / 2);
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, size, artHeight);
    drawCoverImage(ctx, loadedArtworks[0], 0, 0, halfW - 1, artHeight);
    drawCoverImage(ctx, loadedArtworks[1], halfW + 1, 0, size - halfW - 1, artHeight);
  } else if (loadedArtworks.length === 3) {
    const halfW = Math.floor(size / 2);
    const halfH = Math.floor(artHeight / 2);
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, size, artHeight);
    drawCoverImage(ctx, loadedArtworks[0], 0, 0, halfW - 1, artHeight);
    drawCoverImage(ctx, loadedArtworks[1], halfW + 1, 0, size - halfW - 1, halfH - 1);
    drawCoverImage(
      ctx,
      loadedArtworks[2],
      halfW + 1,
      halfH + 1,
      size - halfW - 1,
      artHeight - halfH - 1
    );
  } else {
    const halfW = Math.floor(size / 2);
    const halfH = Math.floor(artHeight / 2);
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, size, artHeight);
    drawCoverImage(ctx, loadedArtworks[0], 0, 0, halfW - 1, halfH - 1);
    drawCoverImage(ctx, loadedArtworks[1], halfW + 1, 0, size - halfW - 1, halfH - 1);
    drawCoverImage(ctx, loadedArtworks[2], 0, halfH + 1, halfW - 1, artHeight - halfH - 1);
    drawCoverImage(
      ctx,
      loadedArtworks[3],
      halfW + 1,
      halfH + 1,
      size - halfW - 1,
      artHeight - halfH - 1
    );
  }

  // Subtle jewel-case corner highlight on artwork area
  const sheen = ctx.createLinearGradient(0, 0, size, artHeight);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.35, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.08)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, artHeight);

  // 2. Bottom Obi Strip
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, artHeight, size, obiHeight);
  ctx.fillStyle = "#111111";
  ctx.fillRect(0, artHeight, size, 4);

  // Avatar (144x144)
  const padX = 44;
  const avatarSize = 144;
  const avatarX = padX;
  const avatarY = artHeight + Math.floor((obiHeight - avatarSize) / 2) + 2;

  let avatarDrawn = false;
  if (disc.avatarUrl) {
    if (isAvatarPresetValue(disc.avatarUrl)) {
      drawPresetAvatar(ctx, disc.avatarUrl.slice(7), avatarX, avatarY, avatarSize);
      avatarDrawn = true;
    } else if (
      isSafeAvatarDataUrl(disc.avatarUrl) ||
      sanitizeHttpsUrl(disc.avatarUrl)
    ) {
      const avatarImg = await loadCorsImage(disc.avatarUrl);
      if (avatarImg) {
        drawCoverImage(ctx, avatarImg, avatarX, avatarY, avatarSize, avatarSize);
        avatarDrawn = true;
      }
    }
  }
  if (!avatarDrawn) {
    drawMonogramAvatar(ctx, disc.username, avatarX, avatarY, avatarSize);
  }
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 3;
  ctx.strokeRect(avatarX + 1.5, avatarY + 1.5, avatarSize - 3, avatarSize - 3);

  // Compact QR on the right side of the obi strip (200x200)
  const qrSize = 200;
  const qrX = size - padX - qrSize;
  const qrY = artHeight + Math.floor((obiHeight - qrSize) / 2) + 2;
  let qrIncluded = false;
  if (options.shortUrl) {
    qrIncluded = drawCrispQrBox(ctx, options.shortUrl, qrX, qrY, qrSize);
  }

  // Profile metadata in the center column
  const textX = avatarX + avatarSize + 32;
  const textRightLimit = qrIncluded ? qrX - 32 : size - padX;
  const textMaxW = Math.max(200, textRightLimit - textX);
  const countFormatted = String(disc.nodes.length).padStart(2, "0");

  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  ctx.fillStyle = "#666666";
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(
    `LACQUER // MASTER DISC · ${countFormatted}/${MAX_DISC_GROOVES}`,
    textX,
    artHeight + 40
  );

  ctx.fillStyle = "#111111";
  ctx.font = '700 40px ui-monospace, SFMono-Regular, Menlo, monospace';
  const handleText = `@${disc.username}`;
  drawWrappedText(ctx, handleText, textX, artHeight + 76, textMaxW, 46, 1);

  const bioLine =
    disc.bio?.trim() ||
    (disc.nodes.length === 0
      ? "まだ曲が刻まれていません"
      : `${disc.nodes.length}曲の系譜原盤`);
  ctx.fillStyle = "#444444";
  ctx.font = '400 24px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
  drawWrappedText(ctx, bioLine, textX, artHeight + 138, textMaxW, 34, 2);

  // 3. Outer crisp 4px border around entire jacket
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // 4. Encode canvas to PNG and embed canonical portable JSON into `iTXt` chunk
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("PNG画像の書き出しに失敗しました"));
      }
    }, "image/png");
  });

  const rawBytes = new Uint8Array(await rawBlob.arrayBuffer());
  const portable = toPortableDisc(disc);
  const portableJson = serializePortableDisc(portable);
  const embeddedBytes = embedPngITxtChunk(
    rawBytes,
    portableJson,
    LACQUER_PNG_KEYWORD
  );

  const safeFileHandle =
    disc.username.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "disc";

  return {
    blob: new Blob([new Uint8Array(embeddedBytes)], { type: "image/png" }),
    filename: `lacquer-${safeFileHandle}.png`,
    shortUrl: options.shortUrl,
    qrIncluded,
  };
}
