import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as ImageImportModule from "../src/lib/discImageImport";
import type * as PngMetaModule from "../src/lib/pngMetadata";
import type * as QrSvgModule from "../src/lib/qrSvg";

let pngMetaMod: typeof PngMetaModule;
let imageImportMod: typeof ImageImportModule;
let qrSvgMod: typeof QrSvgModule;

// Valid 1x1 transparent PNG
const MINIMAL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

before(async () => {
  const pngMetaPath = "../src/lib/pngMetadata.ts";
  const imageImportPath = "../src/lib/discImageImport.ts";
  const qrSvgPath = "../src/lib/qrSvg.ts";
  pngMetaMod = (await import(pngMetaPath)) as typeof PngMetaModule;
  imageImportMod = (await import(imageImportPath)) as typeof ImageImportModule;
  qrSvgMod = (await import(qrSvgPath)) as typeof QrSvgModule;
});

describe("PNG iTXt metadata chunk codec", () => {
  it("UTF-8のJSON全文をPNGへ埋め込み、完全に復元できる", () => {
    const sampleJson = JSON.stringify({
      v: 1,
      u: "ambient_press",
      b: "深夜の電子音とピアノ",
      n: [{ s: "i", id: "1462266178", r: 1, m: "日本語メモ🎵" }],
      e: [],
    });

    const embedded = pngMetaMod.embedPngITxtChunk(
      new Uint8Array(MINIMAL_PNG),
      sampleJson
    );
    assert.equal(pngMetaMod.isPngBytes(embedded), true);
    assert.ok(embedded.byteLength > MINIMAL_PNG.byteLength);

    const extracted = pngMetaMod.extractPngITxtChunk(embedded);
    assert.equal(extracted, sampleJson);

    // Re-embedding replaces previous chunk cleanly without stacking duplicates
    const updatedJson = JSON.stringify({ v: 1, u: "updated", n: [], e: [] });
    const reEmbedded = pngMetaMod.embedPngITxtChunk(embedded, updatedJson);
    assert.equal(pngMetaMod.extractPngITxtChunk(reEmbedded), updatedJson);
    assert.ok(reEmbedded.byteLength < embedded.byteLength);
  });

  it("チャンク無しPNG・非PNG・CRC破損データを安全にnullで返す", () => {
    assert.equal(
      pngMetaMod.extractPngITxtChunk(new Uint8Array(MINIMAL_PNG)),
      null
    );
    assert.equal(
      pngMetaMod.extractPngITxtChunk(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
      null
    );

    const embedded = pngMetaMod.embedPngITxtChunk(
      new Uint8Array(MINIMAL_PNG),
      '{"v":1,"u":"ok","n":[],"e":[]}'
    );
    // Corrupt one byte inside the embedded chunk payload -> CRC mismatch
    const corrupted = new Uint8Array(embedded);
    corrupted[corrupted.byteLength - 20] ^= 0xff;
    assert.equal(pngMetaMod.extractPngITxtChunk(corrupted), null);
  });
});

describe("QR image fallback decode & same-origin validation", () => {
  it("短縮URLを描画したRGBAピクセルからQRを復号し、自ドメインの/s/<8桁ID>のみ許可する", () => {
    const origin = "https://lacquer.example";
    const shortUrl = `${origin}/s/Ab12Cd34`;
    const matrix = qrSvgMod.encodeQrMatrix(shortUrl, "Q");
    assert.ok(matrix !== null);

    const quiet = qrSvgMod.QR_QUIET_ZONE;
    const scale = 6;
    const side = (matrix.size + quiet * 2) * scale;
    const rgba = new Uint8Array(side * side * 4);
    rgba.fill(255);

    for (let row = 0; row < matrix.size; row += 1) {
      for (let col = 0; col < matrix.size; col += 1) {
        if (!matrix.data[row][col]) continue;
        const startX = (col + quiet) * scale;
        const startY = (row + quiet) * scale;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) {
            const idx = ((startY + dy) * side + (startX + dx)) * 4;
            rgba[idx] = 17;
            rgba[idx + 1] = 17;
            rgba[idx + 2] = 17;
            rgba[idx + 3] = 255;
          }
        }
      }
    }

    const decoded = imageImportMod.decodeQrFromRgba(rgba, side, side);
    assert.equal(decoded, shortUrl);

    const parsed = imageImportMod.parseAllowedLacquerQrUrl(decoded!, origin);
    assert.deepEqual(parsed, { kind: "short-id", shortId: "Ab12Cd34" });
  });

  it("外部ドメインや任意パス・危険スキームのQRコードを厳格に拒否する", () => {
    const origin = "https://lacquer.example";
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl(
        "https://evil.example/s/Ab12Cd34",
        origin
      ),
      null
    );
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl(
        "http://lacquer.example/s/Ab12Cd34",
        origin
      ),
      null
    );
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl(
        "https://lacquer.example/disc?u=ambient_press",
        origin
      ),
      null
    );
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl(
        "https://lacquer.example/s/short",
        origin
      ),
      null
    );
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl("javascript:alert(1)", origin),
      null
    );
    assert.equal(
      imageImportMod.parseAllowedLacquerQrUrl(
        "https://user:pass@lacquer.example/s/Ab12Cd34",
        origin
      ),
      null
    );
  });

  it("isSupportedRasterImageBytes が PNG/JPEG/WebP のみ許可し SVG/HTML を拒否する", () => {
    assert.equal(
      imageImportMod.isSupportedRasterImageBytes(new Uint8Array(MINIMAL_PNG)),
      true
    );
    assert.equal(
      imageImportMod.isSupportedRasterImageBytes(
        new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
      ),
      true
    );
    assert.equal(
      imageImportMod.isSupportedRasterImageBytes(
        new TextEncoder().encode("RIFF1234WEBP")
      ),
      true
    );
    assert.equal(
      imageImportMod.isSupportedRasterImageBytes(
        new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
      ),
      false
    );
    assert.equal(
      imageImportMod.isSupportedRasterImageBytes(
        new TextEncoder().encode("<html><script>alert(1)</script></html>")
      ),
      false
    );
  });
});
