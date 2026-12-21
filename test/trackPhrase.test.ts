import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEmptyTrackPhraseRows,
  formatTrackPhraseRow,
  MAX_PHRASE_SLOT_LENGTH,
  normalizeTrackPhrase,
  TRACK_PHRASE_ROWS,
} from "../src/lib/trackPhrase.ts";
import {
  decodePortableDiscPayload,
  encodePortableDiscPayload,
  toPortableDisc,
  validatePortableDisc,
} from "../src/lib/portableDisc.ts";
import { validateDiscObject } from "../src/lib/schema.ts";
import { trackNodeToStagedItem } from "../src/lib/stagedTracksStorage.ts";
import { validatePortableDisc as validatePortableDiscServer } from "../server/portableValidation.mjs";
import { CURATED_DISCS } from "../src/constants/catalogDiscs.ts";
import type { LacquerDisc, TrackPhraseRows } from "../src/types/lacquer";

function makeSampleDisc(options?: {
  phrase?: TrackPhraseRows;
  note?: string;
}): LacquerDisc {
  return {
    username: "liner_tester",
    bio: "",
    nodes: [
      {
        id: "n1",
        sourceType: "itunes",
        sourceId: "1440857781",
        title: "Digital Love",
        artist: "Daft Punk",
        year: "2001",
        artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/test.jpg",
        isRoot: true,
        ...(options?.phrase ? { phrase: options.phrase } : {}),
        note: options?.note ?? "",
        createdAt: "2026-12-21T00:00:00.000Z",
      },
    ],
    edges: [],
    updatedAt: "2026-12-21T00:00:00.000Z",
  };
}

