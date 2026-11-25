import { encode } from "uqr";

export const QR_QUIET_ZONE = 4;
const MAX_QR_INPUT_LENGTH = 512;

export interface QrSvgModel {
  size: number;
  viewBox: string;
  pathData: string;
}

/**
 * Encode a URL or short string into a compact crisp-edges SVG path model with a 4-module quiet zone.
 */
export function buildQrSvgModel(value: string): QrSvgModel | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_QR_INPUT_LENGTH) {
    return null;
  }

  const { data, size } = encode(trimmed, { ecc: "M", border: 0 });
  const segments: string[] = [];

  for (let y = 0; y < size; y += 1) {
    const row = data[y];
    if (!row) continue;
    for (let x = 0; x < size; x += 1) {
      if (row[x]) {
        segments.push(`M${x} ${y}h1v1h-1z`);
      }
    }
  }

  const viewSize = size + QR_QUIET_ZONE * 2;

  return {
    size,
    viewBox: `-${QR_QUIET_ZONE} -${QR_QUIET_ZONE} ${viewSize} ${viewSize}`,
    pathData: segments.join(""),
  };
}
