#!/usr/bin/env node
// Node.js 標準モジュールのみで構成し、検証済みペイロードの保存と同一オリジン遷移のみ許可する

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { deflateRawSync } from "node:zlib";
import {
  MAX_PORTABLE_HASH_LENGTH,
  PORTABLE_HASH_PREFIX,
  validatePortableDisc,
} from "./portableValidation.mjs";

const BASE62_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const SHORT_ID_LENGTH = 8;
const SHORT_ID_REGEX = /^[A-Za-z0-9]{8}$/;
const STORED_PAYLOAD_REGEX = /^v1\.[A-Za-z0-9_-]{1,32764}$/;
const MAX_BODY_BYTES = 40_960;
const DEFAULT_TTL_DAYS = 90;
const DEFAULT_MAX_RECORDS = 100_000;
const DEFAULT_POST_RATE_LIMIT = 30;
const DEFAULT_POST_DAILY_LIMIT = 500;
const RATE_WINDOW_MS = 60_000;
const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_RATE_TRACKED_IPS = 10_000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const LOOPBACK_REMOTE_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

// 剰余バイアスを防ぐ棄却サンプリングで 248 未満のみ採用する（256 以下の 62 の最大倍数）
export function generateShortId() {
  let id = "";
  while (id.length < SHORT_ID_LENGTH) {
    const buf = randomBytes(16);
    for (let i = 0; i < buf.length && id.length < SHORT_ID_LENGTH; i += 1) {
      const byte = buf[i];
      if (byte < 248) {
        id += BASE62_ALPHABET[byte % 62];
      }
    }
  }
  return id;
}

function encodeCanonicalJsonToPayload(canonicalJson) {
  const compressed = deflateRawSync(Buffer.from(canonicalJson, "utf-8"));
  const b64url = compressed.toString("base64url");
  const encoded = `${PORTABLE_HASH_PREFIX}${b64url}`;
  if (encoded.length > MAX_PORTABLE_HASH_LENGTH) {
    throw new Error("共有パラメータのサイズ上限を超えています");
  }
  return encoded;
}

function normalizeRateLimitKey(ip) {
  if (!ip.includes(":")) return ip;
  if (ip.startsWith("::ffff:") && ip.includes(".")) return ip.slice(7);
  // IPv6 同一回線内でのアドレス変更によるレート制限回避を防ぐため /64 に丸める
  const [addr] = ip.split("%");
  const [head, tail] = addr.split("::");
  const front = head ? head.split(":") : [];
  if (tail !== undefined) {
    const groups = front.length >= 4
      ? front.slice(0, 4)
      : [...front, ...Array(Math.max(0, 4 - front.length)).fill("0")].slice(0, 4);
    return `${groups.map((g) => g.toLowerCase().padStart(4, "0")).join(":")}::/64`;
  }
  return `${front.slice(0, 4).map((g) => g.toLowerCase().padStart(4, "0")).join(":")}::/64`;
}

function getClientIp(req) {
  const remoteAddr = req.socket.remoteAddress ?? "unknown";
  if (LOOPBACK_REMOTE_ADDRESSES.has(remoteAddr)) {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1];
    }
  }
  return remoteAddr;
}

function isAllowedPostOrigin(req, allowedOrigin) {
  const reqOrigin = req.headers.origin;
  if (typeof reqOrigin !== "string" || !reqOrigin.trim()) {
    return true;
  }
  if (allowedOrigin) {
    return reqOrigin === allowedOrigin;
  }
  const reqHost = req.headers.host;
  if (typeof reqHost !== "string" || !reqHost.trim()) {
    return false;
  }
  try {
    const parsedOrigin = new URL(reqOrigin);
    return (
      (parsedOrigin.protocol === "https:" || parsedOrigin.protocol === "http:") &&
      parsedOrigin.host === reqHost
    );
  } catch {
    return false;
  }
}

function readJsonBodyWithLimit(req, maxBytes) {
  return new Promise((resolvePromise, rejectPromise) => {
    const contentLength = Number(req.headers["content-length"]);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      rejectPromise(Object.assign(new Error("Payload Too Large"), { statusCode: 413 }));
      return;
    }

    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        req.destroy();
        rejectPromise(Object.assign(new Error("Payload Too Large"), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolvePromise(Buffer.concat(chunks).toString("utf-8"));
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      rejectPromise(err);
    });
  });
}

function buildCorsHeaders(req, allowedOrigin) {
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    Vary: "Origin, Sec-Fetch-Site",
  };
  if (allowedOrigin) {
    const reqOrigin = req.headers.origin;
    if (reqOrigin === allowedOrigin) {
      headers["Access-Control-Allow-Origin"] = allowedOrigin;
      headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "Content-Type";
      headers["Access-Control-Max-Age"] = "600";
    }
  }
  return headers;
}

