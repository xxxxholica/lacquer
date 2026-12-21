import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  clearCatalogCaches,
  lookupItunesTracks,
  searchItunesTracks,
} from "../src/lib/catalogClient.ts";

const originalFetch = globalThis.fetch;

describe("catalogClient iTunes rate-limit & caching safeguards", () => {
  beforeEach(() => {
    clearCatalogCaches();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearCatalogCaches();
  });

  it("searchItunesTracks は同一クエリを正規化してキャッシュし重複リクエストを防ぐ", async () => {
    let callCount = 0;
    globalThis.fetch = (async () => {
      callCount += 1;
      return new Response(
        JSON.stringify({
          resultCount: 1,
          results: [
            {
              trackId: 1537214800,
              trackName: "東風",
              artistName: "YELLOW MAGIC ORCHESTRA",
              releaseDate: "1978-11-25T08:00:00Z",
              artworkUrl100:
                "https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg",
              previewUrl: "https://audio-ssl.itunes.apple.com/preview.m4a",
              trackViewUrl: "https://music.apple.com/jp/album/test?i=1537214800",
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const first = await searchItunesTracks("YMO   Tong Poo");
    const second = await searchItunesTracks("ymo tong poo");

    assert.equal(callCount, 1);
    assert.equal(first.length, 1);
    assert.equal(second[0]?.sourceId, "1537214800");
  });

  it("403・429 や Rate limit テキスト応答を分かりやすい制限エラーとして扱いキャッシュしない", async () => {
    let callCount = 0;
    globalThis.fetch = (async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response("Forbidden", { status: 403 });
      }
      if (callCount === 2) {
        return new Response("Rate limit exceeded", { status: 200 });
      }
      return new Response(
        JSON.stringify({
          resultCount: 1,
          results: [
            {
              trackId: 12345,
              trackName: "Recovered",
              artistName: "Artist",
              releaseDate: "2024-01-01T00:00:00Z",
              artworkUrl100:
                "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg",
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    await assert.rejects(
      () => searchItunesTracks("retry test"),
      /アクセス制限/
    );
    await assert.rejects(
      () => searchItunesTracks("retry test"),
      /アクセス制限/
    );
    const recovered = await searchItunesTracks("retry test");
    assert.equal(callCount, 3);
    assert.equal(recovered[0]?.title, "Recovered");
  });

  it("lookupItunesTracks は複数IDを1回のバッチで解決し2回目以降はキャッシュから返す", async () => {
    let callCount = 0;
    let lastUrl = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      callCount += 1;
      lastUrl = String(input);
      return new Response(
        JSON.stringify({
          resultCount: 2,
          results: [
            {
              trackId: 1001,
              trackName: "Track 1",
              artistName: "Artist A",
              releaseDate: "2020-01-01T00:00:00Z",
              artworkUrl100:
                "https://is1-ssl.mzstatic.com/image/thumb/1/100x100bb.jpg",
              previewUrl: "https://audio-ssl.itunes.apple.com/1.m4a",
            },
            {
              trackId: 1002,
              trackName: "Track 2",
              artistName: "Artist B",
              releaseDate: "2021-01-01T00:00:00Z",
              artworkUrl100:
                "https://is1-ssl.mzstatic.com/image/thumb/2/100x100bb.jpg",
              previewUrl: "https://audio-ssl.itunes.apple.com/2.m4a",
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const batch = await lookupItunesTracks(["1001", "1002", "1001"]);
    assert.equal(callCount, 1);
    assert.ok(lastUrl.includes("id=1001%2C1002"));
    assert.equal(batch.size, 2);

    const cached = await lookupItunesTracks(["1002"]);
    assert.equal(callCount, 1);
    assert.equal(cached.get("1002")?.previewUrl, "https://audio-ssl.itunes.apple.com/2.m4a");
  });

  it("壊れたHTML応答や過大なレスポンスを安全に拒否する", async () => {
    globalThis.fetch = (async () =>
      new Response("<html>502 Bad Gateway</html>", { status: 200 })) as typeof fetch;

    await assert.rejects(
      () => searchItunesTracks("broken html"),
      /応答を解析できませんでした/
    );

    globalThis.fetch = (async () =>
      new Response("x".repeat(600_000), { status: 200 })) as typeof fetch;

    await assert.rejects(
      () => searchItunesTracks("oversized payload"),
      /上限を超えました/
    );
  });
});
