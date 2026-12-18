import { extractDiscArtworks } from "../components/gallery/CdCoverArtwork";
import { MAX_DISC_GROOVES } from "../constants/presets";
import type { LacquerDisc, TrackNode } from "../types/lacquer";
import {
  CASE_COLOR_SPECS,
  COVER_STYLE_SPECS,
  resolveCaseColor,
  resolveCoverStyle,
  type CaseColorSpec,
} from "./discTheme";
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

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | [number, number, number, number]
): void {
  const [tl, tr, br, bl] =
    typeof radii === "number" ? [radii, radii, radii, radii] : radii;
  const maxR = Math.min(w / 2, h / 2);
  const rTL = Math.min(tl, maxR);
  const rTR = Math.min(tr, maxR);
  const rBR = Math.min(br, maxR);
  const rBL = Math.min(bl, maxR);

  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  if (rTR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  if (rBR > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  if (rBL > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

function drawEditorialGridBackground(
  ctx: CanvasRenderingContext2D,
  size: number
): void {
  ctx.save();
  ctx.fillStyle = "#FAFAFA";
  ctx.fillRect(0, 0, size, size);

  const gridStep = 30;
  ctx.strokeStyle = "#E5E5E5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let p = gridStep; p < size; p += gridStep) {
    const aligned = p + 0.5;
    ctx.moveTo(aligned, 0);
    ctx.lineTo(aligned, size);
    ctx.moveTo(0, aligned);
    ctx.lineTo(size, aligned);
  }
  ctx.stroke();

  // Gentle studio edge falloff so the jewel case sits on a physical spec sheet
  const vignette = ctx.createRadialGradient(
    size * 0.5,
    size * 0.46,
    size * 0.28,
    size * 0.5,
    size * 0.5,
    size * 0.78
  );
  vignette.addColorStop(0, "rgba(15, 23, 42, 0)");
  vignette.addColorStop(1, "rgba(15, 23, 42, 0.04)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function drawJewelCaseShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorSpec: CaseColorSpec
): void {
  const cornerR = 8;

  // Multi-layer studio cast shadow beneath the polycarbonate case
  const shadows: Array<{ color: string; blur: number; offsetY: number }> = [
    { color: "rgba(17, 24, 39, 0.24)", blur: 42, offsetY: 22 },
    { color: "rgba(17, 24, 39, 0.16)", blur: 14, offsetY: 7 },
    { color: "rgba(17, 24, 39, 0.14)", blur: 4, offsetY: 2 },
  ];

  for (const s of shadows) {
    ctx.save();
    ctx.shadowColor = s.color;
    ctx.shadowBlur = s.blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = s.offsetY;
    ctx.fillStyle = colorSpec.shellShadowFill;
    traceRoundedRect(ctx, x, y, w, h, cornerR);
    ctx.fill();
    ctx.restore();
  }

  // Translucent polycarbonate outer shell (matches .lacquer-jewel-shell)
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, cornerR);
  const shellGrad = ctx.createLinearGradient(x, y, x + w * 0.8, y + h);
  shellGrad.addColorStop(0, colorSpec.shellStops[0]);
  shellGrad.addColorStop(0.48, colorSpec.shellStops[1]);
  shellGrad.addColorStop(1, colorSpec.shellStops[2]);
  ctx.fillStyle = shellGrad;
  ctx.fill();

  // Inner top/left specular rim & bottom/right acrylic bevel
  ctx.clip();
  ctx.strokeStyle = colorSpec.isDark
    ? "rgba(255, 255, 255, 0.35)"
    : "rgba(255, 255, 255, 0.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 1.5, y + h - 2);
  ctx.lineTo(x + 1.5, y + 1.5);
  ctx.lineTo(x + w - 2, y + 1.5);
  ctx.stroke();

  ctx.strokeStyle = "rgba(17, 24, 39, 0.28)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + w - 1.5, y + 2);
  ctx.lineTo(x + w - 1.5, y + h - 1.5);
  ctx.lineTo(x + 2, y + h - 1.5);
  ctx.stroke();
  ctx.restore();

  // Outer perimeter acrylic hairline
  ctx.save();
  traceRoundedRect(ctx, x + 1, y + 1, w - 2, h - 2, cornerR - 1);
  ctx.strokeStyle = colorSpec.shellBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawJewelHinge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorSpec: CaseColorSpec
): void {
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.24)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  traceRoundedRect(ctx, x, y, w, h, 3);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, colorSpec.hingeStops[0]);
  grad.addColorStop(0.55, colorSpec.hingeStops[1]);
  grad.addColorStop(1, colorSpec.hingeStops[2]);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceRoundedRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 2.5);
  ctx.strokeStyle = colorSpec.hingeBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.strokeStyle = colorSpec.isDark
    ? "rgba(255, 255, 255, 0.35)"
    : "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + 2);
  ctx.lineTo(x + w - 2, y + 2);
  ctx.stroke();
  ctx.restore();
}