function sendJson(req, res, statusCode, data, extraHeaders = {}, allowedOrigin = "") {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    ...buildCorsHeaders(req, allowedOrigin),
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body, "utf-8"),
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * SQLite バックエンドの短縮 URL サーバを生成する。
 * @param {{
 *   dbPath?: string,
 *   ttlMs?: number,
 *   maxRecords?: number,
 *   postRateLimitPerMinute?: number,
 *   postDailyLimit?: number,
 *   allowedOrigin?: string,
 *   now?: () => number,
 * }} [options]
 */
export function createShortenerServer(options = {}) {
  const dbPath = options.dbPath ?? ":memory:";
  const ttlMs =
    options.ttlMs ??
    Math.max(1, Number(process.env.SHARE_TTL_DAYS || DEFAULT_TTL_DAYS)) *
      24 *
      60 *
      60 *
      1000;
  const maxRecords =
    options.maxRecords ??
    Math.max(100, Number(process.env.MAX_SHARE_RECORDS || DEFAULT_MAX_RECORDS));
  const postRateLimit =
    options.postRateLimitPerMinute ?? DEFAULT_POST_RATE_LIMIT;
  const postDailyLimit =
    options.postDailyLimit ??
    Math.max(1, Number(process.env.POST_DAILY_LIMIT || DEFAULT_POST_DAILY_LIMIT));
  const allowedOrigin = (
    options.allowedOrigin ??
    process.env.ALLOWED_ORIGIN ??
    ""
  ).trim();
  const nowFn = options.now ?? (() => Date.now());

  if (dbPath !== ":memory:") {
    mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA auto_vacuum = INCREMENTAL;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS shares (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      payload_hash TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shares_expires_at ON shares(expires_at);
  `);

  // payload_hash 追加前の既存 SQLite ファイルとの後方互換マイグレーション
  const columns = db.prepare("PRAGMA table_info(shares)").all();
  if (!columns.some((col) => col.name === "payload_hash")) {
    db.exec("ALTER TABLE shares ADD COLUMN payload_hash TEXT");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_shares_payload_hash ON shares(payload_hash)"
  );

  const stmtInsert = db.prepare(
    "INSERT INTO shares (id, payload, payload_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
  );
  const stmtSelect = db.prepare(
    "SELECT payload, expires_at FROM shares WHERE id = ? AND expires_at > ?"
  );
  const stmtSelectByPayload = db.prepare(
    "SELECT id FROM shares WHERE payload_hash = ? AND payload = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1"
  );
  const stmtExtendExpiry = db.prepare(
    "UPDATE shares SET expires_at = ? WHERE id = ?"
  );
  const stmtDeleteExpired = db.prepare(
    "DELETE FROM shares WHERE expires_at <= ?"
  );
  const stmtEvictOldest = db.prepare(
    "DELETE FROM shares WHERE id IN (SELECT id FROM shares ORDER BY expires_at ASC, created_at ASC LIMIT ?)"
  );
  const stmtCountActive = db.prepare(
    "SELECT COUNT(*) AS count FROM shares WHERE expires_at > ?"
  );

  // Nginx の limit_req と併用する多層防御としての IP 単位（分次・日次）レート制限
  const postRateMap = new Map();
  const postDailyMap = new Map();

  function pruneMapEntries(map, cutoff) {
    if (map.size <= MAX_RATE_TRACKED_IPS) return;
    for (const [key, list] of map) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        map.delete(key);
      }
    }
    while (map.size > MAX_RATE_TRACKED_IPS) {
      const oldestKey = map.keys().next().value;
      if (oldestKey === undefined) break;
      map.delete(oldestKey);
    }
  }

  function checkAndRecordRateLimit(ip, now) {
    const key = normalizeRateLimitKey(ip);
    const minuteCutoff = now - RATE_WINDOW_MS;
    const dailyCutoff = now - DAILY_WINDOW_MS;

    let minuteList = postRateMap.get(key);
    if (!minuteList) {
      minuteList = [];
      postRateMap.set(key, minuteList);
    }
    while (minuteList.length > 0 && minuteList[0] <= minuteCutoff) {
      minuteList.shift();
    }
    if (minuteList.length >= postRateLimit) {
      return { limited: true, retryAfterSec: 60 };
    }

    let dailyList = postDailyMap.get(key);
    if (!dailyList) {
      dailyList = [];
      postDailyMap.set(key, dailyList);
    }
    while (dailyList.length > 0 && dailyList[0] <= dailyCutoff) {
      dailyList.shift();
    }
    if (dailyList.length >= postDailyLimit) {
      const waitMs = Math.max(60_000, dailyList[0] + DAILY_WINDOW_MS - now);
      return { limited: true, retryAfterSec: Math.ceil(waitMs / 1000) };
    }

    minuteList.push(now);
    dailyList.push(now);
    pruneMapEntries(postRateMap, minuteCutoff);
    pruneMapEntries(postDailyMap, dailyCutoff);
    return { limited: false, retryAfterSec: 0 };
  }

  function purgeExpired() {
    stmtDeleteExpired.run(nowFn());
    try {
      db.exec("PRAGMA incremental_vacuum(200);");
      if (dbPath !== ":memory:") {
        db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      }
    } catch {
      // クリーンアップ時の最適化失敗は次回に再試行するため無視
    }
  }

  const cleanupTimer = setInterval(() => {
    try {
      purgeExpired();
    } catch {
      // 定期クリーンアップの失敗は次回実行で再試行するため無視
    }
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const server = createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      let parsedUrl;
      try {
        parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      } catch {
        sendJson(
          req,
          res,
          400,
          { error: "不正なリクエストURLです。" },
          {},
          allowedOrigin
        );
        return;
      }
      const pathname = parsedUrl.pathname;

      if (method === "OPTIONS" && pathname.startsWith("/api/share")) {
        res.writeHead(204, buildCorsHeaders(req, allowedOrigin));
        res.end();
        return;
      }

      if (method === "GET" && pathname === "/healthz") {
        sendJson(req, res, 200, { ok: true }, {}, allowedOrigin);
        return;
      }

      // オープンリダイレクト防止のため常に同一オリジンの相対パスへ 302 遷移する
      if (method === "GET" && pathname.startsWith("/s/")) {
        const match = pathname.match(/^\/s\/([A-Za-z0-9]{8})\/?$/);
        if (!match || !SHORT_ID_REGEX.test(match[1])) {
          res.writeHead(302, {
            Location: "/disc?status=expired",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
          });
          res.end();
          return;
        }

        const now = nowFn();
        const row = stmtSelect.get(match[1], now);
        if (
          !row ||
          typeof row.payload !== "string" ||
          !STORED_PAYLOAD_REGEX.test(row.payload)
        ) {
          res.writeHead(302, {
            Location: "/disc?status=expired",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
          });
          res.end();
          return;
        }

        res.writeHead(302, {
          Location: `/disc#${row.payload}`,
          "Cache-Control": "private, max-age=300",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        });
        res.end();
        return;
      }

      // クライアント側での QR 復元用にリダイレクトせずペイロードを JSON で返す
      if (method === "GET" && pathname.startsWith("/api/share/")) {
        const match = pathname.match(/^\/api\/share\/([A-Za-z0-9]{8})\/?$/);
        if (!match || !SHORT_ID_REGEX.test(match[1])) {
          sendJson(
            req,
            res,
            404,
            { error: "共有リンクが見つからないか、有効期限が切れています。" },
            {},
            allowedOrigin
          );
          return;
        }

        const now = nowFn();
        const row = stmtSelect.get(match[1], now);
        if (!row) {
          sendJson(
            req,
            res,
            404,
            { error: "共有リンクが見つからないか、有効期限が切れています。" },
            {},
            allowedOrigin
          );
          return;
        }

        sendJson(
          req,
          res,
          200,
          {
            id: match[1],
            payload: row.payload,
            expiresAt: new Date(row.expires_at).toISOString(),
          },
          { "Cache-Control": "private, max-age=300" },
          allowedOrigin
        );
        return;
      }

      if (method === "POST" && pathname === "/api/share") {
        const fetchSite = req.headers["sec-fetch-site"];
        if (
          typeof fetchSite === "string" &&
          fetchSite !== "same-origin" &&
          fetchSite !== "none" &&
          !(allowedOrigin && req.headers.origin === allowedOrigin)
        ) {
          sendJson(req, res, 403, { error: "Forbidden" }, {}, allowedOrigin);
          return;
        }
        if (!isAllowedPostOrigin(req, allowedOrigin)) {
          sendJson(req, res, 403, { error: "Forbidden" }, {}, allowedOrigin);
          return;
        }

        const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
        if (!contentType.startsWith("application/json")) {
          sendJson(
            req,
            res,
            415,
            { error: "Content-Type は application/json を指定してください。" },
            {},
            allowedOrigin
          );
          return;
        }

        const now = nowFn();
        const ip = getClientIp(req);
        const rateStatus = checkAndRecordRateLimit(ip, now);
        if (rateStatus.limited) {
          sendJson(
            req,
            res,
            429,
            { error: "短時間に発行が集中しています。少し時間をおいてお試しください。" },
            { "Retry-After": String(rateStatus.retryAfterSec) },
            allowedOrigin
          );
          return;
        }

        let rawBody;
        try {
          rawBody = await readJsonBodyWithLimit(req, MAX_BODY_BYTES);
        } catch (err) {
          const code = err && typeof err === "object" && "statusCode" in err ? err.statusCode : 400;
          sendJson(
            req,
            res,
            code === 413 ? 413 : 400,
            {
              error:
                code === 413
                  ? "リクエストサイズが上限を超えています。"
                  : "リクエストの読み取りに失敗しました。",
            },
            {},
            allowedOrigin
          );
          return;
        }

        let parsedBody;
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          sendJson(
            req,
            res,
            400,
            { error: "JSON構文が不正です。" },
            {},
            allowedOrigin
          );
          return;
        }

        const validated = validatePortableDisc(parsedBody);
        if (!validated.success) {
          sendJson(
            req,
            res,
            400,
            { error: validated.error },
            {},
            allowedOrigin
          );
          return;
        }

        let encodedPayload;
        try {
          encodedPayload = encodeCanonicalJsonToPayload(validated.canonicalJson);
        } catch (err) {
          sendJson(
            req,
            res,
            413,
            {
              error:
                err instanceof Error
                  ? err.message
                  : "共有データのサイズ上限を超えています。",
            },
            {},
            allowedOrigin
          );
          return;
        }

        const expiresAtMs = now + ttlMs;
        const payloadHash = createHash("sha256")
          .update(encodedPayload, "utf-8")
          .digest("hex");

        // 同一ペイロードの重複発行を抑えるため既存 ID を再利用し TTL を延長する
        const existingRow = stmtSelectByPayload.get(
          payloadHash,
          encodedPayload,
          now
        );
        if (existingRow && typeof existingRow.id === "string") {
          stmtExtendExpiry.run(expiresAtMs, existingRow.id);
          sendJson(
            req,
            res,
            200,
            {
              id: existingRow.id,
              path: `/s/${existingRow.id}`,
              expiresAt: new Date(expiresAtMs).toISOString(),
            },
            {},
            allowedOrigin
          );
          return;
        }

        const activeRow = stmtCountActive.get(now);
        const activeCount = Number(activeRow?.count ?? 0);
        if (activeCount >= maxRecords) {
          purgeExpired();
          const refreshedRow = stmtCountActive.get(now);
          const refreshedCount = Number(refreshedRow?.count ?? 0);
          if (refreshedCount >= maxRecords) {
            // 上限埋めによる長期 503 を防ぐため、期限が最も近い古いレコードから退避する
            const evictCount = refreshedCount - maxRecords + 1;
            stmtEvictOldest.run(evictCount);
          }
        }

        let createdId = null;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const candidateId = generateShortId();
          try {
            stmtInsert.run(
              candidateId,
              encodedPayload,
              payloadHash,
              now,
              expiresAtMs
            );
            createdId = candidateId;
            break;
          } catch (err) {
            if (err && typeof err === "object" && String(err.message).includes("UNIQUE")) {
              continue;
            }
            throw err;
          }
        }

        if (!createdId) {
          sendJson(
            req,
            res,
            500,
            { error: "短縮IDの生成に失敗しました。" },
            {},
            allowedOrigin
          );
          return;
        }

        sendJson(
          req,
          res,
          201,
          {
            id: createdId,
            path: `/s/${createdId}`,
            expiresAt: new Date(expiresAtMs).toISOString(),
          },
          {},
          allowedOrigin
        );
        return;
      }

      sendJson(req, res, 404, { error: "Not Found" }, {}, allowedOrigin);
    } catch {
      if (!res.headersSent) {
        sendJson(
          req,
          res,
          500,
          { error: "内部エラーが発生しました。" },
          {},
          allowedOrigin
        );
      }
    }
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 100;

  function close() {
    clearInterval(cleanupTimer);
    return new Promise((resolveClose) => {
      server.close(() => {
        try {
          db.close();
        } catch {
          // 終了処理中のクローズエラーは無視
        }
        resolveClose();
      });
    });
  }

  return { server, db, close, purgeExpired };
}

function runCli() {
  const host = process.env.SHORTENER_HOST || "127.0.0.1";
  const port = Number(process.env.SHORTENER_PORT || 8790);
  const dbPath =
    process.env.SHORTENER_DB_PATH ||
    resolve(process.cwd(), ".lacquer-shortener.sqlite");
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "";

  const instance = createShortenerServer({
    dbPath,
    allowedOrigin,
  });

  instance.server.listen(port, host, () => {
    console.log(
      `[lacquer-shortener] listening on http://${host}:${port} (db: ${dbPath})`
    );
  });

  const shutdown = () => {
    void instance.close().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  runCli();
}
