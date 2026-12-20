import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as PortableModule from "../src/lib/portableDisc";
import type { LacquerDisc } from "../src/types/lacquer";

let portableMod: typeof PortableModule;
let serverValidate: (input: unknown) => {
  success: boolean;
  data?: unknown;
  canonicalJson?: string;
  error?: string;
};

before(async () => {
  const portablePath = "../src/lib/portableDisc.ts";
  const serverValidationPath = "../server/portableValidation.mjs";
  portableMod = (await import(portablePath)) as typeof PortableModule;
  const serverMod = (await import(serverValidationPath)) as {
    validatePortableDisc: typeof serverValidate;
  };
  serverValidate = serverMod.validatePortableDisc;
});

function createSampleFullDisc(): LacquerDisc {
  return {
    username: "ambient_press",
    bio: "深夜の机で聴き続けた電子音とピアノ。",
    avatarUrl: "preset:wave",
    updatedAt: "2026-12-18T00:00:00.000Z",
    nodes: [
      {
        id: "a1",
        sourceType: "itunes",
        sourceId: "1462266178",
        title: "An Ending (Ascent)",
        artist: "Brian Eno",
        year: "1983",
        artworkUrl: "https://is1-ssl.mzstatic.com/example.jpg",
        previewUrl: "https://audio-ssl.itunes.apple.com/example.m4a",
        externalUrl: "https://music.apple.com/jp/album/example",
        isRoot: true,
        note: "原点の持続音メモ",
        createdAt: "2026-12-18T00:00:00.000Z",
      },
      {
        id: "a2",
        sourceType: "youtube",
        sourceId: "dQw4w9WgXcQ",
        title: "Custom Edited Title",
        artist: "Custom Artist",
        year: "1987",
        artworkUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
        youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        isRoot: false,
        note: "派生トラックのメモ",
        createdAt: "2026-12-18T00:01:00.000Z",
      },
    ],
    edges: [
      {
        id: "e1",
        fromNodeId: "a1",
        toNodeId: "a2",
        category: "serendipity",
        note: "深夜ラジオで偶然出会った流れ",
      },
    ],
  };
}