function drawJewelSpine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  trackCountLabel: string,
  colorSpec: CaseColorSpec
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Base polycarbonate tray tone
  ctx.fillStyle = colorSpec.spineBase;
  ctx.fillRect(x, y, w, h);

  // Repeating horizontal molded plastic ribs (matches .lacquer-jewel-spine)
  const ribPitch = 9;
  for (let ry = y; ry < y + h; ry += ribPitch) {
    ctx.fillStyle = colorSpec.spineRibLight;
    ctx.fillRect(x, ry, w, 2.2);
    ctx.fillStyle = colorSpec.spineRibMid;
    ctx.fillRect(x, ry + 2.2, w, 3.2);
    ctx.fillStyle = colorSpec.spineRibDark;
    ctx.fillRect(x, ry + 5.4, w, ribPitch - 5.4);
  }

  // Horizontal cylindrical light gradient across the spine
  const cylGrad = ctx.createLinearGradient(x, y, x + w, y);
  cylGrad.addColorStop(
    0,
    colorSpec.isDark ? "rgba(255, 255, 255, 0.32)" : "rgba(255, 255, 255, 0.64)"
  );
  cylGrad.addColorStop(0.26, "rgba(255, 255, 255, 0.08)");
  cylGrad.addColorStop(0.68, "rgba(15, 23, 42, 0.06)");
  cylGrad.addColorStop(1, "rgba(15, 23, 42, 0.38)");
  ctx.fillStyle = cylGrad;
  ctx.fillRect(x, y, w, h);

  // Left specular catch-light & right shadow bevel
  ctx.fillStyle = colorSpec.isDark
    ? "rgba(255, 255, 255, 0.34)"
    : "rgba(255, 255, 255, 0.82)";
  ctx.fillRect(x, y, 2, h);
  const rightShadow = ctx.createLinearGradient(x + w - 8, y, x + w, y);
  rightShadow.addColorStop(0, "rgba(15, 23, 42, 0)");
  rightShadow.addColorStop(1, "rgba(15, 23, 42, 0.30)");
  ctx.fillStyle = rightShadow;
  ctx.fillRect(x + w - 8, y, 8, h);

  // Top & bottom molded plastic hinge knuckles
  const hingePadX = 11;
  const hingePadY = 26;
  const hingeH = 30;
  drawJewelHinge(
    ctx,
    x + hingePadX,
    y + hingePadY,
    w - hingePadX * 2,
    hingeH,
    colorSpec
  );
  drawJewelHinge(
    ctx,
    x + hingePadX,
    y + h - hingePadY - hingeH,
    w - hingePadX * 2,
    hingeH,
    colorSpec
  );

  // Center vertical spine track count badge (matches vertical-rl 10/12 tag)
  const pillW = 36;
  const pillH = 104;
  const pillX = x + Math.round((w - pillW) / 2);
  const pillY = y + Math.round((h - pillH) / 2);

  ctx.fillStyle = colorSpec.badgeBg;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeStyle = colorSpec.badgeBorder;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pillX + 0.75, pillY + 0.75, pillW - 1.5, pillH - 1.5);

  ctx.save();
  ctx.translate(pillX + pillW / 2, pillY + pillH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = colorSpec.badgeText;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(trackCountLabel, 0, 1);
  ctx.restore();

  ctx.restore();

  // Crisp spine-to-lid divider seam
  ctx.save();
  ctx.strokeStyle = "rgba(17, 24, 39, 0.36)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();
  ctx.restore();
}

function drawBookletRetainerTabs(
  ctx: CanvasRenderingContext2D,
  cavityX: number,
  cavityY: number,
  cavityW: number,
  cavityH: number
): void {
  const tabW = 50;
  const tabH = 12;
  const leftX = cavityX + Math.round(cavityW * 0.17);
  const rightX = cavityX + Math.round(cavityW * 0.83) - tabW;

  const drawTab = (tx: number, ty: number, isTop: boolean) => {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = isTop ? 2 : -1;
    traceRoundedRect(
      ctx,
      tx,
      ty,
      tabW,
      tabH,
      isTop ? [0, 0, 5, 5] : [5, 5, 0, 0]
    );
    const grad = ctx.createLinearGradient(tx, ty, tx, ty + tabH);
    grad.addColorStop(0, "rgba(255, 255, 255, 0.90)");
    grad.addColorStop(1, "rgba(226, 232, 240, 0.56)");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    traceRoundedRect(
      ctx,
      tx + 0.75,
      ty + 0.75,
      tabW - 1.5,
      tabH - 1.5,
      isTop ? [0, 0, 4.5, 4.5] : [4.5, 4.5, 0, 0]
    );
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  };

  drawTab(leftX, cavityY, true);
  drawTab(rightX, cavityY, true);
  drawTab(leftX, cavityY + cavityH - tabH, false);
  drawTab(rightX, cavityY + cavityH - tabH, false);
}

