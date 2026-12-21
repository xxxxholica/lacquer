import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import type * as DagModule from "../src/lib/dag";
import type * as HandleModule from "../src/lib/handle";
import type * as UrlSafetyModule from "../src/lib/urlSafety";
import type * as YoutubeModule from "../src/lib/youtube";

let dagMod: typeof DagModule;
let handleMod: typeof HandleModule;
let urlSafetyMod: typeof UrlSafetyModule;
let youtubeMod: typeof YoutubeModule;

before(async () => {
  const dagPath = "../src/lib/dag.ts";
  const handlePath = "../src/lib/handle.ts";
  const urlSafetyPath = "../src/lib/urlSafety.ts";
  const youtubePath = "../src/lib/youtube.ts";
  dagMod = (await import(dagPath)) as typeof DagModule;
  handleMod = (await import(handlePath)) as typeof HandleModule;
  urlSafetyMod = (await import(urlSafetyPath)) as typeof UrlSafetyModule;
  youtubeMod = (await import(youtubePath)) as typeof YoutubeModule;
});

describe("handle helpers", () => {
  it("normalizeUsernameHandle が @ や空白・不正文字を整形し32文字に収める", () => {
    assert.equal(handleMod.normalizeUsernameHandle("  @@master cut! "), "master_cut");
    assert.equal(handleMod.normalizeUsernameHandle("kuro-01"), "kuro-01");
    assert.equal(handleMod.normalizeUsernameHandle("日本語user"), "user");
    assert.equal(handleMod.normalizeUsernameHandle("a".repeat(40)).length, 32);
  });

  it("isValidHandle が正当なハンドルを通し、予約語や不正入力を弾く", () => {
    assert.equal(handleMod.isValidHandle("master_cut"), true);
    assert.equal(handleMod.isValidHandle("kuro-01"), true);

    assert.equal(handleMod.isValidHandle(""), false);
    assert.equal(handleMod.isValidHandle("master cut"), false);
    assert.equal(handleMod.isValidHandle("studio"), false);
    assert.equal(handleMod.isValidHandle("shelf"), false);
    assert.equal(handleMod.isValidHandle("disc"), false);
    assert.equal(handleMod.isValidHandle("qr"), false);
    assert.equal(handleMod.isValidHandle("s"), false);
    assert.equal(handleMod.isValidHandle("API"), false);
    assert.equal(handleMod.isValidHandle("u"), false);
    assert.equal(handleMod.isValidHandle("_next"), false);
  });

  it("formatProfilePath と formatProfileQrPath が静的ルート形式を返す", () => {
    assert.equal(
      handleMod.formatProfilePath("ambient_press"),
      "/disc?u=ambient_press"
    );
    assert.equal(
      handleMod.formatProfileModalPath("ambient_press"),
      "/disc?u=ambient_press&profile=1"
    );
    assert.equal(
      handleMod.formatProfileQrPath("ambient_press"),
      "/qr?u=ambient_press"
    );
    assert.equal(
      handleMod.formatSharedDiscPath("v1.abc"),
      "/disc#v1.abc"
    );
    assert.equal(
      handleMod.formatSharedQrPath("v1.abc"),
      "/qr#v1.abc"
    );
    assert.equal(handleMod.formatShortSharePath("Ab12Cd34"), "/s/Ab12Cd34");
  });

  it("isValidShortId が大小英数字8文字のみ許可する", () => {
    assert.equal(handleMod.isValidShortId("Ab12Cd34"), true);
    assert.equal(handleMod.isValidShortId("00000000"), true);
    assert.equal(handleMod.isValidShortId("Ab12Cd3"), false);
    assert.equal(handleMod.isValidShortId("Ab12Cd345"), false);
    assert.equal(handleMod.isValidShortId("Ab12_d34"), false);
    assert.equal(handleMod.isValidShortId("Ab12-d34"), false);
  });

  it("matchesDiscSearchQuery が @付き・全角＠付きハンドル、曲名、アーティスト名を一致判定する", () => {
    const sample = {
      username: "master_cut",
      bio: "夜に聴く3枚組",
      nodes: [
        { title: "エイリアンズ", artist: "KIRINJI" },
        { title: "Luv (sic) pt2", artist: "Nujabes" },
      ],
    };

    assert.equal(handleMod.matchesDiscSearchQuery(sample, "@master_cut"), true);
    assert.equal(handleMod.matchesDiscSearchQuery(sample, "＠MASTER"), true);
    assert.equal(handleMod.matchesDiscSearchQuery(sample, "master_cut"), true);
    assert.equal(handleMod.matchesDiscSearchQuery(sample, "kirinji"), true);
    assert.equal(handleMod.matchesDiscSearchQuery(sample, "エイリアンズ"), true);
    assert.equal(handleMod.matchesDiscSearchQuery(sample, "@other_user"), false);
  });
});

