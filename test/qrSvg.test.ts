import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as QrSvgModule from "../src/lib/qrSvg";

let qrSvgMod: typeof QrSvgModule;

before(async () => {
  const qrSvgPath = "../src/lib/qrSvg.ts";
  qrSvgMod = (await import(qrSvgPath)) as typeof QrSvgModule;
});

describe("QR SVG generator", () => {
  it("有効なプロフィールURLから4モジュール余白付きのSVGパスを生成する", () => {
    const model = qrSvgMod.buildQrSvgModel("https://lacquer.example/@master_cut");
    assert.ok(model !== null);
    assert.ok(model.size >= 21);

    const expectedTotal = model.size + qrSvgMod.QR_QUIET_ZONE * 2;
    assert.equal(
      model.viewBox,
      `-${qrSvgMod.QR_QUIET_ZONE} -${qrSvgMod.QR_QUIET_ZONE} ${expectedTotal} ${expectedTotal}`
    );
    assert.ok(model.pathData.includes("M0 0h1v1h-1z"));
    assert.ok(model.pathData.length > 100);
  });

  it("空文字・空白のみ・上限超過の文字列には null を返す", () => {
    assert.equal(qrSvgMod.buildQrSvgModel(""), null);
    assert.equal(qrSvgMod.buildQrSvgModel("   "), null);
    assert.equal(
      qrSvgMod.buildQrSvgModel(`https://lacquer.example/${"a".repeat(520)}`),
      null
    );
  });
});
