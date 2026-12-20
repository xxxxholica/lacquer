import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  candidateToStagedItem,
  createEmptyStagedByPlate,
  loadStagedByPlate,
  saveStagedByPlate,
  trackNodeToStagedItem,
} from "../src/lib/stagedTracksStorage.ts";
import type { TrackNode } from "../src/types/lacquer.ts";

function installMockLocalStorage() {
  const map = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    },
  };
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = mockWindow;
  return {
    map,
    restore: () => {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    },
  };
}

describe("stagedTracksStorage", () => {
  it("trackNodeToStagedItem が NOTE と YouTube 正規ジャケットIDを保持したままトレイ項目へ変換する", () => {
    const node: TrackNode = {
      id: "node_1",
      sourceType: "youtube",
      sourceId: "dQw4w9WgXcQ",
      title: "Custom Title",
      artist: "Custom Artist",
      year: "1987",
      artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/cover.jpg",
      artworkSourceId: "123456789",
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      isRoot: true,
      note: "盤面から戻しても消えないメモ",
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    const item = trackNodeToStagedItem(node);
    assert.equal(item.key, "youtube:dQw4w9WgXcQ");
    assert.equal(item.note, "盤面から戻しても消えないメモ");
    assert.equal(item.candidate.artworkSourceId, "123456789");
    assert.equal(
      item.candidate.artworkUrl,
      "https://is1-ssl.mzstatic.com/image/thumb/cover.jpg"
    );
  });

  it("プレート別のトレイ項目を保存・復元し、空になったらストレージキーを掃除する", () => {
    const mock = installMockLocalStorage();
    try {
      const staged = createEmptyStagedByPlate();
      staged[0] = [
        candidateToStagedItem(
          {
            sourceType: "itunes",
            sourceId: "1001",
            title: "First Light",
            artist: "Artist A",
            year: "2022",
            artworkUrl: "https://example.com/art1.jpg",
            previewUrl: "https://example.com/preview1.m4a",
          },
          "試聴メモ"
        ),
      ];
      staged[2] = [
        candidateToStagedItem({
          sourceType: "youtube",
          sourceId: "abcdefghijk",
          title: "Midnight Groove",
          artist: "Artist B",
          year: "2024",
          artworkUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
          youtubeUrl: "https://www.youtube.com/watch?v=abcdefghijk",
        }),
      ];

      saveStagedByPlate("disc_abc", staged);
      const loaded = loadStagedByPlate("disc_abc");
      assert.equal(loaded[0].length, 1);
      assert.equal(loaded[0][0].note, "試聴メモ");
      assert.equal(loaded[1].length, 0);
      assert.equal(loaded[2].length, 1);
      assert.equal(loaded[2][0].key, "youtube:abcdefghijk");

      saveStagedByPlate("disc_abc", createEmptyStagedByPlate());
      assert.equal(mock.map.size, 0);
    } finally {
      mock.restore();
    }
  });

  it("壊れたデータや危険なURL・重複キーを安全に除外する", () => {
    const mock = installMockLocalStorage();
    try {
      mock.map.set(
        "lacquer:staged-tray:v1:disc_bad",
        JSON.stringify({
          "0": [
            {
              key: "itunes:1",
              candidate: {
                sourceType: "itunes",
                sourceId: "1",
                title: "Safe Song",
                artist: "Safe Artist",
                year: "2020",
                artworkUrl: "javascript:alert(1)",
                previewUrl: "https://example.com/ok.m4a",
              },
              note: "ok",
            },
            {
              key: "itunes:1",
              candidate: {
                sourceType: "itunes",
                sourceId: "1",
                title: "Duplicate Song",
                artist: "Safe Artist",
                year: "2020",
                artworkUrl: "",
              },
              note: "dup",
            },
            {
              key: "itunes:bad",
              candidate: {
                sourceType: "itunes",
                sourceId: "not-numeric!",
                title: "Bad iTunes ID",
                artist: "Bad Artist",
                year: "2020",
                artworkUrl: "",
              },
              note: "invalid id",
            },
            {
              key: "youtube:short",
              candidate: {
                sourceType: "youtube",
                sourceId: "short",
                title: "Bad YouTube ID",
                artist: "Bad Artist",
                year: "2020",
                artworkUrl: "",
              },
              note: "invalid yt id",
            },
            { invalid: true },
          ],
        })
      );

      const loaded = loadStagedByPlate("disc_bad");
      assert.equal(loaded[0].length, 1);
      assert.equal(loaded[0][0].candidate.artworkUrl, "");
      assert.equal(loaded[0][0].candidate.previewUrl, "https://example.com/ok.m4a");

      // Oversized localStorage payload is ignored safely without throwing
      mock.map.set("lacquer:staged-tray:v1:disc_huge", "x".repeat(250_000));
      const loadedHuge = loadStagedByPlate("disc_huge");
      assert.equal(loadedHuge[0].length, 0);
    } finally {
      mock.restore();
    }
  });
});