describe("avatar URL & preset validation", () => {
  it("安全な https URL・ラスターデータURL・プリセットのみ許可する", () => {
    const validPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const validWebp = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ";

    assert.equal(urlSafetyMod.isSafeAvatarUrl("preset:vinyl"), true);
    assert.equal(urlSafetyMod.isSafeAvatarUrl("preset:needle"), true);
    assert.equal(urlSafetyMod.isSafeAvatarUrl("https://example.com/avatar.png"), true);
    assert.equal(urlSafetyMod.isSafeAvatarUrl(validPng), true);
    assert.equal(urlSafetyMod.isSafeAvatarUrl(validWebp), true);
    assert.equal(urlSafetyMod.sanitizeAvatarUrl("  preset:wave  "), "preset:wave");
  });

  it("危険なスキーム・SVG data URL・未知プリセット・サイズ超過を拒否する", () => {
    assert.equal(urlSafetyMod.isSafeAvatarUrl("http://example.com/a.png"), false);
    assert.equal(urlSafetyMod.isSafeAvatarUrl("javascript:alert(1)"), false);
    assert.equal(
      urlSafetyMod.isSafeAvatarUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
      false
    );
    assert.equal(urlSafetyMod.isSafeAvatarUrl("preset:unknown"), false);
    assert.equal(
      urlSafetyMod.isSafeAvatarUrl(
        `data:image/png;base64,${"A".repeat(urlSafetyMod.MAX_AVATAR_DATA_URL_LENGTH)}`
      ),
      false
    );
    assert.equal(
      urlSafetyMod.sanitizeAvatarUrl("data:image/svg+xml;base64,PHN2Zz4="),
      undefined
    );
  });
});

