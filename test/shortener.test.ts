import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { afterEach, before, describe, it } from "node:test";
import type * as PortableModule from "../src/lib/portableDisc";

interface ShortenerInstance {
  server: import("node:http").Server;
  close: () => Promise<void>;
  purgeExpired: () => void;
}

let createShortenerServer: (options?: {
  dbPath?: string;
  ttlMs?: number;
  maxRecords?: number;
  postRateLimitPerMinute?: number;
  postDailyLimit?: number;
  allowedOrigin?: string;
  now?: () => number;
}) => ShortenerInstance;
let generateShortId: () => string;
let portableMod: typeof PortableModule;

const activeServers: ShortenerInstance[] = [];

before(async () => {
  const shortenerPath = "../server/shortener.mjs";
  const portablePath = "../src/lib/portableDisc.ts";
  const shortenerMod = (await import(shortenerPath)) as {
    createShortenerServer: typeof createShortenerServer;
    generateShortId: typeof generateShortId;
  };
  createShortenerServer = shortenerMod.createShortenerServer;
  generateShortId = shortenerMod.generateShortId;
  portableMod = (await import(portablePath)) as typeof PortableModule;
});

afterEach(async () => {
  while (activeServers.length > 0) {
    const instance = activeServers.pop();
    if (instance) {
      await instance.close();
    }
  }
});