describe("portable disc format & codec", () => {
  it("曲名・アーティスト・URL・カスタムアバターを除外し、IDと文脈のみに変換する", () => {
    const disc = createSampleFullDisc();
    const portable = portableMod.toPortableDisc(disc);
    const json = portableMod.serializePortableDisc(portable);

    assert.equal(portable.v, 1);
    assert.equal(portable.u, "ambient_press");
    assert.equal(portable.b, "深夜の机で聴き続けた電子音とピアノ。");
    assert.equal(portable.a, "wave");
    assert.deepEqual(portable.n, [
      { s: "i", id: "1462266178", r: 1, m: "原点の持続音メモ" },
      { s: "y", id: "dQw4w9WgXcQ", m: "派生トラックのメモ" },
    ]);
    assert.deepEqual(portable.e, [
      { f: 0, t: 1, c: "d", m: "深夜ラジオで偶然出会った流れ" },
    ]);

    assert.equal(json.includes("An Ending"), false);
    assert.equal(json.includes("Brian Eno"), false);
    assert.equal(json.includes("mzstatic"), false);
    assert.equal(json.includes("Custom Edited"), false);

    // Custom uploaded base64 avatar is stripped from portable format
    const withUploadedAvatar: LacquerDisc = {
      ...disc,
      avatarUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    };
    const stripped = portableMod.toPortableDisc(withUploadedAvatar);
    assert.equal(stripped.a, undefined);
  });

  it("deflate-raw + Base64URL のエンコードとデコードが往復一致する", async () => {
    const portable = portableMod.toPortableDisc(createSampleFullDisc());
    const encoded = await portableMod.encodePortableDiscPayload(portable);

    assert.ok(encoded.startsWith("v1."));
    assert.equal(portableMod.isValidEncodedPayloadSyntax(encoded), true);

    const decoded = await portableMod.decodePortableDiscPayload(encoded);
    assert.equal(decoded.success, true);
    if (decoded.success) {
      assert.deepEqual(decoded.data, portable);
    }
  });

  it("クライアント検証とサーバー検証が不正データや任意URLを同様に拒否する", () => {
    const invalidCases: unknown[] = [
      { url: "https://evil.example/phish" },
      { v: 2, u: "test", n: [], e: [] },
      { v: 1, u: "test", n: [], e: [], extraField: "nope" },
      { v: 1, u: "disc", n: [], e: [] },
      { v: 1, u: "test", a: "https://evil.example/a.png", n: [], e: [] },
      {
        v: 1,
        u: "test",
        n: [{ s: "i", id: "not-numeric", r: 1 }],
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "y", id: "short", r: 1 }],
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "i", id: "123", title: "injected" }],
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: Array.from({ length: 13 }, (_, idx) => ({
          s: "i",
          id: String(1000 + idx),
        })),
        e: Array.from({ length: 12 }, (_, idx) => ({
          f: idx,
          t: idx + 1,
          c: "s",
        })), // 13 tracks on DISC 1 > MAX_PORTABLE_TRACKS_PER_DISC (12)
      },
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001" },
          { s: "i", id: "1002" },
          { s: "i", id: "1003" },
          { s: "i", id: "1004" },
        ],
        e: [], // 4 roots on DISC 1 > MAX_PORTABLE_ROOTS (3)
      },
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001", r: 1 },
          { s: "i", id: "1002", r: 1, d: 1 },
        ],
        e: [{ f: 0, t: 1, c: "s" }], // cross-disc edge is forbidden
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "i", id: "1001", r: 1, d: 3 }], // invalid disc index > 2
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "i", id: "1001", a: "1462266178", r: 1 }], // artwork override only allowed on YouTube
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "y", id: "dQw4w9WgXcQ", a: "not-numeric", r: 1 }], // invalid iTunes track ID
        e: [],
      },
      {
        v: 1,
        u: "test",
        n: [
          { s: "i", id: "1001" },
          { s: "i", id: "1002" },
        ],
        e: [
          { f: 0, t: 1, c: "s" },
          { f: 1, t: 0, c: "s" }, // cycle
        ],
      },
      {
        v: 1,
        u: "test",
        n: [{ s: "i", id: "1001" }],
        e: [{ f: 0, t: 0, c: "s" }], // self-loop
      },
    ];

    for (const candidate of invalidCases) {
      const clientRes = portableMod.validatePortableDisc(candidate);
      const serverRes = serverValidate(candidate);
      assert.equal(clientRes.success, false, `client should reject: ${JSON.stringify(candidate)}`);
      assert.equal(serverRes.success, false, `server should reject: ${JSON.stringify(candidate)}`);
    }

    const validPortable = portableMod.toPortableDisc(createSampleFullDisc());
    const clientOk = portableMod.validatePortableDisc(validPortable);
    const serverOk = serverValidate(validPortable);
    assert.equal(clientOk.success, true);
    assert.equal(serverOk.success, true);
    if (clientOk.success && serverOk.success) {
      assert.equal(JSON.stringify(clientOk.data), serverOk.canonicalJson);
    }
  });

  it("12曲×3枚組(計36曲)とYouTube曲のiTunes正規ジャケットID往復がクライアント・サーバーで一致する", async () => {
    const discWithArtworkOverride = createSampleFullDisc();
    discWithArtworkOverride.nodes[1] = {
      ...discWithArtworkOverride.nodes[1],
      artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/official/600x600bb.jpg",
      artworkSourceId: "1537214800",
    };

    const portableOverride = portableMod.toPortableDisc(discWithArtworkOverride);
    assert.equal(portableOverride.n[1].a, "1537214800");
    assert.equal(
      JSON.stringify(portableOverride).includes("mzstatic"),
      false
    );

    const encodedOverride =
      await portableMod.encodePortableDiscPayload(portableOverride);
    const decodedOverride =
      await portableMod.decodePortableDiscPayload(encodedOverride);
    assert.equal(decodedOverride.success, true);
    if (decodedOverride.success) {
      assert.deepEqual(decodedOverride.data, portableOverride);
    }

    const serverOverride = serverValidate(portableOverride);
    assert.equal(serverOverride.success, true);
    if (serverOverride.success) {
      assert.equal(serverOverride.canonicalJson, JSON.stringify(portableOverride));
    }

    // 3 discs x 12 tracks (36 total, 1 root + 11 chain edges per disc = 33 edges) succeed on both client & server
    const nodes36: Array<{
      s: "i";
      id: string;
      r?: 1;
      d?: 1 | 2;
    }> = [];
    const edges33: Array<{ f: number; t: number; c: "s" }> = [];
    for (let plate = 0; plate < 3; plate += 1) {
      const base = plate * 12;
      for (let i = 0; i < 12; i += 1) {
        nodes36.push({
          s: "i",
          id: String(10000 + base + i),
          ...(i === 0 ? { r: 1 as const } : {}),
          ...(plate > 0 ? { d: plate as 1 | 2 } : {}),
        });
        if (i > 0) {
          edges33.push({ f: base + i - 1, t: base + i, c: "s" });
        }
      }
    }

    const maxSetPayload = { v: 1, u: "box_set", n: nodes36, e: edges33 };
    const clientMax = portableMod.validatePortableDisc(maxSetPayload);
    const serverMax = serverValidate(maxSetPayload);
    assert.equal(clientMax.success, true);
    assert.equal(serverMax.success, true);
    if (clientMax.success && serverMax.success) {
      assert.equal(JSON.stringify(clientMax.data), serverMax.canonicalJson);
    }

    // Encode/decode full 3-disc set round-trip
    const encodedSet = await portableMod.encodePortableDiscPayload(
      clientMax.success ? clientMax.data : (maxSetPayload as never)
    );
    const decodedSet = await portableMod.decodePortableDiscPayload(encodedSet);
    assert.equal(decodedSet.success, true);
    if (decodedSet.success && clientMax.success) {
      assert.deepEqual(decodedSet.data, clientMax.data);
    }
  });

  it("壊れたハッシュペイロードを安全に拒否する", async () => {
    const badInputs = ["", "v2.abc", "v1.!!!not-base64!!!", "v1.AAAA"];
    for (const raw of badInputs) {
      const res = await portableMod.decodePortableDiscPayload(raw);
      assert.equal(res.success, false);
    }
  });
});
