export const LACQUER_PNG_KEYWORD = "lacquer:disc";

const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const ITXT_TYPE = new Uint8Array([0x69, 0x54, 0x58, 0x74]); // "iTXt"
const MAX_CHUNKS = 2048;
const MAX_TEXT_CHUNK_BYTES = 65_536;

// Precomputed standard IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function writeUint32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff;
  target[offset + 1] = (value >>> 16) & 0xff;
  target[offset + 2] = (value >>> 8) & 0xff;
  target[offset + 3] = value & 0xff;
}

function readChunkType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

/**
 * Check whether the byte array starts with the 8-byte PNG signature.
 */
export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_SIGNATURE.byteLength) return false;
  for (let i = 0; i < PNG_SIGNATURE.byteLength; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function buildITxtChunk(keyword: string, text: string): Uint8Array {
  const keywordBytes = new TextEncoder().encode(keyword);
  if (keywordBytes.byteLength < 1 || keywordBytes.byteLength > 79) {
    throw new Error("PNG iTXt キーワードは1〜79バイトである必要があります");
  }
  for (let i = 0; i < keywordBytes.byteLength; i += 1) {
    const b = keywordBytes[i];
    if (b === 0 || b < 0x20 || b > 0x7e) {
      throw new Error("PNG iTXt キーワードはASCII印字可能文字のみ使用できます");
    }
  }

  const textBytes = new TextEncoder().encode(text);
  // Layout: keyword + 0x00 + compressionFlag(0) + compressionMethod(0) + "" + 0x00 + "" + 0x00 + utf8Text
  const dataLength = keywordBytes.byteLength + 5 + textBytes.byteLength;
  const chunk = new Uint8Array(4 + 4 + dataLength + 4);

  writeUint32BE(chunk, 0, dataLength);
  chunk.set(ITXT_TYPE, 4);

  let cursor = 8;
  chunk.set(keywordBytes, cursor);
  cursor += keywordBytes.byteLength;
  chunk[cursor++] = 0x00; // keyword NUL
  chunk[cursor++] = 0x00; // compression flag: uncompressed
  chunk[cursor++] = 0x00; // compression method
  chunk[cursor++] = 0x00; // language tag NUL
  chunk[cursor++] = 0x00; // translated keyword NUL
  chunk.set(textBytes, cursor);
  cursor += textBytes.byteLength;

  const crc = computeCrc32(chunk.subarray(4, 8 + dataLength));
  writeUint32BE(chunk, cursor, crc);

  return chunk;
}

function parseITxtKeyword(chunkData: Uint8Array): {
  keyword: string;
  afterKeywordOffset: number;
} | null {
  let nulIndex = -1;
  const maxScan = Math.min(chunkData.byteLength, 80);
  for (let i = 0; i < maxScan; i += 1) {
    if (chunkData[i] === 0x00) {
      nulIndex = i;
      break;
    }
  }
  if (nulIndex <= 0) return null;

  let keyword = "";
  for (let i = 0; i < nulIndex; i += 1) {
    keyword += String.fromCharCode(chunkData[i]);
  }
  return { keyword, afterKeywordOffset: nulIndex + 1 };
}

/**
 * Embed a UTF-8 text payload into a PNG byte buffer as an uncompressed `iTXt` chunk
 * right before `IEND`. Replaces any existing `iTXt` chunk with the same keyword.
 */
export function embedPngITxtChunk(
  pngBytes: Uint8Array,
  text: string,
  keyword: string = LACQUER_PNG_KEYWORD
): Uint8Array {
  if (!isPngBytes(pngBytes)) {
    throw new Error("有効なPNGデータではありません");
  }

  const newChunk = buildITxtChunk(keyword, text);
  const parts: Uint8Array[] = [PNG_SIGNATURE];

  let offset = PNG_SIGNATURE.byteLength;
  let chunkCount = 0;
  let inserted = false;

  while (offset + 12 <= pngBytes.byteLength) {
    chunkCount += 1;
    if (chunkCount > MAX_CHUNKS) {
      throw new Error("PNGチャンク数が上限を超えています");
    }

    const length = readUint32BE(pngBytes, offset);
    const totalChunkBytes = 12 + length;
    if (offset + totalChunkBytes > pngBytes.byteLength) {
      throw new Error("PNGチャンク構造が破損しています");
    }

    const type = readChunkType(pngBytes, offset + 4);
    const chunkSlice = pngBytes.subarray(offset, offset + totalChunkBytes);

    if (type === "iTXt") {
      const dataSlice = pngBytes.subarray(offset + 8, offset + 8 + length);
      const parsed = parseITxtKeyword(dataSlice);
      if (parsed && parsed.keyword === keyword) {
        // Strip previous chunk with the same keyword
        offset += totalChunkBytes;
        continue;
      }
    }

    if (type === "IEND") {
      parts.push(newChunk);
      parts.push(chunkSlice);
      inserted = true;
      offset += totalChunkBytes;
      break;
    }

    parts.push(chunkSlice);
    offset += totalChunkBytes;
  }

  if (!inserted) {
    throw new Error("PNG終端チャンク(IEND)が見つかりませんでした");
  }

  let totalLength = 0;
  for (const part of parts) {
    totalLength += part.byteLength;
  }

  const output = new Uint8Array(totalLength);
  let writeOffset = 0;
  for (const part of parts) {
    output.set(part, writeOffset);
    writeOffset += part.byteLength;
  }
  return output;
}

/**
 * Extract a UTF-8 text payload from a PNG `iTXt` chunk matching `keyword`.
 * Verifies chunk boundaries and CRC-32; returns null if not a PNG or not found.
 */
export function extractPngITxtChunk(
  pngBytes: Uint8Array,
  keyword: string = LACQUER_PNG_KEYWORD
): string | null {
  if (!isPngBytes(pngBytes)) return null;

  let offset = PNG_SIGNATURE.byteLength;
  let chunkCount = 0;

  while (offset + 12 <= pngBytes.byteLength) {
    chunkCount += 1;
    if (chunkCount > MAX_CHUNKS) return null;

    const length = readUint32BE(pngBytes, offset);
    const totalChunkBytes = 12 + length;
    if (offset + totalChunkBytes > pngBytes.byteLength) {
      return null;
    }

    const type = readChunkType(pngBytes, offset + 4);

    if (type === "iTXt" && length <= MAX_TEXT_CHUNK_BYTES) {
      const storedCrc = readUint32BE(pngBytes, offset + 8 + length);
      const computedCrc = computeCrc32(
        pngBytes.subarray(offset + 4, offset + 8 + length)
      );
      if (storedCrc !== computedCrc) {
        return null;
      }

      const data = pngBytes.subarray(offset + 8, offset + 8 + length);
      const parsed = parseITxtKeyword(data);
      if (parsed && parsed.keyword === keyword) {
        let cursor = parsed.afterKeywordOffset;
        if (cursor + 2 > data.byteLength) return null;
        const compressionFlag = data[cursor++];
        const compressionMethod = data[cursor++];
        if (compressionFlag !== 0 || compressionMethod !== 0) {
          return null;
        }

        // Skip language tag (NUL-terminated)
        while (cursor < data.byteLength && data[cursor] !== 0x00) {
          cursor += 1;
        }
        if (cursor >= data.byteLength) return null;
        cursor += 1;

        // Skip translated keyword (NUL-terminated)
        while (cursor < data.byteLength && data[cursor] !== 0x00) {
          cursor += 1;
        }
        if (cursor >= data.byteLength) return null;
        cursor += 1;

        const textBytes = data.subarray(cursor);
        try {
          return new TextDecoder("utf-8", { fatal: true }).decode(textBytes);
        } catch {
          return null;
        }
      }
    }

    offset += totalChunkBytes;
    if (type === "IEND") break;
  }

  return null;
}
