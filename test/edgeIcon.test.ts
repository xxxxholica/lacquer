import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as CatalogModule from "../src/constants/catalogDiscs";
import type * as EdgeIconModule from "../src/lib/edgeIcon";
import type * as PortableModule from "../src/lib/portableDisc";
import type * as SchemaModule from "../src/lib/schema";
import type { LacquerDisc } from "../src/types/lacquer";

let edgeIconMod: typeof EdgeIconModule;
let portableMod: typeof PortableModule;
let schemaMod: typeof SchemaModule;
let catalogMod: typeof CatalogModule;
let serverValidate: (input: unknown) => {
  success: boolean;
  data?: unknown;
  canonicalJson?: string;
  error?: string;
};

before(async () => {
  const edgeIconPath = "../src/lib/edgeIcon.ts";
  const portablePath = "../src/lib/portableDisc.ts";
  const schemaPath = "../src/lib/schema.ts";
  const catalogPath = "../src/constants/catalogDiscs.ts";
  const serverValidationPath = "../server/portableValidation.mjs";

  edgeIconMod = (await import(edgeIconPath)) as typeof EdgeIconModule;
  portableMod = (await import(portablePath)) as typeof PortableModule;
  schemaMod = (await import(schemaPath)) as typeof SchemaModule;
  catalogMod = (await import(catalogPath)) as typeof CatalogModule;
  const serverMod = (await import(serverValidationPath)) as {
    validatePortableDisc: typeof serverValidate;
  };
  serverValidate = serverMod.validatePortableDisc;
});

function createTwoTrackDisc(
  edgeOverrides?: Partial<LacquerDisc["edges"][number]>
): LacquerDisc {
  return {
    username: "icon_tester",
    bio: "繋がりアイコンのテスト盤",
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
        createdAt: "2026-12-20T00:00:00.000Z",
      },
      {
        id: "n2",
        sourceType: "itunes",
        sourceId: "258200075",
        title: "Heaven or Las Vegas",
        artist: "Cocteau Twins",
        year: "1990",
        artworkUrl: "",
        isRoot: false,
        note: "派生",
        createdAt: "2026-12-20T00:01:00.000Z",
      },
    ],
    edges: [
      {
        id: "e1",
        fromNodeId: "n1",
        toNodeId: "n2",
        category: "structural",
        icon: "night",
        note: "深夜に聴き続けた余韻",
        ...edgeOverrides,
      },
    ],
    updatedAt: "2026-12-20T00:02:00.000Z",
  };
}

describe("edge icon presets & validation", () => {
  it("12種のプリセット定義と旧カテゴリフォールバックが整合する", () => {
    assert.equal(edgeIconMod.EDGE_ICON_IDS.length, 12);
    assert.equal(edgeIconMod.EDGE_ICON_PRESETS.length, 12);

    for (const preset of edgeIconMod.EDGE_ICON_PRESETS) {
      assert.equal(edgeIconMod.isEdgeIconId(preset.id), true);
      assert.equal(edgeIconMod.getEdgeIconLabel(preset.id), preset.label);
    }

    assert.equal(edgeIconMod.isEdgeIconId("unknown"), false);
    assert.equal(edgeIconMod.isEdgeIconId("🌙"), false);

    // Legacy edges without explicit icon fall back by category
    assert.equal(
      edgeIconMod.resolveEdgeIcon({ category: "structural" }),
      "roots"
    );
    assert.equal(
      edgeIconMod.resolveEdgeIcon({ category: "serendipity" }),
      "chance"
    );
    assert.equal(
      edgeIconMod.resolveEdgeIcon({ category: "structural", icon: "dig" }),
      "dig"
    );
  });

  it("アイコン指定がスキーマ・ポータブル形式・サーバー検証で往復一致し、デフォルト値は省略される", async () => {
    const disc = createTwoTrackDisc({ icon: "night" });
    const schemaOk = schemaMod.validateDiscObject(disc);
    assert.equal(schemaOk.success, true);
    if (schemaOk.success) {
      assert.equal(schemaOk.data.edges[0].icon, "night");
    }

    const portable = portableMod.toPortableDisc(disc);
    assert.equal(portable.e[0].ic, "night");

    const encoded = await portableMod.encodePortableDiscPayload(portable);
    const decoded = await portableMod.decodePortableDiscPayload(encoded);
    assert.equal(decoded.success, true);
    if (decoded.success) {
      assert.deepEqual(decoded.data, portable);
    }

    const serverOk = serverValidate(portable);
    assert.equal(serverOk.success, true);
    if (serverOk.success) {
      assert.equal(serverOk.canonicalJson, JSON.stringify(portable));
    }

    // Default icons matching category are omitted for compact payloads
    const defaultStructuralPortable = portableMod.toPortableDisc(
      createTwoTrackDisc({ category: "structural", icon: "roots" })
    );
    assert.equal(defaultStructuralPortable.e[0].ic, undefined);

    const defaultSerendipityPortable = portableMod.toPortableDisc(
      createTwoTrackDisc({ category: "serendipity", icon: "chance" })
    );
    assert.equal(defaultSerendipityPortable.e[0].c, "d");
    assert.equal(defaultSerendipityPortable.e[0].ic, undefined);

    // Invalid icon IDs are rejected by both client and server
    const invalidPayloads: unknown[] = [
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001", r: 1 },
          { s: "i", id: "1002" },
        ],
        e: [{ f: 0, t: 1, c: "s", ic: "unknown" }],
      },
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001", r: 1 },
          { s: "i", id: "1002" },
        ],
        e: [{ f: 0, t: 1, c: "s", ic: "🌙" }],
      },
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001", r: 1 },
          { s: "i", id: "1002" },
        ],
        e: [{ f: 0, t: 1, c: "s", ic: 123 }],
      },
    ];
    for (const payload of invalidPayloads) {
      assert.equal(portableMod.validatePortableDisc(payload).success, false);
      assert.equal(serverValidate(payload).success, false);
    }

    const badLocal = schemaMod.validateDiscObject(
      createTwoTrackDisc({ icon: "invalid" as never })
    );
    assert.equal(badLocal.success, false);
  });

  it("全キュレーション盤のエッジが有効なアイコンIDを持ちスキーマ検証を通過する", () => {
    for (const disc of catalogMod.CURATED_DISCS) {
      const checked = schemaMod.validateDiscObject(disc);
      assert.equal(
        checked.success,
        true,
        `curated disc invalid: ${disc.username}`
      );
      for (const edge of disc.edges) {
        assert.equal(
          edgeIconMod.isEdgeIconId(edge.icon),
          true,
          `invalid curated edge icon on ${disc.username}/${edge.id}`
        );
      }
    }
  });
});
