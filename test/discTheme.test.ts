import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as ThemeModule from "../src/lib/discTheme";
import type * as PortableModule from "../src/lib/portableDisc";
import type * as SchemaModule from "../src/lib/schema";
import type { LacquerDisc } from "../src/types/lacquer";

let themeMod: typeof ThemeModule;
let portableMod: typeof PortableModule;
let schemaMod: typeof SchemaModule;
let serverValidate: (input: unknown) => {
  success: boolean;
  data?: unknown;
  canonicalJson?: string;
  error?: string;
};

before(async () => {
  const themePath = "../src/lib/discTheme.ts";
  const portablePath = "../src/lib/portableDisc.ts";
  const schemaPath = "../src/lib/schema.ts";
  const serverValidationPath = "../server/portableValidation.mjs";
  themeMod = (await import(themePath)) as typeof ThemeModule;
  portableMod = (await import(portablePath)) as typeof PortableModule;
  schemaMod = (await import(schemaPath)) as typeof SchemaModule;
  const serverMod = (await import(serverValidationPath)) as {
    validatePortableDisc: typeof serverValidate;
  };
  serverValidate = serverMod.validatePortableDisc;
});

function createBaseDisc(overrides?: Partial<LacquerDisc>): LacquerDisc {
  return {
    username: "theme_tester",
    bio: "和装丁のテスト盤",
    avatarUrl: "preset:vinyl",
    nodes: [
      {
        id: "n1",
        sourceType: "itunes",
        sourceId: "1462266178",
        title: "An Ending (Ascent)",
        artist: "Brian Eno",
        year: "1983",
        artworkUrl: "",
        isRoot: true,
        note: "原点",
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ],
    edges: [],
    updatedAt: "2026-12-18T00:00:00.000Z",
    ...overrides,
  };
}

describe("disc case color & cover style themes", () => {
  it("全ケースカラー・全カバーデザインの仕様定義とリゾルバが整合している", () => {
    assert.equal(themeMod.CASE_COLOR_IDS.length, 7);
    assert.equal(themeMod.COVER_STYLE_IDS.length, 8);

    for (const colorId of themeMod.CASE_COLOR_IDS) {
      assert.equal(themeMod.isCaseColorId(colorId), true);
      assert.equal(themeMod.resolveCaseColor(colorId), colorId);
      assert.equal(themeMod.CASE_COLOR_SPECS[colorId].id, colorId);
    }
    for (const styleId of themeMod.COVER_STYLE_IDS) {
      assert.equal(themeMod.isCoverStyleId(styleId), true);
      assert.equal(themeMod.resolveCoverStyle(styleId), styleId);
      assert.equal(themeMod.COVER_STYLE_SPECS[styleId].id, styleId);
    }

    assert.equal(themeMod.resolveCaseColor("neon-pink"), "clear");
    assert.equal(themeMod.resolveCoverStyle("invalid-cover"), "collage");
  });

  it("ポータブルJSONとスキーマ検証でケース色・カバー指定を往復保持し、デフォルト値は省略する", async () => {
    const themed = createBaseDisc({
      caseColor: "vermilion",
      coverStyle: "jp-obi",
    });

    const schemaOk = schemaMod.validateDiscObject(themed);
    assert.equal(schemaOk.success, true);
    if (schemaOk.success) {
      assert.equal(schemaOk.data.caseColor, "vermilion");
      assert.equal(schemaOk.data.coverStyle, "jp-obi");
    }

    const portable = portableMod.toPortableDisc(themed);
    assert.equal(portable.cc, "vermilion");
    assert.equal(portable.cv, "jp-obi");

    const encoded = await portableMod.encodePortableDiscPayload(portable);
    const decoded = await portableMod.decodePortableDiscPayload(encoded);
    assert.equal(decoded.success, true);
    if (decoded.success) {
      assert.deepEqual(decoded.data, portable);
    }

    // Server validator matches client canonical JSON identically
    const serverOk = serverValidate(portable);
    assert.equal(serverOk.success, true);
    if (serverOk.success) {
      assert.equal(serverOk.canonicalJson, JSON.stringify(portable));
    }

    // Default values ("clear" / "collage") are omitted for backwards-compatible compact payloads
    const defaultDisc = createBaseDisc({
      caseColor: "clear",
      coverStyle: "collage",
    });
    const defaultPortable = portableMod.toPortableDisc(defaultDisc);
    assert.equal(defaultPortable.cc, undefined);
    assert.equal(defaultPortable.cv, undefined);
  });

  it("不正なケースカラー・カバー指定をクライアントとサーバーの双方で拒否する", () => {
    const invalidPayloads: unknown[] = [
      { v: 1, u: "test", cc: "rainbow", n: [], e: [] },
      { v: 1, u: "test", cv: "https://evil.example/cover.png", n: [], e: [] },
      { v: 1, u: "test", cc: 123, n: [], e: [] },
      { v: 1, u: "test", cv: null, n: [], e: [] },
    ];

    for (const payload of invalidPayloads) {
      assert.equal(portableMod.validatePortableDisc(payload).success, false);
      assert.equal(serverValidate(payload).success, false);
    }

    const badLocal = schemaMod.validateDiscObject(
      createBaseDisc({ caseColor: "invalid" as never })
    );
    assert.equal(badLocal.success, false);
  });
});