async function startTestServer(options?: Parameters<typeof createShortenerServer>[0]) {
  const instance = createShortenerServer({
    dbPath: ":memory:",
    ...options,
  });
  activeServers.push(instance);
  await new Promise<void>((resolve) => {
    instance.server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = instance.server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    instance,
  };
}

const VALID_PORTABLE = {
  v: 1,
  u: "ambient_press",
  b: "深夜の電子音とピアノ",
  a: "wave",
  n: [
    { s: "i", id: "1462266178", r: 1, m: "原点の曲" },
    { s: "y", id: "dQw4w9WgXcQ", m: "次に出会った曲" },
  ],
  e: [{ f: 0, t: 1, c: "s", m: "音の余韻" }],
};

describe("zero-dependency Lacquer short URL server", () => {
  it("generateShortId が大小英数字8文字を重複なくランダム生成する", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const id = generateShortId();
      assert.match(id, /^[A-Za-z0-9]{8}$/);
      ids.add(id);
    }
    assert.equal(ids.size, 1000);
  });

  it("Lacquer形式のみ保存し、/s/<id> は自ドメイン相対パス /disc#<payload> へ302リダイレクトする", async () => {
    const { baseUrl } = await startTestServer();

    const postRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(postRes.status, 201);
    const created = (await postRes.json()) as {
      id: string;
      path: string;
      expiresAt: string;
    };
    assert.match(created.id, /^[A-Za-z0-9]{8}$/);
    assert.equal(created.path, `/s/${created.id}`);
    assert.ok(Date.parse(created.expiresAt) > Date.now());

    const redirectRes = await fetch(`${baseUrl}${created.path}`, {
      redirect: "manual",
    });
    assert.equal(redirectRes.status, 302);
    const location = redirectRes.headers.get("location") ?? "";
    assert.ok(location.startsWith("/disc#v1."));
    assert.equal(location.includes("://"), false);

    // サーバー側 deflateRawSync とクライアント側 DecompressionStream の相互運用を検証
    const hashPayload = location.slice("/disc#".length);
    const decoded = await portableMod.decodePortableDiscPayload(hashPayload);
    assert.equal(decoded.success, true);
    if (decoded.success) {
      assert.deepEqual(decoded.data, VALID_PORTABLE);
    }

    const apiRes = await fetch(`${baseUrl}/api/share/${created.id}`);
    assert.equal(apiRes.status, 200);
    const apiJson = (await apiRes.json()) as { id: string; payload: string };
    assert.equal(apiJson.id, created.id);
    assert.equal(apiJson.payload, hashPayload);
  });

  it("任意URL・不正形式・サイズ超過・クロスサイトPOSTを拒否する", async () => {
    const { baseUrl } = await startTestServer();

    const urlRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://evil.example/redirect" }),
    });
    assert.equal(urlRes.status, 400);

    const smuggleRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...VALID_PORTABLE, redirect: "https://evil.example" }),
    });
    assert.equal(smuggleRes.status, 400);

    // リクエストボディ上限(40KB)超過
    const bigRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...VALID_PORTABLE,
        b: "a".repeat(45_000),
      }),
    });
    assert.equal(bigRes.status, 413);

    const plainRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(plainRes.status, 415);

    const crossSiteRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(crossSiteRes.status, 403);

    // Sec-Fetch-Site が無くても Origin ヘッダでクロスオリジン POST を拒否する
    const crossOriginRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(crossOriginRes.status, 403);
  });

  it("有効期限切れ・未存在IDは /disc?status=expired へ安全に誘導しAPIは404を返す", async () => {
    let fakeNow = Date.UTC(2026, 11, 18, 0, 0, 0);
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
    const { baseUrl } = await startTestServer({
      ttlMs: ninetyDaysMs,
      now: () => fakeNow,
    });

    const postRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(postRes.status, 201);
    const { id } = (await postRes.json()) as { id: string };

    fakeNow += ninetyDaysMs - 1000;
    const stillValid = await fetch(`${baseUrl}/s/${id}`, { redirect: "manual" });
    assert.equal(stillValid.status, 302);
    assert.ok((stillValid.headers.get("location") ?? "").startsWith("/disc#v1."));

    fakeNow += 1000;
    const expiredRedirect = await fetch(`${baseUrl}/s/${id}`, {
      redirect: "manual",
    });
    assert.equal(expiredRedirect.status, 302);
    assert.equal(
      expiredRedirect.headers.get("location"),
      "/disc?status=expired"
    );

    const expiredApi = await fetch(`${baseUrl}/api/share/${id}`);
    assert.equal(expiredApi.status, 404);

    const missingRedirect = await fetch(`${baseUrl}/s/00000000`, {
      redirect: "manual",
    });
    assert.equal(missingRedirect.status, 302);
    assert.equal(
      missingRedirect.headers.get("location"),
      "/disc?status=expired"
    );
  });

  it("同一ペイロードの再POSTは既存IDを再利用して有効期限を延長し、重複レコードを増やさない", async () => {
    let fakeNow = Date.UTC(2026, 11, 20, 0, 0, 0);
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
    const { baseUrl } = await startTestServer({
      ttlMs: ninetyDaysMs,
      maxRecords: 100,
      now: () => fakeNow,
    });

    const firstRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(firstRes.status, 201);
    const first = (await firstRes.json()) as { id: string; expiresAt: string };

    fakeNow += 10 * 24 * 60 * 60 * 1000;
    const secondRes = await fetch(`${baseUrl}/api/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_PORTABLE),
    });
    assert.equal(secondRes.status, 200);
    const second = (await secondRes.json()) as { id: string; expiresAt: string };
    assert.equal(second.id, first.id);
    assert.ok(Date.parse(second.expiresAt) > Date.parse(first.expiresAt));

    fakeNow = Date.parse(first.expiresAt) + 1000;
    const extendedRedirect = await fetch(`${baseUrl}/s/${first.id}`, {
      redirect: "manual",
    });
    assert.equal(extendedRedirect.status, 302);
    assert.ok(
      (extendedRedirect.headers.get("location") ?? "").startsWith("/disc#v1.")
    );
  });

  it("保管上限に達した場合は最も期限が古いレコードを退避し、新規発行を継続できる", async () => {
    let fakeNow = Date.UTC(2026, 11, 20, 0, 0, 0);
    const { baseUrl } = await startTestServer({
      maxRecords: 2,
      postRateLimitPerMinute: 100,
      postDailyLimit: 100,
      now: () => fakeNow,
    });

    const createDisc = async (bio: string) => {
      const res = await fetch(`${baseUrl}/api/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...VALID_PORTABLE, b: bio }),
      });
      assert.equal(res.status, 201);
      return (await res.json()) as { id: string };
    };

    const first = await createDisc("disc-1");
    fakeNow += 1000;
    const second = await createDisc("disc-2");
    fakeNow += 1000;
    const third = await createDisc("disc-3");

    const evicted = await fetch(`${baseUrl}/api/share/${first.id}`);
    assert.equal(evicted.status, 404);

    const keptSecond = await fetch(`${baseUrl}/api/share/${second.id}`);
    assert.equal(keptSecond.status, 200);

    const keptThird = await fetch(`${baseUrl}/api/share/${third.id}`);
    assert.equal(keptThird.status, 200);
  });

  it("IP単位の日次発行上限を超えると429を返し、同一IPv6 /64内でも制限を共有する", async () => {
    let fakeNow = Date.UTC(2026, 11, 20, 0, 0, 0);
    const { baseUrl } = await startTestServer({
      postRateLimitPerMinute: 100,
      postDailyLimit: 2,
      now: () => fakeNow,
    });

    const postWithIp = (bio: string, ip: string) =>
      fetch(`${baseUrl}/api/share`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": ip,
        },
        body: JSON.stringify({ ...VALID_PORTABLE, b: bio }),
      });

    const r1 = await postWithIp("d1", "2001:db8:abcd:1234::1");
    assert.equal(r1.status, 201);
    const r2 = await postWithIp("d2", "2001:db8:abcd:1234::2");
    assert.equal(r2.status, 201);
    const r3 = await postWithIp("d3", "2001:db8:abcd:1234::3");
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get("retry-after")) >= 60);

    // 24時間経過後は再び発行できる
    fakeNow += 24 * 60 * 60 * 1000 + 1000;
    const r4 = await postWithIp("d4", "2001:db8:abcd:1234::4");
    assert.equal(r4.status, 201);
  });
});
