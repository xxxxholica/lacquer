import { encode } from "uqr";

export const QR_QUIET_ZONE = 4;
const MAX_QR_INPUT_LENGTH = 512;

export type QrEccLevel = "L" | "M" | "Q" | "H";

export interface QrMatrixModel {
  size: number;
  data: boolean[][];
}

export interface QrSvgModel {
  size: number;
  viewBox: string;
  pathData: string;
}

// クワイエットゾーンなし (border: 0) の QR モジュール行列を生成する
export function encodeQrMatrix(
  value: string,
  ecc: QrEccLevel = "M"
): QrMatrixModel | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_QR_INPUT_LENGTH) {
    return null;
  }

  const { data, size } = encode(trimmed, { ecc, border: 0 });
  return { size, data };
}

export function buildQrSvgModel(
  value: string,
  ecc: QrEccLevel = "M"
): QrSvgModel | null {
  const matrix = encodeQrMatrix(value, ecc);
  if (!matrix) return null;

  const { data, size } = matrix;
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