function drawJewelAcrylicOverlay(
  ctx: CanvasRenderingContext2D,
  cavityX: number,
  cavityY: number,
  cavityW: number,
  cavityH: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(cavityX, cavityY, cavityW, cavityH);
  ctx.clip();

  // 1. Hinge-crease vertical refraction seam on the left of the acrylic lid
  const seamW = 14;
  const seamGrad = ctx.createLinearGradient(cavityX, 0, cavityX + seamW, 0);
  seamGrad.addColorStop(0, "rgba(15, 23, 42, 0.44)");
  seamGrad.addColorStop(0.18, "rgba(15, 23, 42, 0.16)");
  seamGrad.addColorStop(0.36, "rgba(255, 255, 255, 0.92)");
  seamGrad.addColorStop(0.62, "rgba(255, 255, 255, 0.40)");
  seamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = seamGrad;
  ctx.fillRect(cavityX, cavityY, seamW, cavityH);

  // 2. Primary clear polycarbonate diagonal studio reflection (matches .lacquer-jewel-glare)
  const diagGrad = ctx.createLinearGradient(
    cavityX + cavityW * 0.12,
    cavityY,
    cavityX + cavityW * 0.92,
    cavityY + cavityH
  );
  diagGrad.addColorStop(0, "rgba(255, 255, 255, 0.42)");
  diagGrad.addColorStop(0.15, "rgba(255, 255, 255, 0.18)");
  diagGrad.addColorStop(0.29, "rgba(255, 255, 255, 0.04)");
  diagGrad.addColorStop(0.30, "rgba(255, 255, 255, 0)");
  diagGrad.addColorStop(0.34, "rgba(255, 255, 255, 0)");
  diagGrad.addColorStop(0.35, "rgba(255, 255, 255, 0.40)");
  diagGrad.addColorStop(0.42, "rgba(255, 255, 255, 0.14)");
  diagGrad.addColorStop(0.43, "rgba(255, 255, 255, 0)");
  diagGrad.addColorStop(0.47, "rgba(255, 255, 255, 0)");
  diagGrad.addColorStop(0.48, "rgba(255, 255, 255, 0.22)");
  diagGrad.addColorStop(0.515, "rgba(255, 255, 255, 0.04)");
  diagGrad.addColorStop(0.52, "rgba(255, 255, 255, 0)");
  diagGrad.addColorStop(0.53, "rgba(15, 23, 42, 0.06)");
  diagGrad.addColorStop(0.76, "rgba(15, 23, 42, 0.02)");
  diagGrad.addColorStop(0.90, "rgba(255, 255, 255, 0.16)");
  diagGrad.addColorStop(1, "rgba(255, 255, 255, 0.30)");
  ctx.fillStyle = diagGrad;
  ctx.fillRect(cavityX, cavityY, cavityW, cavityH);

  // Top & bottom subtle acrylic lid sheen
  const vertSheen = ctx.createLinearGradient(
    cavityX,
    cavityY,
    cavityX,
    cavityY + cavityH
  );
  vertSheen.addColorStop(0, "rgba(255, 255, 255, 0.42)");
  vertSheen.addColorStop(0.05, "rgba(255, 255, 255, 0.08)");
  vertSheen.addColorStop(0.16, "rgba(255, 255, 255, 0)");
  vertSheen.addColorStop(0.88, "rgba(15, 23, 42, 0)");
  vertSheen.addColorStop(0.97, "rgba(15, 23, 42, 0.12)");
  vertSheen.addColorStop(1, "rgba(255, 255, 255, 0.26)");
  ctx.fillStyle = vertSheen;
  ctx.fillRect(cavityX, cavityY, cavityW, cavityH);

  // 3. Right outer edge glass catch-light & thumb-opening notch
  const rightRim = ctx.createLinearGradient(
    cavityX + cavityW - 8,
    0,
    cavityX + cavityW,
    0
  );
  rightRim.addColorStop(0, "rgba(255, 255, 255, 0)");
  rightRim.addColorStop(0.55, "rgba(255, 255, 255, 0.22)");
  rightRim.addColorStop(1, "rgba(255, 255, 255, 0.65)");
  ctx.fillStyle = rightRim;
  ctx.fillRect(cavityX + cavityW - 8, cavityY, 8, cavityH);

  const notchW = 7;
  const notchH = 96;
  const notchX = cavityX + cavityW - notchW;
  const notchY = cavityY + Math.round((cavityH - notchH) / 2);
  traceRoundedRect(ctx, notchX, notchY, notchW, notchH, [4, 0, 0, 4]);
  const notchGrad = ctx.createLinearGradient(
    notchX,
    notchY,
    notchX,
    notchY + notchH
  );
  notchGrad.addColorStop(0, "rgba(255, 255, 255, 0.90)");
  notchGrad.addColorStop(0.5, "rgba(203, 213, 225, 0.58)");
  notchGrad.addColorStop(1, "rgba(15, 23, 42, 0.34)");
  ctx.fillStyle = notchGrad;
  ctx.fill();

  // 4. Recessed cavity inner edge shadow & acrylic highlight rim
  ctx.strokeStyle = "rgba(17, 24, 39, 0.30)";
  ctx.lineWidth = 2;
  ctx.strokeRect(cavityX + 1, cavityY + 1, cavityW - 2, cavityH - 2);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cavityX + 3, cavityY + cavityH - 3);
  ctx.lineTo(cavityX + 3, cavityY + 3);
  ctx.lineTo(cavityX + cavityW - 3, cavityY + 3);
  ctx.stroke();

  ctx.restore();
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
  const scale = Math.min(w, h) / 940;

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2.5;
  for (const r of [140, 210, 280, 350]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 56 * scale, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EMPTY MASTER", cx, cy + 94 * scale);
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

const KINSOKU_HEAD_FORBIDDEN = new Set([
  "、",
  "。",
  "，",
  "．",
  "・",
  "！",
  "？",
  "：",
  "；",
  "）",
  "」",
  "』",
  "】",
  "〉",
  "》",
  "〕",
  "］",
  "｝",
  "…",
  "ー",
  ",",
  ".",
  "!",
  "?",
  ":",
  ";",
  ")",
  "]",
  "}",
]);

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
      const curChars = Array.from(current);
      if (
        lines.length + 1 < maxLines &&
        KINSOKU_HEAD_FORBIDDEN.has(ch) &&
        curChars.length > 1
      ) {
        const carried = curChars.pop()!;
        lines.push(curChars.join(""));
        current = carried + ch;
      } else {
        lines.push(current);
        current = ch;
        if (lines.length === maxLines) break;
      }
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
  const innerSize = boxSize - 10;
  const modulePx = Math.max(2, Math.floor(innerSize / totalModules));
  const renderedSize = modulePx * totalModules;
  const originX = Math.floor(boxX + (boxSize - renderedSize) / 2);
  const originY = Math.floor(boxY + (boxSize - renderedSize) / 2);

  // Subtle matte-sticker lift so the QR sits crisply above the acrylic glare
  ctx.save();
  ctx.shadowColor = "rgba(17, 24, 39, 0.14)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(boxX, boxY, boxSize, boxSize);
  ctx.restore();

  // Crisp pure white background card + black frame + pure #111111 QR modules
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(boxX, boxY, boxSize, boxSize);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(boxX + 1.25, boxY + 1.25, boxSize - 2.5, boxSize - 2.5);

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

function drawVerticalJapaneseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  stepY: number,
  maxChars: number
): void {
  const chars = Array.from(text).slice(0, maxChars);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((ch, idx) => {
    const cy = startY + idx * stepY;
    if (/^[A-Za-z0-9@._-]$/.test(ch)) {
      ctx.save();
      ctx.translate(centerX, cy);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(ch, centerX, cy);
    }
  });
}

function drawWashiWaveCoverCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#F4F0E6";
  ctx.fillRect(x, y, w, h);

  // Seigaiha (青海波) concentric wave arcs
  const cellW = 140;
  const cellH = 70;
  for (let row = -1; row <= Math.ceil(h / cellH) + 1; row += 1) {
    const offsetX = row % 2 === 0 ? 0 : cellW / 2;
    for (let col = -1; col <= Math.ceil(w / cellW) + 1; col += 1) {
      const cx = x + col * cellW + offsetX;
      const cy = y + row * cellH + cellH;
      ctx.fillStyle = "#F4F0E6";
      ctx.beginPath();
      ctx.arc(cx, cy, 66, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(24, 24, 24, 0.36)";
      ctx.lineWidth = 2.6;
      for (const r of [60, 42, 24]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(24, 24, 24, 0.18)";
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Double sumi border
  ctx.strokeStyle = "rgba(22, 22, 22, 0.84)";
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 38, y + 38, w - 76, h - 76);
  ctx.strokeStyle = "rgba(22, 22, 22, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 52, y + 52, w - 104, h - 104);

  // Right vertical brush title strip + vermilion hanko seal
  const stripW = 94;
  const stripH = 380;
  const stripX = x + w - 68 - stripW;
  const stripY = y + 72;
  ctx.fillStyle = "rgba(244, 240, 230, 0.94)";
  ctx.fillRect(stripX, stripY, stripW, stripH);
  ctx.strokeStyle = "#161616";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(stripX, stripY, stripW, stripH);

  ctx.fillStyle = "#161616";
  ctx.font = '700 32px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  drawVerticalJapaneseText(ctx, "音譜標本盤", stripX + stripW / 2, stripY + 46, 46, 5);

  const sealSize = 56;
  const sealX = stripX + Math.round((stripW - sealSize) / 2);
  const sealY = stripY + stripH - sealSize - 22;
  ctx.fillStyle = "#A63429";
  ctx.fillRect(sealX, sealY, sealSize, sealSize);
  ctx.strokeStyle = "#F4F0E6";
  ctx.lineWidth = 2;
  ctx.strokeRect(sealX + 5, sealY + 5, sealSize - 10, sealSize - 10);
  ctx.fillStyle = "#F4F0E6";
  ctx.font = '700 28px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("漆", sealX + sealSize / 2, sealY + sealSize / 2 + 2);

  ctx.restore();
}

function drawUkiyoMoonCoverCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#17191D";
  ctx.fillRect(x, y, w, h);

  // Horizontal woodblock sky lines
  for (let i = 0; i < 24; i += 1) {
    ctx.strokeStyle = i < 8 ? "rgba(244,239,230,0.08)" : "rgba(244,239,230,0.04)";
    ctx.lineWidth = 1.6;
    const ly = y + 48 + i * 20;
    ctx.beginPath();
    ctx.moveTo(x + 36, ly);
    ctx.lineTo(x + w - 36, ly);
    ctx.stroke();
  }

  // Full moon
  const moonX = x + w * 0.68;
  const moonY = y + h * 0.30;
  const moonR = Math.min(w, h) * 0.145;
  ctx.fillStyle = "#F4EFE6";
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(244,239,230,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 1.18, 0, Math.PI * 2);
  ctx.stroke();

  // Kasumi mist bars
  ctx.fillStyle = "rgba(244, 239, 230, 0.16)";
  ctx.fillRect(x + w * 0.11, y + h * 0.38, w * 0.36, 18);
  ctx.fillStyle = "rgba(244, 239, 230, 0.24)";
  ctx.fillRect(x + w * 0.49, y + h * 0.43, w * 0.38, 15);
  ctx.fillStyle = "rgba(244, 239, 230, 0.12)";
  ctx.fillRect(x + w * 0.17, y + h * 0.49, w * 0.28, 12);

  // Layered monochrome woodblock ridges
  ctx.fillStyle = "#2A2D33";
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.68);
  ctx.quadraticCurveTo(x + w * 0.20, y + h * 0.50, x + w * 0.38, y + h * 0.61);
  ctx.quadraticCurveTo(x + w * 0.62, y + h * 0.72, x + w * 0.80, y + h * 0.52);
  ctx.lineTo(x + w, y + h * 0.63);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#1E2025";
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.78);
  ctx.quadraticCurveTo(x + w * 0.24, y + h * 0.60, x + w * 0.50, y + h * 0.72);
  ctx.quadraticCurveTo(x + w * 0.76, y + h * 0.82, x + w, y + h * 0.65);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 239, 230, 0.24)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#111215";
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.88);
  ctx.quadraticCurveTo(x + w * 0.30, y + h * 0.74, x + w * 0.62, y + h * 0.84);
  ctx.quadraticCurveTo(x + w * 0.84, y + h * 0.90, x + w, y + h * 0.78);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 239, 230, 0.32)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Double woodblock frame
  ctx.strokeStyle = "rgba(244, 239, 230, 0.74)";
  ctx.lineWidth = 3.5;
  ctx.strokeRect(x + 34, y + 34, w - 68, h - 68);
  ctx.strokeStyle = "rgba(244, 239, 230, 0.25)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 48, y + 48, w - 96, h - 96);

  // Small vermilion printmaker seal
  const seal = 44;
  ctx.fillStyle = "#A63429";
  ctx.fillRect(x + 74, y + 74, seal, seal);
  ctx.fillStyle = "#F4EFE6";
  ctx.font = '700 24px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("月", x + 74 + seal / 2, y + 74 + seal / 2 + 2);

  ctx.restore();
}

function drawShowaGridCoverCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  trackCount: number
): void {
  const countStr = String(trackCount).padStart(2, "0");
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#F3EEE4";
  ctx.fillRect(x, y, w, h);

  // Heavy outer + thin inner letterpress border
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 9;
  ctx.strokeRect(x + 38, y + 38, w - 76, h - 76);
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 56, y + 56, w - 112, h - 112);

  // Top typographic bar
  const barY = y + 152;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x + 56, barY);
  ctx.lineTo(x + w - 56, barY);
  ctx.stroke();

  ctx.fillStyle = "#141414";
  ctx.font = '700 38px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("LACQUER", x + 84, y + 106);

  ctx.font = '700 26px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.textAlign = "right";
  ctx.fillText(`音盤全集 ${countStr}`, x + w - 84, y + 106);

  // Central Showa geometric emblem
  const cx = x + w / 2;
  const cy = y + (h + 152) / 2 - 12;
  const r = Math.min(w, h) * 0.21;

  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "#141414";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#141414";
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#F3EEE4";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.66, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#A63429";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.27, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.55, cy);
  ctx.lineTo(cx + r * 1.55, cy);
  ctx.stroke();

  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.18);
  ctx.lineTo(cx, cy + r * 1.18);
  ctx.stroke();

  ctx.fillStyle = "#141414";
  ctx.fillRect(cx - r * 0.66, cy + r * 0.30, r * 1.32, 14);
  ctx.fillRect(cx - r * 0.42, cy + r * 0.52, r * 0.84, 10);
  ctx.fillRect(cx - r * 0.22, cy + r * 0.72, r * 0.44, 7);

  ctx.restore();
}

function drawVinylGrooveCoverCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  trackCount: number
): void {
  const countStr = String(trackCount).padStart(2, "0");
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#131417";
  ctx.fillRect(x, y, w, h);

  const cx = x + w / 2;
  const cy = y + h * 0.5;
  const outerR = Math.min(w, h) * 0.44;

  ctx.fillStyle = "#191B20";
  ctx.strokeStyle = "rgba(250,250,250,0.16)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Diagonal specular highlight wedges
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, outerR, -Math.PI * 0.78, -Math.PI * 0.58);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, outerR, Math.PI * 0.22, Math.PI * 0.42);
  ctx.closePath();
  ctx.fill();

  // Microgrooves
  for (let i = 0; i < 8; i += 1) {
    const r = outerR * (0.94 - i * 0.072);
    ctx.strokeStyle =
      i % 2 === 0 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)";
    ctx.lineWidth = i === 0 ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Stark off-white center label
  const labelR = outerR * 0.36;
  ctx.fillStyle = "#F5F2EB";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, labelR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(17,17,17,0.45)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, labelR * 0.87, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#111111";
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("LACQUER", cx, cy - labelR * 0.48);

  ctx.fillStyle = "#444444";
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`33⅓ · ${countStr}/12`, cx, cy + labelR * 0.54);

  ctx.fillStyle = "#131417";
  ctx.beginPath();
  ctx.arc(cx, cy, labelR * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // Tonearm pivot + arm + cartridge
  const pivotX = x + w * 0.84;
  const pivotY = y + h * 0.16;
  const tipX = x + w * 0.69;
  const tipY = y + h * 0.62;

  ctx.fillStyle = "#23262D";
  ctx.strokeStyle = "rgba(245,242,235,0.55)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(245,242,235,0.8)";
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(pivotX - 6, pivotY + 18);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate((20 * Math.PI) / 180);
  ctx.fillStyle = "#F5F2EB";
  ctx.fillRect(-14, -18, 28, 46);
  ctx.restore();

  ctx.restore();
}

function drawPromoStampCoverCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nodes: readonly TrackNode[],
  username: string
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "#F7F4ED";
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = "#181818";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 36, y + 36, w - 72, h - 72);

  const headBottom = y + 132;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 36, headBottom);
  ctx.lineTo(x + w - 36, headBottom);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#555555";
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText("MASTER PROMO COPY", x + 64, y + 58);

  ctx.fillStyle = "#141414";
  ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`@${username}`, x + 64, y + 88);

  // Actual disc tracklist lines
  const rowCount = 9;
  const rowStep = Math.floor((h - 190) / rowCount);
  for (let i = 0; i < rowCount; i += 1) {
    const node = nodes[i];
    const num = String(i + 1).padStart(2, "0");
    const rowY = headBottom + 24 + i * rowStep;

    ctx.strokeStyle = "rgba(24,24,24,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 64, rowY + rowStep - 10);
    ctx.lineTo(x + w - 64, rowY + rowStep - 10);
    ctx.stroke();

    ctx.fillStyle = node ? "#181818" : "#999999";
    ctx.font = node
      ? '600 21px ui-monospace, SFMono-Regular, Menlo, monospace'
      : '400 21px ui-monospace, SFMono-Regular, Menlo, monospace';
    const rawLine = node
      ? `${num}  ${node.title} — ${node.artist}`
      : `${num}  ────────────────────`;
    drawWrappedText(ctx, rawLine, x + 66, rowY + 4, w - 136, rowStep, 1);
  }

  // Tilted vermilion rubber stamp: 見本盤 / NOT FOR SALE
  ctx.save();
  ctx.translate(x + w * 0.69, y + h * 0.30);
  ctx.rotate((-14 * Math.PI) / 180);
  ctx.globalAlpha = 0.88;

  ctx.fillStyle = "rgba(247, 244, 237, 0.72)";
  ctx.fillRect(-132, -56, 264, 112);
  ctx.strokeStyle = "#B42318";
  ctx.lineWidth = 6;
  ctx.strokeRect(-132, -56, 264, 112);
  ctx.lineWidth = 2;
  ctx.strokeRect(-120, -44, 240, 88);

  ctx.fillStyle = "#B42318";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 42px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.fillText("見 本 盤", 0, -8);

  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText("NOT FOR SALE", 0, 28);
  ctx.restore();

  ctx.restore();
}

/**
 * Render a 1200x1200 CD jewel case PNG containing:
 * - LACQUER editorial grid backdrop and themed polycarbonate CD jewel case
 *   (colored shell, ribbed molded spine with hinge knuckles, booklet retainer tabs, studio glare)
 * - Selected monochrome cover style (track collage/single, Japanese vertical obi, or Japanese/analog graphic)
 * - Compact unglared QR code sticker encoding ONLY the short URL (when provided)
 * - Full portable Lacquer JSON embedded losslessly in a PNG `iTXt` chunk
 */