describe("youtube URL & DAG security validation", () => {
  it("extractYouTubeVideoId が正規URLからIDを抽出し、偽装ホストや危険スキームを拒否する", () => {
    assert.equal(
      youtubeMod.extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
      "dQw4w9WgXcQ"
    );
    assert.equal(
      youtubeMod.extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ"),
      "dQw4w9WgXcQ"
    );
    assert.equal(
      youtubeMod.extractYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ"),
      "dQw4w9WgXcQ"
    );
    assert.equal(youtubeMod.extractYouTubeVideoId("dQw4w9WgXcQ"), "dQw4w9WgXcQ");

    assert.equal(youtubeMod.extractYouTubeVideoId("javascript:alert(1)"), null);
    assert.equal(
      youtubeMod.extractYouTubeVideoId("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ"),
      null
    );
    assert.equal(
      youtubeMod.extractYouTubeVideoId("https://www.youtube.com/watch?v=short"),
      null
    );
    assert.equal(youtubeMod.extractYouTubeVideoId(""), null);
  });

  it("extractYouTubeUrlVideoId と isYouTubeUrlInput がURLのみ判定し11文字の一般単語を誤爆しない", () => {
    assert.equal(
      youtubeMod.extractYouTubeUrlVideoId(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
      ),
      "dQw4w9WgXcQ"
    );
    assert.equal(
      youtubeMod.extractYouTubeUrlVideoId("youtu.be/dQw4w9WgXcQ"),
      "dQw4w9WgXcQ"
    );
    assert.equal(
      youtubeMod.extractYouTubeUrlVideoId(
        "https://music.youtube.com/watch?v=dQw4w9WgXcQ"
      ),
      "dQw4w9WgXcQ"
    );
    assert.equal(
      youtubeMod.isYouTubeUrlInput("https://www.youtube.com/watch?v=broken"),
      true
    );
    assert.equal(
      youtubeMod.extractYouTubeUrlVideoId(
        "https://www.youtube.com/watch?v=broken"
      ),
      null
    );

    // 11-char plain song titles must NOT be treated as YouTube URLs
    assert.equal(youtubeMod.isYouTubeUrlInput("Imagination"), false);
    assert.equal(youtubeMod.extractYouTubeUrlVideoId("Imagination"), null);
    assert.equal(youtubeMod.isYouTubeUrlInput("Electricity"), false);
    assert.equal(youtubeMod.extractYouTubeUrlVideoId("dQw4w9WgXcQ"), null);
    assert.equal(youtubeMod.isYouTubeUrlInput("youtube"), false);
    assert.equal(youtubeMod.isYouTubeUrlInput("youtube song"), false);
    assert.equal(
      youtubeMod.isYouTubeUrlInput("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ"),
      false
    );
  });

  it("isYoutubeLetterboxedThumbnail が4:3黒帯サムネイルのみを検出して1:1クロップ対象にする", () => {
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
      ),
      true
    );
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/sddefault.jpg"
      ),
      true
    );
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://i.ytimg.com/vi_webp/dQw4w9WgXcQ/hqdefault.webp"
      ),
      true
    );
    assert.equal(
      youtubeMod.getYoutubeSquareCropClass(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
      ),
      "scale-[1.35]"
    );

    // 16:9 letterbox-free YouTube thumbnails and iTunes 1:1 artworks are untouched
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg"
      ),
      false
    );
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"
      ),
      false
    );
    assert.equal(
      youtubeMod.isYoutubeLetterboxedThumbnail(
        "https://is1-ssl.mzstatic.com/image/thumb/example/600x600bb.jpg"
      ),
      false
    );
    assert.equal(
      youtubeMod.getYoutubeSquareCropClass(
        "https://is1-ssl.mzstatic.com/image/thumb/example/600x600bb.jpg"
      ),
      ""
    );
    assert.equal(youtubeMod.isYoutubeLetterboxedThumbnail(undefined), false);
  });

  it("hasAnyCycle と wouldCreateCycle が自己ループおよび循環参照を検出する", () => {
    const nodes = [{ id: "n1" }, { id: "n2" }, { id: "n3" }];
    const validDag = [
      { fromNodeId: "n1", toNodeId: "n2" },
      { fromNodeId: "n2", toNodeId: "n3" },
    ];
    assert.equal(dagMod.hasAnyCycle(nodes, validDag), false);
    assert.equal(dagMod.wouldCreateCycle(validDag, "n1", "n3"), false);
    assert.equal(dagMod.wouldCreateCycle(validDag, "n3", "n1"), true);
    assert.equal(dagMod.wouldCreateCycle(validDag, "n1", "n1"), true);

    assert.equal(
      dagMod.hasAnyCycle(nodes, [{ fromNodeId: "n1", toNodeId: "n1" }]),
      true
    );
    assert.equal(
      dagMod.hasAnyCycle(nodes, [
        ...validDag,
        { fromNodeId: "n3", toNodeId: "n1" },
      ]),
      true
    );
  });
});

describe("iTunes track ID validation", () => {
  it("isValidItunesTrackId accepts numeric track IDs and rejects invalid input", () => {
    assert.equal(urlSafetyMod.isValidItunesTrackId("1537214800"), true);
    assert.equal(urlSafetyMod.isValidItunesTrackId("1"), true);
    assert.equal(urlSafetyMod.isValidItunesTrackId("1".repeat(20)), true);

    assert.equal(urlSafetyMod.isValidItunesTrackId(""), false);
    assert.equal(urlSafetyMod.isValidItunesTrackId(" 1537214800 "), false);
    assert.equal(urlSafetyMod.isValidItunesTrackId("1537214800a"), false);
    assert.equal(urlSafetyMod.isValidItunesTrackId("../search"), false);
    assert.equal(urlSafetyMod.isValidItunesTrackId("123&country=us"), false);
    assert.equal(urlSafetyMod.isValidItunesTrackId("1".repeat(21)), false);
  });
});
