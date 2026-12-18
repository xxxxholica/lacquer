import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as ThemeModule from "../src/lib/discTheme";
import type * as FeaturedModule from "../src/lib/featuredTrack";
import type * as PortableModule from "../src/lib/portableDisc";
import type * as SchemaModule from "../src/lib/schema";
import type * as UrlSafetyModule from "../src/lib/urlSafety";
import type { LacquerDisc } from "../src/types/lacquer";

let themeMod: typeof ThemeModule;
let featuredMod: typeof FeaturedModule;
let portableMod: typeof PortableModule;
let schemaMod: typeof SchemaModule;
let urlSafetyMod: typeof UrlSafetyModule;
let serverValidate: (input: unknown) => {
  success: boolean;
  data?: unknown;
  canonicalJson?: string;
  error?: string;
};

before(async () => {
  const themePath = "../src/lib/discTheme.ts";
  const featuredPath = "../src/lib/featuredTrack.ts";
  const portablePath = "../src/lib/portableDisc.ts";
  const schemaPath = "../src/lib/schema.ts";
  const urlSafetyPath = "../src/lib/urlSafety.ts";
  const serverValidationPath = "../server/portableValidation.mjs";
  themeMod = (await import(themePath)) as typeof ThemeModule;
  featuredMod = (await import(featuredPath)) as typeof FeaturedModule;
  portableMod = (await import(portablePath)) as typeof PortableModule;
  schemaMod = (await import(schemaPath)) as typeof SchemaModule;
  urlSafetyMod = (await import(urlSafetyPath)) as typeof UrlSafetyModule;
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
    assert.equal(themeMod.COVER_STYLE_IDS.length, 5);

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

    // Retired cover IDs migrate safely to current artwork-first equivalents
    assert.equal(themeMod.resolveCoverStyle("washi-wave"), "framed-print");
    assert.equal(themeMod.resolveCoverStyle("ukiyo-moon"), "framed-print");
    assert.equal(themeMod.resolveCoverStyle("showa-grid"), "framed-print");
    assert.equal(themeMod.resolveCoverStyle("vinyl-groove"), "cd-disc");
    assert.equal(themeMod.resolveCoverStyle("vinyl-window"), "cd-disc");
    assert.equal(themeMod.resolveCoverStyle("promo-stamp"), "single");

    // Random avatar preset helper returns a valid preset and avoids repeating current
    const firstAvatar = urlSafetyMod.pickRandomAvatarPreset();
    assert.equal(urlSafetyMod.isAvatarPresetValue(firstAvatar), true);
    const nextAvatar = urlSafetyMod.pickRandomAvatarPreset(firstAvatar);
    assert.equal(urlSafetyMod.isAvatarPresetValue(nextAvatar), true);
    assert.notEqual(nextAvatar, firstAvatar);
  });

  it("ポータブルJSONとスキーマ検証でケース色・カバー指定を往復保持し、デフォルト値は省略する", async () => {
    const themed = createBaseDisc({
      caseColor: "amber",
      coverStyle: "cd-disc",
    });

    const schemaOk = schemaMod.validateDiscObject(themed);
    assert.equal(schemaOk.success, true);
    if (schemaOk.success) {
      assert.equal(schemaOk.data.caseColor, "amber");
      assert.equal(schemaOk.data.coverStyle, "cd-disc");
    }

    const portable = portableMod.toPortableDisc(themed);
    assert.equal(portable.cc, "amber");
    assert.equal(portable.cv, "cd-disc");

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

    // Legacy localStorage coverStyle migrates cleanly through schema validation
    const legacyVinylOk = schemaMod.validateDiscObject(
      createBaseDisc({ coverStyle: "vinyl-window" as never })
    );
    assert.equal(legacyVinylOk.success, true);
    if (legacyVinylOk.success) {
      assert.equal(legacyVinylOk.data.coverStyle, "cd-disc");
    }
    const legacyPromoOk = schemaMod.validateDiscObject(
      createBaseDisc({ coverStyle: "promo-stamp" as never })
    );
    assert.equal(legacyPromoOk.success, true);
    if (legacyPromoOk.success) {
      assert.equal(legacyPromoOk.data.coverStyle, "single");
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

  it("お気に入り1曲の解決・往復保持と不正なインデックスの拒否がクライアント・サーバーで一致する", async () => {
    const twoTrackDisc = createBaseDisc({
      nodes: [
        createBaseDisc().nodes[0],
        {
          id: "n2",
          sourceType: "itunes",
          sourceId: "258200075",
          title: "Heaven or Las Vegas",
          artist: "Cocteau Twins",
          year: "1990",
          artworkUrl: "",
          isRoot: false,
          note: "2曲目",
          createdAt: "2026-12-18T00:00:00.000Z",
        },
      ],
      edges: [
        {
          id: "e1",
          fromNodeId: "n1",
          toNodeId: "n2",
          category: "structural",
          note: "",
        },
      ],
      featuredNodeId: "n2",
      featuredLabel: "moved",
    });

    assert.equal(featuredMod.getFeaturedTrack(twoTrackDisc)?.id, "n2");
    assert.equal(
      featuredMod.getFeaturedLabelText(twoTrackDisc),
      "私を動かした1曲"
    );
    assert.equal(
      featuredMod.getFeaturedLabelText(createBaseDisc()),
      "お気に入りの1曲"
    );
    assert.equal(
      featuredMod.formatFeaturedTrackLine(twoTrackDisc),
      "Heaven or Las Vegas — Cocteau Twins"
    );
    assert.equal(
      featuredMod.formatFeaturedTrackLine(createBaseDisc()),
      "An Ending (Ascent) — Brian Eno"
    );

    const schemaOk = schemaMod.validateDiscObject(twoTrackDisc);
    assert.equal(schemaOk.success, true);
    if (schemaOk.success) {
      assert.equal(schemaOk.data.featuredNodeId, "n2");
      assert.equal(schemaOk.data.featuredLabel, "moved");
    }

    const portable = portableMod.toPortableDisc(twoTrackDisc);
    assert.equal(portable.ft, 1);
    assert.equal(portable.fl, "moved");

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

    // Index 0 and default label ("favorite") are omitted for compact payloads
    const defaultFeaturedPortable = portableMod.toPortableDisc({
      ...twoTrackDisc,
      featuredNodeId: "n1",
      featuredLabel: "favorite",
    });
    assert.equal(defaultFeaturedPortable.ft, undefined);
    assert.equal(defaultFeaturedPortable.fl, undefined);

    // Invalid featured track indices and labels are rejected by both client and server
    const invalidFeaturedPayloads: unknown[] = [
      { v: 1, u: "test", ft: -1, n: [{ s: "i", id: "123", r: 1 }], e: [] },
      { v: 1, u: "test", ft: 1, n: [{ s: "i", id: "123", r: 1 }], e: [] },
      { v: 1, u: "test", ft: 0.5, n: [{ s: "i", id: "123", r: 1 }], e: [] },
      { v: 1, u: "test", ft: "0", n: [{ s: "i", id: "123", r: 1 }], e: [] },
      { v: 1, u: "test", fl: "custom-xss", n: [], e: [] },
      { v: 1, u: "test", fl: 42, n: [], e: [] },
    ];
    for (const payload of invalidFeaturedPayloads) {
      assert.equal(portableMod.validatePortableDisc(payload).success, false);
      assert.equal(serverValidate(payload).success, false);
    }
  });
});