describe("trackPhrase 3x3 fill-in liner-notes items with per-blank custom text", () => {
  it("出会い・シーン・惹かれた点の3項目×3空欄が16文字上限内に収まり自然な日本語へ整形される", () => {
    assert.equal(MAX_PHRASE_SLOT_LENGTH, 16);
    assert.equal(TRACK_PHRASE_ROWS.length, 3);
    assert.deepEqual(
      TRACK_PHRASE_ROWS.map((r) => r.label),
      ["出会い", "シーン", "惹かれた点"]
    );
    for (const row of TRACK_PHRASE_ROWS) {
      assert.equal(row.blanks.length, 3);
      for (const blank of row.blanks) {
        assert.equal(blank.presets.length, 12);
        assert.equal(new Set(blank.presets).size, 12);
        for (const preset of blank.presets) {
          assert.ok(preset.length > 0 && preset.length <= MAX_PHRASE_SLOT_LENGTH);
        }
      }
    }

    // Mix of presets and custom 16-char entries across all 3 items
    assert.equal(
      formatTrackPhraseRow(["高2の夏に", "文化祭の帰り道で", "鳥肌が立った"], 0),
      "高2の夏に文化祭の帰り道で鳥肌が立った"
    );
    assert.equal(
      formatTrackPhraseRow(["", "友達に勧められて", "一気にハマった"], 0),
      "友達に勧められて一気にハマった"
    );
    assert.equal(
      formatTrackPhraseRow(["午前3時の首都高", "ひとりで", "静かに浸りたい"], 1),
      "午前3時の首都高にひとりで静かに浸りたい"
    );
    assert.equal(
      formatTrackPhraseRow(["雨の帰り道", "", "ずっと繰り返したい"], 1),
      "雨の帰り道にずっと繰り返したい"
    );
    assert.equal(
      formatTrackPhraseRow(["1:42の転調", "切なさ", "胸に残る"], 2),
      "1:42の転調の切なさが胸に残る"
    );
    assert.equal(
      formatTrackPhraseRow(["歌声", "透明感", ""], 2),
      "歌声の透明感"
    );
    assert.equal(formatTrackPhraseRow(["", " ", ""], 2), "");
    assert.equal(normalizeTrackPhrase(createEmptyTrackPhraseRows()), undefined);
  });

  it("スキーマ・トレイ退避・ポータブル形式・サーバー検証でプリセット＋自由記述を往復保持し16文字超過や不正形式を拒否する", async () => {
    const rows: TrackPhraseRows = [
      ["高2の夏に", "深夜のYouTubeで", "ひと耳惚れした"],
      ["午前3時の首都高", "ひとりで", "静かに浸りたい"],
      ["1:42の転調", "静けさ", "心を掴む"],
    ];
    const disc = makeSampleDisc({ phrase: rows });

    const validated = validateDiscObject(disc);
    assert.equal(validated.success, true);
    if (!validated.success) return;
    assert.deepEqual(validated.data.nodes[0].phrase, rows);

    const staged = trackNodeToStagedItem(validated.data.nodes[0]);
    assert.deepEqual(staged.phrase, rows);

    const portable = toPortableDisc(validated.data);
    assert.deepEqual(portable.n[0].p, rows);

    const encoded = await encodePortableDiscPayload(portable);
    const decoded = await decodePortableDiscPayload(encoded);
    assert.equal(decoded.success, true);
    if (decoded.success) {
      assert.deepEqual(decoded.data.n[0].p, rows);
    }

    const serverValid = validatePortableDiscServer(portable) as {
      success: boolean;
      data?: { n: Array<{ p?: TrackPhraseRows }> };
    };
    assert.equal(serverValid.success, true);
    assert.deepEqual(serverValid.data?.n[0].p, rows);

    // Partial selection preserves sparse rows; all-empty omits `p`
    const partialRows: TrackPhraseRows = [
      ["", "友達に勧められて", ""],
      ["", "", ""],
      ["歌声", "透明感", ""],
    ];
    const partialPortable = toPortableDisc(
      makeSampleDisc({ phrase: partialRows })
    );
    assert.deepEqual(partialPortable.n[0].p, partialRows);
    assert.equal(validatePortableDisc(partialPortable).success, true);
    assert.equal(validatePortableDiscServer(partialPortable).success, true);

    const emptyPortable = toPortableDisc(
      makeSampleDisc({ phrase: createEmptyTrackPhraseRows() })
    );
    assert.equal("p" in emptyPortable.n[0], false);

    // Flat 1D array, wrong row count, or >16-char slot rejected on both client and server
    const flatLegacy = {
      ...portable,
      n: [{ ...portable.n[0], p: ["a", "b", "c"] }],
    };
    assert.equal(validatePortableDisc(flatLegacy).success, false);
    assert.equal(validatePortableDiscServer(flatLegacy).success, false);

    const badRowCount = {
      ...portable,
      n: [{ ...portable.n[0], p: [["a", "b", "c"], ["d", "e", "f"]] }],
    };
    assert.equal(validatePortableDisc(badRowCount).success, false);
    assert.equal(validatePortableDiscServer(badRowCount).success, false);

    const tooLongSlot = {
      ...portable,
      n: [
        {
          ...portable.n[0],
          p: [
            ["あ".repeat(17), "", ""],
            ["", "", ""],
            ["", "", ""],
          ],
        },
      ],
    };
    assert.equal(validatePortableDisc(tooLongSlot).success, false);
    assert.equal(validatePortableDiscServer(tooLongSlot).success, false);

    // Sparse arrays must be rejected identically on client and server
    const sparseOuter = {
      ...portable,
      n: [{ ...portable.n[0], p: new Array(3) }],
    };
    assert.equal(validatePortableDisc(sparseOuter).success, false);
    assert.equal(validatePortableDiscServer(sparseOuter).success, false);

    const sparseInner = {
      ...portable,
      n: [
        {
          ...portable.n[0],
          p: [new Array(3), ["", "", ""], ["", "", ""]],
        },
      ],
    };
    assert.equal(validatePortableDisc(sparseInner).success, false);
    assert.equal(validatePortableDiscServer(sparseInner).success, false);

    // Control chars and Unicode bidi override chars are stripped identically on client and server
    const withControlAndBidi = {
      ...portable,
      n: [
        {
          ...portable.n[0],
          p: [
            ["夜\u0000の\u202E散歩\u0007", "", ""],
            ["", "", ""],
            ["", "", ""],
          ],
        },
      ],
    };
    const clientSanitized = validatePortableDisc(withControlAndBidi);
    const serverSanitized = validatePortableDiscServer(withControlAndBidi) as {
      success: boolean;
      data?: { n: Array<{ p?: TrackPhraseRows }> };
    };
    assert.equal(clientSanitized.success, true);
    assert.equal(serverSanitized.success, true);
    if (clientSanitized.success) {
      assert.equal(clientSanitized.data.n[0].p?.[0][0], "夜の散歩");
      assert.deepEqual(
        clientSanitized.data.n[0].p,
        serverSanitized.data?.n[0].p
      );
    }

    // Curated discs with phrase data validate cleanly within the 16-char limit
    for (const curated of CURATED_DISCS) {
      const checked = validateDiscObject(curated);
      assert.equal(checked.success, true, `${curated.username} failed schema validation`);
    }
  });
});