export async function generateJacketPng(
  disc: LacquerDisc,
  options: { shortUrl: string | null }
): Promise<JacketExportResult> {
  const size = JACKET_EXPORT_SIZE;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("画像描画コンテキストを作成できませんでした");
  }

  const caseColor = resolveCaseColor(disc.caseColor);
  const coverStyle = resolveCoverStyle(disc.coverStyle);
  const colorSpec = CASE_COLOR_SPECS[caseColor];
  const isVerticalObi = COVER_STYLE_SPECS[coverStyle].usesVerticalObi;

  const countFormatted = String(disc.nodes.length).padStart(2, "0");
  const trackCountLabel = `${countFormatted}/${MAX_DISC_GROOVES}`;

  // 1. Editorial graph-paper backdrop
  drawEditorialGridBackground(ctx, size);

  // 2. Physical CD Jewel Case geometry (142:125 polycarbonate proportion)
  const caseW = 1056;
  const caseH = 930;
  const caseX = Math.round((size - caseW) / 2);
  const caseY = 114;
  const shellPad = 8;

  const innerX = caseX + shellPad;
  const innerY = caseY + shellPad;
  const innerW = caseW - shellPad * 2;
  const innerH = caseH - shellPad * 2;

  const spineW = Math.round(innerW * 0.135);
  const cavityX = innerX + spineW;
  const cavityY = innerY;
  const cavityW = innerW - spineW;
  const cavityH = innerH;

  const obiH = 216;
  const artH = isVerticalObi ? cavityH : cavityH - obiH;
  const obiY = cavityY + cavityH - obiH;

  drawJewelCaseShell(ctx, caseX, caseY, caseW, caseH, colorSpec);
  drawJewelSpine(
    ctx,
    innerX,
    innerY,
    spineW,
    innerH,
    trackCountLabel,
    colorSpec
  );

  // 3. Recessed booklet cavity: cover design + obi strip
  ctx.save();
  ctx.beginPath();
  ctx.rect(cavityX, cavityY, cavityW, cavityH);
  ctx.clip();

  ctx.fillStyle = "#14161A";
  ctx.fillRect(cavityX, cavityY, cavityW, cavityH);

  if (coverStyle === "washi-wave") {
    drawWashiWaveCoverCanvas(ctx, cavityX, cavityY, cavityW, artH);
  } else if (coverStyle === "ukiyo-moon") {
    drawUkiyoMoonCoverCanvas(ctx, cavityX, cavityY, cavityW, artH);
  } else if (coverStyle === "showa-grid") {
    drawShowaGridCoverCanvas(
      ctx,
      cavityX,
      cavityY,
      cavityW,
      artH,
      disc.nodes.length
    );
  } else if (coverStyle === "vinyl-groove") {
    drawVinylGrooveCoverCanvas(
      ctx,
      cavityX,
      cavityY,
      cavityW,
      artH,
      disc.nodes.length
    );
  } else if (coverStyle === "promo-stamp") {
    drawPromoStampCoverCanvas(
      ctx,
      cavityX,
      cavityY,
      cavityW,
      artH,
      disc.nodes,
      disc.username
    );
  } else {
    // Track artwork covers ("collage", "single", "jp-obi") rendered in crisp monochrome
    const maxArts = coverStyle === "collage" ? 4 : 1;
    const artworkUrls = extractDiscArtworks(disc.nodes, maxArts);
    const loadedArtworks = (
      await Promise.all(artworkUrls.map((url) => loadCorsImage(url)))
    ).filter((img): img is HTMLImageElement => img !== null);

    ctx.save();
    ctx.filter = "grayscale(100%) contrast(105%)";
    if (loadedArtworks.length === 0) {
      ctx.filter = "none";
      if (coverStyle === "jp-obi") {
        drawUkiyoMoonCoverCanvas(ctx, cavityX, cavityY, cavityW, artH);
      } else {
        drawEmptyTrayBackground(ctx, cavityX, cavityY, cavityW, artH);
      }
    } else if (loadedArtworks.length === 1 || coverStyle !== "collage") {
      drawCoverImage(ctx, loadedArtworks[0], cavityX, cavityY, cavityW, artH);
    } else if (loadedArtworks.length === 2) {
      const halfW = Math.floor(cavityW / 2);
      ctx.fillStyle = "#111111";
      ctx.fillRect(cavityX, cavityY, cavityW, artH);
      drawCoverImage(ctx, loadedArtworks[0], cavityX, cavityY, halfW - 1, artH);
      drawCoverImage(
        ctx,
        loadedArtworks[1],
        cavityX + halfW + 1,
        cavityY,
        cavityW - halfW - 1,
        artH
      );
    } else if (loadedArtworks.length === 3) {
      const halfW = Math.floor(cavityW / 2);
      const halfH = Math.floor(artH / 2);
      ctx.fillStyle = "#111111";
      ctx.fillRect(cavityX, cavityY, cavityW, artH);
      drawCoverImage(ctx, loadedArtworks[0], cavityX, cavityY, halfW - 1, artH);
      drawCoverImage(
        ctx,
        loadedArtworks[1],
        cavityX + halfW + 1,
        cavityY,
        cavityW - halfW - 1,
        halfH - 1
      );
      drawCoverImage(
        ctx,
        loadedArtworks[2],
        cavityX + halfW + 1,
        cavityY + halfH + 1,
        cavityW - halfW - 1,
        artH - halfH - 1
      );
    } else {
      const halfW = Math.floor(cavityW / 2);
      const halfH = Math.floor(artH / 2);
      ctx.fillStyle = "#111111";
      ctx.fillRect(cavityX, cavityY, cavityW, artH);
      drawCoverImage(
        ctx,
        loadedArtworks[0],
        cavityX,
        cavityY,
        halfW - 1,
        halfH - 1
      );
      drawCoverImage(
        ctx,
        loadedArtworks[1],
        cavityX + halfW + 1,
        cavityY,
        cavityW - halfW - 1,
        halfH - 1
      );
      drawCoverImage(
        ctx,
        loadedArtworks[2],
        cavityX,
        cavityY + halfH + 1,
        halfW - 1,
        artH - halfH - 1
      );
      drawCoverImage(
        ctx,
        loadedArtworks[3],
        cavityX + halfW + 1,
        cavityY + halfH + 1,
        cavityW - halfW - 1,
        artH - halfH - 1
      );
    }
    ctx.restore();
  }

  // Reserve space for the bottom-right QR code sticker (placed after acrylic glare for pure contrast)
  const qrSize = 176;
  const qrX = cavityX + cavityW - 20 - qrSize;
  const qrY = obiY + 18;
  const hasQrUrl = Boolean(
    options.shortUrl && encodeQrMatrix(options.shortUrl, "Q")
  );

  const bioLine =
    disc.bio?.trim() ||
    (disc.nodes.length === 0
      ? "まだ曲が刻まれていません"
      : `${disc.nodes.length}曲の系譜原盤`);

  const drawAvatarAt = async (ax: number, ay: number, aSize: number) => {
    let avatarDrawn = false;
    if (disc.avatarUrl) {
      if (isAvatarPresetValue(disc.avatarUrl)) {
        drawPresetAvatar(ctx, disc.avatarUrl.slice(7), ax, ay, aSize);
        avatarDrawn = true;
      } else if (
        isSafeAvatarDataUrl(disc.avatarUrl) ||
        sanitizeHttpsUrl(disc.avatarUrl)
      ) {
        const avatarImg = await loadCorsImage(disc.avatarUrl);
        if (avatarImg) {
          drawCoverImage(ctx, avatarImg, ax, ay, aSize, aSize);
          avatarDrawn = true;
        }
      }
    }
    if (!avatarDrawn) {
      drawMonogramAvatar(ctx, disc.username, ax, ay, aSize);
    }
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(ax + 1.25, ay + 1.25, aSize - 2.5, aSize - 2.5);
  };

  if (isVerticalObi) {
    // Traditional Japanese left-side vertical Obi strip
    const vObiW = Math.round(cavityW * 0.28);
    ctx.fillStyle = "rgba(250, 247, 240, 0.96)";
    ctx.fillRect(cavityX, cavityY, vObiW, cavityH);
    ctx.fillStyle = "#111111";
    ctx.fillRect(cavityX + vObiW - 3, cavityY, 3, cavityH);

    // Top accent bar
    ctx.fillStyle = colorSpec.accentHex;
    ctx.fillRect(cavityX, cavityY, vObiW - 3, 18);

    // Top 標本盤 badge
    const badgeW = vObiW - 56;
    const badgeX = cavityX + Math.round((vObiW - badgeW) / 2);
    const badgeY = cavityY + 46;
    ctx.strokeStyle = "rgba(17, 17, 17, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(badgeX, badgeY);
    ctx.lineTo(badgeX + badgeW, badgeY);
    ctx.moveTo(badgeX, badgeY + 44);
    ctx.lineTo(badgeX + badgeW, badgeY + 44);
    ctx.stroke();

    ctx.fillStyle = "#111111";
    ctx.font = '700 22px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("標 本 盤", cavityX + vObiW / 2, badgeY + 23);

    // Vertical @username & bio columns
    ctx.fillStyle = "#111111";
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    drawVerticalJapaneseText(
      ctx,
      `@${disc.username}`,
      cavityX + Math.round(vObiW * 0.64),
      cavityY + 132,
      28,
      19
    );

    ctx.fillStyle = "#444444";
    ctx.font = '400 20px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
    drawVerticalJapaneseText(
      ctx,
      bioLine,
      cavityX + Math.round(vObiW * 0.34),
      cavityY + 132,
      26,
      20
    );

    // Bottom avatar inside vertical obi
    const vAvatarSize = 104;
    await drawAvatarAt(
      cavityX + Math.round((vObiW - vAvatarSize) / 2),
      cavityY + cavityH - vAvatarSize - 34,
      vAvatarSize
    );
  } else {
    // Bottom booklet obi strip inside the case
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(cavityX, obiY, cavityW, obiH);
    ctx.fillStyle = "#111111";
    ctx.fillRect(cavityX, obiY, cavityW, 3);

    const obiPadX = 28;
    const avatarSize = 112;
    const avatarX = cavityX + obiPadX;
    const avatarY = obiY + Math.floor((obiH - avatarSize) / 2) - 2;
    await drawAvatarAt(avatarX, avatarY, avatarSize);

    // Profile metadata in the center column of the booklet obi
    const textX = avatarX + avatarSize + 24;
    const textRightLimit = hasQrUrl ? qrX - 22 : cavityX + cavityW - obiPadX;
    const textMaxW = Math.max(180, textRightLimit - textX);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#666666";
    ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText("LACQUER // MASTER DISC", textX, obiY + 28);

    ctx.fillStyle = "#111111";
    ctx.font = '700 34px ui-monospace, SFMono-Regular, Menlo, monospace';
    const handleText = `@${disc.username}`;
    drawWrappedText(ctx, handleText, textX, obiY + 56, textMaxW, 40, 1);

    ctx.fillStyle = "#444444";
    ctx.font =
      '400 21px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    drawWrappedText(ctx, bioLine, textX, obiY + 108, textMaxW, 30, 2);
  }

  ctx.restore();

  // 4. Physical clear acrylic front lid details (tabs, hinge seam, studio glare, thumb notch)
  drawBookletRetainerTabs(ctx, cavityX, cavityY, cavityW, cavityH);
  drawJewelAcrylicOverlay(ctx, cavityX, cavityY, cavityW, cavityH);

  // 5. Crisp QR sticker positioned in bottom-right fast-decode region above glare
  let qrIncluded = false;
  if (options.shortUrl) {
    qrIncluded = drawCrispQrBox(ctx, options.shortUrl, qrX, qrY, qrSize);
  }

  // 6. Quiet editorial spec footer beneath the case on the grid paper
  ctx.save();
  ctx.font = '600 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = "middle";
  const footerY = caseY + caseH + 68;
  ctx.fillStyle = "#777777";
  ctx.textAlign = "left";
  ctx.fillText("LACQUER // MUSIC LINEAGE", caseX + 4, footerY);

  ctx.fillStyle = "#555555";
  ctx.textAlign = "right";
  const trackSummary =
    disc.nodes.length === 0
      ? "EMPTY MASTER"
      : `${disc.nodes.length} TRACKS`;
  ctx.fillText(
    qrIncluded
      ? `SCAN QR TO LISTEN & TRACE · ${trackSummary}`
      : `PORTABLE MASTER PNG · ${trackSummary}`,
    caseX + caseW - 4,
    footerY
  );
  ctx.restore();

  // 7. Encode canvas to PNG and embed canonical portable JSON into `iTXt` chunk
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
